import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeReadiness, httpClient, nativeClient, nativeVaultCommand } from '../packages/contracts/src/client.ts';
const actual={applicationName:'ANANSI Ultimate',applicationVersion:'0.1.0',apiVersion:null,contractVersion:1,coreVersion:'0.1.0',operatingSystem:'windows',uptimeMs:5};

test('native vault errors explain recovery without leaking backend text or claiming a future vault',async()=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'window');
  let code='INVALID_REQUEST';
  Object.defineProperty(globalThis,'window',{configurable:true,value:{__TAURI_INTERNALS__:{invoke:async()=>{throw {code,message:'sensitive native detail'};}}}});
  try{
    await assert.rejects(nativeVaultCommand('setup',{workspaceId:'a'.repeat(32)}),error=>error instanceof Error&&error.message.includes('recovery key')&&error.message.includes('Password field')&&!error.message.includes('sensitive native detail'));
    code='VAULT_UNAVAILABLE';
    await assert.rejects(nativeVaultCommand('setup',{workspaceId:'a'.repeat(32)}),error=>error instanceof Error&&error.message.includes('cancelled')&&!error.message.includes('future encrypted vault'));
    code='UNAUTHORIZED';
    await assert.rejects(nativeVaultCommand('read',{workspaceId:'a'.repeat(32)}),/vault is locked/);
  }finally{if(previous)Object.defineProperty(globalThis,'window',previous);else Reflect.deleteProperty(globalThis,'window');}
});

