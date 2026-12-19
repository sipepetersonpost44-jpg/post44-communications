// Shared helpers for Post 44 server functions. No secrets are ever returned to the browser.
import { timingSafeEqual } from 'node:crypto';

export const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

// Every request must carry the workspace key set in Netlify (WORKSPACE_KEY).
// If the key isn't configured, everything is refused: the server fails closed.
export function checkKey(req) {
  const expected = (process.env.WORKSPACE_KEY || '').trim(); // stray spaces or line breaks pasted into Netlify don't count
  if (expected.length < 16) return { ok: false, status: 503, body: { status: 'not-configured', message: 'The workspace key has not been set on the server.' } };
  const got = (req.headers.get('x-workspace-key') || '').trim();
  const a = Buffer.from(got), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, status: 401, body: { status: 'unauthorised', message: 'Workspace key missing or wrong.' } };
  return { ok: true };
}
