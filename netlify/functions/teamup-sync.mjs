// GET /api/teamup-sync — reads Post 44's Teamup calendar (read-only iCalendar feed) on the server.
// The feed address is a secret (it contains the calendar key), so it lives only in TEAMUP_ICS_FEED_URL.
// This function never writes to Teamup.
import { json, checkKey } from '../lib/common.mjs';

const MAX_BYTES = 3 * 1024 * 1024;

export default async (req) => {
  if (req.method !== 'GET') return json(405, { status: 'error', message: 'Use GET.' });
  const auth = checkKey(req); if (!auth.ok) return json(auth.status, auth.body);
  const feed = (process.env.TEAMUP_ICS_FEED_URL || '').trim();
  if (!feed) return json(503, { status: 'not-configured', message: 'The Teamup feed address has not been set on the server.' });
  let host = '';
  try { const u = new URL(feed); if (u.protocol !== 'https:') throw new Error(); host = u.hostname; } catch { return json(500, { status: 'misconfigured', message: 'The Teamup feed address must be an https link.' }); }
  if (!/(^|\.)teamup\.com$/i.test(host)) return json(500, { status: 'misconfigured', message: 'The Teamup feed address must be a teamup.com link.' });
  let res;
  try { res = await fetch(feed, { method: 'GET', headers: { accept: 'text/calendar' }, redirect: 'follow', signal: AbortSignal.timeout(10000) }); }
  catch { return json(502, { status: 'unreachable', message: 'Teamup did not respond. Try again, or use a manual file import.' }); }
  if (res.url && !/^https:\/\/([a-z0-9-]+\.)*teamup\.com\//i.test(res.url)) return json(502, { status: 'teamup-error', message: 'The Teamup link redirected outside teamup.com, so it was not used.' });
  if (!res.ok) return json(502, { status: 'teamup-error', message: `Teamup returned ${res.status}. Check TEAMUP_ICS_FEED_URL is the iCalendar feed link (Teamup › Preferences › iCalendar feeds), usually https://ics.teamup.com/feed/…/….ics` });
  const text = await res.text();
  if (text.length > MAX_BYTES) return json(502, { status: 'teamup-error', message: 'The Teamup feed was larger than expected.' });
  if (!/BEGIN:VCALENDAR/.test(text)) return json(502, { status: 'teamup-error', message: 'That link opens a Teamup page, not calendar data. TEAMUP_ICS_FEED_URL must be the iCalendar feed link (Teamup › Preferences › iCalendar feeds), usually https://ics.teamup.com/feed/…/….ics' });
  return json(200, { status: 'ok', fetchedAt: new Date().toISOString(), events: (text.match(/BEGIN:VEVENT/g) || []).length, ics: text });
};

export const config = { path: '/api/teamup-sync' };
