// Independent native Mini qualification. Uses only explicitly isolated candidate paths.
import {chromium} from '@playwright/test';
import {spawn,spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolveCandidateLocations,assertQualificationHostFree} from './windows-release/candidate-locations.mjs';
const loc=resolveCandidateLocations(process.env);
await assertQualificationHostFree({port:loc.port,env:process.env});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const ps=code=>{const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',code],{encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error(r.stderr);return r.stdout.trim();};
const alive=pid=>{try{process.kill(pid,0);return true;}catch{return false;}};
let app,browser,page,enginePid;
async function until(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await delay(150);}throw Error('Timed out: '+label);}
async function ipc(op,input={}){return page.evaluate(async({op,input})=>globalThis.__TAURI_INTERNALS__.invoke('ai_command',{command:op,request:{contractVersion:1,...input}}),{op,input});}
async function launch(override){
 const env={...process.env,ANANSI_STORAGE_ROOT:loc.storageRoot,WEBVIEW2_USER_DATA_FOLDER:loc.udfPath,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${loc.port}`};
 delete env.ANANSI_MINI_ASSETS;if(override)env.ANANSI_MINI_ASSETS=override;
 app=spawn(loc.binaryPath,[],{env,windowsHide:true,stdio:'ignore'});assert.ok(app.pid);
 await until(async()=>{if((app.exitCode!==null||app.signalCode!==null))throw Error('Candidate exited '+app.exitCode);try{return(await fetch(`http://127.0.0.1:${loc.port}/json/version`)).ok;}catch{return false;}},45000,'CDP startup');
 browser=await chromium.connectOverCDP(`http://127.0.0.1:${loc.port}`);
 await until(()=>{page=browser.contexts()[0].pages().find(p=>p.url().includes('tauri.localhost'));return !!page;},30000,'native page');
 await page.waitForFunction(()=>!!globalThis.__TAURI_INTERNALS__);
 console.log('native launch',app.pid,override?'explicit refusal fixture':'default bundled resource path');
}
async function close(kind){
 const pid=app.pid;
 if(kind==='normal')assert.equal(ps(`(Get-Process -Id ${pid}).CloseMainWindow()`),'True');else app.kill();
 await until(()=>(app.exitCode!==null||app.signalCode!==null),30000,kind+' parent exit');
 if(enginePid){await until(()=>!alive(enginePid),15000,kind+' engine cleanup');console.log(kind,'cleanup PASS',pid,enginePid);}
 await browser?.close().catch(()=>{});browser=null;app=null;enginePid=null;
}
try{
 for(const kind of ['normal','abrupt']){
  await launch();
  const cold=await ipc('mini-status');assert.equal(cold.state,'not-started');
  const run=await ipc('mini-start',{prompt:'Say hello in one short sentence.'});
  let result;
  await until(async()=>{result=await ipc('mini-poll',{id:run.id});return result.state==='completed';},240000,'real local completion');
  assert.equal(result.error,null);assert.ok(result.response?.answer?.trim());
  const children=JSON.parse(ps(`@(Get-CimInstance Win32_Process -Filter "ParentProcessId = ${app.pid}" | Where-Object Name -eq 'llama-server.exe' | Select-Object -ExpandProperty ProcessId) | ConvertTo-Json -Compress`)||'[]');
  const ids=Array.isArray(children)?children:[children];assert.equal(ids.length,1);enginePid=ids[0];
  console.log('real local answer PASS',kind,'chars',result.response.answer.length,'engine',enginePid);
  await close(kind);
 }
 for(const [name,dir] of [['missing',process.env.ANANSI_MINI_MISSING_FIXTURE],['tampered',process.env.ANANSI_MINI_TAMPER_FIXTURE]]){
  assert.ok(dir);await launch(dir);const status=await ipc('mini-status');assert.equal(status.state,'unavailable');
  await assert.rejects(()=>ipc('mini-start',{prompt:'hello'}));
  assert.equal(ps(`@(Get-CimInstance Win32_Process -Filter "ParentProcessId = ${app.pid}" | Where-Object Name -eq 'llama-server.exe').Count`),'0');
  console.log(name,'refused before execution PASS',status.reason);await close('normal');
 }
 console.log('PASS: default-path real native inference, normal/abrupt cleanup, missing/tampered refusal. Not installed-NSIS acceptance.');
}finally{
 if(app&&app.exitCode===null&&app.signalCode===null)app.kill();
 if(app)await until(()=>(app.exitCode!==null||app.signalCode!==null),15000,'finally parent exit');
 if(enginePid)await until(()=>!alive(enginePid),15000,'finally engine cleanup');
 await browser?.close().catch(()=>{});
}