test('title query remains scoped command data and search errors are sanitized',async()=>{
  const original=globalThis.fetch;let body:Record<string,unknown>={},url='';
  try{
    globalThis.fetch=async(address,options)=>{url=String(address);body=JSON.parse(options!.body as string);return new Response(JSON.stringify({contractVersion:1,memories:[],nextOffset:null}));};
    const client=httpClient('http://127.0.0.1:1451','a'.repeat(64));await client.listMemories('b'.repeat(32),{query:'café OR x',kind:'note'});
    assert.equal(url,'http://127.0.0.1:1451/v1/memories/list');assert.equal(body.query,'café OR x');assert.equal(body.workspaceId,'b'.repeat(32));
    globalThis.fetch=async()=>new Response(JSON.stringify({code:'INVALID_SEARCH',message:'private detail'}),{status:400});
    await assert.rejects(client.listMemories('b'.repeat(32),{query:'***'}),e=>e instanceof Error&&e.message.includes('one to eight title words')&&!e.message.includes('private detail'));
  }finally{globalThis.fetch=original;}
});
test('mini refusals surface the composed backend reason verbatim (OP-W02)',async()=>{
  // The core composes Mini refusal reasons for the user (the same
  // strings mini-status surfaces); the client must not replace them
  // with the generic INVALID_REQUEST selection error.
  const original=globalThis.fetch;
  try{
    globalThis.fetch=async()=>new Response(JSON.stringify({code:'INVALID_REQUEST',message:'ANANSI Mini is not installed on this computer.'}),{status:400});
    const client=httpClient('http://127.0.0.1:1451','a'.repeat(64));
    await assert.rejects(client.miniStart('Say hello.'),e=>e instanceof Error&&e.message==='ANANSI Mini is not installed on this computer.');
  }finally{globalThis.fetch=original;}
});
test('jobs use scoped HTTP commands and malformed artifacts are refused',async()=>{
  const original=globalThis.fetch;let path='',request:Record<string,unknown>={};
  try{
    globalThis.fetch=async(url,options)=>{path=String(url);request=JSON.parse(options!.body as string);return new Response(JSON.stringify({contractVersion:1,jobs:[],nextOffset:null}));};
    const client=httpClient('http://127.0.0.1:1451','a'.repeat(64));
    await client.listJobs('b'.repeat(32),50);assert.equal(path,'http://127.0.0.1:1451/v1/jobs/list');assert.deepEqual(request,{contractVersion:1,workspaceId:'b'.repeat(32),offset:50});
    await assert.rejects(client.readArtifact('b'.repeat(32),'c'.repeat(32),'d'.repeat(32),0),/incompatible response/);
  }finally{globalThis.fetch=original;}
});
test('lifecycle and note options remain bounded command data with sanitized conflicts',async()=>{
  const original=globalThis.fetch;let body:Record<string,unknown>={};
  try{
    globalThis.fetch=async(_url,options)=>{body=JSON.parse(options!.body as string);return new Response(JSON.stringify({code:'REVISION_CONFLICT',message:'private details'}),{status:409});};
    const client=httpClient('http://127.0.0.1:1451','a'.repeat(64));
    await assert.rejects(client.createMemory('a'.repeat(32),{title:'Note',body:'literal'},'note'),/draft was kept/);assert.equal(body.kind,'note');
    const lifecycle={state:'confirmed' as const,confirmed:true,successorId:null};
    await assert.rejects(client.reviseMemory('a'.repeat(32),'b'.repeat(32),'c'.repeat(32),{title:'Note',body:'literal'},false,{lifecycle}),/draft was kept/);assert.deepEqual(body.lifecycle,lifecycle);assert.equal(body.expectedRevision,'c'.repeat(32));
    await assert.rejects(client.reviseMemory('a'.repeat(32),'b'.repeat(32),'c'.repeat(32),{title:'Note',body:'literal'},false,{restoreRevision:'d'.repeat(32)}),/draft was kept/);assert.equal(body.restoreRevision,'d'.repeat(32));
    await assert.rejects(client.listMemories('a'.repeat(32),{kind:'note',includeArchived:true,includeExpired:true}),/draft was kept/);assert.equal(body.includeArchived,true);assert.equal(body.includeExpired,true);assert.ok(!('path' in body));
  }finally{globalThis.fetch=original;}
});
test('memory HTTP/native operations use scoped commands, validated DTOs and sanitized errors',async()=>{
  const original=globalThis.fetch;let address='';let body:Record<string,unknown>={};
  try{
    globalThis.fetch=async(url,options)=>{address=String(url);body=JSON.parse(options!.body as string);return new Response(JSON.stringify({contractVersion:1,memories:[],nextOffset:null}));};
    const client=httpClient('http://127.0.0.1:1451','a'.repeat(64));await client.listMemories('a'.repeat(32),{offset:50});assert.equal(new URL(address).pathname,'/v1/memories/list');assert.equal(body.workspaceId,'a'.repeat(32));assert.equal(body.offset,50);assert.ok(!('path' in body));
    globalThis.fetch=async()=>new Response(JSON.stringify({contractVersion:1,memory:{id:'fake'},body:'text'}));await assert.rejects(client.readMemory('a'.repeat(32),'b'.repeat(32)),/incompatible/);
    for(const [code,message] of [['REVISION_CONFLICT','draft was kept'],['VAULT_UNAVAILABLE','authorized vault workflow'],['CONTENT_INTEGRITY','integrity verification']]){globalThis.fetch=async()=>new Response(JSON.stringify({code,message:'private path must not appear'}),{status:409});await assert.rejects(client.createMemory('a'.repeat(32),{title:'X',body:'text'}),new RegExp(message));}
  }finally{globalThis.fetch=original;}
  const window=Object.getOwnPropertyDescriptor(globalThis,'window');let command='',args:unknown;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{__TAURI_INTERNALS__:{invoke:async(c:string,a:unknown)=>{command=c;args=a;return {contractVersion:1,memories:[],nextOffset:null};}}}});
  try{await nativeClient().listMemories('a'.repeat(32));assert.equal(command,'memory_command');assert.deepEqual(args,{command:'list',request:{contractVersion:1,workspaceId:'a'.repeat(32)}});}finally{if(window)Object.defineProperty(globalThis,'window',window);else Reflect.deleteProperty(globalThis,'window');}
});
test('artifact registry HTTP operations use the scoped artifacts route', async () => {
  const { httpClient } = await import('../packages/contracts/src/client.ts');
  const original = globalThis.fetch; let address = '';
  const record = {
    artifactId: 'a'.repeat(32), projectId: 'b'.repeat(32), type: 'concept', version: 1,
    title: 'Concept', timestamp: '2026-10-21T00:00:00.000Z', sourceReferences: [],
    generator: { kind: 'manual' }, validationStatus: 'unvalidated', privacy: 'private',
    contentHash: 'c'.repeat(64),
  };
  try {
    globalThis.fetch = async (input) => {
      address = String(input);
      return new Response(JSON.stringify({ contractVersion: 1, artifact: record, body: 'text' }));
    };
    const client = httpClient('http://127.0.0.1:1451', 'a'.repeat(64));
    await client.registerProjectArtifact('b'.repeat(32), 'b'.repeat(32), { type: 'concept', title: 'Concept', body: 'text' });
    assert.match(address, /\/v1\/artifacts\/register$/, 'the registry group is routed as its own scope, not under workspaces/');
  } finally { globalThis.fetch = original; }
});

