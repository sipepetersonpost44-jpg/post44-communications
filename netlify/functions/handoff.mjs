// POST /api/handoff — the only route from the workspace to Make (and later OptiSigns).
// Rules: workspace key required; item must be approved by a named person; only whitelisted fields are passed on
// (internal notes can't travel); TEST MODE unless a production deploy explicitly sets HANDOFF_MODE=live.
import { json, checkKey, forbidden, mayHandoff, liveHandoff } from '../lib/common.mjs';

const KINDS = {
  'email-draft': { env: 'MAKE_WEBHOOK_EMAIL', label: 'Constant Contact draft (via Make)', fields: { subject: 200, weekOf: 10, name: 120, html: 400000 } },
  'facebook-queue': { env: 'MAKE_WEBHOOK_FACEBOOK', label: 'Comms Queue row for Facebook (via Make)', fields: { date: 10, text: 5000 } },
  'drive-graphic': { env: 'MAKE_WEBHOOK_DRIVE', label: 'Google Drive graphics folder (via Make)', fields: { filename: 120, format: 20, pngBase64: 4200000 } },
  'optisigns-slide': { env: null, label: 'OptiSigns test playlist (direct API)', fields: { filename: 120, pngBase64: 4200000 } }
};

export function cleanItem(kind, item) {
  const spec = KINDS[kind]; const out = {}; const problems = [];
  for (const [k, max] of Object.entries(spec.fields)) {
    const v = item?.[k];
    if (typeof v !== 'string' || !v.trim()) { problems.push(`${k} is missing`); continue; }
    if (v.length > max) { problems.push(`${k} is too long`); continue; }
    out[k] = v;
  }
  if (kind === 'email-draft' && out.html && /<script/i.test(out.html)) problems.push('html contains a script');
  if (out.date && !/^\d{4}-\d{2}-\d{2}$/.test(out.date)) problems.push('date must be YYYY-MM-DD');
  if (out.weekOf && !/^\d{4}-\d{2}-\d{2}$/.test(out.weekOf)) problems.push('weekOf must be YYYY-MM-DD');
  if (out.pngBase64 && !/^[A-Za-z0-9+/=]+$/.test(out.pngBase64)) problems.push('picture data is not valid');
  return { out, problems };
}

export default async (req,context) => {
  if (req.method !== 'POST') return json(405, { status: 'error', message: 'Use POST.' });
  const auth = checkKey(req); if (!auth.ok) return json(auth.status, auth.body);
  if(!mayHandoff(auth.role)) return forbidden();
  let body; try { body = await req.json(); } catch { return json(400, { status: 'error', message: 'Not valid JSON.' }); }
  const spec = KINDS[body?.kind];
  if (!spec) return json(400, { status: 'error', message: 'Unknown hand-off type.' });
  const by = String(body?.approval?.by || '').trim(), at = String(body?.approval?.at || '');
  if (!by || by.length > 60 || Number.isNaN(Date.parse(at))) return json(403, { status: 'not-approved', message: 'Only items approved by a named officer can be handed off.' });
  const { out, problems } = cleanItem(body.kind, body.item);
  if (problems.length) return json(400, { status: 'error', message: problems.join('; ') });
  const payload = { source: 'post44-workspace', kind: body.kind, draftOnly: true, approvedBy: by, approvedAt: at, item: out };
  const summary = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, k === 'html' || k === 'pngBase64' ? `${v.length} characters` : v]));

  if (!liveHandoff(context)) {
    return json(200, { status: 'test-mode', destination: spec.label, message: 'Test mode: nothing was sent.', wouldSend: { kind: body.kind, draftOnly: true, approvedBy: by, item: summary } });
  }
  if (!spec.env) return json(501, { status: 'not-built', message: `${spec.label} is not switched on yet.` });
  const hook = process.env[spec.env] || '', key = process.env.MAKE_API_KEY || '';
  if (!/^https:\/\/hook\.[a-z0-9]+\.make\.com\//.test(hook) || key.length < 16) return json(503, { status: 'not-configured', message: `${spec.label} is not configured on the server.` });
  let res;
  try { res = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json', 'x-make-apikey': key }, body: JSON.stringify(payload), redirect: 'error', signal: AbortSignal.timeout(15000) }); }
  catch { return json(502, { status: 'unreachable', message: 'Make did not respond. Nothing was confirmed; check the Comms Queue before retrying.' }); }
  if (!res.ok) return json(502, { status: 'make-error', message: `Make returned ${res.status}.` });
  return json(200, { status: 'handed-off', destination: spec.label, message: 'Handed to Make. It is not published until Make reports back.' });
};

export const config = { path: '/api/handoff' };
