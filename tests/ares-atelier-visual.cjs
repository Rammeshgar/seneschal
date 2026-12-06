'use strict';
// Isolated direct GLB proof — no Seneschal service, credentials, microphone,
// conversation or networking. The real Blender export is loaded by the same
// Three/glTF renderer used by the app. Each saved image is a posed 3D frame.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.argv[2]);
const root=path.join(__dirname,'..');
const output=path.join(root,'.test-temp','ares-atelier-render');
fs.mkdirSync(output,{recursive:true});
const source=`
import * as THREE from '/assets/three.module.js';
import {GLTFLoader} from '/assets/GLTFLoader.js';
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
renderer.setSize(620,620);renderer.setClearColor(0x101923);
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
document.body.appendChild(renderer.domElement);
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(38,1,.01,100);
camera.position.set(0,.15,4.35);camera.lookAt(0,0,0);
scene.add(new THREE.AmbientLight(0xc8d4e4,1.1));
for(const [color,intensity,x,y,z] of [[0xfff6ea,2.7,3,5,4],[0xb6e8e3,.95,-3,2,3],[0xffe5cb,2,-2,3,-3]]){
 const l=new THREE.DirectionalLight(color,intensity);l.position.set(x,y,z);scene.add(l);
}
const gltf=await new GLTFLoader().loadAsync('/assets/ares-atelier.glb'),model=gltf.scene;scene.add(model);
const box=new THREE.Box3().setFromObject(model);model.scale.multiplyScalar(2.2/box.getSize(new THREE.Vector3()).y);
model.updateMatrixWorld(true);model.position.sub(new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3()));
const mixer=new THREE.AnimationMixer(model),actions=new Map(gltf.animations.map(c=>[c.name,mixer.clipAction(c)]));
const find=(name)=>model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
const joint=name=>find('WEB | CTRL | '+name);
const propMap={Reading:'BOOK',ReadingEnter:'BOOK',Researching:'BOOK',Working:'KEYBOARD',Building:'KEYBOARD',UsingTools:'KEYBOARD',Planning:'BOARD',ToolReview:'REVIEW'};
window.setView=(azimuth=0,elevation=.035)=>{const r=4.35;camera.position.set(Math.sin(azimuth)*Math.cos(elevation)*r,Math.sin(elevation)*r,Math.cos(azimuth)*Math.cos(elevation)*r);camera.lookAt(0,0,0);};
function physicalMetrics(clip){
 const name=propMap[clip];if(!name)return null;
 const prop=find('ARES_PROP_'+name),head=joint('Head gimbal'),center=prop.getWorldPosition(new THREE.Vector3());
 const eye=head.localToWorld(new THREE.Vector3(0,1.08,.93)),gaze=new THREE.Vector3(0,0,1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
 const direction=center.clone().sub(eye).normalize(),upright=['BOARD','REVIEW'].includes(name);
 const normal=new THREE.Vector3(0,upright?0:1,upright?1:0).applyQuaternion(prop.getWorldQuaternion(new THREE.Quaternion()));
 const pivotDirection=center.clone().sub(head.getWorldPosition(new THREE.Vector3())).normalize();
 const metrics={gaze:direction.dot(gaze),pivotGaze:pivotDirection.dot(gaze),lookDown:-gaze.y,operator:normal.dot(direction.clone().negate()),viewer:normal.dot(camera.position.clone().sub(center).normalize())};
 if(!upright)return metrics;
 const halfWidth=name==='BOARD'?.58:.385,halfHeight=name==='BOARD'?.465:.54;
 let penetrations=0,deepest=0,total=0,nearestFront=Infinity,nearestTarget=Infinity,supportGap=Infinity,highestHand=-Infinity;
 const activeSide='R';
 const headBottom=new THREE.Box3().setFromObject(head).min.y;
 const selected=name==='BOARD'?find('Atelier.Board.selected node'):null;
 const target=selected?prop.worldToLocal(selected.getWorldPosition(new THREE.Vector3())).setZ(.213):null;
 // Transform real rigid hand vertices into the panel's coordinate system at
 // each sampled pose, not just an end-effector point. Include finger seals,
 // palms, and wrist bearings and test the solid chassis thickness.
 for(const side of ['L','R'])joint('Wrist.'+side).traverse(object=>{
   if(!object.isMesh)return;
   const geometry=object.geometry.attributes.position, toPanel=new THREE.Matrix4().copy(prop.matrixWorld).invert().multiply(object.matrixWorld);
   const v=new THREE.Vector3();
   for(let i=0;i<geometry.count;i++){
     v.fromBufferAttribute(geometry,i).applyMatrix4(toPanel);total++;
     if(Math.abs(v.x)<halfWidth-.012&&Math.abs(v.y)<halfHeight-.012&&v.z>-.06&&v.z<.100){
       penetrations++;deepest=Math.max(deepest,.100-v.z);
     }
     if(side===activeSide&&Math.abs(v.x)<halfWidth&&Math.abs(v.y)<halfHeight&&v.z>=.1)nearestFront=Math.min(nearestFront,v.z);
     if(side===activeSide&&target)nearestTarget=Math.min(nearestTarget,v.distanceTo(target));
     if(side==='L'&&Math.abs(v.y)<halfHeight+.03&&v.z>-.10&&v.z<.24) supportGap=Math.min(supportGap,Math.abs(v.x+halfWidth));
     const world=v.clone().applyMatrix4(prop.matrixWorld); highestHand=Math.max(highestHand,world.y);
   }
 });
 return {...metrics,penetrations,deepest,total,nearestFront:Number.isFinite(nearestFront)?nearestFront:null,nearestTarget:Number.isFinite(nearestTarget)?nearestTarget:null,supportGap:Number.isFinite(supportGap)?supportGap:null,handFaceClearance:headBottom-highestHand};
}
window.showPose=(clip,time,draw=true)=>{
 mixer.stopAllAction();
 for(const name of ['BOOK','KEYBOARD','BOARD','REVIEW'])find('ARES_PROP_'+name).visible=propMap[clip]===name;
 const action=actions.get('Seneschal_'+clip);action.reset().setLoop(THREE.LoopOnce,1).play();action.clampWhenFinished=true;
 action.time=time;mixer.update(0);model.updateMatrixWorld(true);
 if(draw)renderer.render(scene,camera);
 const position=o=>o.getWorldPosition(new THREE.Vector3()).toArray();
 const props=Object.fromEntries(['BOOK','KEYBOARD','BOARD','REVIEW'].map(name=>{const p=find('ARES_PROP_'+name);return [name,{visible:p.visible,scale:p.scale.toArray()}]}));
 const page=find('Atelier.Book.turning page hinge');
 const tip=(side)=>joint('Wrist.'+side).localToWorld(new THREE.Vector3(...(side==='L'?[-.22,-.295,.175]:[.05,-.405,.055]))).toArray();
 return {clip,time,props,head:joint('Head gimbal').quaternion.toArray(),root:position(joint('Hover and root')),left:position(joint('Wrist.L')),right:position(joint('Wrist.R')),leftShoulder:position(joint('Shoulder.L')),rightShoulder:position(joint('Shoulder.R')),tips:[tip('L'),tip('R')],page:page?.quaternion.toArray(),glow:find('Atelier.Keyboard.left active key glow')?.position.toArray(),physical:physicalMetrics(clip)};
};
window.sampleWork=(clip)=>{const duration=actions.get('Seneschal_'+clip).getClip().duration;const samples=[];for(let t=0;t<duration;t+=1/18)samples.push(showPose(clip,t,false).physical);return samples;};
window.ready=true;
`;
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',headless:true,args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:620,height:620}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());if(url.hostname!=='atelier.invalid')return route.abort();
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}</style><script type="module" src="/test.js"></script>'});
   if(url.pathname==='/test.js')return route.fulfill({contentType:'text/javascript',body:source});
   const file=url.pathname.replace(/^\/assets\//,'');
   if(!['three.module.js','GLTFLoader.js','BufferGeometryUtils.js','ares-atelier.glb'].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith('.glb')?'model/gltf-binary':'text/javascript',body:fs.readFileSync(path.join(root,'app','assets','ares',file))});
  });
  await page.goto('https://atelier.invalid/');
  await page.waitForFunction(()=>window.ready,{timeout:35000});
  const results={};
  for(const [clip,time,label]of[
   ['Idle',.4,'idle'],['ReadingEnter',.24,'reading-open'],['Reading',1.8,'reading-rest'],['Reading',3.42,'reading-turn'],['Reading',4.08,'reading-complete'],
   ['Building',.3,'building-tap'],['Building',1.9,'building-pause'],['UsingTools',.5,'tool-console'],['Planning',1.4,'planning-touch'],
   ['Planning',2.45,'planning-move'],['ToolReview',2.3,'review-check'],['ApprovalEnter',.14,'approval-crouch'],['ApprovalEnter',.56,'approval-hop'],
   ['ApprovalWaiting',1.2,'approval-wait'],['QuestionWaiting',.5,'question'],['TurnEndEnter',.42,'finished'],['Concern',1.5,'concern'],['Searching',1.2,'searching']
  ]) {
   results[label]=await page.evaluate(([c,t])=>showPose(c,t),[clip,time]);
   await page.screenshot({path:path.join(output,label+'.png')});
  }
  for(const [clip,time,label]of[['Reading',3.42,'reading'],['Building',.3,'building'],['Planning',2.45,'planning'],['ToolReview',2.3,'review']]){
    await page.evaluate(()=>setView(-.40,.23));await page.evaluate(([c,t])=>showPose(c,t),[clip,time]);await page.screenshot({path:path.join(output,label+'-oblique-left.png')});
    await page.evaluate(()=>setView(.40,.23));await page.evaluate(([c,t])=>showPose(c,t),[clip,time]);await page.screenshot({path:path.join(output,label+'-oblique-right.png')});
  }
  await page.evaluate(()=>setView(0));
  results.trajectories={};
  for(const clip of ['Reading','Building','UsingTools','Planning','ToolReview']){
    const all=await page.evaluate(c=>sampleWork(c),clip);
    results.trajectories[clip]={frames:all.length,minGaze:Math.min(...all.map(x=>x.gaze)),minPivotGaze:Math.min(...all.map(x=>x.pivotGaze)),minLookDown:Math.min(...all.map(x=>x.lookDown)),minOperator:Math.min(...all.map(x=>x.operator)),minViewer:Math.min(...all.map(x=>x.viewer)),maxPenetrations:Math.max(...all.map(x=>x.penetrations||0)),maxDepth:Math.max(...all.map(x=>x.deepest||0)),closestFront:Math.min(...all.map(x=>x.nearestFront??Infinity)),closestTarget:Math.min(...all.map(x=>x.nearestTarget??Infinity)),supportGap:Math.min(...all.map(x=>x.supportGap??Infinity)),minHandFaceClearance:Math.min(...all.map(x=>x.handFaceClearance??Infinity))};
  }
  console.log('ARES physical trajectory',JSON.stringify(results.trajectories));
  for(const [clip,trajectory]of Object.entries(results.trajectories)){
    assert.ok(trajectory.frames>90,clip+' full interpolated loop was sampled');
    assert.ok(trajectory.minPivotGaze>.60&&trajectory.minLookDown>.25,clip+' head is aimed down towards the actual work surface');
    assert.ok(trajectory.minOperator>.6,clip+' display faces its operator');
    if(!['Planning','ToolReview'].includes(clip))assert.ok(trajectory.minViewer>.4,clip+' task remains readable from the default view');
    if(['Planning','ToolReview'].includes(clip)){
      assert.equal(trajectory.maxPenetrations,0,clip+' hand mesh never enters the solid panel between keyframes');
      assert.ok(trajectory.closestFront<.30,clip+' hand approaches the actual display rather than floating far away');
      assert.ok(trajectory.supportGap<.10,clip+' supporting palm reaches the outside rim');
      assert.ok(trajectory.minHandFaceClearance>-.02,clip+' hands stay below the face throughout the task');
      if(clip==='Planning')assert.ok(trajectory.closestTarget<.13,clip+' fingertip approaches the active selected node');
    }
  }
  const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  assert.deepEqual(errors,[]);
  for(const [label,prop]of [['reading-rest','BOOK'],['building-tap','KEYBOARD'],['planning-touch','BOARD'],['review-check','REVIEW']]){
    const r=results[label];assert.equal(r.props[prop].visible,true);assert.ok(r.props[prop].scale.every(s=>s>.9),label+' must carry actual active geometry');assert.equal(Object.values(r.props).filter(p=>p.visible).length,1);
  }
  assert.ok(dist(results['reading-rest'].page,results['reading-turn'].page)>.25,'page joint turns visibly');
  assert.ok(dist(results['building-tap'].tips[0],results['building-pause'].tips[0])>.015,'typing moves real joints');
  assert.ok(dist(results['tool-console'].right,results['building-tap'].right)>.15,'console selection and typing have different authored gestures');
  assert.ok(results['approval-hop'].root[1]-results['approval-crouch'].root[1]>.22,'hover base rises during real hop');
  assert.ok(results['approval-wait'].left[1]>results['approval-wait'].leftShoulder[1]+.08,'waiting keeps raised wrist');
  assert.ok(dist(results.question.head,results.idle.head)>.08,'curious tilted-head performance');
  fs.writeFileSync(path.join(output,'metrics.json'),JSON.stringify(results,null,2));
  console.log('ARES ATELIER REAL GLB VISUAL',Object.keys(results).length,'poses',output);
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
