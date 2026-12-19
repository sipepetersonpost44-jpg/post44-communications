// GET /api/teamup-sync — reads Post 44's Teamup calendar (read-only iCalendar feeds) on the server.
// TEAMUP_ICS_FEED_URL holds one feed link, or several separated by spaces or new lines (one per sub-calendar);
// they are combined into one calendar. The links are secret (they contain the calendar key), so they live only
// in Netlify's settings and are never sent to the browser. This function never writes to Teamup.
import { json, checkKey } from '../lib/common.mjs';

const MAX_BYTES = 3 * 1024 * 1024, MAX_FEEDS = 10;
const HELP = 'TEAMUP_ICS_FEED_URL must be the iCalendar feed link(s) (open the calendar through its sharing link › menu › Preferences › iCalendar feeds), usually https://ics.teamup.com/feed/…/….ics';

async function readFeed(feed) {
  let host;
  try { const u = new URL(feed); if (u.protocol !== 'https:') throw 0; host = u.hostname; } catch { return { error: json(500, { status: 'misconfigured', message: 'Each Teamup feed link must start with https://.' }) }; }
  if (!/(^|\.)teamup\.com$/i.test(host)) return { error: json(500, { status: 'misconfigured', message: 'Teamup feed links must be teamup.com links.' }) };
  let res;
  try { res = await fetch(feed, { method: 'GET', headers: { accept: 'text/calendar' }, redirect: 'follow', signal: AbortSignal.timeout(10000) }); }
  catch { return { error: json(502, { status: 'unreachable', message: 'Teamup did not respond. Try again, or use a manual file import.' }) }; }
  if (res.url && !/^https:\/\/([a-z0-9-]+\.)*teamup\.com\//i.test(res.url)) return { error: json(502, { status: 'teamup-error', message: 'A Teamup link redirected outside teamup.com, so it was not used.' }) };
  if (!res.ok) return { error: json(502, { status: 'teamup-error', message: `Teamup returned ${res.status}. ${HELP}` }) };
  const text = await res.text();
  if (text.length > MAX_BYTES) return { error: json(502, { status: 'teamup-error', message: 'A Teamup feed was larger than expected.' }) };
  if (!/BEGIN:VCALENDAR/.test(text)) return { error: json(502, { status: 'teamup-error', message: `That link opens a Teamup page, not calendar data. ${HELP}` }) };
  return { text };
}

export default async (req) => {
  if (req.method !== 'GET') return json(405, { status: 'error', message: 'Use GET.' });
  const auth = checkKey(req); if (!auth.ok) return json(auth.status, auth.body);
  const feeds = [...new Set((process.env.TEAMUP_ICS_FEED_URL || '').split(/[\s,]+/).map((s) => s.trim()).filter(Boolean))];
  if (!feeds.length) return json(503, { status: 'not-configured', message: 'The Teamup feed address has not been set on the server.' });
  if (feeds.length > MAX_FEEDS) return json(500, { status: 'misconfigured', message: `At most ${MAX_FEEDS} Teamup feed links.` });
  const texts = [];
  for (const f of feeds) { const r = await readFeed(f); if (r.error) return r.error; texts.push(r.text); }
  // Combine: keep each VEVENT once (the same event can appear in more than one sub-calendar feed).
  const seen = new Set(), events = [];
  for (const t of texts) for (const ev of t.replace(/\r?\n/g, '\r\n').match(/BEGIN:VEVENT\r\n[\s\S]*?END:VEVENT/g) || []) {
    const id = (ev.match(/\r\nUID:([^\r\n]*)/) || [])[1] + '|' + ((ev.match(/\r\nRECURRENCE-ID[^:\r\n]*:([^\r\n]*)/) || [])[1] || '');
    if (seen.has(id)) continue; seen.add(id); events.push(ev);
  }
  const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Post 44 workspace//Teamup combined//EN\r\n${events.join('\r\n')}${events.length ? '\r\n' : ''}END:VCALENDAR\r\n`;
  return json(200, { status: 'ok', fetchedAt: new Date().toISOString(), feeds: feeds.length, events: events.length, ics });
};

export const config = { path: '/api/teamup-sync' };
