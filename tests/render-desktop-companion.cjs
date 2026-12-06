'use strict';

// Reproducible, offline development-time capture of the actual GLB renderer.
// Usage: node tests/render-desktop-companion.cjs <absolute playwright module> [browser exe]
// The distributed native helper does NOT need Node modules, WebGL or a browser.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.argv[2]);
const root = path.join(__dirname, '..');
const out = path.join(root, 'scripts', 'desktop-companion-assets');
// 256px protects the small card on high-DPI displays, while 18fps gives
// meaningful hand and prop motion without a second 3D runtime in Windows.
const size = 256, columns = 8, fps = 18;
const clips = ['idle', 'working', 'reading', 'researching', 'building', 'planning', 'using-tools', 'tool-finished', 'awaiting-approval', 'awaiting-answer', 'turn-ended', 'error', 'retrying', 'reconnecting', 'listening', 'speaking', 'preparing-voice', 'thinking', 'mic-muted'];
const previewOnly=process.env.SENESCHAL_ATLAS_PREVIEW?.split(',').filter(Boolean)||null;
const speechOnly = process.env.SENESCHAL_ATLAS_SPEECH === '1';
const captureClips=previewOnly||(speechOnly?['speaking']:clips);
assert.ok(captureClips.length&&captureClips.every(clip=>clips.includes(clip)),'Unknown atlas preview state');
const moduleSource = `
import { createAresView } from '/workspace/ares-scene.js';
// Stop nondeterministic live RAF only in this offline capture fixture. The
// actual renderer remains in expressive-motion mode for sampled frames.
window.requestAnimationFrame = () => 1;
window.cancelAnimationFrame = () => {};
window.view = createAresView(document.getElementById('host'), { level:()=>window.captureLevel ?? -1, ready(){window.ready=true;}, error(){window.failed=true;} });
`;

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const testsDir=path.join(root,'.test-temp');
  fs.mkdirSync(testsDir,{recursive:true});
  const stage=fs.mkdtempSync(path.join(testsDir,'desktop-atlas-'));
  const previewDir=path.join(testsDir,'desktop-atlas-previews');
  fs.mkdirSync(previewDir,{recursive:true});
  const browser = await chromium.launch({ executablePath: process.argv[3] || 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe', headless: true, args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.origin !== 'https://desktop-companion.invalid') return route.abort();
      if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<html><head><link rel="stylesheet" href="/test.css"></head><body><div id="host"></div><script type="module" src="/test.js"></script></body></html>' });
      if (u.pathname === '/test.css') return route.fulfill({ contentType: 'text/css', body: 'body{margin:0;background:transparent}#host{width:' + size + 'px;height:' + size + 'px}canvas{display:block;width:100%;height:100%}' });
      if (u.pathname === '/test.js') return route.fulfill({ contentType: 'application/javascript', body: moduleSource });
      const name = u.pathname.replace(/^\/workspace\//, '');
      if (!['ares-scene.js', 'assets/ares/ares-atelier.glb', 'assets/ares/three.module.js', 'assets/ares/GLTFLoader.js', 'assets/ares/BufferGeometryUtils.js'].includes(name)) return route.abort();
      let body = fs.readFileSync(path.join(root, 'app', name));
      if (name === 'ares-scene.js') {
        // Only this synthetic harness can seek authored performances and
        // sample a generic speech shape. The live app uses its real analyser.
        const source = body.toString();
        assert.ok(source.includes('  function mouth(delta) {'));
        body = source.replace('  function mouth(delta) {', `
window.__capture = (state,seconds,phase='loop') => capturePerformance(state,seconds,phase);
  function mouth(delta) {`);
      }
      return route.fulfill({ contentType: name.endsWith('.glb') ? 'model/gltf-binary' : 'application/javascript', body });
    });
    await page.goto('https://desktop-companion.invalid/');
    await page.waitForFunction(() => window.ready || window.failed, null, { timeout: 90000, polling:100 });
    assert.equal(await page.evaluate(() => window.failed), undefined);
    const manifest = { version: 2, frameSize: size, columns, fps, clips: {} };
    for (const clip of captureClips) {
      const result = await page.evaluate(({ clip, size, columns, fps }) => {
        // The fixed desktop widget has no orbit control. Frame work surfaces
        // from a modest elevated three-quarter camera so they remain legible
        // while physically facing the character, not the viewer.
        const workingView=['working','reading','researching','building','planning','using-tools','tool-finished','thinking'].includes(clip);
        window.view.setCamera(workingView?-.24:0,workingView?.18:0);
        const {introDuration,loopDuration,key:loopClip}=window.__capture(clip,0,'loop');
        const entryFrames=introDuration>0?Math.ceil(introDuration*fps):0;
        const loopFrames=loopDuration>0?Math.max(12,Math.ceil(loopDuration*fps)):0;
        const frames=entryFrames+loopFrames;
        if(frames<12||frames>200||!Number.isFinite(loopDuration+introDuration))throw new Error('Unsupported authored performance length '+clip);
        const entryDurationMs=Math.round(introDuration*1000),loopDurationMs=Math.round(loopDuration*1000);
        const staticFrame=loopFrames?entryFrames+Math.floor(loopFrames*.25):entryFrames-1;
        const atlas = document.createElement('canvas');
        atlas.width = size * columns;
        atlas.height = size * Math.ceil(frames / columns);
        const ctx = atlas.getContext('2d',{willReadFrequently:true});
        const speech = clip === 'speaking' ? document.createElement('canvas') : null;
        if (speech) { speech.width=atlas.width; speech.height=atlas.height; }
        const speechCtx = speech?.getContext('2d',{willReadFrequently:true});
        const model = document.querySelector('#host canvas');
        const entryClip=entryFrames?window.__capture(clip,0,'entry').key:null;
        let visibleMin=size*size,visibleMax=0,edge=0;
        const proof=document.createElement('canvas');proof.width=size;proof.height=size;
        const entrance=entryFrames?document.createElement('canvas'):null;
        if(entrance)entrance.width=entrance.height=size;
        for (let frame = 0; frame < frames; frame++) {
          const phase=frame<entryFrames?'entry':'loop', time=phase==='entry'?frame*introDuration/entryFrames:(frame-entryFrames)*loopDuration/loopFrames;
          window.captureLevel=speech?0:-1;
          window.__capture(clip,time,phase);
          ctx.drawImage(model, (frame % columns) * size, Math.floor(frame / columns) * size, size, size);
          const x=(frame%columns)*size,y=Math.floor(frame/columns)*size;
          const pixels=ctx.getImageData(x,y,size,size).data;
          if (speech) {
            window.captureLevel=1;
            window.__capture(clip,time,phase);
            speechCtx.drawImage(model,x,y,size,size);
            const opened=speechCtx.getImageData(x,y,size,size);
            let changed=0;
            for(let i=0;i<opened.data.length;i+=4){
              if(pixels[i+3]!==255||opened.data[i+3]!==255||pixels[i]===opened.data[i]&&pixels[i+1]===opened.data[i+1]&&pixels[i+2]===opened.data[i+2]) opened.data[i+3]=0;
              else changed++;
            }
            if(changed < 3 || changed > size*size*.05) throw Error(`Unregistered speech frame ${frame}: ${changed} changed pixels`);
            speechCtx.putImageData(opened,x,y);
          }
          let visible=0;
          for(let yy=0;yy<size;yy++)for(let xx=0;xx<size;xx++){
            const alpha=pixels[(yy*size+xx)*4+3];
            if(alpha>128)visible++;
            if((xx<2||xx>=size-2||yy<2||yy>=size-2)&&alpha>128)edge++;
          }
          visibleMin=Math.min(visibleMin,visible);visibleMax=Math.max(visibleMax,visible);
          if(frame===staticFrame)proof.getContext('2d').drawImage(model,0,0,size,size);
          if(entrance&&frame===Math.floor(entryFrames*.4))entrance.getContext('2d').drawImage(model,0,0,size,size);
        }
        return {frames,entryFrames,loopFrames,entryDurationMs,loopDurationMs,durationMs:entryDurationMs+loopDurationMs,entryClip,loopClip,staticFrame,
          visibleMin,visibleMax,edge,png:atlas.toDataURL('image/png').split(',')[1],mouth:speech?.toDataURL('image/png').split(',')[1],proof:proof.toDataURL('image/png').split(',')[1],entrance:entrance?.toDataURL('image/png').split(',')[1]};
      }, { clip, size, columns, fps });
      assert.ok(result.visibleMin>size*size*.06,clip+' blank model capture');
      assert.ok(result.visibleMax<size*size*.85,clip+' model should retain transparent surroundings');
      assert.equal(result.edge,0,clip+' performance clipped the two-pixel safe margin');
      const file = `${clip}.png`;
      fs.writeFileSync(path.join(stage,file),Buffer.from(result.png,'base64'));
      if(result.mouth)fs.writeFileSync(path.join(stage,'speaking-mouth.png'),Buffer.from(result.mouth,'base64'));
      fs.writeFileSync(path.join(previewDir,file),Buffer.from(result.proof,'base64'));
      if(result.entrance)fs.writeFileSync(path.join(previewDir,clip+'-entry.png'),Buffer.from(result.entrance,'base64'));
      const {frames,entryFrames,loopFrames,entryDurationMs,loopDurationMs,durationMs,entryClip,loopClip,staticFrame}=result;
      manifest.clips[clip]={file,frames,durationMs,entryFrames,entryDurationMs,loopFrames,loopDurationMs,staticFrame,entryClip,loopClip};
      console.log(`${clip}: ${frames} frames, ${durationMs}ms, ${entryClip||'no entrance'} -> ${loopClip}`);
    }
    assert.deepEqual(errors, []);
    async function contactSheet(names,columns,filename,title) {
      const inputs=names.filter(name=>fs.existsSync(path.join(previewDir,name+'.png'))).map(name=>({name,src:'data:image/png;base64,'+fs.readFileSync(path.join(previewDir,name+'.png')).toString('base64')}));
      if(!inputs.length)return;
      const png=await page.evaluate(async ({inputs,columns,title})=>{
        const width=268,height=302,padding=18,top=64,canvas=document.createElement('canvas');
        canvas.width=padding*2+columns*width;canvas.height=top+Math.ceil(inputs.length/columns)*height+padding;
        const ctx=canvas.getContext('2d');ctx.fillStyle='#0c151d';ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.fillStyle='#e6ebe7';ctx.font='bold 24px Segoe UI,sans-serif';ctx.fillText('SENESCHAL / ARES',padding+10,29);
        ctx.fillStyle='#83d8ca';ctx.font='14px Segoe UI,sans-serif';ctx.fillText(title,padding+10,50);
        for(let i=0;i<inputs.length;i++){
          const item=inputs[i],x=padding+(i%columns)*width,y=top+Math.floor(i/columns)*height;
          ctx.fillStyle='#14222b';ctx.strokeStyle='#435159';ctx.beginPath();ctx.roundRect(x+4,y+4,width-8,height-8,12);ctx.fill();ctx.stroke();
          const image=new Image();image.src=item.src;await image.decode();
          ctx.drawImage(image,x+6,y+6,256,256);
          const label=item.name.replace(/-entry$/,' — entrance').replace(/-/g,' ');
          ctx.fillStyle='#f0dfc0';ctx.font='bold 14px Segoe UI,sans-serif';ctx.fillText(label.toUpperCase(),x+14,y+282);
        }
        return canvas.toDataURL('image/png').split(',')[1];
      },{inputs,columns,title});
      fs.writeFileSync(path.join(testsDir,filename),Buffer.from(png,'base64'));
    }
    if(!previewOnly && !speechOnly) {
      const all=[...clips,...clips.filter(clip=>manifest.clips[clip].entryFrames).map(clip=>clip+'-entry')];
      await contactSheet(all,5,'desktop-animation-contact-sheet.png','ACTUAL 3D RENDERER • NATIVE DESKTOP PERFORMANCE LIBRARY');
      await contactSheet(['reading','building','planning','tool-finished','awaiting-approval-entry','turn-ended-entry'],3,'desktop-animation-highlights.png','ACTUAL 3D RENDERER • AUTHORED ACTIVITY AND REACTION POSES');
    }
    // Never leave packaged assets half-generated after a failed frame or
    // missing state. Validate every state first, publish the manifest last.
    fs.writeFileSync(path.join(stage,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
    if(previewOnly){console.log('Preview-only atlas directory: '+stage);return;}
    if (speechOnly) {
      const current=JSON.parse(fs.readFileSync(path.join(out,'manifest.json'),'utf8'));
      assert.equal(current.frameSize,size); assert.equal(current.columns,columns); assert.equal(current.fps,fps);
      assert.deepEqual(current.clips.speaking,manifest.clips.speaking);
    }
    for (const filename of [...captureClips.map(clip=>clip+'.png'),'speaking-mouth.png',...(speechOnly?[]:['manifest.json'])]) {
      fs.copyFileSync(path.join(stage,filename),path.join(out,filename));
      fs.unlinkSync(path.join(stage,filename));
    }
    if(speechOnly)fs.unlinkSync(path.join(stage,'manifest.json'));
    fs.rmdirSync(stage);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
