// Native audio for exactly one user-initiated mascot Talk turn. No network,
// credentials, workspace routing, command execution or automatic relistening.
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Media;
using System.Runtime.InteropServices;
using System.Speech.Recognition;
using System.Speech.Synthesis;

public sealed class SeneschalDesktopDictation : IDisposable {
    private SpeechRecognitionEngine engine;
    private readonly object gate = new object();
    private readonly Stopwatch timer = new Stopwatch();
    private bool finished, failed, disposed;
    private string text = "";
    public SeneschalDesktopDictation(string language) {
        // System.Speech is installed Windows recognition, not Web Speech or a
        // cloud fallback. Only select a recognizer matching the requested language.
        RecognizerInfo selected = SpeechRecognitionEngine.InstalledRecognizers()
            .FirstOrDefault(r => r.Culture.TwoLetterISOLanguageName.Equals(language, StringComparison.OrdinalIgnoreCase));
        if (selected == null) throw new InvalidOperationException("Windows recognition is unavailable for this language.");
        try {
            engine = new SpeechRecognitionEngine(selected);
            engine.LoadGrammar(new DictationGrammar());
            engine.InitialSilenceTimeout = TimeSpan.FromSeconds(8);
            engine.EndSilenceTimeout = TimeSpan.FromMilliseconds(850);
            engine.EndSilenceTimeoutAmbiguous = TimeSpan.FromMilliseconds(1250);
            engine.BabbleTimeout = TimeSpan.FromSeconds(8);
            engine.SpeechRecognized += Recognized;
            engine.RecognizeCompleted += Completed;
            engine.SetInputToDefaultAudioDevice();
            timer.Start();
            engine.RecognizeAsync(RecognizeMode.Single);
        } catch { Dispose(); throw; }
    }
    private void Recognized(object sender, SpeechRecognizedEventArgs args) {
        lock (gate) {
            if (!disposed && args.Result != null && args.Result.Confidence >= 0.25f) text = args.Result.Text;
        }
    }
    private void Completed(object sender, RecognizeCompletedEventArgs args) {
        lock (gate) {
            if (!disposed) { failed = args.Error != null; finished = true; }
        }
    }
    public bool Poll() {
        lock (gate) { if (finished || disposed) return true; }
        if (timer.ElapsedMilliseconds >= 20000) {
            // Stop the recognizer before returning a captured result. Never restart it.
            try { engine.RecognizeAsyncCancel(); } catch { }
            lock (gate) { finished = true; }
            return true;
        }
        return false;
    }
    public bool Failed { get { lock (gate) { return failed; } } }
    public string Text { get { lock (gate) { return text ?? ""; } } }
    public void Dispose() {
        lock (gate) { if (disposed) return; disposed = true; finished = true; }
        if (engine != null) {
            try { engine.RecognizeAsyncCancel(); } catch { }
            try { engine.SetInputToNull(); } catch { }
            try { engine.Dispose(); } catch { }
            engine = null;
        }
    }
}

