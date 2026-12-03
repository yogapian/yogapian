import { makeSession, validSession, readHistory, SESSION_SECONDS, STALE_MS } from '../server/monitor.js';
import { equalSecret, APP_ORIGIN } from '../server/recovery.js';
export const config={maxDuration:60};
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const env=process.env;
  if(!['GET','POST'].includes(req.method)) return res.status(405).json({error:'method_not_allowed'});
  if(!env.MONITOR_PASSWORD || env.MONITOR_PASSWORD.length<16) return res.status(503).json({error:'monitor_password_not_configured'});
  if(req.method==='POST') {
    // Same-origin forms only; no CORS grants and no credentials in URLs.
    if(req.headers.origin!==APP_ORIGIN) return res.status(403).json({error:'invalid_origin'});
    const body=typeof req.body==='object' && req.body ? req.body : {};
    if(body.operation==='logout') {
      res.setHeader('Set-Cookie','yoga_monitor=; Path=/api/monitor; HttpOnly; Secure; SameSite=Strict; Max-Age=0');
      return res.status(200).json({ok:true});
    }
    if(body.operation!=='login') return res.status(400).json({error:'invalid_operation'});
    if(typeof body.password!=='string' || body.password.length>256 || !equalSecret(body.password,env.MONITOR_PASSWORD)) return res.status(401).json({error:'invalid_password'});
    res.setHeader('Set-Cookie',`yoga_monitor=${makeSession(env)}; Path=/api/monitor; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_SECONDS}`);
    return res.status(200).json({ok:true});
  }
  if(!validSession(req.headers.cookie,env)) return res.status(401).json({error:'unauthorized'});
  try {
    const history=await readHistory(env.MONITOR_GITHUB_TOKEN,env.RECOVERY_SECRET);
    const last=history.samples.at(-1);
    return res.status(200).json({...history,stale:!last || Date.now()-Date.parse(last.at)>STALE_MS,checkedAt:new Date().toISOString()});
  } catch(error) {
    const safe=/^(github_not_configured|github_http_\d+|artifact_http_\d+|download_http_\d+|invalid_archive|history_missing|invalid_history|archive_too_large|invalid_download_host)$/.test(error.message)?error.message:'history_unavailable';
    return res.status(503).json({error:safe});
  }
}