test('idea generation validators enforce the section 21 concept shape', async () => {
  const { validIdeasPollResponse, validIdeaConcept } = await import('../packages/contracts/src/validators.mjs');
  const concept = {
    name: 'Harbor', problem: 'p', targetCustomer: 'c', solution: 's', whyUseful: 'w',
    differentiationHypothesis: 'h', revenueModel: 'r', engineeringComplexity: 'medium',
    implementationCost: 'about 3 weeks', keyRisks: ['adoption'], requiredValidation: 'interviews',
    minimumViableVersion: 'one workflow',
  };
  assert.equal(validIdeaConcept(concept), true);
  const missing = { ...concept } as Record<string, unknown>; delete missing['differentiationHypothesis'];
  assert.equal(validIdeaConcept(missing), false, 'a concept without a section 21 field is rejected');
  const disclosure = {
    provider: 'ollama', model: 'llama-x', endpointHost: '127.0.0.1', local: true,
    routingMode: 'auto', routingReason: 'only candidate', messageCount: 1, segmentCount: 2,
    redactionCount: 0, estimatedInputTokens: 10, costClass: 'free', usage: null, attempts: [],
  };
  assert.equal(validIdeasPollResponse({
    contractVersion: 1, runId: 'a'.repeat(32), status: 'complete', partialChars: 10,
    ideaSet: { concepts: [concept], topic: 'harbor' }, disclosure,
  }), true);
  assert.equal(validIdeasPollResponse({
    contractVersion: 1, runId: 'a'.repeat(32), status: 'complete', partialChars: 10,
    ideaSet: { concepts: [{ ...concept, keyRisks: 'not-an-array' }], topic: 'harbor' }, disclosure,
  }), false);
});

test('artifact registry validators enforce the section 9 record shape', async () => {
  const { validArtifactDetails, validArtifactListResponse } = await import('../packages/contracts/src/validators.mjs');
  const record = {
    artifactId: 'a'.repeat(32), projectId: 'b'.repeat(32), type: 'concept', version: 1,
    title: 'Concept', timestamp: '2026-10-21T00:00:00.000Z', sourceReferences: ['memory://x'],
    generator: { kind: 'manual' }, validationStatus: 'unvalidated', privacy: 'private',
    contentHash: 'c'.repeat(64),
  };
  assert.equal(validArtifactDetails({ contractVersion: 1, artifact: record, body: 'text' }), true);
  const { validationStatus, ...missingField } = record;
  assert.equal(validArtifactDetails({ contractVersion: 1, artifact: missingField, body: 'text' }), false,
    'a record missing a section 9 field is rejected');
  assert.equal(validArtifactDetails({ contractVersion: 1, artifact: { ...record, version: 'one' }, body: 'text' }), false);
  assert.equal(validArtifactListResponse({ contractVersion: 1, artifacts: [record] }), true);
});

