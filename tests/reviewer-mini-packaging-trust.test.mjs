import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {checkPackaging} from '../scripts/check-mini-packaging.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
test('review: packaging refuses a replacement runtime with rewritten adjacent hashes',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mini-packaging-review-'));
 try {
  const modelBytes=Buffer.from('fixture model');
  const approvedBytes=Buffer.from('approved runtime');
  const replacement=Buffer.from('replacement runtime');
  const model={id:'fixture',revision:'r1',file:'model.gguf',sha256:hash(modelBytes),bytes:modelBytes.length,license:'Apache-2.0'};
  const approvedFile={file:'server.exe',sha256:hash(approvedBytes),bytes:approvedBytes.length};
  const runtime={name:'fixture-runtime',build:'b1',commit:'c1',license:'MIT',platforms:{'win-x64':{serverBinary:'server.exe',files:[approvedFile]}}};
  fs.mkdirSync(path.join(dir,'notices'));
  const notices=['NOTICE.md','LICENSE-model-Apache-2.0','LICENSE-llama.cpp-MIT','LICENSE-LLVM-OpenMP'];
  for(const n of notices) fs.writeFileSync(path.join(dir,'notices',n),'fixture notice');
  fs.writeFileSync(path.join(dir,'model.gguf'),modelBytes);
  fs.writeFileSync(path.join(dir,'server.exe'),replacement);
  fs.writeFileSync(path.join(dir,'mini-assets.json'),JSON.stringify({version:1,model,runtime:{name:runtime.name,build:runtime.build,commit:runtime.commit,license:runtime.license,serverBinary:'server.exe',files:[{file:'server.exe',sha256:hash(replacement),bytes:replacement.length}]}}));
  const resources=['mini-assets/mini-assets.json','mini-assets/model.gguf','mini-assets/server.exe',...notices.map(n=>'mini-assets/notices/'+n)];
  const result=checkPackaging({stagingDir:dir,resources,model,runtime});
  assert.equal(result.ok,false,'packaging accepted replacement runtime bytes against rewritten manifest hashes instead of approved runtime pins');
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
