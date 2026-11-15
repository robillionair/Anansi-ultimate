import {test,expect} from '@playwright/test';
import {spawn,type ChildProcess} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
for(const scenario of ['active-model','missing-mini','guide-positive'] as const){
 test(`review operator: ${scenario}`,async({page})=>{
  test.setTimeout(150000);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'anansi-operator-review-'));
  let child:ChildProcess|undefined;
  let pairing:{endpoint:string;token:string}={endpoint:"",token:""};let generations=0;
  try{
   child=spawn(path.resolve('target/debug/anansi-api'+(process.platform==='win32'?'.exe':'')),['--port','0','--pairing-root',path.join(root,'pairing')],{env:{...process.env,ANANSI_STORAGE_ROOT:path.join(root,'storage'),ANANSI_MINI_ASSETS:path.join(root,'missing-assets')},windowsHide:true,stdio:['ignore','pipe','pipe']});
   await new Promise<void>((resolve,reject)=>{let out='';const timer=setTimeout(()=>reject(Error('API startup timeout')),30000);child!.once('error',reject);child!.stdout!.on('data',d=>{out+=d.toString();const m=out.match(/Pairing file: (.+)\r?\n/);if(m){pairing=JSON.parse(fs.readFileSync(m[1].trim(),'utf8'));clearTimeout(timer);resolve();}});});
   async function call(group:string,op:string,input:Record<string,unknown>){const r=await fetch(`${pairing.endpoint}/v1/${group}/${op}`,{method:'POST',headers:{Origin:'http://127.0.0.1:1420',Authorization:`Bearer ${pairing.token}`,'Content-Type':'application/json'},body:JSON.stringify({contractVersion:1,...input})});expect(r.ok).toBe(true);return r.json();}
   const ws=(await call('workspaces','create',{name:`Operator ${scenario}`})).workspace;
   await call('workspaces','settings',{id:ws.id,reducedMotion:true,onboardingComplete:true,localAi:{endpoint:'http://127.0.0.1:9',model:'knowledge-only:test'}});
   const direct=await call('ai','operator-explain',{capabilityId:'backups'});expect(direct.outcome).toBe('completed');expect(direct.entries[0].id).toBe('backups');
   await page.route('**/v1/ai/mini-status',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({contractVersion:1,state:scenario==='missing-mini'?'unavailable':'not-started',model:null,catalogueVersion:1,reason:scenario==='missing-mini'?'Review fixture: Mini assets absent':null})}));
   await page.route('**/v1/ai/mini-start',route=>{generations++;return route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:{message:'Unexpected model request in read-only guidance'}})});});
   await page.goto('/');await page.getByLabel('Local API address').fill(pairing.endpoint);await page.getByLabel('Session token').fill(pairing.token);await page.getByRole('button',{name:'Connect to core',exact:true}).click();
   await expect(page.getByRole('button',{name:'Refresh workspaces',exact:true})).toBeEnabled();await page.getByLabel('Existing workspace').selectOption(ws.id);await page.getByRole('button',{name:'Open workspace',exact:true}).click();
   await expect(page.getByRole('heading',{level:1,name:'Chat'})).toBeVisible();
   await page.getByRole('radio',{name:'My knowledge',exact:true}).check();await expect(page.getByText('Using knowledge-only:test — on this computer.')).toBeVisible();
   await page.getByRole('radio',{name:'ANANSI help',exact:true}).check();
   if(scenario==='missing-mini'){
    await expect(page.getByText('Review fixture: Mini assets absent').first()).toBeVisible();
    expect(generations).toBe(0);
    await expect(page.getByLabel('Your message'),'read-only guidance has a working backend and must not depend on Mini inference').toBeEnabled();
    await page.getByLabel('Your message').fill('What does Backups do?');await page.getByRole('button',{name:'Send',exact:true}).click();await expect(page.getByRole('region',{name:'ANANSI guidance answer'})).toContainText('Backups');
   }else if(scenario==='active-model'){
    await expect(page.getByText('ANANSI Mini is ready. Send a message to start it')).toBeVisible();
    await page.getByLabel('Your message').fill('Which model am I using?');await page.getByRole('button',{name:'Send',exact:true}).click();
    const answer=page.getByRole('region',{name:'ANANSI guidance answer'});await expect(answer).toBeVisible();expect(generations).toBe(0);
    await expect(answer,'active help mode must identify Mini, not the separately saved knowledge model').toContainText('ANANSI Mini');
   }else{
    await expect(page.getByText('ANANSI Mini is ready. Send a message to start it')).toBeVisible();
    await page.getByLabel('Your message').fill('What does Backups do?');await page.getByRole('button',{name:'Send',exact:true}).click();
    const answer=page.getByRole('region',{name:'ANANSI guidance answer'});await expect(answer).toContainText('Backups');expect(generations).toBe(0);
    await answer.getByRole('button',{name:'Open this screen',exact:true}).click();
    await expect(page.getByRole('heading',{level:2,name:'Back up and recover',exact:true})).toBeVisible();expect(generations).toBe(0);
   }
  }finally{if(child&&child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child!.once('exit',r));child.kill();await done;}}
 });
}