test('runtime schema accepts a readiness DTO and rejects malformed and unknown fields',()=>{
  assert.deepEqual(decodeReadiness(actual),actual);
  for(const value of [{...actual,uptimeMs:'5'},{...actual,secret:'unknown'},{...actual,contractVersion:2},null,{}])assert.throws(()=>decodeReadiness(value));
});
test('static validators run without dynamic code evaluation',()=>{
  const original=globalThis.Function;
  globalThis.Function=(()=>{throw Error('Dynamic evaluation disabled');}) as unknown as FunctionConstructor;
  try{assert.deepEqual(decodeReadiness(actual),actual);}finally{globalThis.Function=original;}
});
test('browser refuses credentials in addresses and non-loopback endpoints',()=>{
  for(const endpoint of ['https://example.org','http://localhost:1451','http://127.0.0.1:1451/?token=secret','http://user:secret@127.0.0.1:1451','http://127.0.0.1:1451/path'])assert.throws(()=>httpClient(endpoint,'a'.repeat(64)));
  assert.throws(()=>httpClient('http://127.0.0.1:1451','short'));
});
test('unavailable core returns an actionable sanitized error',async()=>{
  const original=globalThis.fetch;globalThis.fetch=async()=>{throw Error('sensitive transport details');};
  try{await assert.rejects(httpClient('http://127.0.0.1:1451','a'.repeat(64)).readiness(),/Local core unavailable/);}finally{globalThis.fetch=original;}
});
test('HTTP error and malformed success responses fail safely',async()=>{
  const original=globalThis.fetch;
  try{
    globalThis.fetch=async()=>new Response(JSON.stringify({code:'UNAUTHORIZED',message:'do not echo remote text'}),{status:401});
    await assert.rejects(httpClient('http://127.0.0.1:1451','a'.repeat(64)).readiness(),/Pairing was rejected/);
    globalThis.fetch=async()=>new Response(JSON.stringify({...actual,extra:true}));
    await assert.rejects(httpClient('http://127.0.0.1:1451','a'.repeat(64)).readiness(),/incompatible/);
  }finally{globalThis.fetch=original;}
});
test('native transport validates DTOs and sanitizes rejected or unavailable IPC',async()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');
  const internal={invoke:async(_command:string,_args:unknown):Promise<unknown>=>actual};
  Object.defineProperty(globalThis,'window',{configurable:true,value:{__TAURI_INTERNALS__:internal}});
  try{
    assert.deepEqual(await nativeClient().readiness(),actual);
    internal.invoke=async()=>{throw {code:'NOT_FOUND',message:'untrusted details'};};
    await assert.rejects(nativeClient().readiness(),/Try again/);
    internal.invoke=async()=>({...actual,unknown:true});
    await assert.rejects(nativeClient().readiness(),/incompatible/);
  }finally{if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window');}
});
test('workspace HTTP contracts validate settings and never send paths',async()=>{
  const original=globalThis.fetch;const calls:{url:string,body:Record<string,unknown>}[]=[];
  const details={contractVersion:1,schemaVersion:2,workspace:{id:'1'.repeat(32),name:'Synthetic'},settings:{reducedMotion:true,intent:'explore',onboardingComplete:false}};
  try{
    globalThis.fetch=async(url,options)=>{calls.push({url:String(url),body:JSON.parse(options!.body as string)});return new Response(JSON.stringify(String(url).endsWith('/list')?{contractVersion:1,workspaces:[details.workspace]}:details));};
    const api=httpClient('http://127.0.0.1:1451','a'.repeat(64));await api.listWorkspaces();await api.createWorkspace('Synthetic');await api.openWorkspace(details.workspace.id);assert.deepEqual(await api.updateSettings(details.workspace.id,true),details);
    assert.deepEqual(calls.map(call=>new URL(call.url).pathname),['/v1/workspaces/list','/v1/workspaces/create','/v1/workspaces/open','/v1/workspaces/settings']);
    assert.deepEqual(calls[3].body,{contractVersion:1,id:details.workspace.id,reducedMotion:true});assert.ok(calls.every(call=>!('path' in call.body)));
    await api.updateSettings(details.workspace.id,true,{intent:'invent_product',onboardingComplete:true});
    assert.deepEqual(calls[4].body,{contractVersion:1,id:details.workspace.id,reducedMotion:true,intent:'invent_product',onboardingComplete:true});
    globalThis.fetch=async()=>new Response(JSON.stringify({...details,settings:{...details.settings,intent:'invalid'}}));await assert.rejects(api.openWorkspace(details.workspace.id),/incompatible/);
    globalThis.fetch=async()=>new Response(JSON.stringify({...details,settings:{reducedMotion:'true'}}));await assert.rejects(api.openWorkspace(details.workspace.id),/incompatible/);
    globalThis.fetch=async()=>new Response(JSON.stringify({code:'CORRUPT_STORAGE',message:'private path must not be echoed'}),{status:409});await assert.rejects(api.listWorkspaces(),/Keep the original files/);
  }finally{globalThis.fetch=original;}
});
test('relationship HTTP/native operations use scoped routes, validated DTOs and reject paths',async()=>{
  const original=globalThis.fetch;let address='';let body:Record<string,unknown>={};
  const relDetails={contractVersion:1,relationship:{id:'r'.repeat(32),workspaceId:'w'.repeat(32),sourceId:'s'.repeat(32),targetId:'t'.repeat(32),predicate:'relates_to',createdAt:'2026-10-17T21:00:00.000Z',updatedAt:'2026-10-17T21:00:00.000Z',version:1,archived:false,provenance:'user_authored',metadata:{}}};
  try{
    globalThis.fetch=async(url,options)=>{address=String(url);body=JSON.parse(options!.body as string);return new Response(JSON.stringify(url.toString().endsWith('/list')?{contractVersion:1,relationships:[relDetails.relationship]}:relDetails));};
    const client=httpClient('http://127.0.0.1:1451','a'.repeat(64));
    await client.createRelationship('w'.repeat(32),{sourceId:'s'.repeat(32),targetId:'t'.repeat(32),predicate:'relates_to'});
    assert.equal(new URL(address).pathname,'/v1/relationships/create');
    assert.equal(body.workspaceId,'w'.repeat(32));
    assert.deepEqual(body.draft,{sourceId:'s'.repeat(32),targetId:'t'.repeat(32),predicate:'relates_to'});
    await client.listRelationships('w'.repeat(32),{recordId:'s'.repeat(32)});
    assert.equal(new URL(address).pathname,'/v1/relationships/list');
    await client.deleteRelationship('w'.repeat(32),'r'.repeat(32),1);
    assert.equal(new URL(address).pathname,'/v1/relationships/delete');
    assert.equal(body.expectedVersion,1);
    await client.restoreRelationship('w'.repeat(32),'r'.repeat(32),2);
    assert.equal(new URL(address).pathname,'/v1/relationships/restore');
    assert.equal(body.expectedVersion,2);
    await client.listRelationships('w'.repeat(32),{includeHistory:true});
    assert.equal(body.includeHistory,true);
  }finally{globalThis.fetch=original;}
  const window=Object.getOwnPropertyDescriptor(globalThis,'window');let command='',args:unknown;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{__TAURI_INTERNALS__:{invoke:async(c:string,a:unknown)=>{command=c;args=a;return relDetails;}}}});
  try{
    await nativeClient().createRelationship('w'.repeat(32),{sourceId:'s'.repeat(32),targetId:'t'.repeat(32),predicate:'relates_to'});
    assert.equal(command,'relationship_command');
    assert.deepEqual(args,{command:'create',request:{contractVersion:1,workspaceId:'w'.repeat(32),draft:{sourceId:'s'.repeat(32),targetId:'t'.repeat(32),predicate:'relates_to'}}});
  }finally{if(window)Object.defineProperty(globalThis,'window',window);else Reflect.deleteProperty(globalThis,'window');}
});

