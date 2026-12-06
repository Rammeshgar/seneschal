'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'app','task-reference-scope.js'),'utf8');
const html=fs.readFileSync(path.join(root,'app','index.html'),'utf8');
const css=fs.readFileSync(path.join(root,'app','task-reference-scope.css'),'utf8');
const {safeName,describeFiles,validContext,sameScope,sameFileSelection,MAX_FILES,MAX_BYTES}=require('../app/task-reference-scope.js');
const file=(name,size=4)=>({name,size,arrayBuffer(){throw Error('Selection metadata must not read file bytes');}});

test('ordinary reference filenames and metadata are bounded without reading bytes',()=>{
  for(const name of ['Meeting notes.md','table.csv','Draft 1.txt','رونوشت.tsv'])assert.equal(safeName(name),true,name);
  for(const name of ['../other.txt','C:\\secret.txt','/tmp/file.txt','.hidden.txt','Config.md','credentials.txt','AGENTS.md','token.txt','con.txt','shell.ps1','test.txt.'])assert.equal(safeName(name),false,name);
  assert.equal(describeFiles([]).error,'needFile');
  assert.deepEqual(describeFiles([file('notes.md')]).error,'');
  assert.equal(describeFiles([file('zero.txt',0)]).error,'unsafeInput');
  assert.equal(describeFiles([file('large.txt',MAX_BYTES+1)]).error,'tooLarge');
  assert.equal(describeFiles(Array.from({length:MAX_FILES+1},(_,i)=>file(`x${i}.txt`))).error,'tooMany');
  assert.equal(describeFiles([file('note.md'),file('NOTE.md')]).error,'duplicate');
  const first=file('notes.md');assert.equal(sameFileSelection([first],[first]),true);assert.equal(sameFileSelection([first],[file('notes.md')]),false,'metadata-identical replacement is not consented');
});

test('reference selection matches only the exact normal Build session, directory, model and expiry',()=>{
  const ctx={sessionId:'ses_example',directory:'/home/user/project',model:{providerID:'fixture',modelID:'model-a'},agent:'build'};
  const active={status:'armed',sessionId:ctx.sessionId,directory:ctx.directory,model:{...ctx.model},expiresAt:200};
  assert.equal(validContext(ctx),true);assert.equal(sameScope(active,ctx,199),true);assert.equal(sameScope(active,ctx,200),false);
  for(const update of [{sessionId:'ses_other'},{directory:'/home/user/other'},{agent:'plan'},{model:{providerID:'other',modelID:'model-a'}},{model:{providerID:'fixture',modelID:'model-b'}}])assert.equal(sameScope(active,{...ctx,...update},100),false);
  for(const status of ['checking','used','expired','revoked'])assert.equal(sameScope({...active,status},ctx,100),false);
  for(const directory of ['/','/home/user/../other','/home/user/*','/home/user/project/','/home//project'])assert.equal(validContext({...ctx,directory}),false);
});

test('accessible dialog, global-card scope, composer revocation and choice remain separate from native policy',()=>{
  const native=html.slice(html.indexOf('id="approvalDialog"'),html.indexOf('</dialog>',html.indexOf('id="approvalDialog"')));
  const dialog=html.match(/<dialog class="task-reference-dialog"[\s\S]*?<\/dialog>/)?.[0]||'';
  assert.match(native,/name="approvalProfile" value="recommended"/);assert.match(native,/name="approvalProfile" value="strict"/);assert.match(native,/name="approvalProfile" value="trusted"/);
  assert.match(native,/Preapproved task reads/);assert.doesNotMatch(native,/name="approvalProfile" value="(?:always|preapproved|unrestricted)"/);
  assert.match(dialog,/aria-labelledby="taskReferenceTitle"/);assert.match(dialog,/id="taskReferenceFiles" type="file" accept="\.txt,\.md,\.csv,\.tsv" multiple/);
  assert.match(dialog,/id="taskReferenceConsent" type="checkbox"/);assert.doesNotMatch(dialog,/id="taskReferenceConsent"[^>]*\bchecked\b/);
  assert.match(dialog,/No original file is modified/);assert.match(dialog,/does not grant native tool approvals/);assert.match(dialog,/paired devices/);assert.match(dialog,/Sent data cannot be recalled/);
  const strip=html.match(/<div class="task-reference-strip"[\s\S]*?<\/div>/)?.[0]||'';assert.match(strip,/data-task-reference-revoke/);assert.match(strip,/role="status"/);
  assert.match(html,/src="\/workspace\/task-reference-scope\.js" defer/);assert.match(html,/href="\/workspace\/task-reference-scope\.css"/);assert.match(css,/:focus-visible/);assert.match(css,/@media\(max-width:600px\)/);
});

test('file bytes are read only after consent and explicit enable, with no tool approval route',()=>{
  assert.equal((source.match(/\.arrayBuffer\(/g)||[]).length,1);assert.match(source,/async function readCopies\(task\)/);
  assert.match(source,/if\(blocking\|\|invalid\|\|!\$\('taskReferenceConsent'\)\.checked\|\|consentKey!==key\|\|!sameFileSelection/);
  assert.match(source,/const files=await readCopies\(task\)/);assert.match(source,/fingerprint\(contextSnapshot\(\),live\)!==key/);
  assert.match(source,/hostRequest\(\{action:'enable',consent:true/);assert.match(source,/hostRequest\(\{action:'revoke',id\}\)/);
  assert.match(source,/sameScope\(state\.active,ctx,Date\.now\(\)\)\?state\.active\.id:null/);
  assert.doesNotMatch(source,/permissionRequest|replyPermission|\/permission\/|approval-policy|localStorage|navigator\.sendBeacon/);
});