// WinMM default microphone PCM capture for the explicitly selected NVIDIA
// route. A bounded ring of native buffers is polled on the UI timer. There are
// no managed callbacks on foreign threads and no audio monitoring after disposal.
public sealed class SeneschalDesktopWaveCapture : IDisposable {
    private const int ChunkBytes = 3200, BufferCount = 8, MaxBytes = 640000, BytesPerSecond = 32000;
    private const uint Done = 1;
    [StructLayout(LayoutKind.Sequential, Pack=2)] private struct WaveFormat {
        public ushort format, channels; public uint samples, average; public ushort align, bits, extra;
    }
    [StructLayout(LayoutKind.Sequential)] private struct WaveHeader {
        public IntPtr data; public uint length, recorded; public UIntPtr user; public uint flags, loops; public IntPtr next; public UIntPtr reserved;
    }
    [DllImport("winmm.dll")] private static extern uint waveInOpen(out IntPtr h, uint id, ref WaveFormat format, IntPtr callback, UIntPtr instance, uint flags);
    [DllImport("winmm.dll")] private static extern uint waveInPrepareHeader(IntPtr h, IntPtr header, uint size);
    [DllImport("winmm.dll")] private static extern uint waveInAddBuffer(IntPtr h, IntPtr header, uint size);
    [DllImport("winmm.dll")] private static extern uint waveInUnprepareHeader(IntPtr h, IntPtr header, uint size);
    [DllImport("winmm.dll")] private static extern uint waveInStart(IntPtr h);
    [DllImport("winmm.dll")] private static extern uint waveInReset(IntPtr h);
    [DllImport("winmm.dll")] private static extern uint waveInClose(IntPtr h);
    private readonly IntPtr[] headers = new IntPtr[BufferCount];
    private readonly IntPtr[] data = new IntPtr[BufferCount];
    private readonly bool[] prepared = new bool[BufferCount];
    private readonly MemoryStream captured = new MemoryStream(MaxBytes);
    private readonly Stopwatch timer = new Stopwatch();
    private readonly byte[] chunk = new byte[ChunkBytes];
    private readonly uint headerSize = (uint)Marshal.SizeOf(typeof(WaveHeader));
    private IntPtr handle;
    private int index, loudChunks, lastVoiceBytes;
    private bool disposed, finished, heard;
    private static void Check(uint error) { if (error != 0) throw new InvalidOperationException("Windows microphone is not available in the requested PCM format."); }
    public SeneschalDesktopWaveCapture() {
        try {
            var format = new WaveFormat { format=1, channels=1, samples=16000, average=32000, align=2, bits=16, extra=0 };
            Check(waveInOpen(out handle, UInt32.MaxValue, ref format, IntPtr.Zero, UIntPtr.Zero, 0));
            for (int i=0;i<BufferCount;i++) {
                data[i] = Marshal.AllocHGlobal(ChunkBytes);
                headers[i] = Marshal.AllocHGlobal((int)headerSize);
                Marshal.StructureToPtr(new WaveHeader { data=data[i], length=ChunkBytes }, headers[i], false);
                Check(waveInPrepareHeader(handle, headers[i], headerSize)); prepared[i] = true;
                Check(waveInAddBuffer(handle, headers[i], headerSize));
            }
            Check(waveInStart(handle)); timer.Start();
        } catch { Dispose(); throw; }
    }
    private bool IsVoice(byte[] bytes, int length) {
        // A modest PCM energy gate is only used to stop after silence. Requiring
        // two nearby energetic chunks avoids most clicks/noise being sent alone.
        double energy = 0;
        for (int i=0; i+1<length; i+=2) { short s=(short)(bytes[i] | bytes[i+1]<<8); double sample=s/32768.0; energy+=sample*sample; }
        return length >= 2 && Math.Sqrt(energy / (length/2)) >= 0.012;
    }
    public bool Poll() {
        if (disposed || finished) return true;
        for (int n=0;n<BufferCount;n++) {
            var header=(WaveHeader)Marshal.PtrToStructure(headers[index],typeof(WaveHeader));
            if ((header.flags & Done)==0) break;
            int length=(int)Math.Min(Math.Min(header.recorded,(uint)ChunkBytes),(uint)(MaxBytes-captured.Length)); length-=length%2;
            if (length>0) {
                Marshal.Copy(header.data,chunk,0,length); captured.Write(chunk,0,length);
                if (IsVoice(chunk,length)) { if (++loudChunks >= 2) heard=true; lastVoiceBytes=(int)captured.Length; }
                else if (!heard) loudChunks=0;
            }
            if (captured.Length>=MaxBytes || (heard && captured.Length-lastVoiceBytes>=BytesPerSecond*12/10)) { Finish(); return true; }
            Check(waveInAddBuffer(handle,headers[index],headerSize)); index=(index+1)%BufferCount;
        }
        if (timer.ElapsedMilliseconds>=20000 || (!heard && timer.ElapsedMilliseconds>=8000)) { Finish(); return true; }
        return false;
    }
    private void Finish() { finished=true; if (handle!=IntPtr.Zero) waveInReset(handle); }
    public byte[] Result() {
        if (!finished || !heard || captured.Length<BytesPerSecond/5 || captured.Length>MaxBytes) return null;
        byte[] pcm = captured.ToArray();
        using (var stream = new MemoryStream(44+pcm.Length)) using (var writer = new BinaryWriter(stream)) {
            writer.Write(new byte[]{82,73,70,70}); writer.Write(36+pcm.Length); writer.Write(new byte[]{87,65,86,69,102,109,116,32});
            writer.Write(16); writer.Write((ushort)1); writer.Write((ushort)1); writer.Write(16000); writer.Write(32000); writer.Write((ushort)2); writer.Write((ushort)16);
            writer.Write(new byte[]{100,97,116,97}); writer.Write(pcm.Length); writer.Write(pcm); return stream.ToArray();
        }
    }
    public void Dispose() {
        if (disposed) return; disposed=true; finished=true; timer.Stop();
        bool released=true;
        if (handle!=IntPtr.Zero) {
            try { waveInReset(handle); } catch { }
            for(int i=0;i<BufferCount;i++) if(prepared[i]) { try { waveInUnprepareHeader(handle,headers[i],headerSize); } catch { } }
            try { released=waveInClose(handle)==0; } catch { released=false; } handle=IntPtr.Zero;
        }
        // A broken driver that still owns a buffer must never observe freed
        // memory. In that exceptional case leave the bounded allocation to
        // process teardown rather than introducing a native use-after-free.
        if(released) for (int i=0;i<BufferCount;i++) { if(headers[i]!=IntPtr.Zero) Marshal.FreeHGlobal(headers[i]); if(data[i]!=IntPtr.Zero) Marshal.FreeHGlobal(data[i]); }
        captured.Dispose();
    }
}

