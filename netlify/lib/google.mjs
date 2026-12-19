// Google Sheets access for the Post 44 Comms Queue, using a Google Cloud service account.
// The service account can only reach Sheets that have been shared with it. No npm packages: the
// sign-in token is signed with Node's built-in crypto.
import { createSign } from 'node:crypto';

export class GoogleError extends Error { constructor(stage, status) { super(`${stage} ${status}`); this.stage = stage; this.status = status; } }
export const googleConfigured = () => !!(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_SERVICE_ACCOUNT_KEY && process.env.COMMS_SHEET_ID);

let cached = null;
const b64u = (s) => Buffer.from(s).toString('base64url');
export async function googleToken() {
  if (cached && cached.exp > Date.now() + 60e3) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({ iss: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  let sig;
  try { sig = createSign('RSA-SHA256').update(`${head}.${claim}`).sign(process.env.GOOGLE_SERVICE_ACCOUNT_KEY.replace(/\\n/g, '\n')).toString('base64url'); }
  catch { throw new GoogleError('key', 0); }
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${sig}` }), signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new GoogleError('auth', res.status);
  const j = await res.json();
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return cached.token;
}
export function resetGoogleCache() { cached = null; }

export async function sheets(path, { method = 'GET', body } = {}) {
  const token = await googleToken();
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(process.env.COMMS_SHEET_ID)}${path}`, {
    method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new GoogleError('sheets', res.status);
  return res.json();
}
