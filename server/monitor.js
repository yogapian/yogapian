import { createHmac, createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { equalSecret, PROJECT_REF, APP_ORIGIN } from './recovery.js';

export const REPOSITORY = 'yogapian/yogapian';
export const HISTORY_NAME = 'health-history';
export const STALE_MS = 15 * 60_000;
export const MAX_ARCHIVE_BYTES = 8 * 1024 * 1024;
export const SESSION_SECONDS = 8 * 3600;
const ALLOWED_METRICS = new Set([
  'node_memory_MemTotal_bytes','node_memory_MemAvailable_bytes','node_memory_MemFree_bytes',
  'node_memory_Buffers_bytes','node_memory_Cached_bytes','node_memory_SwapTotal_bytes','node_memory_SwapFree_bytes',
  'node_memory_Committed_AS_bytes','node_memory_CommitLimit_bytes','node_cpu_seconds_total',
  'node_disk_read_bytes_total','node_disk_written_bytes_total','node_vmstat_pswpin','node_vmstat_pswpout',
  'pg_stat_database_numbackends','pg_settings_max_connections','pg_postmaster_start_time_seconds',
]);

// Keep only numeric, aggregate host metrics; never retain user/database/query labels.
export function parseMetrics(text) {
  const values = {}, cpu = {};
  for(const line of text.split('\n')) {
    const m = line.match(/^([a-zA-Z_:][\w:]*)(?:\{(.*)\})?\s+([-+\d.eE]+)(?:\s+\d+)?\s*$/);
    if(!m || !ALLOWED_METRICS.has(m[1])) continue;
    const value = Number(m[3]); if(!Number.isFinite(value) || value < 0) continue;
    if(m[1] === 'node_cpu_seconds_total') {
      const mode = m[2]?.match(/(?:^|,)\s*mode="(idle|iowait|user|nice|system|irq|softirq|steal)"/)?.[1];
      if(mode) cpu[mode] = (cpu[mode] || 0) + value;
    } else values[m[1]] = (values[m[1]] ?? 0) + value;
  }
  const get = n => values[n] ?? null;
  const difference = (a,b) => get(a) === null || get(b) === null ? null : Math.max(0,get(a)-get(b));
  return {
    ramTotalBytes:get('node_memory_MemTotal_bytes'),
    ramUsedBytes:difference('node_memory_MemTotal_bytes','node_memory_MemAvailable_bytes'),
    swapUsedBytes:difference('node_memory_SwapTotal_bytes','node_memory_SwapFree_bytes'),
    committedBytes:get('node_memory_Committed_AS_bytes'), commitLimitBytes:get('node_memory_CommitLimit_bytes'),
    connections:get('pg_stat_database_numbackends'), maxConnections:get('pg_settings_max_connections'),
    dbStartedAtSeconds:get('pg_postmaster_start_time_seconds'),
    cpuSeconds:Object.keys(cpu).length ? cpu : null,
    diskReadBytes:get('node_disk_read_bytes_total'), diskWrittenBytes:get('node_disk_written_bytes_total'),
    swapInPages:get('node_vmstat_pswpin'),swapOutPages:get('node_vmstat_pswpout'),
    // The documented Prometheus endpoint does not guarantee a disk burst balance metric.
    diskIoBalancePercent:null,
  };
}

export async function boundedText(response, limit=2*1024*1024) {
  if(Number(response.headers.get('content-length')) > limit) throw Error('response_too_large');
  const reader=response.body.getReader(); const chunks=[]; let size=0;
  try {
    for(;;) { const {done,value}=await reader.read(); if(done) break;
      size+=value.length; if(size>limit) throw Error('response_too_large'); chunks.push(Buffer.from(value)); }
  } finally { await reader.cancel().catch(()=>{}); }
  return Buffer.concat(chunks);
}

export async function probe(url, kind, fetchFn=fetch) {
  const start=Date.now();
  try {
    const r=await fetchFn(url,{signal:AbortSignal.timeout(12_000),cache:'no-store',redirect:'error'});
    const body=(await boundedText(r,256*1024)).toString();
    let valid=false;
    if(kind==='database') { try { valid=JSON.parse(body).status==='ok'; } catch {} }
    else valid=body.includes('id="root"') && body.includes('/assets/');
    return {ok:r.ok && valid,httpStatus:r.status,latencyMs:Date.now()-start,error:r.ok&&!valid?'unexpected_response':r.ok?null:`http_${r.status}`};
  } catch(e) { return {ok:false,httpStatus:null,latencyMs:Date.now()-start,error:e.name==='TimeoutError'?'timeout':'network_error'}; }
}

async function management(path, token, fetchFn, asText=false) {
  if(!token) return {ok:false,error:'not_configured'};
  try {
    const r=await fetchFn(`https://api.supabase.com/v1/projects/${PROJECT_REF}${path}`,{
      headers:{Authorization:`Bearer ${token.trim()}`},signal:AbortSignal.timeout(12_000),cache:'no-store',redirect:'error'});
    if(!r.ok) return {ok:false,error:`http_${r.status}`};
    const body=(await boundedText(r)).toString();
    return {ok:true,data:asText?body:JSON.parse(body)};
  } catch { return {ok:false,error:'unavailable'}; }
}

export function summarizeLogs(rows) {
  const categories=[['out_of_memory',/out of memory|oom|cannot allocate memory/i],['timeout',/statement timeout/i],
    ['shutdown',/administrator command|shutting down|shutdown request/i],['recovery',/recovery mode|redo starts|ready to accept connections/i],
    ['connections',/too many clients|too many connections|remaining connection slots/i],['disk',/no space left|input\/output error/i]];
  return rows.slice(0,200).flatMap(row=>{
    const category=categories.find(([,pattern])=>pattern.test(String(row.event_message||'')))?.[0];
    const stamp=String(row.timestamp||'');
    const time=Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(stamp)?stamp:stamp+'Z');
    return category && Number.isFinite(time)?[{at:new Date(time).toISOString(),category}]:[];
  }).slice(0,20);
}

