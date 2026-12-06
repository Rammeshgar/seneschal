import * as THREE from './assets/ares/three.module.js';
import { GLTFLoader } from './assets/ares/GLTFLoader.js';

export function fittedCameraDistance(size, aspect, yaw, pitch, fov, points) {
  const vertical = Math.tan(fov * Math.PI / 360), horizontal = vertical * aspect;
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  let safe = 0;
  // Fill the available view, retaining padding around the rotated model's box.
  const corners = points?.length ? points : [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => ({ x: x * size.x / 2, y: y * size.y / 2, z: z * size.z / 2 }))));
  for (const { x, y, z } of corners) {
    const right = cy * x - sy * z, up = -sp * sy * x + cp * y - sp * cy * z;
    const depth = cp * sy * x + sp * y + cp * cy * z;
    safe = Math.max(safe, depth + 1.08 * Math.max(Math.abs(right) / horizontal, Math.abs(up) / vertical));
  }
  return safe;
}

export function companionMouthTargets(state, level, time) {
  const result = { Mouth_Smile: 0, viseme_AA: 0, viseme_EE: 0, viseme_OO: 0, viseme_FV: 0, viseme_MBP: 0, viseme_L: 0, viseme_TH: 0 };
  if (state !== 'Speaking') {
    result.Mouth_Smile = state === 'Idle' || state === 'Ready' || state === 'Turn ended' ? 0.30 : state === 'Listening' ? 0.18 : 0.08;
    if (['Thinking', 'Preparing voice', 'Transcribing', 'Agent working', 'Using tools', 'Retrying'].includes(state)) result.viseme_OO = 0.12;
    if (state === 'Awaiting answer') { result.Mouth_Smile = 0; result.viseme_OO = 0.32; }
    if (state === 'Error' || state === 'Connection unavailable') { result.Mouth_Smile = 0; result.viseme_MBP = 1; }
    return result;
  }
  const t = Number.isFinite(time) ? time : 0;
  // Negative levels mean browser speech has no analyser. Zero really is silence.
  const raw = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0));
  // Lift quiet speech visibly, but retain an exactly closed mouth for silence.
  const strength = level < 0 ? 0.65 + 0.30 * Math.abs(Math.sin(t * 6.2)) : Math.min(1, 1.65 * raw ** 0.45);
  // Distinct, smoothly changing shapes instead of averaging every vowel flat.
  const aa = 0.04 + (0.5 + 0.5 * Math.sin(t * 7)) ** 4, ee = 0.04 + (0.5 + 0.5 * Math.sin(t * 9 + 2.1)) ** 4, oo = 0.04 + (0.5 + 0.5 * Math.sin(t * 5 + 4.2)) ** 4;
  const total = aa + ee + oo;
  result.viseme_AA = strength * aa / total; result.viseme_EE = strength * ee / total; result.viseme_OO = strength * oo / total;
  result.viseme_MBP = 1 - strength;
  return result;
}

