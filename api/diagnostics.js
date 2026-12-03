import { collectDiagnostics } from '../server/monitor.js';
import { equalSecret } from '../server/recovery.js';
export const config={maxDuration:60};
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST') return res.status(405).json({error:'method_not_allowed'});
  if(!process.env.RECOVERY_SECRET || !equalSecret(req.headers.authorization,`Bearer ${process.env.RECOVERY_SECRET}`)) return res.status(401).json({error:'unauthorized'});
  try { return res.status(200).json(await collectDiagnostics(process.env)); }
  catch { return res.status(503).json({error:'diagnostics_unavailable'}); }
}