test('ai discovery HTTP/native operations use scoped routes and validated DTOs',async()=>{
  const original=globalThis.fetch;let address='';let body:Record<string,unknown>={};
  const discoveryResponse={
    contractVersion:1,
    downloadConsentRequired:true,
    hardware:{
      architecture:'x86_64',
      logicalCpuCores:8,
      totalRamBytes:16*1024*1024*1024,
      availableRamBytes:10*1024*1024*1024,
      freeStorageBytes:100*1024*1024*1024,
      gpuName:'NVIDIA GeForce GTX 1050',
      vramBytes:2*1024*1024*1024,
    },
    runtimes:[
      {
        endpoint:'http://127.0.0.1:11434',
        kind:'ollama' as const,
        status:'available' as const,
        models:['llama3.1:8b'],
        version:'0.3.12',
      },
    ],
    recommendations:[
      {
        modelTag:'llama3.1:8b-instruct-q4_K_M',
        parameterSize:'8B',
        quantization:'Q4_K_M',
        minimumRamBytes:8*1024*1024*1024,
        description:'Balanced general reasoning',
        fitLevel:'recommended' as const,
      },
    ],
  };
  try{
    globalThis.fetch=async(url,options)=>{
      address=String(url);
      body=JSON.parse(options!.body as string);
      return new Response(JSON.stringify(discoveryResponse));
    };
    const client=httpClient('http://127.0.0.1:1451','a'.repeat(64));
    const res=await client.aiDiscovery(['http://127.0.0.1:8080']);
    assert.equal(new URL(address).pathname,'/v1/ai/discovery');
    assert.deepEqual(body.customEndpoints,['http://127.0.0.1:8080']);
    assert.equal(res.downloadConsentRequired,true);
    assert.equal(res.hardware.architecture,'x86_64');
    assert.equal(res.runtimes[0].kind,'ollama');

    // Rejection on malformed response
    globalThis.fetch=async()=>new Response(JSON.stringify({...discoveryResponse,contractVersion:2}));
    await assert.rejects(client.aiDiscovery(),/incompatible/);
  }finally{globalThis.fetch=original;}

  const window=Object.getOwnPropertyDescriptor(globalThis,'window');let command='',args:unknown;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{__TAURI_INTERNALS__:{invoke:async(c:string,a:unknown)=>{command=c;args=a;return discoveryResponse;}}}});
  try{
    const nativeRes=await nativeClient().aiDiscovery();
    assert.equal(command,'ai_command');
    assert.deepEqual(args,{command:'discovery',request:{contractVersion:1,customEndpoints:undefined}});
    assert.equal(nativeRes.downloadConsentRequired,true);
  }finally{if(window)Object.defineProperty(globalThis,'window',window);else Reflect.deleteProperty(globalThis,'window');}
});