public sealed class SeneschalDesktopSpeechPlayback : IDisposable {
    private SpeechSynthesizer synth;
    private SoundPlayer player;
    private MemoryStream stream;
    private Stopwatch timer;
    private int durationMs;
    private double[] waveLevels;
    private volatile int visemeOpening;
    private volatile bool finished;
    private volatile bool failed;
    private bool disposed;
    private SeneschalDesktopSpeechPlayback() { }
    public static SeneschalDesktopSpeechPlayback Local(string text, string language) {
        if (String.IsNullOrWhiteSpace(text) || text.Length>4000) throw new InvalidOperationException("Invalid speech reply.");
        var playback=new SeneschalDesktopSpeechPlayback();
        try {
            playback.synth=new SpeechSynthesizer();
            var voice=playback.synth.GetInstalledVoices().FirstOrDefault(v=>v.Enabled && v.VoiceInfo.Culture.TwoLetterISOLanguageName.Equals(language,StringComparison.OrdinalIgnoreCase));
            if (voice==null) throw new InvalidOperationException("Windows speech output unavailable for this language.");
            playback.synth.SelectVoice(voice.VoiceInfo.Name); playback.synth.SetOutputToDefaultAudioDevice();
            playback.synth.VisemeReached += (s,e) => {
                // SAPI visemes 0 (silence) and 21 (p/b/m) close the mouth.
                playback.visemeOpening=e.Viseme==0 || e.Viseme==21 ? 0 : e.Viseme<=3 ? 100 : e.Viseme<=9 ? 72 : 40;
            };
            playback.synth.SpeakCompleted += (s,e) => { playback.failed=e.Error!=null; playback.finished=true; };
            playback.synth.SpeakAsync(text); playback.timer=Stopwatch.StartNew(); playback.durationMs=120000; return playback;
        } catch { playback.Dispose(); throw; }
    }
    public static SeneschalDesktopSpeechPlayback Wave(byte[] bytes) {
        int dataOffset, dataLength, bytesPerSecond, frameSize;
        int duration=ReadWave(bytes,out dataOffset,out dataLength,out bytesPerSecond,out frameSize);
        var playback=new SeneschalDesktopSpeechPlayback();
        try {
            playback.waveLevels=MeasureLevels(bytes,dataOffset,dataLength,bytesPerSecond,frameSize);
            playback.stream=new MemoryStream(bytes,false); playback.player=new SoundPlayer(playback.stream); playback.player.Load();
            playback.player.Play(); playback.timer=Stopwatch.StartNew(); playback.durationMs=duration; return playback;
        } catch { playback.Dispose(); throw; }
    }
    // Validate a bounded PCM RIFF payload before SoundPlayer reads it. No path,
    // compressed codec, external URI or unexpected chunk size is accepted.
    public static int WaveDuration(byte[] b) {
        int offset, length, rate, size;
        return ReadWave(b,out offset,out length,out rate,out size);
    }
    private static int ReadWave(byte[] b,out int dataOffset,out int dataLength,out int bytesPerSecond,out int frameSize) {
        if (b==null || b.Length<44 || b.Length>8*1024*1024 || BitConverter.ToUInt32(b,0)!=0x46464952 || BitConverter.ToUInt32(b,8)!=0x45564157 || BitConverter.ToUInt32(b,4)!=b.Length-8) throw new InvalidOperationException("Invalid WAV audio.");
        bool format=false; uint rate=0, payload=0; dataOffset=0; frameSize=0;
        for(int p=12;p<=b.Length-8;) {
            uint id=BitConverter.ToUInt32(b,p), size=BitConverter.ToUInt32(b,p+4); int begin=p+8;
            if(size>(uint)(b.Length-begin)) throw new InvalidOperationException("Invalid WAV audio.");
            if(id==0x20746d66) {
                if(format || size<16) throw new InvalidOperationException("Invalid WAV format.");
                ushort encoding=BitConverter.ToUInt16(b,begin), channels=BitConverter.ToUInt16(b,begin+2), align=BitConverter.ToUInt16(b,begin+12), bits=BitConverter.ToUInt16(b,begin+14);
                uint samples=BitConverter.ToUInt32(b,begin+4), avg=BitConverter.ToUInt32(b,begin+8);
                if(encoding!=1 || channels<1 || channels>2 || bits!=16 || samples<8000 || samples>48000 || align!=channels*2 || avg!=samples*align) throw new InvalidOperationException("Unsupported WAV format.");
                rate=avg; frameSize=align; format=true;
            } else if(id==0x61746164) { if(payload!=0 || size==0 || size%2!=0) throw new InvalidOperationException("Invalid WAV payload."); payload=size; dataOffset=begin; }
            long next=(long)begin+size+(size&1);
            if(next>b.Length) throw new InvalidOperationException("Invalid WAV length."); p=(int)next;
        }
        if(!format || payload==0 || rate==0 || payload%frameSize!=0) throw new InvalidOperationException("Incomplete WAV.");
        dataLength=(int)payload; bytesPerSecond=(int)rate;
        long ms=(1000L*payload+rate-1)/rate;
        if(ms<=0 || ms>120000) throw new InvalidOperationException("WAV reply too long."); return (int)ms+150;
    }
    private static double[] MeasureLevels(byte[] bytes,int offset,int length,int rate,int frameSize) {
        int step=Math.Max(frameSize,rate/25/frameSize*frameSize);
        var result=new double[(length+step-1)/step];
        for(int i=0;i<result.Length;i++) {
            double energy=0; int count=0;
            for(int p=i*step;p<Math.Min(length,(i+1)*step);p+=2) {
                double value=BitConverter.ToInt16(bytes,offset+p)/32768.0;
                energy+=value*value; count++;
            }
            double rms=Math.Sqrt(energy/count);
            result[i]=rms<.006?0:Math.Min(1,Math.Sqrt(rms)*2.8);
        }
        return result;
    }
    public static double[] WaveMotion(byte[] bytes) {
        int offset,length,rate,size;
        ReadWave(bytes,out offset,out length,out rate,out size);
        return MeasureLevels(bytes,offset,length,rate,size);
    }
    public double MouthLevel {
        get {
            if(disposed || finished || timer==null)return 0;
            if(waveLevels==null)return visemeOpening/100.0;
            long frame=timer.ElapsedMilliseconds/40;
            return frame<waveLevels.Length?waveLevels[frame]:0;
        }
    }
    public bool Poll() {
        if (disposed || finished) return true;
        if (timer!=null && timer.ElapsedMilliseconds>=durationMs) { if(synth!=null) failed=true; finished=true; return true; }
        return false;
    }
    public bool Failed { get { return failed; } }
    public void Dispose() {
        if(disposed)return; disposed=true; finished=true;
        if(synth!=null) {try{synth.SpeakAsyncCancelAll();}catch{} try{synth.Dispose();}catch{} synth=null;}
        if(player!=null) {try{player.Stop();}catch{} try{player.Dispose();}catch{} player=null;}
        if(stream!=null) {stream.Dispose();stream=null;}
        waveLevels=null; visemeOpening=0;
    }
}