export async function collectDiagnostics(env, fetchFn=fetch, now=Date.now()) {
  const token=env.SUPABASE_MANAGEMENT_TOKEN;
  const [project,services,metrics]=await Promise.all([
    management('',token,fetchFn), management('/health?services=db',token,fetchFn),
    management('/analytics/endpoints/metrics',token,fetchFn,true),
  ]);
  const db=services.ok && Array.isArray(services.data)?services.data.find(s=>s.name==='db'):null;
  const safeStatus=s=>typeof s==='string' && /^[A-Z_]{1,48}$/.test(s)?s:'UNKNOWN';
  // Fixed log query against the log service; never execute SQL on the production DB.
  const params=new URLSearchParams({
    sql:"SELECT timestamp, event_message FROM logs WHERE source = 'postgres_logs' AND log_attributes['parsed.error_severity'] IN ('ERROR', 'FATAL', 'PANIC') ORDER BY timestamp DESC LIMIT 200",
    iso_timestamp_start:new Date(now-15*60_000).toISOString(),iso_timestamp_end:new Date(now).toISOString(),
  });
  const logs=await management(`/analytics/endpoints/logs?${params}`,token,fetchFn);
  const logsValid=logs.ok && !logs.data.error && Array.isArray(logs.data.result);
  return {at:new Date(now).toISOString(),projectStatus:safeStatus(project.data?.status),dbStatus:safeStatus(db?.status),
    metrics:metrics.ok?parseMetrics(metrics.data):null,metricsError:metrics.ok?null:metrics.error,
    projectError:project.ok?null:project.error,serviceError:services.ok?null:services.error,
    logEvents:logsValid?summarizeLogs(logs.data.result):[],logsError:logsValid?null:logs.error||'unsupported_response'};
}

export function makeSession(env,now=Date.now()) {
  const expires=String(Math.floor(now/1000)+SESSION_SECONDS);
  return `${expires}.${createHmac('sha256',env.MONITOR_PASSWORD).update(`monitor-session:${expires}`).digest('base64url')}`;
}
export function validSession(cookie,env,now=Date.now()) {
  if(!env.MONITOR_PASSWORD || env.MONITOR_PASSWORD.length<16) return false;
  const value=String(cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('yoga_monitor='))?.slice(13);
  if(!value) return false;
  const [expiry,mac,extra]=value.split('.'); const seconds=Number(expiry);
  if(extra || !/^\d+$/.test(expiry) || seconds<=now/1000 || seconds>now/1000+SESSION_SECONDS) return false;
  return equalSecret(mac,createHmac('sha256',env.MONITOR_PASSWORD).update(`monitor-session:${expiry}`).digest('base64url'));
}

