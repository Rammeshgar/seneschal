/* Deterministic daytime sky adaptation for the local Afterlight importer. */
'use strict';
function once(source,before,after,label){if(source.split(before).length!==2)throw Error('Afterlight source changed: '+label);return source.replace(before,after);}
function worlds(source){
 source=once(source,'    function moon(x,y,rr){',`    function sun(x,y,rr){
      glow(x,y,rr+21,'#ffe5ad',.065);
      ctx().globalAlpha=.16;for(let i=0;i<8;i++){const a=i*TAU/8;line(x+Math.cos(a)*(rr+7),y+Math.sin(a)*(rr+7),x+Math.cos(a)*(rr+12),y+Math.sin(a)*(rr+12),'#f5cc80');}ctx().globalAlpha=1;
      for(let yy=-rr;yy<=rr;yy++){const span=Math.floor(Math.sqrt(rr*rr-yy*yy));r(x-span,y+yy,span*2+1,1,mix('#fff1bf','#f3bd65',(yy+rr)/(rr*2)*.65));}
    }
    function moon(x,y,rr){if(C.daylight){sun(x,y,Math.round(rr*.8));for(let i=0;i<32;i++){rand();rand();}return;}`, 'landscape sun');
 source=once(source,'moon(663,128,36);','moon(C.daylight?552:663,128,36);','sun visible through train window');
 source=once(source,'moon(224,92,32);disk(235,83,29,C.sky);','moon(224,92,32);if(!C.daylight)disk(235,83,29,C.sky);','observatory crescent mask');
 source=once(source,'function stars(){for(let i=0;i<170;i++){const x=ir(5,955),y=ir(6,252);r(x,y,1,1,i%4?C.edge:C.hot);points.push({x,y,p:rand()*TAU});}}','function stars(){for(let i=0;i<170;i++){const x=ir(5,955),y=ir(6,252),phase=rand()*TAU;if(!C.daylight){r(x,y,1,1,i%4?C.edge:C.hot);points.push({x,y,p:phase});}}}','daytime starfield');
 source=once(source,"if(id==='observatory')bakeAurora();","if(id==='observatory'&&!C.daylight)bakeAurora();",'daytime aurora');
 return source;
}
function engine(source){
 const begin='    glow(180,120,104,T.moon,.045);',end='    for(let i=0;i<125;i++)';
 const a=source.indexOf(begin),b=source.indexOf(end,a);if(a<0||b<0)throw Error('Afterlight source changed: city sky');
 const night=source.slice(a,b).replace(/    const mx=177,my=111,rr=54;\r?\n/,'');
 const sun=`    const mx=177,my=T.daylight?92:111,rr=T.daylight?34:54;
    if(T.daylight){
      glow(mx,my,79,'#ffe0a2',.065);
      ctx.globalAlpha=.12;for(let i=0;i<8;i++){const a=i*TAU/8;line(mx+Math.cos(a)*42,my+Math.sin(a)*42,mx+Math.cos(a)*48,my+Math.sin(a)*48,'#f2c675');}ctx.globalAlpha=1;
      for(let yy=-rr;yy<=rr;yy++){const span=Math.floor(Math.sqrt(rr*rr-yy*yy));r(mx-span,my+yy,span*2+1,1,mix('#fff1bf','#f3bd65',(yy+rr)/(rr*2)*.65));}
    }else{
`;
 return source.slice(0,a)+sun+night+'    }\n'+source.slice(b);
}
module.exports={worlds,engine};