test('ask anansi HTTP/native operations use scoped routes and validated DTOs',async()=>{
  const original=globalThis.fetch;let address='';let body:Record<string,unknown>={};
  const askResponse={
    contractVersion:1,
    status:'answered' as const,
    answer:'According to [1], we adopt SQLite with FTS5.',
    citations:[
      {
        index:1,
        memoryId:'m'.repeat(32),
        title:'Project Aurora Decision',
        kind:'decision',
        sectionHeading:'# Architecture',
        lineNumber:12,
        snippet:'We adopt SQLite with FTS5 for local search.',
      },
    ],
    manifest:{
      runtimeKind:'ollama',
      endpoint:'http://127.0.0.1:11434',
      modelTag:'llama3.1:8b',
      sourceMemories:[
        {
          id:'m'.repeat(32),
          title:'Project Aurora Decision',
          kind:'decision',
        },
      ],
      characterCount:250,
      estimatedTokens:62,
      routingReason:'local-first offline inference',
      compiledPrompt:'You are ANANSI...',
    },
  };
  try{
    globalThis.fetch=async(url,options)=>{
      address=String(url);
      body=JSON.parse(options!.body as string);
      return new Response(JSON.stringify(askResponse));
    };
    const client=httpClient('http://127.0.0.1:1451','a'.repeat(64));
    const res=await client.askAnansi('w'.repeat(32),'What did we decide about search?',{
      runtimeEndpoint:'http://127.0.0.1:11434',
      modelTag:'llama3.1:8b',
      maxEvidenceItems:3,
    });
    assert.equal(new URL(address).pathname,'/v1/ai/ask');
    assert.equal(body.workspaceId,'w'.repeat(32));
    assert.equal(body.prompt,'What did we decide about search?');
    assert.equal(body.runtimeEndpoint,'http://127.0.0.1:11434');
    assert.equal(body.modelTag,'llama3.1:8b');
    assert.equal(body.maxEvidenceItems,3);
    assert.equal(res.status,'answered');
    assert.equal(res.citations.length,1);
    assert.equal(res.citations[0].title,'Project Aurora Decision');

    // Incompatible contract rejection
    globalThis.fetch=async()=>new Response(JSON.stringify({...askResponse,contractVersion:99}));
    await assert.rejects(client.askAnansi('w'.repeat(32),'Test'),/incompatible/);
  }finally{globalThis.fetch=original;}

  const window=Object.getOwnPropertyDescriptor(globalThis,'window');let command='',args:unknown;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{__TAURI_INTERNALS__:{invoke:async(c:string,a:unknown)=>{command=c;args=a;return askResponse;}}}});
  try{
    const nativeRes=await nativeClient().askAnansi('w'.repeat(32),'What is our deployment target?');
    assert.equal(command,'ai_command');
    assert.deepEqual(args,{command:'ask',request:{contractVersion:1,workspaceId:'w'.repeat(32),prompt:'What is our deployment target?'}});
    assert.equal(nativeRes.status,'answered');
    assert.equal(nativeRes.manifest.modelTag,'llama3.1:8b');
  }finally{if(window)Object.defineProperty(globalThis,'window',window);else Reflect.deleteProperty(globalThis,'window');}
});