export function createAresView(host, callbacks) {
  let disposed=false, ready=false, visible=true, paused=false, speaking=false, style='expressive', state='Idle';
  let frame=0, last=0, elapsed=0, mixer, model, active, current='', desiredLoop='', nextPlayfulAt=24, nextCycleAt=Infinity;
  let previousProp='', propTransitionAt=0, faceDirty=true, lastFace=-Infinity, faceDisplay;
  const viewDocument=host.ownerDocument || document, viewWindow=viewDocument.defaultView || window;
  const requestFrame=callback=>viewWindow.requestAnimationFrame(callback), cancelFrame=handle=>viewWindow.cancelAnimationFrame(handle);
  const stateNames={idle:'Idle',working:'Agent working',reading:'Reading project material',researching:'Researching information',building:'Making changes',planning:'Organizing a plan','using-tools':'Using tools','tool-finished':'Tool finished','awaiting-approval':'Awaiting approval','awaiting-answer':'Awaiting answer','turn-ended':'Turn ended',error:'Error',retrying:'Retrying',reconnecting:'Connection unavailable',listening:'Listening',speaking:'Speaking','preparing-voice':'Preparing voice',transcribing:'Transcribing',ready:'Ready','mic-muted':'Mic muted',thinking:'Thinking'};
  const normalizeState=value=>Object.hasOwn(stateNames,value)?stateNames[value]:Object.values(stateNames).includes(value)?value:'Idle';
  const faceModes={'Reading project material':'reading','Researching information':'researching','Making changes':'building','Organizing a plan':'planning','Agent working':'working','Using tools':'working','Tool finished':'review','Awaiting approval':'approval','Awaiting answer':'question','Turn ended':'finished','Error':'error','Retrying':'search','Connection unavailable':'search','Listening':'listen','Speaking':'speak','Thinking':'thinking','Preparing voice':'listen','Transcribing':'listen','Mic muted':'muted'};
  const propKeys={Reading:'BOOK',ReadingEnter:'BOOK',Researching:'BOOK',Building:'KEYBOARD',Working:'KEYBOARD',Planning:'BOARD',UsingTools:'KEYBOARD',ToolReview:'REVIEW'};
  // Deliberate performances finish, hold their authored resting key for a
  // short beat, then repeat. Live voice and idle breathing stay continuous.
  const performanceRest=0.95;
  const restingClips=new Set(['Reading','Researching','Building','Working','UsingTools','Planning','ToolReview','ApprovalWaiting','QuestionWaiting','TurnEnd','Concern','Searching']);
  const props=new Map(), partProps=new Map(), envelopes=new Map(), mouths=[], actions=new Map();
  const control=new AbortController(), scene=new THREE.Scene();
  const renderer=new THREE.WebGLRenderer({canvas:viewDocument.createElement('canvas'),alpha:true,antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(viewWindow.devicePixelRatio || 1,1.25));renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;
  renderer.domElement.setAttribute('aria-hidden','true');host.replaceChildren(renderer.domElement);
  const camera=new THREE.PerspectiveCamera(38,1,.01,100);
  let yaw = 0, pitch = 0, distance = 4;
  let targetDistance=4, fittedSize;
  const actionFor=key=>actions.get('Seneschal_'+key)||actions.get('EARIS_'+key);
  const choose=(...keys)=>keys.find(key=>actionFor(key))||'Idle';
  function sequenceFor(value=state) {
    const name=normalizeState(value);
    const loop=({
      'Speaking':'Speaking','Listening':'Listening','Reading project material':'Reading','Researching information':choose('Researching','Reading'),
      'Making changes':choose('Building','Working'),'Organizing a plan':'Planning','Agent working':'Working','Using tools':'UsingTools',
      'Tool finished':'ToolReview','Awaiting approval':'ApprovalWaiting','Awaiting answer':'QuestionWaiting','Turn ended':'TurnEnd',
      'Error':'Concern','Retrying':'Searching','Connection unavailable':'Searching','Thinking':choose('Planning','Thinking'),
      'Preparing voice':'Thinking','Transcribing':'Thinking'
    })[name]||'Idle';
    const intro=({'Reading project material':'ReadingEnter','Researching information':'ReadingEnter','Awaiting approval':'ApprovalEnter','Turn ended':'TurnEndEnter','Awaiting answer':'QuestionEnter','Error':'ConcernEnter'})[name];
    return {loop, intro:intro&&actionFor(intro)?intro:null};
  }
  function positionCamera() {
    const horizontal=distance*Math.cos(pitch);
    camera.position.set(horizontal*Math.sin(yaw),distance*Math.sin(pitch),horizontal*Math.cos(yaw));
    camera.lookAt(0,0,0);
    host.dataset.cameraYaw=yaw.toFixed(3);host.dataset.cameraPitch=pitch.toFixed(3);
  }
  function framedDistance(sequence=sequenceFor()) {
    if(!fittedSize)return 4;
    const points=[...(envelopes.get(sequence.loop)||[]),...(sequence.intro?envelopes.get(sequence.intro)||[]:[])];
    return fittedCameraDistance(fittedSize,camera.aspect,yaw,pitch,camera.fov,points);
  }
  function aimCamera(immediate=true) {
    targetDistance=framedDistance();
    // Never cut off a newly opened prop. A closer frame eases in after the
    // old pose exits, while a wider frame is available before a raised hand.
    if(immediate||!Number.isFinite(distance)||targetDistance>distance)distance=targetDistance;
    positionCamera();
  }
  scene.add(new THREE.HemisphereLight(0xf1f4ff,0x637577,1.95));
  for (const [color,intensity,x,y,z] of [[0xfff6ea,2.7,3,5,4],[0xb6e8e3,.95,-3,2,3],[0xffe5cb,2,-2,3,-3]]) {
    const light=new THREE.DirectionalLight(color,intensity);light.position.set(x,y,z);scene.add(light);
  }

  // The emissive graphics are carried by the curved monitor's actual surface.
  // They never use chat text, tool arguments, or invented progress percentages.
  function createScreenGraphics() {
    const named=name=>model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
    const head=named('WEB | CTRL | Head gimbal'),glass=named('WEB | 03 | Convex smoked face glass');
    if(!head||!glass?.isMesh)return [];
    model.updateMatrixWorld(true);
    function surface(left,right,bottom,top,width,height) {
      const canvas=viewDocument.createElement('canvas');canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d');if(!ctx)return null;
      const ray=new THREE.Raycaster(), positions=[],uvs=[],indices=[],grid=8;
      const start=new THREE.Vector3(),end=new THREE.Vector3(),direction=new THREE.Vector3();
      // Rounded display corners cannot host a rectangular floating plane.
      // Fit each small glyph patch inward until all tessellated samples lie
      // on the actual curved face, so it remains flush even when orbiting.
      let fitted=false;
      for(const inset of [1,.9,.8,.7,.6]){
        positions.length=uvs.length=indices.length=0;let missed=false;
        const cx=(left+right)/2,cy=(bottom+top)/2;
        for(let j=0;j<=grid&&!missed;j++)for(let i=0;i<=grid;i++){
          const x=cx+(THREE.MathUtils.lerp(left,right,i/grid)-cx)*inset,y=cy+(THREE.MathUtils.lerp(bottom,top,j/grid)-cy)*inset;
          start.set(x,y,3);end.set(x,y,-1);head.localToWorld(start);head.localToWorld(end);direction.copy(end).sub(start).normalize();
          ray.set(start,direction);const hit=ray.intersectObject(glass,false)[0];if(!hit){missed=true;break;}
          const p=head.worldToLocal(hit.point.clone());p.z+=.017;
          positions.push(p.x,p.y,p.z);uvs.push(i/grid,j/grid);
          if(i<grid&&j<grid){const a=j*(grid+1)+i,b=a+1,c=a+grid+1,d=c+1;indices.push(a,b,d,a,d,c);}
        }
        if(!missed){fitted=true;break;}
      }
      if(!fitted)return null;
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.computeVertexNormals();
      const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
      const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false,side:THREE.DoubleSide});
      const mesh=new THREE.Mesh(geometry,material);mesh.name='ARES_SCREEN_GRAPHICS';mesh.renderOrder=12;mesh.visible=false;head.add(mesh);
      return {ctx,texture,mesh,width,height};
    }
    // A compact upper corner emblem, plus two status strips below the eyes.
    return [
      surface(.76,1.13,1.35,1.69,128,128),
      surface(-1.03,-.47,.40,.70,192,128),
      surface(.47,1.03,.40,.70,192,128)
    ];
  }
  function screenGraphics(force=false) {
    if(!faceDisplay?.length)return;
    const time=(paused||style==='minimal')?.35:elapsed;
    if(!force&&!faceDirty&&elapsed-lastFace<.07)return;
    faceDirty=false;lastFace=elapsed;
    const mode=faceModes[state]||'',accent=mode==='approval'?'#ffc46c':mode==='error'?'#ff8b79':'#83f8eb';
    if(!mode&&!speaking){for(const surface of faceDisplay)if(surface)surface.mesh.visible=false;return;}
    const energy=style==='professional'?.75:1;
    const positive=['approval','question','error','finished','search','reading','researching','planning','building','muted'].includes(mode);
    const [badge,...strips]=faceDisplay;
    const path=(ctx,points)=>{ctx.beginPath();for(let i=0;i<points.length;i++){const [x,y]=points[i];if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();};
    function dot(ctx,x,y,r){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
    if(badge){
      const {ctx,mesh,texture,width:w,height:h}=badge;mesh.visible=positive;ctx.clearRect(0,0,w,h);
      if(positive){
        ctx.save();ctx.scale(w/100,h/100);ctx.strokeStyle=ctx.fillStyle=accent;ctx.lineWidth=7;ctx.lineCap='round';ctx.lineJoin='round';
        ctx.globalAlpha=energy*(mode==='approval'?.88+.12*Math.cos(time*Math.PI):1);
        ctx.shadowColor=accent;ctx.shadowBlur=6;
        if(mode==='approval'){path(ctx,[[50,18],[50,64]]);dot(ctx,50,82,5);}
        else if(mode==='question'){ctx.beginPath();ctx.moveTo(29,31);ctx.bezierCurveTo(32,8,74,8,74,34);ctx.bezierCurveTo(74,49,50,52,50,66);ctx.stroke();dot(ctx,50,83,4.7);}
        else if(mode==='error'){path(ctx,[[50,10],[88,83],[12,83],[50,10]]);path(ctx,[[50,36],[50,57]]);dot(ctx,50,70,3);}
        else if(mode==='finished'){path(ctx,[[18,51],[40,73],[83,27]]);}
        else if(mode==='search'){ctx.beginPath();ctx.arc(50,50,33,time*2,time*2+Math.PI*1.45);ctx.stroke();dot(ctx,50,50,5);}
        else if(mode==='reading'){path(ctx,[[14,23],[49,34],[49,82],[14,70],[14,23]]);path(ctx,[[49,34],[85,23],[85,70],[49,82]]);}
        else if(mode==='researching'){ctx.beginPath();ctx.arc(40,40,22,0,Math.PI*2);ctx.stroke();path(ctx,[[55,55],[79,79]]);}
        else if(mode==='planning'){path(ctx,[[17,30],[50,30],[50,73],[82,73]]);for(const [x,y] of [[17,30],[50,30],[82,73]])dot(ctx,x,y,7);}
        else if(mode==='building'){path(ctx,[[35,22],[13,50],[35,78]]);path(ctx,[[65,22],[87,50],[65,78]]);path(ctx,[[57,15],[43,85]]);}
        else if(mode==='muted'){path(ctx,[[19,19],[81,81]]);ctx.beginPath();ctx.roundRect(35,21,30,58,14);ctx.stroke();}
        ctx.restore();
      }
      texture.needsUpdate=true;
    }
    const showStrips=['reading','researching','planning','building','working','review','listen','speak','thinking','search'].includes(mode)||speaking;
    for(let n=0;n<strips.length;n++){
      const strip=strips[n];if(!strip)continue;const{ctx,mesh,texture,width:w,height:h}=strip;mesh.visible=showStrips;
      ctx.clearRect(0,0,w,h);
      if(showStrips){
        ctx.save();ctx.scale(w/100,h/60);ctx.strokeStyle=ctx.fillStyle=accent;ctx.lineCap='round';ctx.lineJoin='round';ctx.shadowColor=accent;ctx.shadowBlur=3;
        ctx.globalAlpha=.72*energy;ctx.lineWidth=3.6;
        if(speaking||mode==='speak'||mode==='listen'){
          let level=callbacks.level();if(level<0)level=.4+.2*Math.sin(time*7);level=Math.max(0,Math.min(1,Number(level)||0));
          for(let i=0;i<6;i++){const height=7+(mode==='listen'?14:31)*level*(.38+.62*Math.abs(Math.sin(time*6+i*.91+n)));const x=9+i*16;path(ctx,[[x,30-height/2],[x,30+height/2]]);}
        }else if(mode==='reading'||mode==='researching'){
          for(let i=0;i<3;i++){ctx.globalAlpha=(i===Math.floor((time*.9+n)%3)?.98:.43)*energy;path(ctx,[[9,14+i*15],[i===1?73:91,14+i*15]]);}
        }else if(mode==='planning'){
          path(ctx,[[9,17],[34,17],[34,42],[86,42]]);for(const [x,y] of [[9,17],[34,17],[34,42],[86,42]])dot(ctx,x,y,3.8);
        }else if(mode==='review'){
          path(ctx,[[11,26],[28,42],[53,15]]);path(ctx,[[65,22],[93,22]]);path(ctx,[[65,41],[82,41]]);
        }else{
          for(let i=0;i<5;i++){const x=8+i*20,active=(i+Math.floor(time*5)+n)%5,bar=10+24*(.3+.7*Math.abs(Math.sin(i*1.6+time*2)));ctx.globalAlpha=(active===0?.97:.5)*energy;ctx.fillRect(x,47-bar,10,bar);}
        }
        ctx.restore();
      }
      texture.needsUpdate=true;
    }
  }

  const mouthNames=['Mouth_Smile','viseme_AA','viseme_EE','viseme_OO','viseme_FV','viseme_MBP','viseme_L','viseme_TH'];
  function motionStopped(){return paused||style==='minimal';}
  function showProps(key,previous=''){
    const selected=propKeys[key]||'',old=propKeys[previous]||'';
    for(const [name,node] of props)node.visible=name===selected||name===old;
  }
  function samplePose(key,seconds) {
    const action=actionFor(key)||actionFor('Idle');if(!action||!mixer)return null;
    mixer.stopAllAction();action.reset().setEffectiveWeight(1).setEffectiveTimeScale(1).setLoop(THREE.LoopOnce,1).play();
    action.clampWhenFinished=true;action.time=Math.max(0,Math.min(action.getClip().duration-.0001,seconds));
    mixer.update(0);showProps(key);model.updateMatrixWorld(true);
    return action;
  }
  // Internal deterministic sampling is also used to build the compact native
  // sprite atlas from exactly the same poses. Nothing is exposed to chat code.
  function capturePerformance(value,seconds,phase='loop') {
    state=normalizeState(value);
    const seq=sequenceFor(state),introDuration=seq.intro?actionFor(seq.intro).getClip().duration:0;
    const loopDuration=actionFor(seq.loop).getClip().duration,key=phase==='entry'&&seq.intro?seq.intro:seq.loop;
    active=samplePose(key,seconds);current=key;desiredLoop=seq.loop;previousProp='';elapsed=seconds;nextCycleAt=Infinity;
    host.dataset.animationClip=active.getClip().name;aimCamera(true);faceDirty=true;renderOnce();
    return {introDuration,loopDuration,key};
  }
  function stillPose() {
    if(!active||!mixer)return;
    const seq=sequenceFor(),clip=actionFor(seq.loop);
    // A meaningful sustained frame, not the first frame of an entrance.
    active=samplePose(seq.loop,clip.getClip().duration*.25);
    current=seq.loop;desiredLoop=seq.loop;previousProp='';nextCycleAt=Infinity;host.dataset.animationClip=active.getClip().name;
    // Leave the sustained action playable when motion resumes.
    active.setLoop(restingClips.has(seq.loop)?THREE.LoopOnce:THREE.LoopRepeat,restingClips.has(seq.loop)?1:Infinity);active.clampWhenFinished=restingClips.has(seq.loop);
    faceDirty=true;aimCamera(true);
  }
  function play(key,once=false){
    const next=actionFor(key)||actionFor('Idle');if(!next)return;
    nextCycleAt=Infinity;
    previousProp=current;propTransitionAt=elapsed+.26;
    const same=active===next,onePass=once||restingClips.has(key);
    if(active&&!same)active.fadeOut(.22);
    next.reset().setEffectiveWeight(1).setEffectiveTimeScale(style==='professional'?.85:1)
      .setLoop(onePass?THREE.LoopOnce:THREE.LoopRepeat,onePass?1:Infinity);
    next.clampWhenFinished=onePass;
    // The end and beginning of a sustained loop match. Do not fade the same
    // action through its unanimated rest transform at every repetition.
    if(!same)next.fadeIn(.22);
    next.play();active=next;current=key;
    host.dataset.animationClip=next.getClip().name;showProps(key,previousProp);
    nextPlayfulAt=elapsed+24;faceDirty=true;aimCamera(false);
    if(motionStopped())stillPose();
  }
  function pose(force=false){
    if(!ready)return;
    const seq=sequenceFor(),alreadyHolding=Boolean(propKeys[current]&&propKeys[current]===propKeys[seq.loop]);
    const intro=!motionStopped()&&style==='expressive'&&!alreadyHolding?seq.intro:null;
    if(!force&&desiredLoop===seq.loop&&(current===seq.loop||current===intro||(seq.loop==='Idle'&&['Greeting','Playful'].includes(current)&&active?.isRunning())))return;
    desiredLoop=seq.loop;
    play(intro||seq.loop,Boolean(intro));
  }
  function mouth(delta) {
    const talking=speaking||state==='Speaking',measured=talking&&!motionStopped()?callbacks.level():0;
    const targets=companionMouthTargets(talking?'Speaking':state,measured,elapsed),blend=1-Math.exp(-Math.max(0,delta)*15);
    for(const mesh of mouths)for(const name of mouthNames){
      const index=mesh.morphTargetDictionary[name];if(index===undefined)continue;
      mesh.morphTargetInfluences[index]=THREE.MathUtils.lerp(mesh.morphTargetInfluences[index]||0,targets[name],blend);
    }
  }
  function renderOnce(){if(!disposed&&ready&&visible){mouth(1);screenGraphics(true);renderer.render(scene,camera);}}
  function tick(now){
    frame=0;if(disposed||!ready||!visible||motionStopped())return;
    if(now-last>=1000/30){
      const delta=Math.min((now-last)/1000||.033,.05);last=now;elapsed+=delta;
      if(elapsed>=nextCycleAt&&current===desiredLoop){
        const seq=sequenceFor();
        // Repeat the attention hop only while approval is genuinely pending.
        // Never re-celebrate completion or re-open a book on every page turn.
        const replay=state==='Awaiting approval'&&style==='expressive'&&seq.intro;
        play(replay||seq.loop,Boolean(replay));
      }
      if(state==='Idle'&&style==='expressive'&&current==='Idle'&&elapsed>=nextPlayfulAt&&actionFor('Playful'))play('Playful',true);
      mixer.update(delta);
      if(previousProp&&elapsed>=propTransitionAt){previousProp='';showProps(current);}
      if(Math.abs(distance-targetDistance)>.001){distance=THREE.MathUtils.lerp(distance,targetDistance,1-Math.exp(-delta*5));positionCamera();}
      mouth(delta);screenGraphics();renderer.render(scene,camera);
    }
    frame=requestFrame(tick);
  }
  function syncLoop(){
    cancelFrame(frame);frame=0;last=viewWindow.performance.now();
    if(!disposed&&ready&&visible&&!motionStopped())frame=requestFrame(tick);else renderOnce();
  }
  function resize(){
    if(disposed)return;const width=Math.max(1,host.clientWidth),height=Math.max(1,host.clientHeight);
    renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();aimCamera(true);renderOnce();
  }
  function disposeScene(){
    const materials=new Set(),textures=new Set(),geometries=new Set();
    scene.traverse(object=>{if(object.geometry)geometries.add(object.geometry);for(const material of Array.isArray(object.material)?object.material:object.material?[object.material]:[])materials.add(material);});
    for(const geometry of geometries)geometry.dispose();
    for(const material of materials){for(const value of Object.values(material))if(value?.isTexture)textures.add(value);material.dispose();}
    for(const texture of textures)texture.dispose();
  }
  function worldMeshBounds(mesh,target){
    if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
    return target.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
  }
  function rigBounds(parts){
    const bounds=new THREE.Box3().makeEmpty(),scratch=new THREE.Box3();
    for(const mesh of parts)if(!partProps.get(mesh))bounds.union(worldMeshBounds(mesh,scratch));
    return bounds;
  }
  function cacheEnvelope(key,parts){
    const action=actionFor(key);if(!action||envelopes.has(key))return;
    const activeProp=propKeys[key]||'',scratch=new THREE.Box3(),boxes=new Map();
    for(const fraction of [0,.12,.25,.38,.50,.65,.80,.94,.999]){
      samplePose(key,action.getClip().duration*fraction);
      for(const mesh of parts){
        const prop=partProps.get(mesh);if(prop&&prop!==activeProp)continue;
        if(prop&&Math.max(mesh.matrixWorld.elements[0]**2+mesh.matrixWorld.elements[1]**2+mesh.matrixWorld.elements[2]**2,mesh.matrixWorld.elements[4]**2+mesh.matrixWorld.elements[5]**2+mesh.matrixWorld.elements[6]**2)<1e-8)continue;
        const bounds=worldMeshBounds(mesh,scratch);if(!boxes.has(mesh))boxes.set(mesh,new THREE.Box3().makeEmpty());boxes.get(mesh).union(bounds);
      }
    }
    const points=[];
    for(const box of boxes.values())if(!box.isEmpty())for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])points.push({x,y,z});
    envelopes.set(key,points);
  }
  (async()=>{
    const response=await fetch('/workspace/assets/ares/ares-atelier.glb?v=atelier-performance-v1',{credentials:'same-origin',cache: 'no-store',signal:control.signal});
    if(!response.ok)throw Error('Mascot asset unavailable');
    const bytes=await response.arrayBuffer();if(disposed)return;
    if(bytes.byteLength>12*1024*1024)throw Error('Unexpected mascot size');
    const header=new DataView(bytes),length=header.getUint32(12,true);
    if(header.getUint32(0,true)!==0x46546c67||length>bytes.byteLength-20)throw Error('Invalid mascot asset');
    const description=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,length)));
    if((description.buffers||[]).some(item=>item.uri)||(description.images||[]).some(item=>item.uri)||(description.extensionsUsed||[]).includes('KHR_draco_mesh_compression'))throw Error('Mascot requires unsupported external resources');
    let textureFailed=false;const manager=new THREE.LoadingManager();manager.onError=()=>{textureFailed=true;};
    const loader=new GLTFLoader(manager).register(parser=>{
      // Embedded images are decoded under the existing img-src CSP. No
      // external texture service, blob network fetch or shader permission.
      parser.textureLoader = new THREE.TextureLoader(parser.options.manager);
      return {name:'SeneschalEmbeddedImageElements'};
    });
    const gltf=await loader.parseAsync(bytes,'');
    const texturedMaterials=new Set();gltf.scene.traverse(object=>{for(const material of Array.isArray(object.material)?object.material:object.material?[object.material]:[])texturedMaterials.add(material);});
    if(textureFailed||((description.images||[]).length&&![...texturedMaterials].some(material=>material.map?.image?.width>0)))throw Error('Embedded mascot artwork could not be decoded');
    model=gltf.scene;scene.add(model);if(disposed){disposeScene();return;}
    model.traverse(object=>{for(const name of ['BOOK','KEYBOARD','BOARD','REVIEW'])if(object.name==='ARES_PROP_'+name)props.set(name,object);});
    if(props.size!==4)throw Error('Atelier performance props unavailable');
    const parts=[];
    model.traverse(object=>{
      if(!object.isMesh)return;parts.push(object);if(object.morphTargetDictionary)mouths.push(object);
      let parent=object;while(parent){const prop=[...props].find(([,node])=>node===parent)?.[0];if(prop){partProps.set(object,prop);break;}parent=parent.parent;}
    });
    model.updateMatrixWorld(true);let bounds=rigBounds(parts),size=bounds.getSize(new THREE.Vector3());
    model.scale.multiplyScalar(size.y?2.2/size.y:1);model.updateMatrixWorld(true);
    bounds=rigBounds(parts);const center=bounds.getCenter(new THREE.Vector3());model.position.sub(center);model.updateMatrixWorld(true);
    fittedSize=rigBounds(parts).getSize(new THREE.Vector3());faceDisplay=createScreenGraphics();
    mixer=new THREE.AnimationMixer(model);
    for(const source of gltf.animations)if(source.name!=='EARIS_Blink'){
      const clip=source.clone();
      // Audio owns the mouth; authored body/prop tracks cannot fight visemes.
      clip.tracks = clip.tracks.filter(track => !track.name.endsWith('.morphTargetInfluences'));
      actions.set(clip.name,mixer.clipAction(clip));
    }
    if(!['Idle','Listening','Thinking','Speaking','Reading','Working','Planning','UsingTools','ToolReview','ApprovalWaiting','QuestionWaiting','TurnEnd','Concern','Searching'].every(actionFor))throw Error('Atelier animation states unavailable');
    for(const name of Object.values(stateNames)){const seq=sequenceFor(name);cacheEnvelope(seq.loop,parts);if(seq.intro)cacheEnvelope(seq.intro,parts);}
    for(const key of ['Greeting','Playful'])cacheEnvelope(key,parts);
    mixer.stopAllAction();mixer.setTime(0);showProps('Idle');
    mixer.addEventListener('finished',event=>{
      if(event.action!==active)return;
      if(['Greeting','Playful'].includes(current)||current!==desiredLoop){current='';play(desiredLoop||sequenceFor().loop);}
      else if(restingClips.has(current))nextCycleAt=elapsed+performanceRest;
    });
    ready=true;current='';pose(true);
    if(state==='Idle'&&current==='Idle'&&actionFor('Greeting')&&!motionStopped()&&style==='expressive')play('Greeting',true);
    resize();syncLoop();callbacks.ready();
  })().catch(error=>{if(!disposed&&error.name!=='AbortError')callbacks.error();});
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();if(!disposed){cancelFrame(frame);callbacks.error();}});
  return {
    setState(value){const next=normalizeState(value);if(state===next)return;state=next;faceDirty=true;pose();renderOnce();},
    setSpeaking(value){const next=Boolean(value);if(speaking===next)return;speaking=next;faceDirty=true;renderOnce();},
    setMotionStyle(value){const next=['expressive','professional','minimal'].includes(value)?value:'expressive';if(style===next)return;style=next;faceDirty=true;if(ready){if(motionStopped())stillPose();else if(active){if(current!==desiredLoop)pose(true);else active.setEffectiveTimeScale(style==='professional'?.85:1);}}syncLoop();},
    setCamera(nextYaw,nextPitch){
      if(disposed)return;yaw=Number.isFinite(nextYaw)?nextYaw:0;pitch=Number.isFinite(nextPitch)?THREE.MathUtils.clamp(nextPitch,-1.15,1.15):0;aimCamera(true);renderOnce();
    },
    setPaused(value){if(paused===value)return;paused=value;if(motionStopped()&&ready)stillPose();syncLoop();},
    setVisible(value){if(visible===value)return;visible=value;syncLoop();},resize,
    dispose(){if(disposed)return;disposed=true;control.abort();cancelFrame(frame);mixer?.stopAllAction();if(model)mixer?.uncacheRoot(model);disposeScene();renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();}
  };
}
