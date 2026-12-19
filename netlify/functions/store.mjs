// /api/store — Post 44's shared workspace data, kept in the Post 44 Comms Queue Google Sheet.
//   GET                      → workspace records (Workspace tab) + Queue rows (no notes column)
//   POST {action:'save'}     → save changed records; refuses a record someone else changed since you loaded it
//   POST {action:'queue'}    → add or update one Queue row (the tab the Make publisher reads). Never marks anything Published.
// Values are written RAW so nothing typed can become a spreadsheet formula.
import { json, checkKey } from '../lib/common.mjs';
import { sheets, googleConfigured, GoogleError } from '../lib/google.mjs';

const WS = 'Workspace';
const WS_HEAD = ['Key', 'Type', 'Data (JSON)', 'Updated at', 'Updated by'];
const Q_COLS = ['rowId', 'type', 'created', 'date', 'title', 'datetime', 'location', 'draft', 'image', 'status', 'notes', 'publishedAt', 'postId', 'teamupId'];
const KEY_RE = /^(settings|event|social|review):[A-Za-z0-9:_\-#@.]{1,120}$/;
const QUEUE_STATUSES = ['Needs review', 'APPROVED - FACEBOOK', 'Skip'];
const enc = (r) => encodeURIComponent(r);

async function ensureWorkspaceTab() {
  const meta = await sheets('?fields=sheets.properties.title');
  if ((meta.sheets || []).some((s) => s.properties.title === WS)) return;
  await sheets(':batchUpdate', { method: 'POST', body: { requests: [{ addSheet: { properties: { title: WS, gridProperties: { frozenRowCount: 1 } } } }] } });
  await sheets(`/values/${enc(`${WS}!A1:E1`)}?valueInputOption=RAW`, { method: 'PUT', body: { values: [WS_HEAD] } });
}
async function readWorkspace() {
  const r = await sheets(`/values/${enc(`${WS}!A2:E`)}`);
  return (r.values || []).map((v, i) => ({ row: i + 2, key: v[0] || '', type: v[1] || '', data: v[2] ?? 'null', updatedAt: v[3] || '', updatedBy: v[4] || '' })).filter((x) => KEY_RE.test(x.key));
}
async function readQueue() {
  const r = await sheets(`/values/${enc('Queue!A2:N')}`);
  return (r.values || []).map((v, i) => ({ row: i + 2, ...Object.fromEntries(Q_COLS.map((c, j) => [c, v[j] ?? ''])) })).filter((x) => x.rowId);
}
const publicQueue = (q) => q.map(({ notes, ...rest }) => rest); // the human notes column stays in the Sheet

function fail(e) {
  if (e instanceof GoogleError) {
    if (e.stage === 'key' || e.stage === 'auth') return json(503, { status: 'not-configured', message: 'The Google service account settings are wrong or incomplete.' });
    if (e.status === 403 || e.status === 404) return json(503, { status: 'no-access', message: 'The server can’t open the Comms Queue Sheet. Share it with the service account as Editor.' });
    return json(502, { status: 'google-error', message: `Google returned ${e.status}.` });
  }
  return json(502, { status: 'unreachable', message: 'Google did not respond. Your changes are still on this computer; try again.' });
}

export default async (req) => {
  const auth = checkKey(req); if (!auth.ok) return json(auth.status, auth.body);
  if (!googleConfigured()) return json(503, { status: 'not-configured', message: 'Shared storage is not set up on the server yet.' });
  try {
    if (req.method === 'GET') {
      await ensureWorkspaceTab();
      const [records, queue] = await Promise.all([readWorkspace(), readQueue()]);
      return json(200, { status: 'ok', at: new Date().toISOString(), records: records.map(({ row, ...r }) => r), queue: publicQueue(queue) });
    }
    if (req.method !== 'POST') return json(405, { status: 'error', message: 'Use GET or POST.' });
    let body; try { body = await req.json(); } catch { return json(400, { status: 'error', message: 'Not valid JSON.' }); }
    const by = String(body?.by || '').trim();
    if (!by || by.length > 60) return json(400, { status: 'error', message: 'Say who is making the change.' });

    if (body.action === 'save') {
      const incoming = Array.isArray(body.records) ? body.records : [];
      if (!incoming.length || incoming.length > 200) return json(400, { status: 'error', message: 'Between 1 and 200 records per save.' });
      for (const r of incoming) {
        if (!KEY_RE.test(r?.key || '')) return json(400, { status: 'error', message: `Bad record key: ${String(r?.key).slice(0, 40)}` });
        const s = JSON.stringify(r.data ?? null);
        if (s.length > 45000) return json(400, { status: 'error', message: `${r.key} is too large to share (pictures stay on the computer they were added on).` });
        if (/"data:image\//.test(s)) return json(400, { status: 'error', message: `${r.key} contains a picture file; pictures aren’t stored in the Sheet.` });
      }
      await ensureWorkspaceTab();
      const existing = new Map((await readWorkspace()).map((x) => [x.key, x]));
      const now = new Date().toISOString(), updates = [], appends = [], saved = [], conflicts = [];
      for (const r of incoming) {
        const cur = existing.get(r.key);
        if (cur && (r.base || '') !== cur.updatedAt) { conflicts.push({ key: r.key, current: { type: cur.type, data: safeParse(cur.data), updatedAt: cur.updatedAt, updatedBy: cur.updatedBy } }); continue; }
        const row = [r.key, String(r.key.split(':')[0]), JSON.stringify(r.data ?? null), now, by];
        if (cur) updates.push({ range: `${WS}!A${cur.row}:E${cur.row}`, values: [row] }); else appends.push(row);
        saved.push({ key: r.key, updatedAt: now });
      }
      if (updates.length) await sheets('/values:batchUpdate', { method: 'POST', body: { valueInputOption: 'RAW', data: updates } });
      if (appends.length) await sheets(`/values/${enc(`${WS}!A:E`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: 'POST', body: { values: appends } });
      return json(200, { status: 'ok', saved, conflicts });
    }

    if (body.action === 'queue') {
      const it = body.item || {};
      if (!/^[A-Z]+-[0-9A-Za-z:\-]{1,80}$/.test(it.rowId || '')) return json(400, { status: 'error', message: 'Bad row ID.' });
      if (!QUEUE_STATUSES.includes(it.status)) return json(400, { status: 'error', message: 'The workspace can only set Needs review, APPROVED - FACEBOOK or Skip.' });
      const draft = String(it.draft || '');
      if (it.status === 'APPROVED - FACEBOOK' && !draft.trim()) return json(400, { status: 'error', message: 'There is no text to approve.' });
      if (draft.length > 5000) return json(400, { status: 'error', message: 'The post is too long.' });
      const queue = await readQueue(), cur = queue.find((q) => q.rowId === it.rowId);
      if (cur && cur.status === 'Published') return json(409, { status: 'published', message: 'This has already been published and can’t be changed here.' });
      const stamp = new Date().toLocaleString('en-US', { timeZone: 'America/Phoenix', dateStyle: 'medium', timeStyle: 'short' });
      const note = it.status === 'APPROVED - FACEBOOK' ? `Approved in workspace by ${by}, ${stamp}` : '';
      const row = [it.rowId, String(it.type || '').slice(0, 60), cur?.created || stamp, String(it.date || '').slice(0, 40), String(it.title || '').slice(0, 120), String(it.datetime || '').slice(0, 60), String(it.location || '').slice(0, 120), draft, cur?.image || '', it.status, [cur?.notes, note].filter(Boolean).join('\n'), cur?.publishedAt || '', cur?.postId || '', String(it.teamupId || '').slice(0, 200)];
      if (cur) await sheets(`/values/${enc(`Queue!A${cur.row}:N${cur.row}`)}?valueInputOption=RAW`, { method: 'PUT', body: { values: [row] } });
      else await sheets(`/values/${enc('Queue!A:N')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: 'POST', body: { values: [row] } });
      return json(200, { status: 'ok', rowId: it.rowId, queueStatus: it.status });
    }
    return json(400, { status: 'error', message: 'Unknown action.' });
  } catch (e) { return fail(e); }
};
function safeParse(s) { try { return JSON.parse(s); } catch { return null; } }

export const config = { path: '/api/store' };
