'use strict';
// Shipped UI and actual typed narrator code in an isolated Chromium page.
// Browser audio synthesis and read-only engine replies are mocked; every
// network request is blocked. No user chat, credential, microphone or audio.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require(process.argv[2]);
const root = path.join(__dirname, '..'), read = name => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('app/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
const source = read('app/app.js');
const voice = source.slice(source.indexOf('  function cleanSpeechText('), source.indexOf('  function startConversationListening('));
const controls = source.slice(source.indexOf('  function bindVoiceControls('), source.indexOf('  function bindEvents('));
const output = path.join(root, '.test-temp', 'typed-voice');
fs.mkdirSync(output, { recursive: true });

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', headless: true,
    args: ['--disable-background-networking', '--disable-sync', '--disable-component-update', '--no-first-run'] });
  try {
    for (const [label, width, height, rtl] of [['desktop',1365,900,false],['phone',390,844,false],['small-rtl',320,640,true],['keyboard',390,400,false]]) {
      const context = await browser.newContext({ viewport:{ width,height }, hasTouch: width < 681, reducedMotion:'reduce' });
      try {
        const page = await context.newPage(), errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('**/*', route => route.abort());
        await page.setContent(html);
        for(const file of ['styles.css','ares.css','private-access.css','workspace-layout.css','workspace-controls.css']) await page.addStyleTag({ content: read('app/'+file) });
        await page.evaluate(({rtl,width})=>{
          document.documentElement.lang=rtl?'fa':'en'; document.documentElement.dir=rtl?'rtl':'ltr'; document.documentElement.dataset.theme='night';
          document.querySelector('#welcomeView').hidden=true; document.querySelector('#sessionHeader').hidden=false; document.querySelector('#messageScroll').hidden=false;
          document.querySelector('#sessionTitle').textContent='Synthetic conversation';
          if(width>680)document.querySelector('#appShell').classList.add('left-panel-collapsed','right-panel-collapsed');
        }, {rtl,width});
        await page.addScriptTag({ content: `
const $=id=>document.querySelector(id), state={voiceSpeakerMuted:false,voiceMicMuted:false,conversationMode:false,currentSessionID:'ses_fixture',typedVoiceTurn:null,typedVoiceProvider:'local',typedVoiceCloudEnabled:false,typedVoiceAvailability:'unknown',typedVoiceStage:'',typedVoiceFeedback:'',approvalVoiceAlerts:false,approvalVoiceCloudEnabled:false,permissions:[],statuses:{}};
const els={mic:$('#micButton'),talk:$('#talkButton'),settingsDialog:$('#settingsDialog')}, selectedSession=()=>({id:'ses_fixture',directory:'synthetic-project'}), prefs=new Map(),storage={set:(key,value)=>prefs.set(key,value)},stages=[],played=[],cloudPlayed=[],cloudAlerts=[];
const toast=()=>{}, setTalkState=()=>{}, api=async route=>route==='/session/status'?{}:[{info:{role:'user',id:'msg_fixture',sessionID:'ses_fixture'}},{info:{role:'assistant',id:'msg_answer',sessionID:'ses_fixture',parentID:'msg_fixture',time:{completed:1},finish:'stop'},parts:[{type:'text',text:'A synthetic spoken reply.'}]}];
Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>[{name:'Local device fixture',lang:'en-US',localService:true}],speak(utterance){played.push(utterance);utterance.onstart();},cancel(){window.cancelled=(window.cancelled||0)+1;}}});
Object.defineProperty(window,'SpeechSynthesisUtterance',{configurable:true,value:class{constructor(text){this.text=text;}}});
window.SeneschalAres={setState:stage=>stages.push(stage)};
window.SeneschalNvidiaVoice={readyTyped:()=>$('#typedVoiceProviderSelect').value==='nvidia'&&$('#typedNvidiaSpeechConsent').checked,readyApproval:()=>$('#typedVoiceProviderSelect').value==='nvidia'&&$('#approvalNvidiaSpeechConsent').checked&&$('#voiceApprovalAlerts').checked,checkTypedConfiguration:async()=> 'configured',prepareTypedPlayback:async()=>{},prepareApprovalPlayback:async()=>{},speakTyped(text,callbacks){cloudPlayed.push(text);callbacks.onState('Speaking');},speakApproval(callbacks){cloudAlerts.push(callbacks);callbacks.onState('Speaking');},cancelSpeech(){window.cloudCancelled=(window.cloudCancelled||0)+1;}};
` + voice + controls + `
bindVoiceControls();renderVoiceMuteControls();
window.fixture={state,stages,played,cloudPlayed,cloudAlerts,prefs,start(){const turn=beginTypedReplyTurn(selectedSession(),'msg_fixture');acceptTypedReplyTurn(turn);},ask(id){const approval={id}; state.permissions.push(approval);return maybeAnnounceApproval(approval);}};
` });
        const speaker=page.locator('#composerSpeakerButton');
        assert.ok(await speaker.isVisible(), label+': speaker accessible outside Talk');
        assert.equal(await speaker.getAttribute('aria-pressed'),'false');
        const box=await speaker.boundingBox(), footer=await page.locator('.composer-footer').boundingBox();
        assert.ok(box.width>=43&&box.height>=43&&box.x>=footer.x-1&&box.x+box.width<=footer.x+footer.width+1, label+': speaker fits composer');
        assert.ok(box.x>=0&&box.x+box.width<=width&&box.y>=0&&box.y+box.height<=height,label+': no clipped speaker');
        await speaker.click(); assert.equal(await speaker.getAttribute('aria-pressed'),'true');
        assert.equal(await page.locator('#settingsSpeakerButton').getAttribute('aria-pressed'),'true');
        await speaker.click(); assert.equal(await speaker.getAttribute('aria-pressed'),'false');
        await page.evaluate(()=>fixture.start());
        await page.waitForFunction(()=>fixture.state.typedVoiceStage==='Speaking');
        assert.equal(await speaker.getAttribute('data-speaking'),'true');
        assert.equal(await page.evaluate(()=>fixture.played.length),1);
        await page.screenshot({path:path.join(output,label+'-speaking.png')});
        await speaker.click();
        assert.equal(await page.evaluate(()=>fixture.state.typedVoiceTurn),null);
        assert.equal(await page.evaluate(()=>fixture.state.typedVoiceStage),'');
        assert.equal(await page.evaluate(()=>window.cancelled),1);
        await speaker.click();
        assert.equal(await page.evaluate(()=>fixture.played.length),1,'unmuting did not replay');
        await page.locator('#voiceMenuButton').click();
        assert.ok(await page.locator('#voiceReplyHelp').isVisible(),label+': reply privacy/playback help reachable');
        assert.ok(await page.locator('#voiceReplyStatus').isVisible(),label+': status reachable');
        const replyProvider=page.locator('#typedVoiceProviderSelect'),consent=page.locator('#typedNvidiaSpeechConsent');
        assert.ok(await replyProvider.isVisible());assert.equal(await replyProvider.inputValue(),'local');
        await replyProvider.selectOption('nvidia');
        await page.waitForFunction(()=>fixture.state.typedVoiceAvailability==='configured');
        assert.equal(await page.locator('#voiceServiceSelect').inputValue(),'browser',label+': Talk selection is independent');
        assert.ok(await consent.isVisible());assert.equal(await consent.isChecked(),false);
        await page.evaluate(()=>fixture.start());assert.equal(await page.evaluate(()=>fixture.state.typedVoiceTurn),null);
        await consent.check();
        const approvalToggle=page.locator('#voiceApprovalAlerts'), approvalConsent=page.locator('#approvalNvidiaSpeechConsent');
        assert.ok(await approvalConsent.isVisible()); assert.equal(await approvalConsent.isChecked(),false);
        await approvalToggle.check(); await page.evaluate(()=>fixture.ask('permission_1'));
        assert.equal(await page.evaluate(()=>fixture.cloudAlerts.length),0); assert.match(await page.locator('#approvalVoiceRouteStatus').textContent(),/separate NVIDIA/);
        await approvalConsent.check(); await page.evaluate(()=>fixture.ask('permission_2'));
        assert.equal(await page.evaluate(()=>fixture.cloudAlerts.length),1); assert.match(await page.locator('#approvalVoiceRouteStatus').textContent(),/with NVIDIA/);
        await page.evaluate(()=>fixture.cloudAlerts[0].onEnd());
        assert.equal(await page.evaluate(()=>fixture.played.length),1,'No Browser fallback for approval announcements');
        await page.evaluate(()=>fixture.start());
        await page.waitForFunction(()=>fixture.state.typedVoiceStage==='Speaking'&&fixture.cloudPlayed.length===1);
        await replyProvider.selectOption('local');
        assert.equal(await page.evaluate(()=>window.cloudCancelled),1);assert.equal(await page.evaluate(()=>fixture.state.typedVoiceTurn),null);
        assert.equal(await page.evaluate(()=>fixture.prefs.get('seneschal-typed-voice-nvidia')),false);
        assert.equal(await page.evaluate(()=>fixture.prefs.get('seneschal-approval-voice-nvidia')),false);
        assert.equal(await page.locator('#voiceServiceSelect').inputValue(),'browser');
        await page.screenshot({path:path.join(output,label+'-options.png')});
        await page.locator('#voiceMenuButton').click();
        await page.evaluate(()=>$('#settingsDialog').showModal());
        await page.locator('#settingsReplyVoiceButton').click();
        assert.equal(await page.evaluate(()=>$('#settingsDialog').open),false);
        assert.ok(await replyProvider.isVisible(),label+': provider shortcut opens Voice options');
        assert.deepEqual(errors,[]);
        console.log(label+': visible speaker/provider, independent Talk, explicit cloud consent, provider switching cancels playback, settings shortcut');
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