test('hybrid search HTTP/native operations use scoped routes and validated DTOs',async()=>{
  const original=globalThis.fetch;let address='';let body:Record<string,unknown>={};
  const hybridResponse={
    contractVersion:1,
    results:[
      {
        memoryId:'m'.repeat(32),
        title:'Vector Search Strategy',
        kind:'decision',
        rrfScore:0.032,
        lexicalRank:1,
        semanticRank:2,
        sectionHeading:'# Vectors',
        lineNumber:42,
        snippet:'Pure Rust SIMD vector search.',
      },
    ],
  };
  try{
    globalThis.fetch=async(url,options)=>{
      address=String(url);
      body=JSON.parse(options!.body as string);
      return new Response(JSON.stringify(hybridResponse));
    };
    const client=httpClient('http://127.0.0.1:1451','a'.repeat(64));
    const res=await client.hybridSearch('w'.repeat(32),{query:'vector search',kind:'decision',limit:10});
    assert.equal(new URL(address).pathname,'/v1/ai/hybrid-search');
    assert.equal(body.workspaceId,'w'.repeat(32));
    assert.equal(body.query,'vector search');
    assert.equal(body.kind,'decision');
    assert.equal(body.limit,10);
    assert.equal(res.contractVersion,1);
    assert.equal(res.results.length,1);
    assert.equal(res.results[0].rrfScore,0.032);
    assert.equal(res.results[0].title,'Vector Search Strategy');

    globalThis.fetch=async()=>new Response(JSON.stringify({...hybridResponse,contractVersion:99}));
    await assert.rejects(client.hybridSearch('w'.repeat(32),{query:'test'}),/incompatible/);
  }finally{globalThis.fetch=original;}

  const window=Object.getOwnPropertyDescriptor(globalThis,'window');let command='',args:unknown;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{__TAURI_INTERNALS__:{invoke:async(c:string,a:unknown)=>{command=c;args=a;return hybridResponse;}}}});
  try{
    const nativeRes=await nativeClient().hybridSearch('w'.repeat(32),{query:'vector search'});
    assert.equal(command,'ai_command');
    assert.deepEqual(args,{command:'hybrid-search',request:{contractVersion:1,workspaceId:'w'.repeat(32),query:'vector search'}});
    assert.equal(nativeRes.results.length,1);
    assert.equal(nativeRes.results[0].title,'Vector Search Strategy');
  }finally{if(window)Object.defineProperty(globalThis,'window',window);else Reflect.deleteProperty(globalThis,'window');}
});

test('context compilation HTTP/native operations use scoped routes and validated DTOs',async()=>{
  const original=globalThis.fetch;let address='';let body:Record<string,unknown>={};
  const compiledContextResponse={
    contractVersion:1,
    systemPrompt:'You are ANANSI...',
    evidenceChunks:[
      {
        memoryId:'m'.repeat(32),
        title:'Vector Search Strategy',
        kind:'decision',
        sectionHeading:'# Vectors',
        lineNumber:42,
        content:'Pure Rust SIMD vector search.',
        tokenEstimate:8,
        chunkIndex:0,
      },
    ],
    citations:[
      {
        index:1,
        memoryId:'m'.repeat(32),
        title:'Vector Search Strategy',
        kind:'decision',
        sectionHeading:'# Vectors',
        lineNumber:42,
        snippet:'Pure Rust SIMD vector search.',
      },
    ],
    disclosureManifest:{
      runtimeKind:'ollama',
      endpoint:'http://127.0.0.1:11434',
      modelTag:'llama3.1:8b',
      sourceMemories:[
        {
          id:'m'.repeat(32),
          title:'Vector Search Strategy',
          kind:'decision',
        },
      ],
      characterCount:30,
      estimatedTokens:8,
      routingReason:'context compilation verification',
      compiledPrompt:'Pure Rust SIMD vector search.',
    },
    totalCharacters:30,
    totalTokens:8,
  };
  try{
    globalThis.fetch=async(url,options)=>{
      address=String(url);
      body=JSON.parse(options!.body as string);
      return new Response(JSON.stringify(compiledContextResponse));
    };
    const client=httpClient('http://127.0.0.1:1451','a'.repeat(64));
    const res=await client.compileContext('w'.repeat(32),'vector search',{maxBudgetChars:1000});
    assert.equal(new URL(address).pathname,'/v1/ai/context');
    assert.equal(body.workspaceId,'w'.repeat(32));
    assert.equal(body.userPrompt,'vector search');
    assert.equal(body.maxBudgetChars,1000);
    assert.equal(res.contractVersion,1);
    assert.equal(res.evidenceChunks.length,1);
    assert.equal(res.totalTokens,8);
    assert.equal(res.citations.length,1);

    globalThis.fetch=async()=>new Response(JSON.stringify({...compiledContextResponse,contractVersion:99}));
    await assert.rejects(client.compileContext('w'.repeat(32),'test'),/incompatible/);
  }finally{globalThis.fetch=original;}

  const window=Object.getOwnPropertyDescriptor(globalThis,'window');let command='',args:unknown;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{__TAURI_INTERNALS__:{invoke:async(c:string,a:unknown)=>{command=c;args=a;return compiledContextResponse;}}}});
  try{
    const nativeRes=await nativeClient().compileContext('w'.repeat(32),'vector search');
    assert.equal(command,'ai_command');
    assert.deepEqual(args,{command:'context',request:{contractVersion:1,workspaceId:'w'.repeat(32),userPrompt:'vector search'}});
    assert.equal(nativeRes.evidenceChunks.length,1);
    assert.equal(nativeRes.totalTokens,8);
  }finally{if(window)Object.defineProperty(globalThis,'window',window);else Reflect.deleteProperty(globalThis,'window');}
});