// GitHub artifacts are ZIPs. Read only the expected entry; bounded output prevents ZIP bombs.
export function unpackHistory(zip) {
  if(zip.length>MAX_ARCHIVE_BYTES) throw Error('archive_too_large');
  let end=-1;
  for(let i=zip.length-22;i>=Math.max(0,zip.length-65557);i--) if(zip.readUInt32LE(i)===0x06054b50){end=i;break;}
  if(end<0) throw Error('invalid_archive');
  let pos=zip.readUInt32LE(end+16); const count=zip.readUInt16LE(end+10);
  for(let i=0;i<count;i++) {
    if(pos+46>zip.length || zip.readUInt32LE(pos)!==0x02014b50) throw Error('invalid_archive');
    const method=zip.readUInt16LE(pos+10),size=zip.readUInt32LE(pos+20),rawSize=zip.readUInt32LE(pos+24);
    const nameSize=zip.readUInt16LE(pos+28),extraSize=zip.readUInt16LE(pos+30),commentSize=zip.readUInt16LE(pos+32),offset=zip.readUInt32LE(pos+42);
    const name=zip.subarray(pos+46,pos+46+nameSize).toString(); pos+=46+nameSize+extraSize+commentSize;
    if(name!=='health-history.json') continue;
    if(rawSize>MAX_ARCHIVE_BYTES || offset+30>zip.length || zip.readUInt32LE(offset)!==0x04034b50) throw Error('invalid_archive');
    const start=offset+30+zip.readUInt16LE(offset+26)+zip.readUInt16LE(offset+28);
    if(start+size>zip.length) throw Error('invalid_archive');
    const bytes=zip.subarray(start,start+size);
    const data=method===0?bytes:method===8?inflateRawSync(bytes,{maxOutputLength:MAX_ARCHIVE_BYTES}):null;
    if(!data || data.length!==rawSize) throw Error('invalid_archive');
    return JSON.parse(data.toString());
  }
  throw Error('history_missing');
}
export function validateHistory(value) {
  if(value?.version!==1 || !Array.isArray(value.samples) || !Array.isArray(value.incidents) || value.samples.length>2200 || value.incidents.length>300) throw Error('invalid_history');
  return value;
}
// Public repositories expose artifacts to signed-in readers: encrypt before upload.
function historyKey(secret) {
  if(!secret) throw Error('history_key_not_configured');
  return createHash('sha256').update(`yogapian-monitor-v1:${secret}`).digest();
}
export function sealHistory(history,secret) {
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',historyKey(secret),iv);
  const data=Buffer.concat([cipher.update(JSON.stringify(validateHistory(history))),cipher.final()]);
  return {version:1,encryption:'aes-256-gcm',iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')};
}
export function openHistory(envelope,secret) {
  if(envelope?.encryption!=='aes-256-gcm') throw Error('invalid_history');
  const decipher=createDecipheriv('aes-256-gcm',historyKey(secret),Buffer.from(envelope.iv,'base64'));
  decipher.setAuthTag(Buffer.from(envelope.tag,'base64'));
  return validateHistory(JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.data,'base64')),decipher.final()]).toString()));
}
export async function readHistory(token, secret, fetchFn=fetch) {
  if(!token) throw Error('github_not_configured');
  const headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
  const list=await fetchFn(`https://api.github.com/repos/${REPOSITORY}/actions/artifacts?name=${HISTORY_NAME}&per_page=100`,{headers,signal:AbortSignal.timeout(12_000),cache:'no-store'});
  if(!list.ok) throw Error(`github_http_${list.status}`);
  const body=JSON.parse((await boundedText(list)).toString());
  const artifact=body.artifacts?.filter(a=>!a.expired && a.workflow_run?.head_branch==='main').sort((a,b)=>b.id-a.id)[0];
  if(!artifact) return {version:1,samples:[],incidents:[],notes:[],updatedAt:null};
  if(artifact.size_in_bytes>MAX_ARCHIVE_BYTES) throw Error('archive_too_large');
  // Fetch signed download URL without forwarding the GitHub credential across origins.
  const response=await fetchFn(`https://api.github.com/repos/${REPOSITORY}/actions/artifacts/${artifact.id}/zip`,{headers,redirect:'manual',signal:AbortSignal.timeout(12_000)});
  if(response.status!==302) throw Error(`artifact_http_${response.status}`);
  const location=new URL(response.headers.get('location'));
  if(location.protocol!=='https:' || !(/(^|\.)blob\.core\.windows\.net$|(^|\.)githubusercontent\.com$/.test(location.hostname))) throw Error('invalid_download_host');
  const download=await fetchFn(location,{signal:AbortSignal.timeout(12_000),redirect:'error'});
  if(!download.ok) throw Error(`download_http_${download.status}`);
  return openHistory(unpackHistory(await boundedText(download,MAX_ARCHIVE_BYTES)),secret);
}

export function appendSample(history,sample) {
  validateHistory(history);
  const previous=history.samples.at(-1), at=Date.parse(sample.at);
  if(!Number.isFinite(at) || (previous && at<=Date.parse(previous.at))) throw Error('invalid_sample_order');
  sample.gapBeforeMs=previous?at-Date.parse(previous.at):null;
  const bad=!sample.site.ok || !sample.database.ok;
  sample.status=bad?'down':'ok';
  const open=history.incidents.find(i=>!i.recoveredAt);
  if(bad && !open) history.incidents.push({id:sample.at,detectedAt:sample.at,lastHealthyAt:previous?.status==='ok'?previous.at:null,recoveredAt:null,observations:1,hasMonitoringGap:sample.gapBeforeMs>STALE_MS});
  else if(bad && open) {open.observations++;open.hasMonitoringGap ||= sample.gapBeforeMs>STALE_MS;}
  else if(!bad && open) {open.recoveredAt=sample.at;open.hasMonitoringGap ||= sample.gapBeforeMs>STALE_MS;}
  history.samples.push(sample);
  history.samples=history.samples.filter(s=>at-Date.parse(s.at)<7*86400_000).slice(-2100);
  history.incidents=history.incidents.filter(i=>!i.recoveredAt || at-Date.parse(i.recoveredAt)<90*86400_000).slice(-300);
  history.updatedAt=sample.at;
  return history;
}
export { APP_ORIGIN };
