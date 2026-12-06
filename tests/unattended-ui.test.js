'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'app','unattended-documents.js'),'utf8');
const html=fs.readFileSync(path.join(root,'app','index.html'),'utf8');
const css=fs.readFileSync(path.join(root,'app','unattended-documents.css'),'utf8');
const {safeName,describeFiles,MAX_FILES,MAX_BYTES}=require('../app/unattended-documents.js');

const file=(name,size=4)=>({name,size,arrayBuffer(){throw Error('Selection metadata must not read file bytes');}});

test('ordinary input and output filenames reject paths, hidden, executable and sensitive names',()=>{
  for(const name of ['Meeting notes.md','table.csv','Draft 1.txt','رونوشت.tsv'])assert.equal(safeName(name),true,name);
  for(const name of ['../other.txt','C:\\secret.txt','/tmp/file.txt','.hidden.txt','Config.md','credentials.txt','AGENTS.md','token.txt','con.txt','shell.ps1','test.txt.'])assert.equal(safeName(name),false,name);
  assert.equal(safeName('draft.md',true),true);
  assert.equal(safeName('draft.txt',true),true);
  assert.equal(safeName('draft.csv',true),false);
});

test('reviewing the explicit copies uses only metadata and enforces count, size and draft rules',()=>{
  const normal=describeFiles([file('notes.md'),file('table.csv')],'summary');
  assert.equal(normal.error,'');assert.equal(normal.total,8);assert.equal(normal.files.length,2);
  assert.equal(describeFiles([],'draft').error,'');
  assert.equal(describeFiles([],'review').error,'needFile');
  assert.equal(describeFiles([file('x.md',0)],'draft').error,'unsafeInput');
  assert.equal(describeFiles([file('b.md',MAX_BYTES),file('c.txt',1)],'summary').error,'tooLarge');
  assert.equal(describeFiles([file('b.md',MAX_BYTES)],'summary').error,'');
  assert.equal(describeFiles(Array.from({length:MAX_FILES+1},(_,i)=>file(`x${i}.txt`)),'summary').error,'tooMany');
  assert.equal(describeFiles([file('note.md'),file('NOTE.md')],'summary').error,'duplicate');
});

test('dialog scope, checked consent and stop control remain distinct from native policy form',()=>{
  const native=html.slice(html.indexOf('id="approvalDialog"'),html.indexOf('id="unattendedDocumentDialog"',html.indexOf('</dialog>',html.indexOf('id="approvalDialog"'))));
  const dialog=html.match(/<dialog class="unattended-dialog"[\s\S]*?<\/dialog>/)?.[0]||'';
  assert.match(native,/name="approvalProfile" value="recommended"/);assert.match(native,/name="approvalProfile" value="strict"/);assert.match(native,/name="approvalProfile" value="trusted"/);
  assert.doesNotMatch(native,/name="approvalProfile" value="unattended"/);
  assert.match(dialog,/aria-labelledby="unattendedDocumentTitle"/);
  assert.match(dialog,/id="unattendedFiles" type="file" accept="\.txt,\.md,\.csv,\.tsv" multiple/);
  assert.match(dialog,/id="unattendedConsent" type="checkbox"/);assert.doesNotMatch(dialog,/id="unattendedConsent"[^>]*\bchecked\b/);
  assert.match(dialog,/No original file is modified/);assert.match(dialog,/Information already sent to a model cannot be withdrawn/);
  const strip=html.match(/<div class="unattended-strip"[\s\S]*?<\/div>/)?.[0]||'';
  assert.match(strip,/data-unattended-revoke/);assert.match(strip,/role="status"/);
  assert.match(html,/src="\/workspace\/unattended-documents\.js" defer/);assert.match(html,/href="\/workspace\/unattended-documents\.css"/);
  assert.match(css,/:focus-visible/);assert.match(css,/@media\(max-width:600px\)/);
});

test('file contents are read only in explicit start, with scope checked again at send and no native approval route',()=>{
  assert.equal((source.match(/\.arrayBuffer\(/g)||[]).length,1);
  assert.match(source,/async function readCopies\(task\)/);
  assert.match(source,/if\(block\|\|invalid\|\|!\$\('unattendedConsent'\)\.checked\|\|consentKey!==key\)/);
  assert.match(source,/const files=await readCopies\(task\)/);
  assert.match(source,/scopeKey\(contextSnapshot\(\),captureDraft\(\)\)!==key/);
  assert.match(source,/hostRequest\(\{action:'start',consent:true/);
  assert.match(source,/hostRequest\(\{action:'revoke',id\}\)/);
  assert.match(source,/task\.cancelled/);
  assert.doesNotMatch(source,/permissionRequest|replyPermission|\/permission\/|approval-policy|localStorage|navigator\.sendBeacon/);
});
