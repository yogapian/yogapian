import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import {parseMetrics,probe,collectDiagnostics,summarizeLogs,makeSession,validSession,unpackHistory,sealHistory,openHistory,appendSample,readHistory} from '../server/monitor.js';
import {freshness,metricValue} from '../src/monitor/model.js';
import handler from '../api/monitor.js';
const env={MONITOR_PASSWORD:'a-test-password-at-least-16-characters'};
const empty=()=>({version:1,samples:[],incidents:[],notes:[]});
const good={ok:true,httpStatus:200,latencyMs:25,error:null};
function sample(at,ok=true){return {at:new Date(at).toISOString(),site:good,database:ok?good:{...good,ok:false,httpStatus:503}};}
function archive(object,method=8){
 const name=Buffer.from('health-history.json'),raw=Buffer.from(JSON.stringify(object)),bytes=method===8?deflateRawSync(raw):raw;
 const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(method,8);local.writeUInt32LE(bytes.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(name.length,26);
 const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(method,10);central.writeUInt32LE(bytes.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(name.length,28);
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,10);end.writeUInt32LE(central.length+name.length,12);end.writeUInt32LE(local.length+name.length+bytes.length,16);
 return Buffer.concat([local,name,bytes,central,name,end]);
}
test('metric allowlist drops personal/query labels and does not invent unavailable values',()=>{
 const result=parseMetrics('node_memory_MemTotal_bytes 1000\nnode_memory_MemAvailable_bytes 300\nnode_memory_SwapTotal_bytes 100\nnode_memory_SwapFree_bytes 40\npg_stat_database_numbackends{datname="private"} 3\nnode_cpu_seconds_total{cpu="0",mode="idle"} 20\nnode_cpu_seconds_total{cpu="1",mode="idle"} 30\nquery_count{query="private SQL"} 9');
 assert.equal(result.ramUsedBytes,700);assert.equal(result.swapUsedBytes,60);assert.equal(result.connections,3);assert.equal(result.cpuSeconds.idle,50);assert.equal(result.diskIoBalancePercent,null);assert.equal(result.maxConnections,null);assert(!JSON.stringify(result).includes('private'));
});
test('probe rejects SPA HTML as DB success and captures timeouts without raw errors',async()=>{
 assert.equal((await probe('https://example.com','database',async()=>new Response('<html>OK</html>'))).ok,false);
 assert.equal((await probe('https://example.com','database',async()=>new Response('{"status":"ok"}'))).ok,true);
 const fail=await probe('https://example.com','database',async()=>{throw new DOMException('secret URL','TimeoutError')});assert.equal(fail.error,'timeout');assert(!JSON.stringify(fail).includes('secret'));
});
test('collector returns partial results if metrics/log permissions are unavailable',async()=>{
 const calls=[];
 const result=await collectDiagnostics({SUPABASE_MANAGEMENT_TOKEN:'secret'},async url=>{calls.push(url);if(url.includes('metrics')||url.includes('/logs?'))return new Response('sensitive error',{status:403});return new Response(JSON.stringify(url.includes('/health?')?[{name:'db',status:'ACTIVE_HEALTHY'}]:{status:'ACTIVE_HEALTHY'}));});
 assert.equal(result.dbStatus,'ACTIVE_HEALTHY');assert.equal(result.metrics,null);assert.equal(result.metricsError,'http_403');assert.equal(result.logsError,'http_403');assert(!calls.some(url=>url.includes('/restart')||url.includes('/database/query')));assert(!JSON.stringify(result).includes('sensitive'));
});
test('log export contains categories only, never SQL or arbitrary server messages',()=>{
 const result=summarizeLogs([{timestamp:'2026-12-03T00:00:00Z',event_message:'canceling statement due to statement timeout: SELECT private_member'},{timestamp:'2026-12-03T00:00:00Z',event_message:'private_member details'}]);
 assert.equal(result.length,1);assert.equal(result[0].category,'timeout');assert(!JSON.stringify(result).includes('private'));
});
test('encrypted history remains private in public artifacts and detects tampering',()=>{
 const data=appendSample(empty(),sample(1000000));const envelope=sealHistory(data,'secret');
 assert(!JSON.stringify(envelope).includes('httpStatus'));assert.deepEqual(openHistory(envelope,'secret'),data);
 assert.throws(()=>openHistory(envelope,'wrong'));assert.throws(()=>openHistory({...envelope,tag:Buffer.alloc(16).toString('base64')},'secret'));
 for(const method of [0,8])assert.deepEqual(openHistory(unpackHistory(archive(envelope,method)),'secret'),data);
 assert.throws(()=>unpackHistory(Buffer.from('not zip')));
});
test('GitHub signed artifact download never receives the GitHub token',async()=>{
 const data=empty(),encrypted=sealHistory(data,'secret');const seen=[];
 const result=await readHistory('github-token','secret',async(url,options)=>{seen.push({url:String(url),options});if(String(url).includes('?name='))return new Response(JSON.stringify({artifacts:[{id:1,workflow_run:{head_branch:'main'},size_in_bytes:100}]}));if(String(url).endsWith('/zip'))return new Response(null,{status:302,headers:{location:'https://storage.blob.core.windows.net/artifact.zip'}});return new Response(archive(encrypted));});
 assert.deepEqual(result,data);assert.equal(seen[2].options.headers,undefined);
});
test('incident boundaries preserve observation uncertainty, recovery and monitoring gaps',()=>{
 const history=empty();appendSample(history,sample(1000000));appendSample(history,sample(1300000,false));appendSample(history,sample(1600000,false));appendSample(history,sample(2800000));
 assert.equal(history.incidents.length,1);assert.equal(history.incidents[0].observations,2);assert.equal(history.incidents[0].lastHealthyAt,new Date(1000000).toISOString());assert.equal(history.incidents[0].recoveredAt,new Date(2800000).toISOString());assert.equal(history.incidents[0].hasMonitoringGap,true);
 assert.equal(freshness(history.samples.at(-1),4000000),'stale');assert.equal(freshness(null),'empty');assert.throws(()=>appendSample(history,sample(1000000)));
});
test('session is signed, expires, and is invalidated by password rotation',()=>{
 const now=1000000000,cookie=`yoga_monitor=${makeSession(env,now)}`;
 assert.equal(validSession(cookie,env,now),true);assert.equal(validSession(cookie+'bad',env,now),false);assert.equal(validSession(cookie,env,now+9*3600000),false);assert.equal(validSession(cookie,{MONITOR_PASSWORD:'another-password-123456789'},now),false);
});
test('CPU counter reset or collection gap does not produce a misleading percentage',()=>{
 const before={at:new Date(1000000).toISOString(),diagnostics:{metrics:{cpuSeconds:{idle:100,user:20,iowait:10}}}};
 const after={at:new Date(1300000).toISOString(),diagnostics:{metrics:{cpuSeconds:{idle:180,user:30,iowait:20}}}};
 assert.equal(metricValue(after,before,'cpu'),20);assert.equal(metricValue(after,before,'iowait'),10);
 assert.equal(metricValue({...after,at:new Date(4000000).toISOString()},before,'cpu'),null);
 assert.equal(metricValue(before,after,'cpu'),null);
});
test('monitor API enforces auth and origin before accessing GitHub',async t=>{
 const oldEnv={...process.env},oldFetch=globalThis.fetch;t.after(()=>{process.env=oldEnv;globalThis.fetch=oldFetch;});Object.assign(process.env,env);let fetches=0;globalThis.fetch=async()=>{fetches++;throw Error('not expected');};
 async function call(method,body,headers={}){let code,data,responseHeaders={};await handler({method,body,headers},{setHeader(k,v){responseHeaders[k]=v},status(n){code=n;return this},json(v){data=v}});return {code,data,responseHeaders};}
 assert.equal((await call('GET')).code,401);assert.equal((await call('POST',{operation:'login',password:env.MONITOR_PASSWORD},{origin:'https://evil.example'})).code,403);
 const ok=await call('POST',{operation:'login',password:env.MONITOR_PASSWORD},{origin:'https://yogapian.vercel.app'});assert.equal(ok.code,200);assert.match(ok.responseHeaders['Set-Cookie'],/HttpOnly; Secure; SameSite=Strict/);assert.equal(fetches,0);
});
