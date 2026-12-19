// How the server reaches the Post 44 Comms Queue Sheet. Two routes, same operations:
//  1. Apps Script (preferred, no keys): a small script inside the Sheet, called with a shared secret.
//     Settings: APPS_SCRIPT_URL, APPS_SCRIPT_SECRET.
//  2. Google service account (only if the Google Cloud organisation allows keys).
//     Settings: GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_SERVICE_ACCOUNT_KEY, COMMS_SHEET_ID.
import { sheets, googleConfigured, GoogleError } from './google.mjs';
export { GoogleError };

const env = (k) => (process.env[k] || '').trim();
export const viaScript = () => !!(env('APPS_SCRIPT_URL') && env('APPS_SCRIPT_SECRET') && env('APPS_SCRIPT_URL') !== 'off');
export const sheetConfigured = () => viaScript() || googleConfigured();

export async function script(op, args = {}) {
  const url = env('APPS_SCRIPT_URL');
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) throw new GoogleError('key', 0);
  let res;
  try {
    // Apps Script answers a POST with a redirect to the result; fetch follows it.
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ secret: env('APPS_SCRIPT_SECRET'), op, ...args }), signal: AbortSignal.timeout(20000) });
  } catch { throw new Error('unreachable'); }
  if (!res.ok) throw Object.assign(new GoogleError('sheets', res.status), { detail: `The script link answered ${res.status}. Check it ends in /exec and was copied from Deploy › Manage deployments.` });
  const text = await res.text(); let j;
  try { j = JSON.parse(text); } catch { throw Object.assign(new GoogleError('sheets', 502), { detail: /<html|<!doctype/i.test(text) ? 'The script link returned a Google page instead of data. In the script, check Deploy › Manage deployments › Who has access is "Anyone", then use that deployment’s link.' : 'The script returned something unexpected.' }); }
  if (!j.ok) throw j.error === 'secret' ? new GoogleError('auth', 401) : Object.assign(new GoogleError('sheets', j.error === 'no-tab' ? 404 : 400), { detail: `The script reported: ${j.error}.` });
  return j.result;
}
const enc = encodeURIComponent;

export const tabs = async () => viaScript() ? script('tabs') : ((await sheets('?fields=sheets.properties.title')).sheets || []).map((s) => s.properties.title);
export async function addTab(name, header) {
  if (viaScript()) return script('addTab', { name, header });
  await sheets(':batchUpdate', { method: 'POST', body: { requests: [{ addSheet: { properties: { title: name, gridProperties: { frozenRowCount: 1 } } } }] } });
  await sheets(`/values/${enc(`${name}!A1:${String.fromCharCode(64 + header.length)}1`)}?valueInputOption=RAW`, { method: 'PUT', body: { values: [header] } });
}
export const get = async (range) => viaScript() ? script('get', { range }) : ((await sheets(`/values/${enc(range)}`)).values || []);
export const put = async (range, values) => viaScript() ? script('put', { range, values }) : sheets(`/values/${enc(range)}?valueInputOption=RAW`, { method: 'PUT', body: { values } });
export const batchPut = async (data) => viaScript() ? script('batchPut', { data }) : sheets('/values:batchUpdate', { method: 'POST', body: { valueInputOption: 'RAW', data } });
export const append = async (tab, cols, values) => viaScript() ? script('append', { tab, values }) : sheets(`/values/${enc(`${tab}!A:${cols}`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: 'POST', body: { values } });