test('index embeddings HTTP/native operations use scoped routes and validated DTOs',async()=>{
  const original=globalThis.fetch;let address='';let body:Record<string,unknown>={};
  const indexResponse={
    contractVersion:1,
    model:'all-minilm:22m',
    indexedMemories:2,
    indexedChunks:4,
    dimension:384,
  };
  try{
    globalThis.fetch=async(url,options)=>{
      address=String(url);
      body=JSON.parse(options!.body as string);
      return new Response(JSON.stringify(indexResponse));
    };
    const client=httpClient('http://127.0.0.1:1451','a'.repeat(64));
    const res=await client.indexEmbeddings('w'.repeat(32),{
      model:'all-minilm:22m',
      endpoint:'http://127.0.0.1:11434',
    });
    assert.equal(new URL(address).pathname,'/v1/ai/index-embeddings');
    assert.equal(body.workspaceId,'w'.repeat(32));
    assert.equal(body.model,'all-minilm:22m');
    assert.equal(body.endpoint,'http://127.0.0.1:11434');
    assert.equal(res.indexedMemories,2);
    assert.equal(res.indexedChunks,4);
    assert.equal(res.dimension,384);

    globalThis.fetch=async()=>new Response(JSON.stringify({...indexResponse,contractVersion:99}));
    await assert.rejects(client.indexEmbeddings('w'.repeat(32)),/incompatible/);
  }finally{globalThis.fetch=original;}

  const window=Object.getOwnPropertyDescriptor(globalThis,'window');let command='',args:unknown;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{__TAURI_INTERNALS__:{invoke:async(c:string,a:unknown)=>{command=c;args=a;return indexResponse;}}}});
  try{
    const nativeRes=await nativeClient().indexEmbeddings('w'.repeat(32),{model:'all-minilm:22m'});
    assert.equal(command,'ai_command');
    assert.deepEqual(args,{command:'index-embeddings',request:{contractVersion:1,workspaceId:'w'.repeat(32),model:'all-minilm:22m'}});
    assert.equal(nativeRes.indexedChunks,4);
  }finally{if(window)Object.defineProperty(globalThis,'window',window);else Reflect.deleteProperty(globalThis,'window');}
});

test('evaluation validators enforce the rubric and save shapes', async () => {
  const { validRubricDoc, validEvaluationsSaveResponse } = await import('../packages/contracts/src/validators.mjs');
  const rubric = {
    name: 'Standard evaluation rubric',
    dimensions: [
      { key: 'problem-clarity', label: 'Problem clarity', description: 'How clear.', weight: 1 },
      { key: 'mvp-feasibility', label: 'MVP feasibility', description: 'How feasible.', weight: 2 },
    ],
  };
  assert.equal(validRubricDoc(rubric), true);
  assert.equal(validRubricDoc({ ...rubric, dimensions: [{ key: 'x' }] }), false, 'incomplete dimensions fail');
  const response = {
    contractVersion: 1,
    artifact: {
      artifactId: 'a'.repeat(32), projectId: 'p'.repeat(32), type: 'evaluation', version: 1,
      title: 'Evaluation: Idea set', timestamp: '2026-10-21T00:00:00Z',
      sourceReferences: ['artifact://x@v1'], generator: { kind: 'manual' },
      validationStatus: 'validated', privacy: 'private', contentHash: 'ab12',
    },
    body: '{}',
    alreadySaved: false,
  };
  assert.equal(validEvaluationsSaveResponse(response), true);
  assert.equal(validEvaluationsSaveResponse({ ...response, alreadySaved: 'no' }), false);
});
