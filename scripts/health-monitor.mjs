import fs from 'node:fs/promises';
import { readHistory, sealHistory, appendSample, probe, APP_ORIGIN } from '../server/monitor.js';

// Invoked only by Actions; all persistent evidence lives outside the production DB.
async function main() {
  const token=process.env.GITHUB_TOKEN;
  if(!process.env.RECOVERY_SECRET) throw Error('RECOVERY_SECRET is required to encrypt history');
  if(!token || !process.env.GITHUB_RUN_ID) throw Error('Run in GitHub Actions');
  let history,restoreError=null;
  try { history=await readHistory(token,process.env.RECOVERY_SECRET); }
  catch(error) {
    restoreError='previous_history_unavailable';
    history={version:1,samples:[],incidents:[],notes:[],updatedAt:null};
    console.warn('Previous history cannot be read; keeping this run as a separate sample, not replacing the history.');
  }
  const started=Date.now();
  const diagnostic=async()=>{
    if(!process.env.RECOVERY_SECRET) return {diagnosticsError:'not_configured'};
    try {
      const r=await fetch(`${APP_ORIGIN}/api/diagnostics`,{method:'POST',headers:{Authorization:`Bearer ${process.env.RECOVERY_SECRET}`},signal:AbortSignal.timeout(40_000),redirect:'error'});
      if(!r.ok) return {diagnosticsError:`http_${r.status}`};
      return {diagnostics:await r.json()};
    } catch {return {diagnosticsError:'unavailable'};}
  };
  const [site,database,details]=await Promise.all([probe(APP_ORIGIN,'site'),probe(`${APP_ORIGIN}/api/health`,'database'),diagnostic()]);
  const sample={at:new Date(started).toISOString(),site,database,...details,runUrl:`https://github.com/yogapian/yogapian/actions/runs/${process.env.GITHUB_RUN_ID}`};
  appendSample(history,sample);
  // Only collection availability goes to public Actions logs, never measurements or log contents.
  console.log('Diagnostic collection:', JSON.stringify({
    endpoint:details.diagnosticsError||'ok',
    project:details.diagnostics?.projectError||null,
    services:details.diagnostics?.serviceError||null,
    metrics:details.diagnostics?.metricsError||null,
    logs:details.diagnostics?.logsError||null,
    metricsAvailable:Object.values(details.diagnostics?.metrics||{}).some(v=>v!==null),
  }));
  const manual=process.env.MANUAL_RESTART_AT?.trim();
  if(manual) {
    const time=Date.parse(manual);
    if(!/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(manual) || !Number.isFinite(time) || time>Date.now()+60_000 || time<Date.now()-7*86400_000) {
      console.warn('Invalid restart time; preserving this health sample without a restart note.');
      process.exitCode=1;
    } else history.notes=[...(history.notes||[]),{at:new Date(time).toISOString(),type:'manual_restart',recordedAt:sample.at,source:'operator_report'}].slice(-300);
  }
  const file=restoreError?'health-sample.json':'health-history.json';
  await fs.writeFile(file,JSON.stringify(sealHistory(history,process.env.RECOVERY_SECRET)));
  if(process.env.GITHUB_STEP_SUMMARY) await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,`## 서버 상태 기록\n- 사이트: ${site.ok?'정상':'실패'} (${site.httpStatus??site.error})\n- DB 연결: ${database.ok?'정상':'실패'} (${database.httpStatus??database.error})\n- 진단 수집: ${details.diagnostics?'응답 수신':'실패'}\n- 자동 재부팅: 하지 않음\n- [모니터링 페이지](${APP_ORIGIN}/monitor)\n`);
  if(restoreError) process.exitCode=1;
  if(!site.ok || !database.ok || details.diagnosticsError) process.exitCode=1;
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
