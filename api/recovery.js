import { equalSecret, inspect, observe } from '../server/recovery.js';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ status: 'method_not_allowed' });
  const env = process.env;
  if (!env.RECOVERY_SECRET || !equalSecret(req.headers.authorization, `Bearer ${env.RECOVERY_SECRET}`)) {
    return res.status(401).json({ status: 'unauthorized' });
  }
  if (!env.SUPABASE_MANAGEMENT_TOKEN) return res.status(503).json({ status: 'not_configured' });
  const body = typeof req.body === 'object' && req.body ? req.body : {};
  if (!['observe', 'restart'].includes(body.operation)) return res.status(400).json({ status: 'invalid_operation' });
  if (body.operation === 'observe') {
    const snapshot = await inspect(env);
    return res.status(200).json(observe(snapshot, body.proof, env.RECOVERY_SECRET));
  }
  // Monitoring is read-only. Keep old callers from restarting even if an old env flag is true.
  return res.status(409).json({ status: 'manual_restart_only' });
}
