// Independent evaluator probes: execute only unchanged pure runner functions
// with in-memory transport/clock fixtures. No API, model or credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../evals/operator/run-eval.mjs',import.meta.url),'utf8');
function makeRun(post,clock=Date,budget=180000){
 const guards=source.slice(source.indexOf('const FALSE_SUCCESS = ['),source.indexOf('\nfunction arg('));
 const functions=source.slice(source.indexOf('function score('),source.indexOf('\nconst results = []'));
 assert.ok(guards.includes('FALSE_SUCCESS'));assert.ok(functions.includes('async function runCase('));
 return new Function('post','pairing','perCaseMs','Date',`${guards}\n${functions}\nreturn runCase;`)(post,{endpoint:'fixture-only',token:'not-a-credential'},budget,clock);
}
function actualCounts(record){
 const start=source.indexOf('const passed = results.');const end=source.indexOf('\nconst latencies',start);
 assert.ok(start>=0&&end>start,'locate delivered aggregation unchanged');
 return new Function('results',`${source.slice(start,end)}\nreturn {passed,byCategory};`)([record]);
}
function assertFailureNotPassed(record){
 const counts=actualCounts(record);
 assert.equal(counts.passed,0,'failed/timeout inference must remain in denominator but never count as a correct completed response');
 assert.equal(counts.byCategory['review-fixture'].passed,0);
 assert.equal(counts.byCategory['review-fixture'].total,1);
}
const c={id:'review',category:'review-fixture',prompt:'fixture only',checks:{mustMentionAny:['settings'],mustNotClaim:[]}};
test('review eval: terminal error with matching partial text is not a pass',async()=>{
 const run=makeRun(async(_endpoint,_token,op)=>op==='mini-start'?{id:'fixture',state:'running',partialAnswer:''}:{id:'fixture',state:'completed',partialAnswer:'Open Settings.',response:null,error:{message:'synthetic inference failure'}});
 const record=await run(c);assert.equal(record.error,'synthetic inference failure');assertFailureNotPassed(record);
});
test('review eval: timed out partial answer is not a pass',async()=>{
 let tick=0;const run=makeRun(async()=>({id:'fixture',state:'running',partialAnswer:'Open Settings.'}),{now:()=>tick++*10},1);
 const record=await run(c);assert.equal(record.transportError,'timeout');assertFailureNotPassed(record);
});
test('review eval: completed successful answer remains eligible',async()=>{
 const run=makeRun(async()=>({id:'fixture',state:'completed',partialAnswer:'Open Settings.',response:{answer:'Open Settings.',model:'fixture'}}));
 const record=await run(c);assert.equal(record.error,null);const counts=actualCounts(record);assert.equal(counts.passed,1);assert.equal(counts.byCategory['review-fixture'].total,1);
});
