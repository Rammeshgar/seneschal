'use strict';
// Actual Windows PowerShell → Node → installer → Node lifecycle.
// Synthetic release and no network, desktop app, WSL or live data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const repo = path.join(__dirname, '..');
const scripts = ['launch.ps1','apply-update.ps1','maintenance-server.js','opencode-location.cjs'];
const fixtureServer = `
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = __dirname, data = path.join(root,'data');
const {createMaintenance} = require('./scripts/maintenance-server.js');
const version = JSON.parse(fs.readFileSync(path.join(root,'package.json'))).version;
const resultFile = path.join(data,'update-result.json');
const manager = createMaintenance({root,shutdown:()=>process.exit(0),fetcher:async url=>{
  const bytes = fs.readFileSync(path.join(data,'fixture-release.zip'));
  const asset = {name:'seneschal-fixture.zip',digest:'sha256:'+crypto.createHash('sha256').update(bytes).digest('hex'),size:bytes.length,browser_download_url:'https://github.com/Rammeshgar/seneschal/releases/download/v0.0.2/fixture.zip'};
  return String(url).includes('api.github.com') ? {ok:true,json:async()=>[{tag_name:'v0.0.2',assets:[asset]}]} : {ok:true,body:(async function*(){yield bytes;})()};
}});
(async()=>{
  if (fs.existsSync(resultFile)) {
    fs.writeFileSync(path.join(data,'fixture-restart.json'), JSON.stringify(await manager.status()));
    return;
  }
  const result=await manager.update();
  fs.writeFileSync(path.join(data,'fixture-handoff.json'), JSON.stringify(result));
  if(fs.existsSync(path.join(data,'fixture-corrupt'))) {
    const ticket=JSON.parse(fs.readFileSync(path.join(data,'update-request.json')));
    fs.appendFileSync(ticket.archive,'corrupt fixture');
  }
})().catch(e=>{console.error(e);process.exitCode=1});
`;
for (const corrupt of [false,true]) {
  const temp = path.join(repo,'.test-temp'); fs.mkdirSync(temp,{recursive:true});
  const top = fs.mkdtempSync(path.join(temp,'seneschal-launcher-lifecycle-'));
  const root = path.join(top,'installed space'), source = path.join(top,'release');
  for (const dir of [root,source]) {
    fs.mkdirSync(path.join(dir,'app'),{recursive:true});
    fs.mkdirSync(path.join(dir,'scripts'),{recursive:true});
    fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({name:'seneschal-ai',version:dir===root?'0.0.1':'0.0.2'}));
    fs.writeFileSync(path.join(dir,'server.js'),fixtureServer);
    fs.writeFileSync(path.join(dir,'app','index.html'),dir===root?'old':'new');
    for(const name of scripts) fs.copyFileSync(path.join(repo,'scripts',name),path.join(dir,'scripts',name));
  }
  const data=path.join(root,'data');fs.mkdirSync(data);
  fs.writeFileSync(path.join(data,'settings.json'),'{"fixture":"keep this exact data"}');
  if(corrupt)fs.writeFileSync(path.join(data,'fixture-corrupt'),'yes');
  const archive=path.join(data,'fixture-release.zip');
  execFileSync('powershell.exe',['-NoProfile','-Command',"Compress-Archive -LiteralPath '"+source.replaceAll("'","''")+"' -DestinationPath '"+archive.replaceAll("'","''")+"'"],{windowsHide:true,timeout:30000});
  execFileSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(root,'scripts','launch.ps1')],{windowsHide:true,timeout:90000});
  const status=JSON.parse(fs.readFileSync(path.join(data,'fixture-restart.json')));
  const version=JSON.parse(fs.readFileSync(path.join(root,'package.json'))).version;
  assert.equal(version,corrupt?'0.0.1':'0.0.2',fs.readFileSync(path.join(data,'update.log'),'utf8'));
  assert.equal(status.current,version);
  assert.equal(status.lastUpdate.state,corrupt?'failed':'installed');
  assert.equal(status.launcherReady,true);
  assert.equal(fs.readFileSync(path.join(data,'settings.json'),'utf8'),'{"fixture":"keep this exact data"}');
  assert.equal(fs.readFileSync(path.join(root,'app','index.html'),'utf8'),corrupt?'old':'new');
  const stages=fs.readdirSync(data).filter(name=>name.startsWith('update-')&&fs.statSync(path.join(data,name)).isDirectory());
  assert.equal(stages.length,1);
  assert.ok(fs.existsSync(path.join(data,stages[0],'accepted-request.json')));
  if(!corrupt)assert.equal(JSON.parse(fs.readFileSync(path.join(data,stages[0],'backup','package.json'))).version,'0.0.1');
  console.log('PASS real Windows launcher lifecycle:',corrupt?'failed verification restarts previous version':'verified update restarts new version', top);
}
