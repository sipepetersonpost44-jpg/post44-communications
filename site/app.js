'use strict';
import { AUDIENCES, classifyAudience, permitted, cleanTitle, publicCopy, cleanCopy, draftIssue, occurrenceKey } from './editorial.mjs';
import { brandEmail, announcementRows, announcementIssue, paragraphs, emailSection, emailEventCard, emailFeature, dateRangeLabel, previewEmail, safeHttps } from './email-template.mjs';
import { WEBSITE_KINDS, websiteEligible, websiteIssue, websiteTarget, websiteContent, websitePreview, websiteRecordKey, websiteFingerprint } from './website-editor.mjs';
import { IMAGE_PROFILES, optimizeImage, sizeLabel, reduction } from './image-optimizer.mjs';
// The Orderly Room: American Legion Sipe-Peterson Post 44 communications workspace. Powered by The Sensible Plan.
// Teamup is the source of event facts. Workspace data (pictures, channels, notes, drafts) stays in this browser
// under its own key until a shared store is approved. Member-facing outputs carry only Post 44 branding.

const KEY = 'sensible-post-v1';
const $ = (s) => document.querySelector(s);
const html = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);

// ---------- dates (date-only, no time-zone drift) ----------
function iso(d) { return d.toISOString().slice(0, 10); }
function dayAdd(date, n) { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
function monthAdd(date, n) {
  const [y, m, day] = date.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, last));
  return iso(first);
}
function todayAz() {
  // Arizona does not observe daylight saving time.
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Phoenix', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return p;
}
function weekStart(date) { const d = new Date(date + 'T12:00:00Z'); return dayAdd(date, -((d.getUTCDay() + 6) % 7)); }
const fmtLong = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
const fmtShort = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const fmtDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
function t12(t) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t || '')) return '';
  const h = +t.slice(0, 2);
  return ((h % 12) || 12) + ':' + t.slice(3) + ' ' + (h < 12 ? 'AM' : 'PM');
}
function timeText(e) { const s = t12(e.start), en = t12(e.end); return s ? (en ? `${s} – ${en}` : s) : ''; }

// ---------- data ----------
const CATEGORIES = ['Meal', 'Meeting', 'Entertainment', 'Fundraiser', 'Ceremony', 'Community', 'Other'];
const BLUE = '#1B3D6D', RED = '#D72131'; // Legion Blue (PMS 654C) and Legion Red (PMS 186C), from the Legion sub-branding guidelines
const MARK_PATH = 'assets/american-legion-brandmark.png'; // approved brand mark from legion.org/brand (not bundled)
function newPost(name, number) {
  return {
    id: uid(), name, number, location: '', address: '', website: '', facebook: '',
    who: 'Post Officers', place: `Post ${number}`, newsletterTitle: `This Week at Post ${number}`,
    events: [], social: {}, emailIntro: '', brandmark: '', review: {}, lastImport: null
  };
}
const starter = newPost('Sipe-Peterson Post 44', '44');
starter.location = 'Scottsdale, Arizona';
starter.address = '7145 E. 2nd Street, Scottsdale, AZ 85251';
starter.website = 'https://azpost44.org';
starter.id = 'post44';
let db;
try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
if (!db || !db.posts || !Object.keys(db.posts).length) db = { selected: 'post44', posts: { post44: starter } };
if (!db.posts[db.selected]) db.selected = Object.keys(db.posts)[0];
// Bring older saved data up to date without losing anything.
for (const p of Object.values(db.posts)) {
  if (!p.newsletterTitle || p.newsletterTitle === `Post ${p.number} News`) p.newsletterTitle = `This Week at Post ${p.number}`;
  if (p.place === 'Post') p.place = `Post ${p.number}`;
  if (p.id === 'post44') { p.address ||= '7145 E. 2nd Street, Scottsdale, AZ 85251'; p.website ||= 'https://azpost44.org'; }
  if (p.id === 'post44' && p.fbScheduledUntil === undefined) p.fbScheduledUntil = '2027-01-10'; // Lisa scheduled the daily posts on Facebook herself up to this date
  if (p.fbScheduledUntil && !/^\d{4}-\d{2}-\d{2}$/.test(p.fbScheduledUntil)) p.fbScheduledUntil = '';
  p.address ??= ''; p.review ??= {}; p.brandmark ??= ''; p.lastImport ??= null; p.social ??= {};
  for (const e of p.events) { e.cancelledDates ??= []; for (const k of ['title', 'details', 'location']) if (/&(#\d+|#x[0-9a-f]+|[a-z]+);|<\/?(p|br|div)\b/i.test(e[k] || '')) e[k] = plainText(e[k]).trim(); }
}

let page = 'home', editing = null, imageTarget = null;
const view = { calFrom: '', calTo: '', emailFrom: '', emailTo: '', emailMode: 'weekly', announcementId: '', websiteId: '', socialWeek: '', socialDayIndex: null, signDays: 7, eventWindow: '30', eventFilter: 'all' };

function cur() { return db.posts[db.selected]; }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); try { schedulePush(); } catch {} return true; }
  catch { notice('Browser storage is full. Save a backup and use smaller pictures.'); return false; }
}
// Messages stay on screen until the next thing you click (nothing disappears while you're reading).
let undoFn = null;
function notice(t, undo) {
  const el = $('#toast'); $('#toast-text').textContent = t; undoFn = undo || null;
  $('#toast-actions').innerHTML = `${undo ? '<button class="toast-btn" data-toast="undo">Undo</button>' : ''}<button class="toast-btn" data-toast="ok">OK</button>`;
  el.classList.add('show');
}
function hideNotice() { $('#toast').classList.remove('show'); undoFn = null; }
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-toast]');
  if (b) { const fn = undoFn; hideNotice(); if (b.dataset.toast === 'undo' && fn) fn(); return; }
  if (!ev.target.closest('#toast')) hideNotice();
}, true);

// Repeats: weekly (every n weeks), monthly on the same date, or monthly on the nth weekday (e.g. first Tuesday).
function nthWeekday(y, m, wd, n) {
  if (n > 0) { const first = new Date(Date.UTC(y, m, 1)).getUTCDay(); const d = 1 + ((wd - first + 7) % 7) + (n - 1) * 7; const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return d <= last ? iso(new Date(Date.UTC(y, m, d))) : null; }
  const lastDay = new Date(Date.UTC(y, m + 1, 0)); const back = (lastDay.getUTCDay() - wd + 7) % 7; return iso(new Date(Date.UTC(y, m, lastDay.getUTCDate() - back)));
}
function occurrences(p, from, to) {
  const out = [];
  for (const e of p.events) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) continue;
    const push = (d) => {
      if (d < from || d > to || d < e.date || (e.until && d > e.until) || (e.skip || []).includes(d)) return;
      out.push({ ...e, date: d, occ: d, generated: d !== e.date, cancelled: e.status === 'cancelled' || (e.cancelledDates || []).includes(d) });
    };
    if (!e.repeat) { push(e.date); continue; }
    const [y0, m0] = e.date.split('-').map(Number);
    for (let i = 0; i < 600; i++) {
      let d;
      if (e.repeat === 'weekly') d = dayAdd(e.date, 7 * (e.interval || 1) * i);
      else if (e.repeat === 'monthly-nth') d = nthWeekday(y0, m0 - 1 + i, e.weekday, e.nth);
      else d = monthAdd(e.date, i);
      if (!d) continue;
      if (d > to || (e.until && d > e.until)) break;
      push(d);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.start || '99').localeCompare(b.start || '99') || a.title.localeCompare(b.title));
}
const live = (e) => !e.cancelled;
function repeatText(e) {
  if (!e.repeat) return '';
  if (e.repeat === 'weekly') return (e.interval > 1 ? `every ${e.interval} weeks` : 'every week');
  if (e.repeat === 'monthly-nth') return `${['', 'first', 'second', 'third', 'fourth', 'fifth'][e.nth] || 'last'} ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][e.weekday]} of the month`;
  return 'every month';
}
const channelOn = permitted;
const outward = e => ({...e, title: cleanTitle(e), details: publicCopy(e)});
const eligible = (e,c) => channelOn(e,c) && e.status !== 'tentative';

// ---------- shell ----------
let markReady = false;
function applyBrand() {
  const p = cur(), img = $('#brandmark'), fb = $('#brandmark-fallback'), src = p.brandmark || MARK_PATH;
  if (img.dataset.src !== src) {
    img.dataset.src = src;
    img.onload = () => { img.hidden = false; fb.hidden = true; markReady = true; };
    img.onerror = () => { img.hidden = true; fb.hidden = false; markReady = false; };
    img.src = src;
  }
  const m = String(p.name).match(/^(.*?)\s*(Post\s*\d+)$/i);
  $('.lockup-label').innerHTML = m && m[1] ? `<span>${html(m[1])}</span><span>${html(m[2])}</span>` : `<span>${html(p.name)}</span>`;
  const many = Object.keys(db.posts).length > 1;
  document.body.classList.toggle('multiple-posts', many);
  $('#post-select').hidden = !many; $('.switch-label').hidden = !many;
  $('#post-select').innerHTML = Object.values(db.posts).map((x) => `<option value="${html(x.id)}" ${x.id === p.id ? 'selected' : ''}>${html(x.name)}</option>`).join('');
  document.title = `${TITLES[page] || 'Today'} · The Orderly Room · American Legion ${p.name}`;
  const navPage = OFFICER_PAGES.includes(page) ? 'officer' : page;
  document.querySelectorAll('.sidebar [data-page]').forEach((b) => { b.classList.toggle('active', b.dataset.page === navPage); if (b.dataset.page === navPage) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
const TITLES = { home: 'Today', events: 'Calendar', calendar: 'Teamup', email: 'Email', social: 'Facebook', graphics: 'Graphics', signage: 'Screens', website: 'Website', setup: 'Post Setup', officer: 'Officer tools' };
const OFFICER_PAGES = ['officer', 'calendar', 'signage', 'setup'];
const ic = (n) => `<svg class="ic" aria-hidden="true"><use href="assets/icons/lucide-sprite.svg#i-${n}"></use></svg>`;
function head(eyebrow, title, desc = '', right = '') {
  return `<div class="pagehead"><div><p class="eyebrow">${html(eyebrow)}</p><h1>${html(title)}</h1>${desc ? `<p class="lede">${desc}</p>` : ''}</div>${right}</div>`;
}
const btn = (label, action, cls = 'primary', extra = '') => `<button type="button" class="${cls}" data-action="${action}" ${extra}>${label}</button>`;
function go(p) { page = p; editing = null; draft = null; pendingImage = undefined; render(); $('#main').focus({ preventScroll: true }); window.scrollTo?.(0, 0); }

function render() {
  applyBrand();
  const m = $('#main');
  document.body.classList.add('has-task-home');
  m.innerHTML = page === 'events' ? renderEvents()
    : page === 'calendar' ? renderCalendar()
    : page === 'email' ? renderEmail()
    : page === 'social' ? renderSocial()
    : page === 'website' ? renderWebsite()
    : page === 'graphics' ? renderGraphics()
    : page === 'signage' ? renderSignage()
    : page === 'setup' ? renderSetup()
    : page === 'officer' ? renderOfficer()
    : renderHome();
  if (page !== 'home') {
    if (['website','social','email'].includes(page)) {
      const note = canEdit() ? 'Your wording is saved as you type.' : canReview() ? 'You can check and approve drafts. An editor can change the wording.' : 'An officer can help you connect this browser to edit.';
      m.querySelector('.pagehead').insertAdjacentHTML('afterend', '<div class="draft-note"><p>'+note+'</p>'+sharedLine()+'</div>');
    }
  }
  if (page === 'signage') drawSignagePreviews();
  if (page === 'graphics') drawGraphicsPreviews();
  if(page==='events'&&editing!==null) showAssetPreview();
  // UI restrictions complement, but never replace, server role checks.
  if(!canEdit()) {
    m.querySelectorAll('#event-form input,#event-form select,#event-form textarea,#event-form button[type=submit], [data-action=add-event],[data-action=delete-event],[data-action=event-image],[data-action=drive-list],[data-action=drive-choose],[data-action=drive-upload],[data-action=sync-teamup],[data-action=import-teamup],[data-action=export-teamup], [data-social-text],[data-social-status],[data-social-reset], [data-queue-review],#email-intro,#email-featured,#email-save1,#email-save2,[data-announcement-field],[data-action=new-announcement], [data-website-field], [data-action=website-new], [data-action=website-use-event], #website-event').forEach(el=>el.disabled=true);
  }
  if(!canReview()) m.querySelectorAll('[data-action=mark-reviewed],[data-queue-approve],#review-by,#review-ok,[data-action=website-review],#website-review-by,#website-review-ok').forEach(el=>el.disabled=true);
  if(!canSend()) m.querySelectorAll('[data-action=handoff-email],[data-queue-approve]').forEach(el=>el.disabled=true);
  if(!isAdmin()) m.querySelectorAll('#setup-form input,#setup-form button,[data-action=post-brandmark],[data-action=add-post],[data-action=backup],[data-action=restore]').forEach(el=>el.disabled=true);

}

// ---------- home ----------
const helpWho = (p) => p.helpName || 'Lisa';
function helpLine(p, what, tail) {
  const n = String(p.helpPhone || '').replace(/[^\d+]/g, '');
  return `<section class="card-today trouble"><h2>${ic('cancel')}${html(what || 'Something isn’t working')}</h2>
    <p class="big">Please text ${html(helpWho(p))}${n ? ` at <a href="sms:${html(n)}">${html(p.helpPhone)}</a>` : ''}. ${html(tail || 'Nothing you’ve done is lost.')}</p></section>`;
}
const LABEL = { todo: ['To do', 'todo'], approved: ['Approved', 'approved'], done: ['Done', 'done'], none: ['Nothing needed', 'done'], scheduled: ['Already scheduled', 'done'] };
const tag = (k) => `<span class="state ${LABEL[k][1]}">${LABEL[k][0]}</span>`;
function fbState(p, d) {
  if (p.fbScheduledUntil && d <= p.fbScheduledUntil) return 'scheduled';
  if (!socialDraft(p, d).text.trim()) return 'none';
  if (shared.status === 'ok') { const st = queueFor(`FBDAY-${d}`)?.status || ''; return st === 'Published' ? 'done' : st === 'APPROVED - FACEBOOK' ? 'approved' : 'todo'; }
  const st = (p.social[d] || {}).status; return st === 'posted' ? 'done' : st === 'scheduled' ? 'approved' : 'todo';
}
function emailState(p) {
  const r = emailReview(p); if (!r) return 'todo';
  return (p.handoffs || []).some((h) => h.kind === 'email-draft' && h.status === 'handed-off' && Date.parse(h.at) >= Date.parse(r.at)) ? 'done' : 'approved';
}
function renderHome() {
  const p = cur(), t = todayAz(), tm = dayAdd(t, 1), me = whoAmI();
  const top = head('BEST DAMN POST IN THE WEST', 'Today at Post 44', `${html(fmtLong(t))}${me ? `. Hello, ${html(me.split(' ')[0])}.` : '.'}`);
  if (!workspaceKey()) return top + helpLine(p, 'This computer isn’t set up yet', 'Ask for your setup link.');
  const broken = (p.sync?.status && p.sync.status !== 'connected') || !['ok', 'off'].includes(shared.status);
  const off = occurrences(p, t, dayAdd(t, 6)).filter((e) => e.cancelled);
  const seen = new Set(), undecided = occurrences(p, t, dayAdd(t, 13)).filter((e) => !e.cancelled && classifyAudience(e) === 'review' && !seen.has(e.id) && seen.add(e.id));
  const fb = fbState(p, tm), em = emailState(p), slides = signEvents(p).length;
  const allDone = ['approved', 'done', 'none', 'scheduled'].includes(fb) && em !== 'todo';
  return `${top}
  ${broken ? helpLine(p) : ''}
  ${allDone && !broken ? `<section class="card-today alldone"><h2>All done for today ✓</h2><p class="big">Thank you. There’s nothing else to do right now.</p></section>` : ''}
  ${undecided.length ? `<section class="card-today trouble"><div class="card-head"><h2>${ic('events')}Waiting for a yes or no</h2>${tag('todo')}</div>
    <p class="big">${undecided.length === 1 ? 'This event isn’t' : `These ${undecided.length} events aren’t`} on Facebook, in the email or on the screens until an officer says whether ${undecided.length === 1 ? 'it’s' : 'they’re'} public:</p>
    ${undecided.slice(0, 5).map((e) => `<p class="big"><strong>${html(e.title)}</strong> · ${html(fmtLong(e.date))}</p>`).join('')}
    ${btn('Decide in Calendar', 'today-decide', 'secondary wide')}</section>` : ''}
  ${off.length ? `<section class="card-today cancelled"><h2>${ic('cancel')}Cancelled this week</h2>${off.map((e) => `<p class="big"><strong>${html(e.title)}</strong> · ${html(fmtLong(e.date))}</p>`).join('')}</section>` : ''}
  <section class="card-today"><div class="card-head"><h2>${ic('social')}Tomorrow’s Facebook post</h2>${tag(fb)}</div>
    ${fb === 'scheduled' ? `<p class="big ok">Already scheduled on Facebook ✓</p><p class="big">Daily posts are set up until ${html(fmtLong(p.fbScheduledUntil))}. Nothing to do.</p>` : fb === 'none' ? '<p class="big">Nothing planned for tomorrow, so there’s nothing to post.</p>' : `<div class="post-preview">${html(socialDraft(p, tm).text)}</div>`}
    ${fb === 'todo' ? (shared.status === 'ok' ? btn('Approve tomorrow’s post', 'today-approve-fb', 'primary wide') : btn(ic('copy') + 'Copy the post', 'today-copy-fb', 'primary wide')) : ''}
    ${fb === 'approved' ? '<p class="big ok">Approved ✓ It’s waiting to go on Facebook.</p>' : ''}${fb === 'done' ? '<p class="big ok">Posted on Facebook ✓</p>' : ''}
    ${!['none', 'done', 'scheduled'].includes(fb) ? btn('Change the words', 'today-edit-fb', 'secondary wide') : ''}</section>
  <section class="card-today"><div class="card-head"><h2>${ic('email')}This week’s email</h2>${tag(em)}</div>
    <p class="big">“${html(p.newsletterTitle)}”: ${emailEvents(p).filter(live).length} event(s) this week.</p>
    ${em === 'todo' ? btn('Looks good', 'today-approve-email', 'primary wide') + btn('See the email first', 'today-see-email', 'secondary wide') : ''}
    ${em === 'approved' ? `<p class="big ok">Approved ✓</p>${btn('Make the email draft', 'handoff-email', 'primary wide')}` : ''}
    ${em === 'done' ? '<p class="big ok">The draft is in Constant Contact ✓</p>' : ''}</section>
  <section class="card-today"><div class="card-head"><h2>${ic('signage')}This week’s screens</h2>${tag(slides ? 'todo' : 'none')}</div>
    <p class="big">${slides ? `${slides} picture(s) for the TV screens.` : 'No events for the screens this week.'}</p>
    ${slides ? btn(ic('download') + 'Get the screen pictures', 'today-screens', 'primary wide') : ''}</section>`;
}

// ---------- events ----------
function renderEvents() {
  if (editing !== null) return renderEditor();
  const p = cur();
  const list = (view.eventWindow === 'all' ? [...p.events].sort((a,b)=>a.date.localeCompare(b.date)) : occurrences(p,todayAz(),dayAdd(todayAz(),+view.eventWindow-1))).filter(e=>view.eventFilter==='all' || classifyAudience(e)===view.eventFilter);
  return `${head('SCHEDULE', 'Events', 'Events come from Teamup. Here you choose where each one appears, add a picture, mark cancellations and keep internal notes.', btn(ic('plus') + 'Add Event', 'add-event', 'secondary'))}
  <div class="panel event-filters"><label class="field">Date range<select id="event-window">${[['30','Next 30 days'],['90','Next 90 days'],['180','Next 180 days'],['all','All event records']].map(([v,l])=>`<option value="${v}" ${view.eventWindow===v?'selected':''}>${l}</option>`).join('')}</select></label><label class="field">Audience<select id="event-filter">${[['all','All audiences'],...Object.entries(AUDIENCES).filter(([v])=>v!=='auto')].map(([v,l])=>`<option value="${v}" ${view.eventFilter===v?'selected':''}>${l}</option>`).join('')}</select></label></div>
  <div class="panel">${list.length ? list.map((e) => `<div class="eventrow ${e.status === 'cancelled' ? 'is-cancelled' : ''}">
    ${e.image && e.imageOk ? `<img class="thumb" src="${html(e.image)}" alt="">` : '<div class="thumb empty" aria-hidden="true"></div>'}
    <div class="event-main"><small>${html(fmtShort(e.date))}${e.start ? ' · ' + html(timeText(e)) : ''}${e.repeat ? ' · ' + repeatText(e) : ''}</small><strong>${html(cleanTitle(e))}</strong>
      <div class="chips"><span class="chip ${['internal','review'].includes(classifyAudience(e))?'warn':''}">${html(AUDIENCES[classifyAudience(e)])}</span>${e.teamupUid ? `<span class="chip src">${ic('lock')}From Teamup</span>` : e.sentToTeamup ? '<span class="chip">Sent to Teamup, waiting for import</span>' : '<span class="chip warn">Not in Teamup yet</span>'}${e.missingFromTeamup ? '<span class="tag cancel">Not in latest Teamup file</span>' : ''}${e.status === 'cancelled' ? '<span class="tag cancel">Cancelled</span>' : ''}${(e.cancelledDates || []).length ? `<span class="tag cancel">${e.cancelledDates.length} date(s) cancelled</span>` : ''}${e.status === 'tentative' ? '<span class="tag">Needs confirming</span>' : ''}${['email', 'social', 'website', 'signage'].filter((c) => channelOn(e, c)).map((c) => `<span class="chip">${CHANNEL[c]}</span>`).join('')}${e.notes ? '<span class="chip internal">Internal notes</span>' : ''}</div></div>
    <button class="secondary small" data-edit="${html(e.id)}">${ic('events')}Open</button></div>`).join('') : `<p>No events yet. Bring them in from Teamup first.</p>${btn(ic('teamup') + 'Go to Teamup import', 'goto-calendar')}`}</div>`;
}
const CHANNEL = { calendar: 'Teamup', email: 'Email', social: 'Facebook', website:'Website', signage: 'TV screens' };
function renderEditor() {
  const p = cur();
  const e = draft || p.events.find((x) => x.id === editing) || { date: todayAz(), title: '', start: '', end: '', location: '', details: '', category: 'Other', status: 'confirmed', repeat: '', channels: {}, notes: '', image: '', imageOk: false, cancelledDates: [] };
  const fromTeamup = !!e.teamupUid, lock = fromTeamup ? 'readonly' : '', lockSel = fromTeamup ? 'disabled' : '';
  const upcoming = e.repeat ? occurrences({ events: [{ ...e, status: 'confirmed', cancelledDates: [] }] }, todayAz(), dayAdd(todayAz(), 70)).slice(0, 10).map((o) => o.date) : [];
  const repeatOpts = [['', 'Does not repeat'], ['weekly', 'Every week'], ['monthly', 'Every month (same date)']].concat(e.repeat === 'monthly-nth' ? [['monthly-nth', repeatText(e)]] : []);
  return `${head('EVENT', editing ? e.title || 'Event' : 'Add Event', fromTeamup ? 'Date, time, place and description come from Teamup. Change those in Teamup, then import again.' : 'Events normally come from Teamup. Add one here only if it is not in Teamup yet.')}
  <form id="event-form" class="panel">
    ${fromTeamup ? `<p class="status ok">${ic('lock')} From Teamup. Locked fields are kept in step with Teamup on every import.</p>` : ''}
    <div class="grid2">
      <label class="field">Event name<input name="title" required maxlength="90" value="${html(e.title)}" ${lock}></label>
      <label class="field">Type of event<select name="category">${CATEGORIES.map((c) => `<option ${e.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label class="field">Date<input type="date" name="date" required value="${html(e.date)}" ${lock}></label>
      <label class="field">Repeats<select name="repeat" ${lockSel}>${repeatOpts.map(([v, t]) => `<option value="${v}" ${(e.repeat || '') === v ? 'selected' : ''}>${html(t)}</option>`).join('')}</select></label>
      <label class="field">Start time<input type="time" name="start" value="${html(e.start)}" ${lock}></label>
      <label class="field">End time (optional)<input type="time" name="end" value="${html(e.end)}" ${lock}></label>
    </div>
    <label class="field">Where<input name="location" maxlength="120" value="${html(e.location)}" placeholder="${html(p.place)}" ${lock}></label>
    <label class="field">TeamUp description (source)<textarea name="details" maxlength="3000" rows="3" ${lock}>${html(e.details)}</textarea></label>
    <div class="grid2"><label class="field">Clean event name<input name="cleanTitle" maxlength="120" value="${html(e.cleanTitle||'')}" placeholder="${html(cleanTitle({...e,cleanTitle:''}))}"></label><label class="field">Audience<select name="audience">${Object.entries(AUDIENCES).map(([v,l])=>`<option value="${v}" ${(e.audience||'auto')===v?'selected':''}>${html(l)}</option>`).join('')}</select></label></div>
    <p class="hint">Effective audience: <strong>${html(AUDIENCES[classifyAudience(e)])}</strong>. Internal and unclassified events cannot appear in communications; member-only events appear in member email only.</p>
    <label class="field">Public-facing description (optional override)<textarea name="publicCopy" maxlength="1500" rows="4" placeholder="Use clean promotional copy; never paste internal notes.">${html(e.publicCopy||'')}</textarea></label>
    <label class="field">Status<select name="status"><option value="confirmed" ${e.status === 'confirmed' ? 'selected' : ''}>Confirmed</option><option value="tentative" ${e.status === 'tentative' ? 'selected' : ''}>Needs confirming</option><option value="cancelled" ${e.status === 'cancelled' ? 'selected' : ''}>Cancelled${e.repeat ? ' (every date)' : ''}</option></select></label>
    ${upcoming.length ? `<fieldset class="cancel-dates"><legend>${ic('cancel')}Cancel a single date</legend><p class="hint">Tick a date to show it as cancelled in the email, on Facebook and on the screens. Also remove it in Teamup.</p>${upcoming.map((d) => `<label><input type="checkbox" name="cx-${d}" ${(e.cancelledDates || []).includes(d) ? 'checked' : ''}> ${html(fmtShort(d))}</label>`).join('')}</fieldset>` : ''}
    <fieldset class="channels"><legend>Where should this event appear?</legend>
      ${['calendar', 'email', 'social', 'website', 'signage'].map((c) => `<label><input type="checkbox" name="ch-${c}" ${e.channels?.[c] !== false ? 'checked' : ''} ${c === 'calendar' && fromTeamup ? 'disabled checked' : ''}> ${CHANNEL_LONG[c]}${c === 'calendar' && fromTeamup ? ' (already there)' : ''}</label>`).join('')}
    </fieldset>
    <div class="imagebox"><div>${e.assetId?`<div id="asset-preview" data-asset="${html(e.assetId)}"><p class="hint">Shared artwork: ${html(e.assetName||'Drive graphic')}</p></div>`:e.image?`<img src="${html(e.image)}" alt="Event picture">`:'<p class="hint">No picture yet. Reuse an approved Post 44 graphic or add a photo.</p>'}</div>
      <div>${btn(ic('upload')+(e.image||e.assetId?'Change picture':'Add a picture'),'event-image','secondary')}${btn('Browse shared Drive artwork','drive-list','secondary')}
      ${assetStatus?`<p class="hint">${html(assetStatus)}</p>`:''}
      ${assetFiles?.length?`<label class="field">Approved graphic<select id="asset-choice"><option value="">Select a file</option>${assetFiles.map(f=>`<option value="${html(f.id)}">${html(f.name)}</option>`).join('')}</select></label>${btn('Use selected artwork','drive-choose','secondary')}`:''}
      ${e.image||e.assetId?`<label class="check"><input type="checkbox" name="imageOk" ${e.imageOk?'checked':''}> Post 44 has permission to use this picture</label><label class="field">Image use<select name="imageKind"><option value="photo" ${e.imageKind!=='artwork'?'selected':''}>Photo in branded template</option><option value="artwork" ${e.imageKind==='artwork'?'selected':''}>Finished branded artwork (keep unchanged)</option></select></label><p class="hint">Review dates and times on finished artwork before publishing; it is fitted without cropping.</p>${e.image&&!e.assetId?btn('Share approved picture in Drive','drive-upload','secondary'):''}`:''}
      <input type="hidden" name="assetId" value="${html(e.assetId||'')}"><input type="hidden" name="assetName" value="${html(e.assetName||'')}"></div></div>
      <label class="field">Hosted email image URL (optional)<input type="url" name="emailImageUrl" value="${html(e.emailImageUrl||'')}" placeholder="https://files.constantcontact.com/..."></label><p class="hint">Private Drive images are not exposed in email. Use a public image URL from Constant Contact for newsletters.</p>
    <fieldset class="internal"><legend>Internal notes <span class="badge">Never shown to members</span></legend>
      <textarea name="notes" rows="3" maxlength="1200" placeholder="For Post officers only">${html(e.notes)}</textarea></fieldset>
    <div class="controls">${btn('Cancel', 'cancel-edit', 'secondary')}<div>${editing && !fromTeamup ? btn('Delete Event', 'delete-event', 'danger') : ''} <button class="primary" type="submit">Save</button></div></div>
  </form>`;
}
const CHANNEL_LONG = { calendar: 'Teamup calendar', email: 'Member email', social: 'Facebook posts', website:'Public website', signage: 'Digital signage' };
let pendingImage = undefined; // picture chosen while editing, saved with the event
let draft = null; // unsaved form values kept while a picture is being chosen

// ---------- Teamup ----------
function rangeFields(prefix, from, to) {
  return `<div class="grid2 range"><label class="field">From<input type="date" id="${prefix}-from" value="${html(from)}"></label><label class="field">To<input type="date" id="${prefix}-to" value="${html(to)}"></label></div>`;
}
function calRange() { const t = todayAz(); return [view.calFrom || t, view.calTo || dayAdd(t, 27)]; }
function calIssue(e) {
  if (e.status === 'tentative') return 'confirm the details first';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(e.start || '')) return 'add a start time';
  if (e.end && e.end <= e.start) return 'end time must be after start time';
  return '';
}
const mdY = (d) => d.slice(5, 7) + '/' + d.slice(8, 10) + '/' + d.slice(0, 4);
const csvCell = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
function teamupCsv(p, events) {
  // Columns from Teamup's import help: Subject, Start Date, Start Time, End Date, End Time, All Day Event, Location, Who, Description.
  const head = ['Subject', 'Start Date', 'Start Time', 'End Date', 'End Time', 'All Day Event', 'Location', 'Who', 'Description'];
  const rows = events.map((e) => [e.title, mdY(e.date), e.start, mdY(e.date), e.end || '', 'False', e.location || p.place, p.who, e.details || '']);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
// ---------- server connection (Netlify Functions). Keys live on the server; the browser holds only the workspace key. ----------
const SERVER_KEY = 'post44-workspace-key'; // kept apart from workspace data, never included in backups
function workspaceKey() { try { return localStorage.getItem(SERVER_KEY) || ''; } catch { return ''; } }
const fmtWhen = (t) => new Date(t).toLocaleString('en-US', { timeZone: 'America/Phoenix', dateStyle: 'medium', timeStyle: 'short' });
const SYNC_TEXT = {
  connected: 'Connected to Teamup', 'not-configured': 'Not connected: the server isn’t set up yet', unauthorised: 'Not connected: the workspace key is missing or wrong',
  unavailable: 'Not connected: no server here (use a Teamup file instead)', unreachable: 'Teamup didn’t respond', error: 'Sync failed', 'teamup-error': 'Teamup returned an error', misconfigured: 'Server setting needs fixing'
};
async function callServer(path, opts = {}) {
  try {
    const res = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), 'x-workspace-key': workspaceKey() } });
    let body = null; try { body = await res.json(); } catch {}
    if (res.status === 404 && !body) return { status: 'unavailable', http: 404 };
    return { http: res.status, ...(body || { status: 'error' }) };
  } catch { return { status: 'unavailable' }; }
}
let syncing = false;
async function syncTeamup(quiet) {
  if (syncing) return; syncing = true;
  if(!canEdit()||cur().id!=='post44'){syncing=false;if(!quiet)notice('Only an editor or administrator can sync events.');return;}
  const p = cur(), r = await callServer('/api/teamup-sync');
  syncing = false;
  if (r.status === 'ok' && typeof r.ics === 'string') {
    const rep2 = importTeamup(p, r.ics); rep2.source = 'sync';
    p.sync = { status: 'connected', at: r.fetchedAt || new Date().toISOString(), message: '' };
    save(); render(); if (!quiet) notice(`Synced with Teamup: ${rep2.added} new, ${rep2.updated} updated${rep2.missing ? `, ${rep2.missing} no longer in Teamup` : ''}.`);
  } else {
    p.sync = { ...(p.sync || {}), status: r.status in SYNC_TEXT ? r.status : 'error', checkedAt: new Date().toISOString(), message: r.message || '' };
    save(); render(); if (!quiet) notice(SYNC_TEXT[p.sync.status] + '.');
  }
}
function syncLine(p) {
  const s = p.sync || {}, imp = p.lastImport, ok = s.status === 'connected';
  const last = s.at ? `Last synced ${html(fmtWhen(s.at))}` : imp ? `Last updated from a ${imp.source === 'sync' ? 'sync' : 'Teamup file'} ${html(fmtWhen(imp.at))}` : 'No Teamup events yet';
  return `<p class="status ${ok ? 'ok' : 'warn'}" id="sync-status">${ic('teamup')} <span><strong>${html(SYNC_TEXT[s.status] || 'Not synced yet')}</strong> · ${last}${!ok && s.message ? `<br><small>${html(s.message)}</small>` : ''}</span></p>`;
}

// ---------- Teamup .ics import (Teamup stays the source; re-imports update, never duplicate) ----------
// Teamup descriptions can hold HTML (<p>, <br>, &amp;). Posts and emails need plain words: "Bacon & Eggs", never "Bacon &amp; Eggs".
function plainText(t) {
  // kept inside so it also works when saved data is cleaned at start-up
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…' };
  const ENT_RE = /&(#\d+|#x[0-9a-f]+|[a-z]+);/gi;
  let s = String(t || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<li[^>]*>/gi, '• ').replace(/<[^>]+>/g, '');
  for (let i = 0; i < 3 && /&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(s); i++) { // twice-encoded text (&amp;amp;) needs a second pass
    s = s.replace(ENT_RE, (m, e) => {
      if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
      const hex = e[1].toLowerCase() === 'x', n = parseInt(e.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    });
  }
  return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
}
function icsUnescape(v) { return plainText(String(v || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1')).trim(); }
function icsDate(value, params) {
  // Returns { date: 'YYYY-MM-DD', time: 'HH:MM' | '' } in Arizona time.
  const m = String(value).match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  if (!m[4] || /VALUE=DATE(?!-)/i.test(params)) return { date: `${m[1]}-${m[2]}-${m[3]}`, time: '' };
  if (m[7]) { // UTC: Arizona is UTC-7 all year (no daylight saving time)
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - 7 * 3600e3);
    return { date: iso(d), time: d.toISOString().slice(11, 16) };
  }
  return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` };
}
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
function icsRule(rule, start) {
  const r = Object.fromEntries(String(rule).split(';').map((x) => x.split('=')));
  const out = {}; let ok = true;
  if (r.UNTIL) out.until = (icsDate(r.UNTIL, '') || {}).date;
  if (r.FREQ === 'WEEKLY') {
    out.repeat = 'weekly'; out.interval = +(r.INTERVAL || 1);
    if (r.BYDAY && (r.BYDAY.includes(',') || DAYS.indexOf(r.BYDAY) !== new Date(start + 'T12:00:00Z').getUTCDay())) ok = false;
  } else if (r.FREQ === 'MONTHLY' && !r.INTERVAL || r.FREQ === 'MONTHLY' && r.INTERVAL === '1') {
    const bd = r.BYDAY && r.BYDAY.match(/^(-?\d)?([A-Z]{2})$/);
    if (bd) { out.repeat = 'monthly-nth'; out.weekday = DAYS.indexOf(bd[2]); out.nth = +(bd[1] || r.BYSETPOS || 0); if (!out.nth) ok = false; }
    else if (!r.BYDAY) out.repeat = 'monthly'; else ok = false;
  } else ok = false;
  if (r.COUNT && ok) {
    const n = +r.COUNT; const occ = occurrences({ events: [{ id: 'x', title: 'x', date: start, ...out }] }, start, dayAdd(start, 3700)).map((o) => o.date);
    out.until = occ[Math.min(n, occ.length) - 1];
  }
  return ok ? out : null;
}
function parseIcs(text) {
  const lines = String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const events = []; let cur = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = { exdates: [] }; continue; }
    if (line === 'END:VEVENT') { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const [name, ...params] = line.slice(0, i).split(';'); const value = line.slice(i + 1); const ps = params.join(';');
    switch (name.toUpperCase()) {
      case 'UID': cur.uid = value.trim(); break;
      case 'SUMMARY': cur.title = icsUnescape(value); break;
      case 'DESCRIPTION': cur.details = icsUnescape(value); break;
      case 'LOCATION': cur.location = icsUnescape(value); break;
      case 'STATUS': cur.cancelled = /CANCELLED/i.test(value); break;
      case 'DTSTART': cur.start = icsDate(value.trim(), ps); break;
      case 'DTEND': cur.end = icsDate(value.trim(), ps); break;
      case 'RRULE': cur.rrule = value.trim(); break;
      case 'EXDATE': for (const v of value.split(',')) { const d = icsDate(v.trim(), ps); if (d) cur.exdates.push(d.date); } break;
      case 'RECURRENCE-ID': cur.recurrenceId = icsDate(value.trim(), ps); break;
    }
  }
  return events.filter((e) => e.uid && e.title && e.start);
}
function importTeamup(p, text) {
  const raw = parseIcs(text);
  const report = { at: new Date().toISOString(), count: 0, added: 0, updated: 0, linked: 0, missing: 0, unsupported: 0 };
  const masters = raw.filter((e) => !e.recurrenceId), overrides = raw.filter((e) => e.recurrenceId);
  const seen = new Set(); let minDate = '9999', maxDate = '0000';
  const toFields = (ie) => {
    const f = { title: ie.title, date: ie.start.date, start: ie.start.time, end: ie.end && ie.end.date === ie.start.date ? ie.end.time : '', location: ie.location || '', details: ie.details || '', repeat: '', interval: 1, nth: 0, weekday: 0, until: '', skip: [...new Set(ie.exdates)] };
    if (ie.rrule) { const r = icsRule(ie.rrule, f.date); if (r) Object.assign(f, r); else report.unsupported++; }
    return f;
  };
  const upsert = (key, f, cancelled) => {
    seen.add(key); report.count++;
    if (f.date < minDate) minDate = f.date; if (f.date > maxDate) maxDate = f.date;
    let ex = p.events.find((e) => e.teamupUid === key);
    if (!ex) { ex = p.events.find((e) => !e.teamupUid && e.date === f.date && e.title.trim().toLowerCase() === f.title.trim().toLowerCase()); if (ex) report.linked++; }
    if (ex) {
      const changed = ['title', 'date', 'start', 'end', 'location', 'details', 'repeat', 'until'].some((k) => (ex[k] || '') !== (f[k] || ''));
      Object.assign(ex, f, { teamupUid: key, missingFromTeamup: false, sentToTeamup: '' });
      if (cancelled) ex.status = 'cancelled'; else if (ex.status === 'cancelled' && !ex.cancelledHere) ex.status = 'confirmed';
      if (changed) report.updated++;
    } else {
      p.events.push({ id: 'tu' + hashText(key).replace('-', 'n'), ...f, teamupUid: key, category: 'Other', audience: 'auto', status: cancelled ? 'cancelled' : 'confirmed', channels: { calendar: true, email: true, social: true, signage: true }, notes: '', image: '', imageOk: false, cancelledDates: [] });
      report.added++;
    }
  };
  for (const ie of masters) upsert(ie.uid, toFields(ie), ie.cancelled);
  for (const ov of overrides) {
    // A single changed date of a repeating event: hide that date on the series, add it as its own event.
    const m = p.events.find((e) => e.teamupUid === ov.uid); if (m) m.skip = [...new Set([...(m.skip || []), ov.recurrenceId.date])];
    const f = toFields(ov); f.repeat = ''; upsert(`${ov.uid}#${ov.recurrenceId.date}`, f, ov.cancelled);
  }
  for (const e of p.events) if (e.teamupUid && !seen.has(e.teamupUid) && e.date >= minDate && e.date <= maxDate) { e.missingFromTeamup = true; report.missing++; }
  p.lastImport = report;
  return report;
}
function renderCalendar() {
  const p = cur(), imp = p.lastImport;
  const pending = p.events.filter((e) => !e.teamupUid && !e.sentToTeamup && channelOn(e, 'calendar') && e.status !== 'cancelled');
  const sent = p.events.filter((e) => !e.teamupUid && e.sentToTeamup);
  const bad = pending.filter(calIssue);
  return `${head('TEAMUP', 'Teamup', 'Teamup is Post 44’s calendar and the source of event information. Bring the latest events in from Teamup before making the email, posts or screens.')}
  <section class="panel"><h2>${ic('teamup')}Sync with Teamup</h2>
    ${syncLine(p)}
    <div class="controls">${btn(ic('download') + 'Sync Now', 'sync-teamup')}</div>
    <p class="hint">Reads Post 44’s Teamup calendar through the workspace server (read-only: nothing here can change Teamup). Syncing again updates events; it never makes copies.</p>
    <details class="howto"><summary>Backup method: import a Teamup file</summary>
      <ol class="steps"><li>In Teamup, an administrator opens <strong>Settings › Export Events</strong>.</li><li>Choose <strong>iCalendar (.ics)</strong>, the Post’s calendars and the dates, then click Export.</li><li>Choose that file here.</li></ol>
      <div class="controls">${btn(ic('upload') + 'Import Teamup File', 'import-teamup', 'secondary')}</div></details>
    ${imp ? `<p class="status ok">Last ${imp.source === 'sync' ? 'sync' : 'file import'} ${html(fmtWhen(imp.at))}: ${imp.added} new, ${imp.updated} updated, ${imp.linked} matched to events added here${imp.missing ? `, <strong>${imp.missing} no longer in Teamup</strong> (check them on the Events page)` : ''}${imp.unsupported ? `, ${imp.unsupported} with a repeat pattern this workspace can’t follow (first date only)` : ''}.</p>` : ''}
  </section>
  <section class="panel"><h2>${ic('upload')}Events added here that aren’t in Teamup yet</h2>
    ${pending.length ? `<table class="list"><thead><tr><th>Date</th><th>Event</th><th>Time</th></tr></thead><tbody>${pending.map((e) => `<tr><td>${html(fmtShort(e.date))}</td><td>${html(e.title)}</td><td>${html(timeText(e)) || '<span class="warn">add a start time</span>'}</td></tr>`).join('')}</tbody></table>
      ${bad.length ? `<ul class="issues">${bad.map((e) => `<li>${html(e.title)}: ${calIssue(e)}</li>`).join('')}</ul>` : ''}
      <div class="controls">${btn(ic('download') + 'Download File for Teamup', 'export-teamup', 'secondary' + (bad.length ? ' blocked' : ''))}</div>
      <p class="hint">Import this file into Teamup under Settings › Import Events, then bring the Teamup file back in here. These events are then marked as sent, so they can’t be sent twice.</p>` : '<p>None. Everything is in Teamup.</p>'}
    ${sent.length ? `<p class="hint">${sent.length} event(s) sent to Teamup and waiting for the next import: ${sent.map((e) => html(e.title)).join(', ')}.</p>` : ''}
  </section>`;
}

// ---------- Constant Contact email ----------
function defaultEmailMonday() { const t=todayAz(), d=new Date(t+'T12:00:00Z').getUTCDay(); return d===0||d===6?dayAdd(weekStart(t),7):weekStart(t); }
function emailRange() { const f=view.emailFrom || defaultEmailMonday(); return [f, view.emailTo || dayAdd(f,6)]; }
function isAnnouncement() { return view.emailMode==='announcement'; }
function announcementKeys(p) { return Object.keys(p.editorial||{}).filter(k=>k.startsWith('announcement-')).reverse(); }
function initAnnouncement(p) { if(!view.announcementId) view.announcementId=announcementKeys(p)[0]||'announcement-'+uid(); }
function emailEditorial(p) { const saved=(p.editorial ||= {})[reviewKey()]; return saved || (!isAnnouncement()&&emailRange()[0]===defaultEmailMonday()&&p.emailIntro?{intro:p.emailIntro}:{}); }
function emailSubject(p) { return isAnnouncement()?cleanCopy(emailEditorial(p).subject):p.newsletterTitle+' | '+dateRangeLabel(...emailRange()); }
function emailIssue(p) { return isAnnouncement()?announcementIssue(emailEditorial(p)):''; }
function emailFileKey() { return isAnnouncement()?reviewKey():emailRange()[0]; }
function setEditorial(p,k,v) { (p.editorial ||= {})[reviewKey()]={...emailEditorial(p),[k]:v}; save(); }
function futureEditorialEvents(p) { const [,t]=emailRange(); return occurrences(p,dayAdd(t,1),dayAdd(t,60)).filter(e=>eligible(e,'email')&&live(e)).map(outward); }
function editorialSelect(label,id,events,selected) { return `<label class="field">${label}<select id="${id}"><option value="">None</option>${events.map(e=>`<option value="${html(occurrenceKey(e))}" ${selected===occurrenceKey(e)?'selected':''}>${html(fmtShort(e.date)+' · '+e.title)}</option>`).join('')}</select></label>`; }
function editorialCard(e,label) {return e?emailFeature({label,title:e.title,date:fmtLong(e.date),time:timeText(e),location:e.location,details:e.details,imageUrl:e.imageOk?e.emailImageUrl:'',imageAlt:e.title}):'';}
function emailEvents(p) { const [f,t]=emailRange(); return occurrences(p,f,t).filter(e=>channelOn(e,'email')).map(outward); }
function emailHtml(p) {
  if(isAnnouncement()){
    const ed=emailEditorial(p);
    return brandEmail({post:p,subject:emailSubject(p)||'Post 44 announcement',headline:cleanCopy(ed.headline)||'Your announcement headline',rows:announcementRows(ed)});
  }
  const evs=emailEvents(p),[f,t]=emailRange(),ed=emailEditorial(p),featured=evs.find(e=>occurrenceKey(e)===ed.featured&&live(e)&&e.status!=='tentative'),future=futureEditorialEvents(p),dates=[...new Set([ed.save1,ed.save2])].filter(Boolean).map(k=>future.find(e=>occurrenceKey(e)===k)).filter(Boolean);
  const cards=evs.map((e,i)=>emailEventCard({date:fmtLong(e.date),title:e.title,time:timeText(e)||(/^post closed$/i.test(e.title)?'Closed all day':''),location:e.location,cancelled:e.cancelled,tentative:e.status==='tentative',alternate:i%2===1})).join('');
  return brandEmail({post:p,subject:emailSubject(p),headline:dateRangeLabel(f,t),rows:
    (ed.intro?emailSection('',paragraphs(ed.intro)):'')+
    editorialCard(featured,featured?'Featured · '+featured.title:'')+
    emailSection('This Week at Scottsdale American Legion',cards||'<p>No events scheduled for these dates.</p>',{accent:BLUE})+
    dates.map(e=>editorialCard(e,'Save the Date · '+fmtShort(e.date))).join('')
  });
}
function reviewKey() { if(isAnnouncement()){initAnnouncement(cur());return view.announcementId;}return emailRange().join('_'); }
function hashText(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); }
function emailReview(p) { if(emailIssue(p))return null;const r = (p.review || {})[reviewKey()]; return r && r.hash === hashText(emailHtml(p)) ? r : null; }
function reviewPanel(p) {
  const r=emailReview(p), issue=emailIssue(p);
  return `<h2>${ic('events')}Review before sending</h2>${r ? `<p class="status ok">Reviewed by ${html(r.by)} on ${html(new Date(r.at).toLocaleString('en-US', { timeZone: 'America/Phoenix', dateStyle: 'medium', timeStyle: 'short' }))}. Editing this email clears its review.</p>` : `<p id="email-validation" class="hint">${html(issue)}</p><label class="field">Reviewed by<input id="review-by" maxlength="60" placeholder="Name of the officer checking it"></label><label class="check"><input type="checkbox" id="review-ok"> I have checked the content, dates, times and wording</label>${btn('Mark as Reviewed', 'mark-reviewed', 'secondary',issue||!canReview()?'disabled':'')}`}`;
}
function announcementFields(p,ed) {
  const key=reviewKey(), keys=announcementKeys(p);
  const field=(label,k,max,placeholder='',type='text')=>`<label class="field">${label}<input data-announcement-field="${k}" type="${type}" maxlength="${max}" placeholder="${html(placeholder)}" value="${html(ed[k]||'')}"></label>`;
  return `<div class="controls"><label class="field" style="flex:1">Saved announcements<select id="announcement-select">${keys.includes(key)?'':`<option value="${html(key)}" selected>New announcement</option>`}${keys.map(k=>`<option value="${html(k)}" ${k===key?'selected':''}>${html(p.editorial[k].subject||p.editorial[k].headline||'Untitled announcement')}</option>`).join('')}</select></label>${btn('New announcement','new-announcement','secondary',canEdit()?'':'disabled')}</div>
<h2>Write your announcement</h2>
${field('Email subject','subject',160,'Christmas at Post 44')}
${field('Headline','headline',120,'Christmas at Post 44')}
${field('Subheading (optional)','subheading',160,'Date, time or short introduction')}
<label class="field">Message<textarea data-announcement-field="body" rows="7" maxlength="5000" placeholder="Type or paste your message here. Blank lines make new paragraphs.">${html(ed.body||'')}</textarea></label>
<details class="howto" ${ed.imageUrl||ed.ctaUrl?'open':''}><summary>Optional image or button</summary>
<p class="hint">Use a publicly accessible HTTPS image from the Constant Contact library, not a private Drive link. Optimise images before uploading.</p>${btn('Open Image Optimiser','goto-optimizer','secondary')}
${field('Image URL','imageUrl',1000,'https://','url')}${field('Image description (alt text)','imageAlt',180,'Describe the image')}
${field('Button text','ctaLabel',60,'View event details')}${field('Button link','ctaUrl',1000,'https://','url')}</details>
<p class="hint">The existing Constant Contact banner, colours, contact details and footer are built in. Your text is saved as a draft.</p>`;
}
function refreshEmailPreview(p) {
  const frame=$('#email-frame');if(frame)frame.srcdoc=previewEmail(emailHtml(p));
  const r=emailReview(p), box=$('.review'), issue=emailIssue(p);
  if(box&&box.classList.contains('done')!==!!r){box.classList.toggle('done',!!r);box.innerHTML=reviewPanel(p);if(!canReview())box.querySelectorAll('input,button').forEach(el=>el.disabled=true);}
  const validation=$('#email-validation');if(validation)validation.textContent=issue;
  const mark=$('[data-action=mark-reviewed]');if(mark)mark.disabled=!!issue||!canReview();
  const send=$('[data-action=handoff-email]');if(send)send.disabled=!r||!canSend();
  const hint=$('#email-send-hint');if(hint)hint.textContent=r?'':'Review it first.';
}
function renderEmail() {
  const p = cur(), [f, t] = emailRange(), evs = emailEvents(p), r = emailReview(p), ed=emailEditorial(p), future=futureEditorialEvents(p);
  return `${head('CONSTANT CONTACT', isAnnouncement()?'Email announcement':'Weekly member email', isAnnouncement()?'Enter your subject, headline and message. The Post’s banner and footer are already in place.':'Choose a week and add your opening message. The calendar supplies the events.')}
  <div class="panel"><label class="field">Email template<select id="email-mode"><option value="weekly" ${!isAnnouncement()?'selected':''}>Weekly newsletter – This Week at Post 44</option><option value="announcement" ${isAnnouncement()?'selected':''}>Standalone announcement – write your own</option></select></label>
    ${isAnnouncement()?announcementFields(p,ed):`${rangeFields('email', f, t)}
    <div class="controls">${btn('Previous week','email-prev','secondary')}${btn('Next week','email-next','secondary')}</div>
    <h2>Which events should stand out?</h2><div class="grid2">${editorialSelect('Featured Event','email-featured',evs.filter(e=>live(e)&&e.status!=='tentative'),ed.featured)}${editorialSelect('Save the Date 1','email-save1',future,ed.save1)}${editorialSelect('Save the Date 2','email-save2',future,ed.save2)}</div>
    <label class="field">Opening message (optional)<textarea id="email-intro" rows="3" maxlength="700">${html(ed.intro||'')}</textarea></label>
    <p><strong>${evs.filter(live).length}</strong> event(s)${evs.some((e) => e.cancelled) ? `, <strong>${evs.filter((e) => e.cancelled).length}</strong> shown as cancelled` : ''}.${evs.some((e) => live(e) && e.status === 'tentative') ? ' <span class="warn">Some are not confirmed yet and will say so.</span>' : ''}</p>`}
    </div><section class="preview"><h2>Check the email</h2><iframe title="Email preview" id="email-frame" srcdoc="${html(previewEmail(emailHtml(p)))}"></iframe></section>
    <div class="panel"><div class="review ${r ? 'done' : ''}">${reviewPanel(p)}</div>

    <div class="handoff"><h2>${ic('email')}${access.handoffMode==='live'?'Create a Constant Contact draft':'Practise creating the email draft'}</h2>
      <p class="hint">${access.handoffMode==='live'?'An officer can create the draft here, then open Constant Contact to send a test or schedule it.':'This preview lets an officer test the last step. The test creates no email in Constant Contact.'}</p>
      <div class="controls">${btn(ic('upload') + (access.handoffMode==='live'?'Create email draft':'Test this draft'), 'handoff-email', 'secondary', r ? '' : 'disabled')}<span class="hint" id="email-send-hint">${r?'':'Review it first.'}</span></div>
      ${handoffLog(p, 'email-draft')}</div>
    <details class="howto"><summary>Copy or download for manual use</summary><div class="controls">${btn('Copy email code','copy-email','secondary')}${btn('Download email file','download-email','secondary')}</div><ol><li>Create an email and choose <strong>Custom Code</strong>.</li><li>Paste the copied code.</li><li>Send yourself a test before scheduling.</li></ol></details>
  </div>
`;
}

// ---------- website content editor ----------
function websiteKeys(p){return Object.keys(p.editorial||{}).filter(k=>k.startsWith('website-')).reverse();}
function websiteKey(p){if(!view.websiteId)view.websiteId=websiteKeys(p)[0]||websiteRecordKey(uid());return view.websiteId;}
function websiteDraft(p){return (p.editorial||{})[websiteKey(p)]||{kind:'news'};}
function websiteEvents(p){return occurrences(p,todayAz(),dayAdd(todayAz(),90)).filter(websiteEligible);}
function websiteSourceVersion(p,d){
  if(!d.sourceKey)return '';
  const e=websiteEvents(p).find(e=>occurrenceKey(e)===d.sourceKey);
  return e?JSON.stringify([cleanTitle(e),e.date,e.start,e.end,e.location,publicCopy(e),e.imageOk,e.emailImageUrl]):'missing';
}
function websiteValidation(p,d=websiteDraft(p)){
  const issue=websiteIssue(d,p.events,p.website);
  if(issue)return issue;
  if(d.sourceKey&&websiteSourceVersion(p,d)!==d.sourceVersion)return 'The source Teamup event changed or is no longer public. Refresh it from Teamup before reviewing.';
  return '';
}
function saveWebsite(p,changes){const key=websiteKey(p);(p.editorial||={})[key]={...websiteDraft(p),...changes};save();}
function websiteReview(p){
  const d=websiteDraft(p),r=(p.review||{})[websiteKey(p)];
  return !websiteValidation(p,d)&&r&&r.hash===hashText(websiteFingerprint(d,p.website,websiteSourceVersion(p,d)))?r:null;
}
function websiteReviewPanel(p){
  const r=websiteReview(p),issue=websiteValidation(p);
  return `<h2>Review website content</h2>${r?`<p class="status ok">Reviewed by ${html(r.by)} · ${html(fmtWhen(r.at))}. Editing the content clears this review.</p>`:`<p class="hint" id="website-validation">${html(issue)}</p><label class="field">Reviewed by<input id="website-review-by" maxlength="60" placeholder="Officer name"></label><label class="check"><input type="checkbox" id="website-review-ok"> I have checked the public content, dates, links and image rights.</label>${btn('Mark as Reviewed','website-review','secondary',issue||!canReview()?'disabled':'')}`}`;
}
function websiteField(d,label,key,max=180,placeholder='',type='text'){return `<label class="field">${html(label)}<input type="${type}" data-website-field="${key}" maxlength="${max}" placeholder="${html(placeholder)}" value="${html(d[key]||'')}"></label>`;}
function renderWebsite(){
  const p=cur(),d=websiteDraft(p),key=websiteKey(p),keys=websiteKeys(p),r=websiteReview(p),events=websiteEvents(p);
  const kind=d.kind||'news',selected=keys.includes(key);
  return `${head('WEBSITE', 'Website', 'Prepare updates to the existing Post 44 website. Nothing is published automatically.')}
  <div class="panel">
  <h2>Write your update</h2>
  <div class="controls"><label class="field" style="flex:1">Saved website drafts<select id="website-drafts">${selected?'':`<option value="${html(key)}" selected>New website draft</option>`}${keys.map(k=>`<option value="${html(k)}" ${k===key?'selected':''}>${html(p.editorial[k].title||'Untitled website draft')}</option>`).join('')}</select></label>${btn('New website draft','website-new','secondary')}</div>
  <label class="field">What are you editing?<select data-website-field="kind">${Object.entries(WEBSITE_KINDS).map(([v,t])=>`<option value="${v}" ${v===kind?'selected':''}>${html(t)}</option>`).join('')}</select></label>
  ${kind==='page'?websiteField(d,'Existing page or post URL','pageUrl',500,'https://azpost44.org/…','url'):''}
  <details class="howto"><summary>Use a public Teamup event</summary><div class="grid2"><label class="field">Confirmed public events<select id="website-event"><option value="">Choose an event</option>${events.map(e=>`<option value="${html(occurrenceKey(e))}" ${d.sourceKey===occurrenceKey(e)?'selected':''}>${html(fmtShort(e.date)+' · '+cleanTitle(e))}</option>`).join('')}</select></label></div>${btn('Use event details','website-use-event','secondary')}<p class="hint">Only confirmed public events appear here. Reusing an event updates this draft, not Teamup.</p></details>
  ${websiteField(d,'Headline','title',160,'e.g. Christmas at Post 44')}
  <label class="field">Website text<textarea data-website-field="body" rows="8" maxlength="12000" placeholder="Write or paste public-facing text. Blank lines start new paragraphs.">${html(d.body||'')}</textarea></label>
  <details class="howto" ${d.imageUrl||d.ctaUrl?'open':''}><summary>Image and link (optional)</summary>
  <p class="hint">Use the WordPress media library or another public, approved image URL. Compress graphics first.</p>
  ${btn('Open Image Optimiser','goto-optimizer','secondary')}
  ${websiteField(d,'Image URL','imageUrl',1000,'https://','url')}${websiteField(d,'Image alt text','imageAlt',180,'Describe the image')}
  ${websiteField(d,'Button or link label','ctaLabel',80,'View event details')}${websiteField(d,'Button link','ctaUrl',1000,'https://','url')}</details>
  </div><section class="preview"><h2>Check your website update</h2><iframe title="Website content preview" id="website-frame" sandbox="" srcdoc="${html(websitePreview(d,p))}"></iframe></section>
  <div class="panel"><div id="website-review" class="review ${r?'done':''}">${websiteReviewPanel(p)}</div>
  <h2>Put the reviewed update on the website</h2><p>Copy the update, then open WordPress and paste it into the page or post. A website editor publishes it there.</p>
  <div class="controls">${btn('Copy for WordPress','website-paste','primary',r?'':'disabled')}<a class="secondary" href="https://azpost44.org/wp-admin/${kind==='news'?'post-new.php':''}" target="_blank" rel="noopener noreferrer">Open WordPress</a></div>
  <details class="howto"><summary>Other ways to use the update</summary><div class="controls">${btn('Copy website HTML','website-copy','secondary',r?'':'disabled')}${btn('Download content file','website-download','secondary',r?'':'disabled')}</div></details>

  </div>`;
}
function refreshWebsitePreview(p){
  const d=websiteDraft(p),r=websiteReview(p),box=$('#website-review'),issue=websiteValidation(p);
  const frame=$('#website-frame');if(frame)frame.srcdoc=websitePreview(d,p);
  if(box&&box.classList.contains('done')!==!!r){box.classList.toggle('done',!!r);box.innerHTML=websiteReviewPanel(p);if(!canReview())box.querySelectorAll('input,button').forEach(el=>el.disabled=true);}
  const validation=$('#website-validation');if(validation)validation.textContent=issue;
  const mark=$('[data-action=website-review]');if(mark)mark.disabled=!!issue||!canReview();
  for(const a of ['website-paste','website-copy','website-download']){const b=$('[data-action='+a+']');if(b)b.disabled=!r;}
  const selected=$('#website-drafts')?.selectedOptions[0];if(selected)selected.textContent=d.title||'Untitled website draft';
}
function useWebsiteEvent(p){
  if(!canEdit())return;
  const e=websiteEvents(p).find(e=>occurrenceKey(e)===$('#website-event')?.value);
  if(!e){notice('Choose a confirmed public event.');return;}
  const d=websiteDraft(p);if(d.body&&!confirm('Replace the current draft text with this event’s public details?'))return;
  const sourceKey=occurrenceKey(e);
  saveWebsite(p,{title:cleanTitle(e),body:[fmtLong(e.date),timeText(e),e.location,publicCopy(e)].filter(Boolean).join('\n\n'),sourceKey,sourceVersion:websiteSourceVersion(p,{sourceKey}),imageUrl:e.imageOk?e.emailImageUrl||'':'',imageAlt:e.imageOk&&e.emailImageUrl?cleanTitle(e):''});render();notice('Public Teamup details added to the website draft.');
}
// ---------- Facebook ----------
function socialDraft(p, date) {
  const saved = p.social[date];
  if (saved && typeof saved.text === 'string') return { text: saved.text, status: saved.status || 'draft', auto: false };
  const day = occurrences(p, date, date).filter((e) => channelOn(e, 'social')).map(outward);
  const evs = day.filter((e) => live(e) && e.status !== 'tentative'), off = day.filter((e) => e.cancelled);
  const parts = [];
  if (off.length) parts.push(off.map((e) => `Please note: ${e.title} is cancelled today.`).join('\n'));
  if (evs.length) parts.push(`Today at American Legion Post 44:\n\n` + evs.map((e) => `${e.title}${e.start ? ' – ' + t12(e.start) : ''}${e.details ? '\n' + e.details : ''}`).join('\n\n'));
  else if (!off.length) {
    const next = occurrences(p, dayAdd(date, 1), dayAdd(date, 7)).filter((e) => eligible(e,'social') && live(e)).map(outward)[0];
    if (next) parts.push(`Coming up ${fmtDay(next.date)} at American Legion Post 44: ${next.title}${next.start ? ', ' + t12(next.start) : ''}.${next.details ? '\n' + next.details : ''}`);
  }
  let text = parts.join('\n\n');
  if (text) text += `\n\nThe Heart of Old Town Scottsdale · ${p.address || 'Old Town Scottsdale'}${p.website ? '\n' + p.website : ''}`;
  return { text, status: saved?.status || 'draft', auto: true };
}
function renderSocial() {
  const p = cur(), ws = view.socialWeek || weekStart(todayAz());
  const days = Array.from({ length: 7 }, (_, i) => dayAdd(ws, i));
  const qOn = shared.status === 'ok';
  const selected = days[view.socialDayIndex ?? Math.max(0,days.indexOf(todayAz()))];
  return `${head('FACEBOOK', 'Facebook Posts', 'Choose the date, then read or change the message for that day.')}
  <div class="panel weekbar">${btn('← Previous week', 'prev-week', 'secondary')}<strong>Week of ${html(fmtShort(ws))}</strong>${btn('Next week →', 'next-week', 'secondary')}</div>
  <label class="field social-day">Which day is the post for?<select id="social-day">${days.map((date,i)=>`<option value="${i}" ${date===selected?'selected':''}>${html(fmtLong(date))}${date===todayAz()?' (today)':''}</option>`).join('')}</select></label>
  ${[selected].map((d) => { const s = socialDraft(p, d); const img = occurrences(p, d, d).find((e) => channelOn(e, 'social') && (e.image||e.assetId) && e.imageOk); return `<section class="panel day ${d === todayAz() ? 'today' : ''}">
    <div class="dayhead"><h2>${html(fmtLong(d))}${d === todayAz() ? ' <span class="chip">Today</span>' : ''}</h2>
${qOn ? '' : `<label>Record what happened <select data-social-status="${d}"><option value="draft" ${s.status === 'draft' ? 'selected' : ''}>Draft</option><option value="scheduled" ${s.status === 'scheduled' ? 'selected' : ''}>Scheduled</option><option value="posted" ${s.status === 'posted' ? 'selected' : ''}>Posted</option></select></label>`}</div>
    <textarea data-social-text="${d}" rows="5" aria-label="Facebook post for ${html(fmtLong(d))}" placeholder="No event to promote. Write something, or leave blank.">${html(s.text)}</textarea>
    <div class="controls"><span class="hint">${s.auto ? 'Drafted from your events. Edit freely.' : 'Your edited version.'}${draftIssue(s.text,p.events)?' · '+html(draftIssue(s.text,p.events)):''}${img ? ' Picture available from the event.' : ''}</span><div>${s.auto ? '' : `<button class="quiet" data-social-reset="${d}">Use automatic draft</button>`}<button class="secondary" data-social-copy="${d}">Copy Facebook post</button></div></div>
    ${qOn ? (() => { const q = queueFor(`FBDAY-${d}`), st = q?.status || ''; return `<div class="queue-row"><span class="qstatus ${st === 'Published' ? 'done' : st === 'APPROVED - FACEBOOK' ? 'approved' : st ? 'review' : ''}">${st === 'Published' ? 'Done' : st === 'APPROVED - FACEBOOK' ? 'Approved' : 'To do'}${st === 'Published' && q.publishedAt ? ` · ${html(q.publishedAt)}` : ''}</span>${st === 'Published' ? '' : st === 'APPROVED - FACEBOOK' ? `<button class="secondary" data-queue-review="${d}">Undo approval</button>` : `<button class="primary" data-queue-approve="${d}">Approve</button>`}</div>`; })() : ''}
  </section>`; }).join('')}`;
}

// ---------- signage ----------
function signEvents(p) { const t = todayAz(); return occurrences(p, t, dayAdd(t, view.signDays - 1)).filter((e) => eligible(e,'signage')).map(outward); }
function renderSignage() {
  const p = cur(), evs = signEvents(p);
  return `${head('OPTISIGNS', 'TV screens', 'Choose how far ahead to look. Check the slides, then download the ones you want to put on the TVs using OptiSigns.')}
  <div class="panel"><div class="controls"><label class="field inline">Events in the next<select id="sign-days">${[7, 14, 30].map((n) => `<option value="${n}" ${view.signDays === n ? 'selected' : ''}>${n} days</option>`).join('')}</select></label><div>${btn('Play Slideshow', 'play-slides', 'secondary', evs.length ? '' : 'disabled')}${btn(ic('download') + 'Download All Slides', 'download-slides', 'primary', evs.length ? '' : 'disabled')}</div></div>
  <p class="hint">Confirmed events marked for signage. Cancelled dates get a clear “Cancelled” slide so nobody turns up. Pictures appear only when permission is ticked.</p></div>
  <div class="slides">${evs.length ? evs.map((e, i) => `<figure class="slide"><canvas width="1920" height="1080" data-slide="${i}" aria-label="Slide: ${html(e.title)}"></canvas><figcaption>${html(fmtShort(e.date))} · ${html(e.title)}${e.cancelled ? ' (cancelled)' : ''} <button class="quiet" data-slide-download="${i}">Download</button></figcaption></figure>`).join('') : '<div class="panel"><p>No confirmed TV slides for these dates. Try a longer date range, or open an event and choose TV screens.</p><button class="secondary" data-page="events">Choose an event</button></div>'}</div>`;
}
const imgCache = new Map();
function loadImg(src) {
  if (!src) return Promise.resolve(null);
  if (imgCache.has(src)) return imgCache.get(src);
  const pr = new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  imgCache.set(src, pr); return pr;
}
function wrap(c, text, x, y, maxW, lh, maxLines) {
  const words = String(text).split(/\s+/); let line = '', lines = [];
  for (const w of words) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
  lines.forEach((l, i) => c.fillText(l, x, y + i * lh)); return lines.length;
}
const FORMATS = {
  square: { w: 1080, h: 1080, label: 'Facebook post', note: 'Square, 1080 × 1080' },
  fbcover: { w: 1920, h: 1005, label: 'Facebook event cover', note: '1920 × 1005 (Facebook’s recommended event cover size)' },
  teamup: { w: 1200, h: 675, label: 'Teamup event image', note: '1200 × 675 (16:9 web picture; Teamup publishes no fixed size)' },
  signage: { w: 1920, h: 1080, label: 'OptiSigns screen', note: 'Landscape, 1920 × 1080' }
};
const UI_FONT = '"Avenir Next","Futura PT",Futura,"Century Gothic","Segoe UI",Arial,sans-serif';
async function fontsReady() { try { await Promise.all(['700 40px Roboto', '900 40px Roboto', '40px "Great Vibes"'].map((f) => document.fonts.load(f))); } catch {} }
async function paintGraphic(canvas, p, e, fmtKey) {
  const c = canvas.getContext && canvas.getContext('2d'); if (!c || !e) return;
  const F = FORMATS[fmtKey], W = F.w, H = F.h; canvas.width = W; canvas.height = H;
  await fontsReady();
  const readyPicture=await eventImage(e);
  if(readyPicture&&e.imageKind==='artwork'&&!e.cancelled){fitArt(c,readyPicture,W,H);return;}
  const s = Math.min(W, H) / 1080; // scale unit
  const bar = Math.round(150 * s);
  // header band: white, brand mark lockup (only the approved file) + Post name, tagline on the right
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, bar);
  c.fillStyle = RED; c.fillRect(0, bar - Math.round(8 * s), W, Math.round(8 * s));
  const mark = await loadImg(p.brandmark || MARK_PATH);
  let x = Math.round(48 * s); const midY = (bar - 8 * s) / 2;
  c.textBaseline = 'middle';
  if (mark) { const mh = 78 * s, mw = mark.width * (mh / mark.height); c.drawImage(mark, x, midY - mh / 2, mw, mh); x += mw + 28 * s; c.fillStyle = BLUE; c.fillRect(x, midY - 50 * s, Math.max(2, 3 * s), 100 * s); x += 28 * s; }
  else { c.fillStyle = BLUE; c.font = `700 ${Math.round(26 * s)}px ${UI_FONT}`; c.fillText('AMERICAN LEGION', x, midY - 18 * s); c.font = `${Math.round(30 * s)}px ${UI_FONT}`; c.fillText(p.name, x, midY + 20 * s); x = -1; }
  if (x > 0) { c.fillStyle = BLUE; c.font = `300 ${Math.round(34 * s)}px ${UI_FONT}`; const m = String(p.name).match(/^(.*?)\s*(Post\s*\d+)$/i); if (m && m[1]) { c.fillText(m[1], x, midY - 19 * s); c.fillText(m[2], x, midY + 21 * s); } else c.fillText(p.name, x, midY); }
  if (W >= 1200 || fmtKey === 'square') {
    // "The Heart of Old Town Scottsdale" — bold sans with script "Heart", right-aligned
    const rx = W - 48 * s; c.textAlign = 'right';
    c.fillStyle = BLUE; c.font = `700 ${Math.round(30 * s)}px Roboto, Arial, sans-serif`; c.fillText('Old Town Scottsdale', rx, midY + 22 * s);
    const ofW = c.measureText(' of').width; c.fillText(' of', rx, midY - 18 * s);
    c.fillStyle = RED; c.font = `${Math.round(50 * s)}px "Great Vibes", cursive`; const hW = c.measureText('Heart').width; c.fillText('Heart', rx - ofW, midY - 20 * s);
    c.fillStyle = BLUE; c.font = `700 ${Math.round(30 * s)}px Roboto, Arial, sans-serif`; c.fillText('The ', rx - ofW - hW, midY - 18 * s);
    c.textAlign = 'left';
  }
  // body
  const pic = readyPicture;
  const top = bar, bodyH = H - top;
  c.fillStyle = BLUE; c.fillRect(0, top, W, bodyH);
  let tx = Math.round(64 * s), tw = W - 2 * tx, ty = top + 70 * s;
  if (pic) {
    if (fmtKey === 'square') { const ph = Math.round(bodyH * 0.48); coverImg(c, pic, 0, top, W, ph); ty = top + ph + 54 * s; }
    else { const pw = Math.round(W * 0.42); coverImg(c, pic, W - pw, top, pw, bodyH); tw = W - pw - 2 * tx; }
  }
  c.textBaseline = 'top';
  c.fillStyle = '#ffffff'; c.globalAlpha = .85; c.font = `600 ${Math.round(30 * s)}px ${UI_FONT}`; c.fillText(fmtLong(e.date).toUpperCase(), tx, ty); c.globalAlpha = 1;
  ty += 56 * s;
  const titleSize = Math.round((fmtKey === 'square' && pic ? 78 : 96) * s);
  c.font = `900 ${titleSize}px Roboto, Arial, sans-serif`;
  const n = wrap(c, e.title, tx, ty, tw, titleSize * 1.08, pic && fmtKey === 'square' ? 2 : 3);
  ty += n * titleSize * 1.08 + 22 * s;
  if (e.cancelled) {
    c.fillStyle = RED; const bh = 92 * s; c.fillRect(tx, ty, Math.min(tw, 560 * s), bh); c.fillStyle = '#ffffff'; c.font = `900 ${Math.round(58 * s)}px Roboto, Arial, sans-serif`; c.fillText('CANCELLED', tx + 26 * s, ty + 16 * s);
    return;
  }
  c.fillStyle = RED; c.fillRect(tx, ty, 90 * s, 8 * s); ty += 34 * s;
  c.fillStyle = '#ffffff';
  if (timeText(e)) { c.font = `700 ${Math.round(48 * s)}px Roboto, Arial, sans-serif`; c.fillText(timeText(e), tx, ty); ty += 70 * s; }
  if (e.details && ty < H - 100 * s) { c.font = `${Math.round(36 * s)}px ${UI_FONT}`; c.globalAlpha = .92; wrap(c, e.details, tx, ty, tw, 48 * s, Math.max(1, Math.floor((H - 60 * s - ty) / (48 * s)))); c.globalAlpha = 1; }
}
function coverImg(c, im, x, y, w, h) { const k = Math.max(w / im.width, h / im.height), iw = im.width * k, ih = im.height * k; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); c.restore(); }
async function paintSlide(canvas, p, e) { return paintGraphic(canvas, p, e, 'signage'); }
async function drawSignagePreviews() { const p = cur(), evs = signEvents(p); for (const cv of document.querySelectorAll('canvas[data-slide]')) await paintSlide(cv, p, evs[+cv.dataset.slide]); }
function downloadCanvas(cv, name) { cv.toBlob((b) => { const u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 800); }, 'image/png'); }
const slug = (s) => String(s).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 40);
let slideTimer = null;
async function playSlides() {
  const p = cur(), evs = signEvents(p); if (!evs.length) return;
  const box = $('#slideshow'); box.hidden = false; box.innerHTML = `<canvas width="1920" height="1080"></canvas><button class="secondary close" data-action="stop-slides">Close slideshow (Esc)</button>`;
  const cv = box.querySelector('canvas'); let i = 0;
  const show = async () => { await paintSlide(cv, p, evs[i % evs.length]); i++; };
  await show(); clearInterval(slideTimer); slideTimer = setInterval(show, 8000);
  box.requestFullscreen?.().catch(() => {});
}
function stopSlides() { clearInterval(slideTimer); slideTimer = null; const box = $('#slideshow'); box.hidden = true; box.innerHTML = ''; if (document.fullscreenElement) document.exitFullscreen?.(); }
function gfxEvents(p) { const t = todayAz(); return occurrences(p, t, dayAdd(t, 60)).filter(e=>eligible(e,'social')||eligible(e,'signage')).map(outward); }
// ---------- image optimiser ----------
const opt={source:null,name:'',profile:'email',result:null,preview:'',files:null,status:'',running:false};
function optimizerPanel(){
  const r=opt.result,fmt=opt.profile;
  return `<section class="panel" id="image-optimizer"><h2>Make a picture smaller</h2><p class="hint">Create smaller, channel-ready copies. Finished artwork is fitted at its original aspect ratio; logos, text and original files are not altered.</p>
  <label class="field">Optimize for<select id="opt-profile">${Object.entries(IMAGE_PROFILES).map(([k,v])=>`<option value="${k}" ${k===fmt?'selected':''}>${html(v.label)}</option>`).join('')}</select></label>
  <label class="field">Choose a PNG, JPEG or WebP<input type="file" id="opt-file" accept="image/png,image/jpeg,image/webp"></label>
  ${btn('Browse shared artwork','optimizer-browse','secondary')}
  ${opt.files?`<label class="field">Shared artwork<select id="opt-drive"><option value="">Select a file</option>${opt.files.map(f=>`<option value="${html(f.id)}">${html(f.name)} · ${sizeLabel(f.size||0)}</option>`).join('')}</select></label>${btn('Optimise selected file','optimizer-drive','secondary')}`:''}
  ${opt.status?`<p class="hint" role="status">${html(opt.status)}</p>`:''}
  ${r?`<div class="grid2"><figure style="margin:0"><img src="${html(opt.preview)}" alt="Optimised preview of ${html(opt.name)}" style="max-width:100%;max-height:380px;object-fit:contain" loading="lazy"></figure><div><h3>${html(opt.name)}</h3><p><strong>${sizeLabel(r.originalBytes)} → ${sizeLabel(r.bytes)}</strong> · ${reduction(r.originalBytes,r.bytes)>0?reduction(r.originalBytes,r.bytes)+'% smaller':'No size saving at this setting'}</p><p>${r.originalWidth} × ${r.originalHeight} → ${r.width} × ${r.height} pixels</p>${btn(ic('download')+'Download optimised '+r.ext.toUpperCase(),'optimizer-download','primary')}</div></div>`:''}
  <p class="hint">Upload email JPEGs to <a href="https://app.constantcontact.com/pages/legacy/mlui/home" target="_blank" rel="noopener noreferrer">Constant Contact Library</a>. Upload website WebP files to WordPress Media. Paste the public media URL into the draft.</p></section>`;
}
function renderOptimizer(){const el=$('#image-optimizer');if(el)el.outerHTML=optimizerPanel();}
async function runOptimizer(blob,name){
  if(opt.running)return;
  opt.running=true;opt.source=blob;opt.name=name;opt.result=null;if(opt.preview)URL.revokeObjectURL(opt.preview);opt.preview='';opt.status='Optimising…';renderOptimizer();
  const selected=opt.profile;
  try{const r=await optimizeImage(blob,selected);opt.result=r;opt.preview=URL.createObjectURL(r.blob);opt.status='Ready to download.';}catch(e){opt.status=e.message||'Unable to optimise this file.';}
  opt.running=false;renderOptimizer();
  if(selected!==opt.profile&&opt.source)runOptimizer(opt.source,opt.name);
}
async function browseOptimizer(){
  const r=await callServer('/api/assets');opt.files=r.status==='ok'?r.files||[]:null;opt.status=r.status==='ok'?'Choose a shared image.':r.message||'The shared folder is unavailable.';renderOptimizer();
}
async function optimizeDrive(){
  const id=$('#opt-drive')?.value,f=opt.files?.find(x=>x.id===id);if(!f){notice('Choose a shared image.');return;}
  opt.status='Loading shared artwork…';renderOptimizer();
  try{const r=await fetch('/api/assets?id='+encodeURIComponent(id),{headers:{'x-workspace-key':workspaceKey()}});if(!r.ok)throw Error('Shared artwork could not be opened.');await runOptimizer(await r.blob(),f.name);}catch(e){opt.status=e.message;renderOptimizer();}
}
function renderGraphics() {
  const p = cur(), evs = gfxEvents(p);
  if (!evs.length) return `${head('POST 44 ARTWORK', 'Event pictures', 'Create pictures from your events or make an existing picture smaller.')}<p class="panel">No confirmed events for new pictures in the next 45 days. <button class="linklike" data-page="events">Check event details</button></p>${optimizerPanel()}`;
  const sel = evs.find((e) => e.id + '|' + e.date === view.gfx) || evs[0]; view.gfx = sel.id + '|' + sel.date;
  return `${head('POST 44 ARTWORK', 'Event pictures', 'Choose an event. The Post’s template makes the pictures for you.' ,btn('Resize existing artwork','goto-optimizer','secondary'))}
  <div class="panel"><label class="field">Choose an event<select id="gfx-event">${evs.map((e) => `<option value="${html(e.id + '|' + e.date)}" ${e === sel ? 'selected' : ''}>${html(fmtShort(e.date))} · ${html(e.title)}${e.cancelled ? ' (cancelled)' : ''}</option>`).join('')}</select></label>
  ${!(p.brandmark || markReady) ? `<p class="status warn">${ic('lock')} The approved American Legion brand mark hasn’t been added yet, so graphics show the Post name in text. Check the brand mark under Post Setup.</p>` : ''}
  ${sel.image && !sel.imageOk ? '<p class="status warn">This event has a picture, but permission isn’t ticked, so it’s left out.</p>' : ''}
  <div class="controls">${btn(ic('download') + 'Download all four pictures', 'gfx-all')}</div></div>
  <div class="gfx-grid">${Object.entries(FORMATS).map(([k, f]) => `<figure class="slide gfx-${k}"><canvas data-gfx="${k}" width="${f.w}" height="${f.h}" aria-label="${html(f.label)} for ${html(sel.title)}"></canvas><figcaption><span><strong>${html(f.label)}</strong><br><small>${html(f.note)}</small></span><button class="secondary small" data-gfx-download="${k}">${ic('download')}Download</button></figcaption></figure>`).join('')}</div>${optimizerPanel()}`;
}
function gfxSelected(p) { const evs = gfxEvents(p); return evs.find((e) => e.id + '|' + e.date === view.gfx) || evs[0]; }
async function drawGraphicsPreviews() { const p = cur(), e = gfxSelected(p); for (const cv of document.querySelectorAll('canvas[data-gfx]')) await paintGraphic(cv, p, e, cv.dataset.gfx); }

// ---------- setup ----------
function renderOfficer() {
  const link = view.setupLink || '';
  const item = (pg, icon, title, text) => `<button class="tool" data-page="${pg}">${ic(icon)}<span><strong>${title}</strong><br>${text}</span></button>`;
  return `${head('FOR OFFICERS', 'Officer tools', 'Volunteers don’t need anything on this page.')}
  ${syncLine(cur())}${sharedLine()}
  <div class="tools">${item('calendar', 'teamup', 'Teamup', 'Sync, file import, events not in Teamup yet')}${item('signage', 'signage', 'Screens', 'OptiSigns slides and slideshow')}${item('setup', 'setup', 'Post Setup', 'Details, help contact, server, backups')}</div>
  <section class="panel"><h2>${ic('lock')}Set up a volunteer’s computer or phone</h2>
    <p>Makes a personal link. When the volunteer opens it once, their device is set up with their name, and they never type a key.</p>
    ${workspaceKey() ? `<label class="field">Volunteer’s name<input id="setup-name" maxlength="60" value="${html(view.setupName || '')}"></label>
    <div class="controls"><div>${btn('Make Their Link', 'make-setup-link', 'primary')}</div></div>
    ${link ? `<label class="field">Their link<input id="setup-link" readonly value="${html(link)}"></label><div class="controls"><div>${btn(ic('copy') + 'Copy Link', 'copy-setup-link', 'secondary')}</div></div>` : ''}
    <p class="hint">Treat each link like a house key: send it only to that person, by text or email, never on Facebook or in a group chat. If one is lost, change WORKSPACE_KEY in Netlify and send new links.</p>` : '<p class="status warn">Save the workspace key on this computer first (Post Setup).</p>'}</section>`;
}
function renderSetup() {
  const p = cur();
  return `${head('SET UP ONCE', 'Post Setup', 'For the officer who looks after the workspace. Everyday volunteers don’t need this page.')}
  <form id="setup-form" class="panel"><h2>Post details</h2><div class="grid2">
    <label class="field">Post name<input name="name" required value="${html(p.name)}"></label>
    <label class="field">Post number<input name="number" required value="${html(p.number)}"></label>
    <label class="field">City and state<input name="location" value="${html(p.location)}"></label>
    <label class="field">Street address<input name="address" value="${html(p.address)}"></label>
    <label class="field">Website<input name="website" type="url" value="${html(p.website)}" placeholder="https://"></label>
    <label class="field">Facebook page name<input name="facebook" value="${html(p.facebook)}"></label>
    <label class="field">Weekly email title<input name="newsletterTitle" value="${html(p.newsletterTitle)}"></label>
    <label class="field">Usual event location<input name="place" value="${html(p.place)}"></label>
    <label class="field">Teamup “Who” for events added here<input name="who" value="${html(p.who)}"></label>
  </div>
  <div class="grid2"><label class="field">Who volunteers text for help<input name="helpName" maxlength="40" value="${html(p.helpName || 'Lisa')}"></label>
    <label class="field">Their mobile number<input name="helpPhone" type="tel" maxlength="20" value="${html(p.helpPhone || '')}" placeholder="Shown to volunteers when something isn't working"></label></div>
  <label class="field">Daily Facebook posts already scheduled on Facebook until (optional)<input name="fbScheduledUntil" type="date" value="${html(p.fbScheduledUntil || '')}"></label>
  <p class="hint">Up to this date, Today shows tomorrow’s post as “Already scheduled”, so nobody approves a second copy.</p>
  <label class="field">Email banner for other posts (optional)<input name="emailMarkUrl" type="url" value="${html(p.emailMarkUrl || '')}" placeholder="https://"></label>
  <p class="hint">Post 44 email templates use the existing full-width banner, social icons and footer from the Constant Contact Library. These are fixed to match the published branding.</p><button class="primary" type="submit">Save Post Details</button></form>
  <section class="panel"><h2>American Legion brand mark</h2>
    <div class="imagebox"><div>${p.brandmark || markReady ? `<img src="${html(p.brandmark || MARK_PATH)}" alt="American Legion brand mark">` : '<p class="hint">Not added yet.</p>'}</div><div>
      <p>${p.brandmark || markReady ? 'The approved primary brand mark is in place. ' : ''}Use only the approved modern brand mark (not the circular emblem), from <a href="https://www.legion.org/about/media-toolkits/brand-marks-guidelines" target="_blank" rel="noopener">legion.org</a>. It is used unchanged, beside the Post name, as the Legion’s sub-branding guidelines show.</p>
      ${btn(ic('upload') + (p.brandmark || markReady ? 'Replace brand mark' : 'Add the approved brand mark'), 'post-brandmark', 'secondary')}</div></div>
    <p class="hint">Posts may use the Legion brand mark on post notices, publications and posters. Other uses need approval from Legion National Headquarters.</p></section>
  <section class="panel"><h2>Connect this computer</h2>
    <p>Teamup sync and hand-offs go through Post 44’s own server. Passwords and keys for Teamup, Make and OptiSigns are stored there, never in this page.</p>
    ${syncLine(p)}
    <label class="field">Workspace key<input id="workspace-key" type="password" autocomplete="off" value="" placeholder="${workspaceKey() ? 'Saved in this browser' : 'From the officer who set up the server'}"></label>
    <div class="controls"><div>${btn('Save Key', 'save-key', 'secondary')}${btn(ic('teamup') + 'Test Teamup Sync', 'sync-teamup', 'secondary')}</div></div>
    <p class="hint">Current access: <strong>${html(roleText())}</strong>. Admins manage setup, editors prepare events and drafts, and reviewers approve. ${access.configuredRoles.length===1?'Only the administrator key is configured. Add separate editor and reviewer keys on Netlify before sharing.':''} The key is saved in this browser only and is not included in backups. Names are recorded with changes; use separate role keys, not the administrator key, for volunteers.</p>
    ${sharedLine()}
    <label class="field">Your name (recorded with your changes)<input id="my-name" maxlength="60" value="${html(whoAmI())}" autocomplete="name"></label></section>
  <section class="panel"><h2>Where this information is kept</h2>
    ${shared.status === 'ok' ? `<p><strong>Event facts live in Teamup.</strong> Everything else added here (where events appear, cancellations marked here, internal notes, Facebook drafts, email reviews) is shared through the Post 44 Comms Queue Google Sheet, so every volunteer with the workspace key sees the same thing. <strong>Approved artwork can be shared through Google Drive</strong> when the dedicated folder is connected; local-only pictures remain on this browser.</p>` : `<p><strong>Event facts live in Teamup</strong>, which the Post already shares. Everything added in this workspace (pictures, where events appear, cancellations marked here, internal notes, Facebook drafts, email review) is saved <strong>only in this web browser on this computer</strong>.</p>`}
    <ul class="plain"><li>Shared records sync between authorized users. Local-only items are not synced.</li><li>Back up local-only files before clearing the browser.</li><li>Use separate role credentials and hand over the Post-owned Drive folder.</li></ul>
    <div class="controls"><div>${btn(ic('download') + 'Save a Backup', 'backup', 'secondary')}${btn(ic('upload') + 'Open a Backup', 'restore', 'secondary')}</div></div>
    <p class="hint">Backups include internal notes, so keep them private. Save one at least weekly until shared storage is set up.</p></section>
  <section class="panel"><h2>Other Posts</h2><p class="hint">This workspace is set up for Post 44. Another Post can be added for testing; it keeps its own events and drafts.</p>${btn('Set Up Another Post', 'add-post', 'quiet')}</section>`;
}

// ---------- shared artwork ----------
let assetFiles=null, assetStatus='', assetCache=new Map();
async function sharedImage(id){
  if(!id||!workspaceKey())return null;
  if(assetCache.has(id))return assetCache.get(id);
  try{const r=await fetch('/api/assets?id='+encodeURIComponent(id),{headers:{'x-workspace-key':workspaceKey()}});if(!r.ok)return null;const blob=await r.blob();if(!/^image\/(png|jpeg|webp)$/.test(blob.type))return null;const uri=URL.createObjectURL(blob);const image=await loadImg(uri);URL.revokeObjectURL(uri);if(image)assetCache.set(id,image);return image;}catch{return null;}
}
function captureDraft(){
  const form=$('#event-form'), base=cur().events.find(e=>e.id===editing)||{};
  if(!form)return base;
  const d={...base,...readEventForm(form),image:pendingImage??draft?.image??base.image??''};
  if(base.teamupUid)for(const k of ['title','date','start','end','location','details','repeat'])d[k]=base[k];
  return d;
}
async function listArtwork(){
  if(!canEdit())return;
  draft=captureDraft();const r=await callServer('/api/assets');assetFiles=r.status==='ok'?(r.files||[]):null;assetStatus=r.status==='ok'?(assetFiles.length?'Choose existing approved art, or upload a picture.':'The shared graphics folder is empty.'):r.message||'Shared Drive folder not connected.';render();
}
async function chooseArtwork(){
  if(!canEdit()||!$('#asset-choice')?.value)return;
  const file=(assetFiles||[]).find(f=>f.id===$('#asset-choice').value);if(!file)return;
  draft={...captureDraft(),assetId:file.id,assetName:file.name,image:'',imageKind:'artwork',imageOk:false};pendingImage='';render();notice('Artwork selected. Confirm permission and save the event.');
}
async function uploadArtwork(){
  if(!canEdit())return;
  draft=captureDraft();if(!draft.image||!draft.imageOk){notice('Choose an image and tick the permission box first.');return;}
  const m=draft.image.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);if(!m){notice('Choose a local picture first.');return;}
  const r=await callServer('/api/assets',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:slug(draft.cleanTitle||draft.title||'post44-art')+'-'+todayAz()+'.'+(m[1]==='image/jpeg'?'jpg':m[1].slice(6)),mime:m[1],base64:m[2]})});
  if(r.status!=='ok'||!r.file){notice(r.message||'Could not share the picture.');return;}
  draft={...draft,assetId:r.file.id,assetName:r.file.name,image:'',imageOk:true};pendingImage='';assetFiles=null;render();notice('Shared through Drive. Save the event to link it for everyone.');
}
async function showAssetPreview(){const el=$('#asset-preview'), id=el?.dataset.asset;if(!id)return;const im=await sharedImage(id);if(im&&el.isConnected){const cv=document.createElement('canvas');const k=Math.min(1,440/im.width);cv.width=Math.round(im.width*k);cv.height=Math.round(im.height*k);cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);el.replaceChildren(cv);}}
function eventImage(e){return e.imageOk?(e.assetId?sharedImage(e.assetId):e.image?loadImg(e.image):null):null;}
function fitArt(c,im,w,h){const k=Math.min(w/im.width,h/im.height),iw=im.width*k,ih=im.height*k;c.fillStyle='#fff';c.fillRect(0,0,w,h);c.drawImage(im,(w-iw)/2,(h-ih)/2,iw,ih);}
 
// ---------- pictures ----------
$('#image-input').addEventListener('change', async (ev) => {
  const f = ev.target.files?.[0]; if (!f) return;
  if (imageTarget === 'brandmark') {
    if (f.type !== 'image/png') { notice('Use the PNG file from legion.org/brand.'); return; }
    if (f.size > 2 * 1024 * 1024) { notice('That file is larger than expected for the brand mark (over 2 MB).'); return; }
    const d = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(f); }); // stored exactly as supplied
    if (!d) return; cur().brandmark = d; save(); render(); notice('Brand mark added.'); return;
  }
  let d;try{const profile=f.type==='image/png'?'graphics':f.type==='image/webp'?'web':'email';const result=await optimizeImage(f,profile);const blob=result.blob;d=await new Promise((res,reject)=>{const reader=new FileReader();reader.onload=()=>res(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});}catch(e){notice(e.message||'Unable to optimise this image.');return;}if(!d)return;
  // keep what's typed in the form, then show the new picture
  const form = $('#event-form'), p = cur();
  const base = p.events.find((x) => x.id === editing) || {};
  draft = { ...base, ...(form ? readEventForm(form) : {}), image: d, imageOk: false, assetId:'',assetName:'' };
  if (base.teamupUid) for (const k of ['title', 'date', 'start', 'end', 'location', 'details', 'repeat']) draft[k] = base[k];
  if (form) { const shown = [...form.querySelectorAll('[name^="cx-"]')].map((n) => n.name.slice(3)); draft.cancelledDates = [...new Set([...(base.cancelledDates || []).filter((x) => !shown.includes(x)), ...draft.cancelledDates])]; }
  pendingImage = d; render(); notice('Picture optimised. Tick the permission box before it is used.');
});
function readEventForm(form) {
  const fd = new FormData(form), v = (k) => String(fd.get(k) || '').trim();
  return {
    title: v('title'), cleanTitle: v('cleanTitle'), audience: Object.hasOwn(AUDIENCES,v('audience'))?v('audience'):'auto', publicCopy:v('publicCopy'), category: v('category') || 'Other', date: v('date'), repeat: ['weekly', 'monthly', 'monthly-nth'].includes(v('repeat')) ? v('repeat') : '',
    start: v('start'), end: v('end'), location: v('location'), details: v('details'), status: ['tentative', 'cancelled'].includes(v('status')) ? v('status') : 'confirmed',
    channels: Object.fromEntries(['calendar', 'email', 'social', 'website', 'signage'].map((c) => [c, fd.has('ch-' + c)])), notes: v('notes'), imageOk: fd.has('imageOk'), assetId:/^[A-Za-z0-9_-]{10,160}$/.test(v('assetId'))?v('assetId'):'',assetName:v('assetName').slice(0,120),imageKind:v('imageKind')==='artwork'?'artwork':'photo',emailImageUrl:/^https:\/\//i.test(v('emailImageUrl'))?v('emailImageUrl').slice(0,500):'',
    cancelledDates: [...fd.keys()].filter((k) => k.startsWith('cx-')).map((k) => k.slice(3))
  };
}

// ---------- shared storage (Post 44 Comms Queue Sheet, through the server) ----------
// Each piece of workspace data is one record: settings, an event (without its picture file), a day's Facebook draft,
// an email review. This browser remembers which version of each record it last saw, so a record someone else changed
// in the meantime is never overwritten: their version is kept and the change here is reported.
const META_KEY = 'post44-shared-meta'; // kept apart from workspace data and backups
let meta = (() => { try { return JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch { return {}; } })();
const saveMeta = () => { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch {} };
let shared = { status: 'off', at: '', message: '' }, queueRows = [];
let access={role:workspaceKey()?'checking':'local',configuredRoles:[],handoffMode:'test'};
const isAdmin=()=>access.role==='admin'||access.role==='local';
const canEdit=()=>['admin','editor','local'].includes(access.role);
const canReview=()=>['admin','reviewer','local'].includes(access.role);
const canSend=()=>['admin','reviewer'].includes(access.role);
const saveAllowed=key=>access.role==='admin'||(access.role==='editor'&&/^(event|social|editorial):/.test(key))||(access.role==='reviewer'&&/^review:/.test(key));
const roleText=()=>({admin:'Administrator',editor:'Editor',reviewer:'Reviewer',local:'Local drafts only',checking:'Checking access',denied:'Not connected'})[access.role]||'Not connected';
async function checkAccess(){
  if(!workspaceKey()){access={role:'local',configuredRoles:[],handoffMode:'test'};return;}
  const r=await callServer('/api/access');
  access=r.status==='ok'?{role:r.role,configuredRoles:r.configuredRoles||[],handoffMode:r.handoffMode||'test'}:{role:'denied',configuredRoles:[],handoffMode:'test'};
}

const SETTINGS_FIELDS = ['name', 'number', 'location', 'address', 'website', 'facebook', 'who', 'place', 'newsletterTitle', 'emailIntro', 'emailMarkUrl', 'helpName', 'helpPhone', 'fbScheduledUntil'];
function localRecords(p) {
  const out = new Map();
  out.set(`settings:${p.id}`, Object.fromEntries(SETTINGS_FIELDS.map((k) => [k, p[k] ?? ''])));
  for (const e of p.events) { const { image, ...rest } = e; out.set(`event:${e.id}`, { ...rest, image: /^https:\/\//.test(image || '') ? image : '', hasPictureHere: !!image && !/^https:/.test(image) }); }
  for (const [d, v] of Object.entries(p.social || {})) out.set(`social:${d}`, v);
  for (const [k, v] of Object.entries(p.review || {})) out.set(`review:${k}`, v);
  for (const [k,v] of Object.entries(p.editorial||{})) out.set(`editorial:${k}`,v);
  return out;
}
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function applyRecord(p, key, data) {
  const [type, ...rest] = key.split(':'), id = rest.join(':');
  if (type === 'settings') { if (data) for (const k of SETTINGS_FIELDS) if (k in data) p[k] = data[k]; return; }
  if (type === 'event') {
    const i = p.events.findIndex((e) => e.id === id);
    if (!data) { if (i >= 0) p.events.splice(i, 1); return; }
    const { hasPictureHere, ...ev } = data; const local = i >= 0 ? p.events[i] : null;
    const merged = { ...ev, image: ev.assetId?'':ev.image||(local&&local.image)||'', imageOk: ev.assetId||ev.image?ev.imageOk:(local?local.imageOk:false) };
    if (i >= 0) p.events[i] = merged; else p.events.push(merged); return;
  }
  const bag = type === 'social' ? (p.social ||= {}) : type==='editorial'?(p.editorial||={}):(p.review ||= {});
  if (data) bag[id] = data; else delete bag[id];
}
const sharedOn = () => cur().id==='post44' && !!workspaceKey() && ['admin','editor','reviewer'].includes(access.role) && shared.status==='ok' && !['unavailable', 'not-configured', 'unauthorised', 'no-access'].includes(shared.status);
let pushTimer = null, pushing = false, savePending = false, saveRevision = 0;
function refreshSaveStatus() {
  const el = $('#shared-status');
  if(el) el.outerHTML = sharedLine();
}
function schedulePush() {
  if (!sharedOn()) return;
  saveRevision++;
  if (!savePending) { savePending = true; refreshSaveStatus(); }
  clearTimeout(pushTimer);
  pushTimer = setTimeout(pushShared, 1500);
}
function whoAmI() { try { return localStorage.getItem('post44-my-name') || ''; } catch { return ''; } }
let pulling = false;
async function pullShared(quiet) {
  if (!workspaceKey() || pulling || cur().id!=='post44') return;
  if(access.role==='checking'||access.role==='denied')await checkAccess();
  if(!['admin','editor','reviewer'].includes(access.role)){render();return;}
  pulling = true; const r = await callServer('/api/store'); pulling = false;
  // Shared storage simply not set up on this site yet is "off", not a fault. A wrong secret or link still shows as a problem.
  if (r.status === 'not-configured' && /not set up on the server yet/i.test(r.message || '')) { shared = { status: 'off', at: '', message: '' }; render(); return; }
  if (r.status !== 'ok') { shared = { status: r.status, at: shared.at, message: r.message || '' }; render(); if (!quiet) notice(SHARED_TEXT[r.status] || 'Shared storage unavailable.'); return; }
  const p = cur(); let changed = 0;
  for (const rec of r.records || []) {
    if (meta[rec.key]?.updatedAt === rec.updatedAt) continue; // nobody else changed it
    let data; try { data = JSON.parse(rec.data); } catch { continue; }
    applyRecord(p, rec.key, data); meta[rec.key] = { updatedAt: rec.updatedAt, json: JSON.stringify(localRecords(p).get(rec.key) ?? null) }; changed++;
  }
  queueRows = r.queue || []; shared = { status: 'ok', at: r.at, message: '' }; saveMeta();
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {}
  render(); if (!quiet && changed) notice(`${changed} update(s) from other volunteers.`);
  await pushShared();
}
async function pushShared() {
  if (pushing || pulling || !sharedOn()) return; pushing = true;
  const revision = saveRevision;
  const p = cur(), local = localRecords(p), out = [];
  for (const [key, data] of local) { const j = JSON.stringify(data); if (saveAllowed(key)&&meta[key]?.json !== j) out.push({ key, data, base: meta[key]?.updatedAt || '' }); }
  for (const key of Object.keys(meta)) if (saveAllowed(key)&&!local.has(key) && meta[key].json !== 'null') out.push({ key, data: null, base: meta[key].updatedAt });
  if (!out.length) { pushing = false; savePending = false; refreshSaveStatus(); return; }
  const r = await callServer('/api/store', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'save', by: whoAmI() || 'Workspace user', records: out.slice(0, 200) }) });
  pushing = false;
  if (r.status !== 'ok') { shared = { ...shared, status: r.status, message: r.message || '' }; render(); return; }
  for (const s2 of r.saved || []) { const rec = out.find((x) => x.key === s2.key); meta[s2.key] = { updatedAt: s2.updatedAt, json: JSON.stringify(rec.data ?? null) }; }
  for (const c of r.conflicts || []) { applyRecord(p, c.key, c.current.data); meta[c.key] = { updatedAt: c.current.updatedAt, json: JSON.stringify(localRecords(p).get(c.key) ?? null) }; }
  savePending = revision !== saveRevision || out.length > 200;
  shared.at = new Date().toISOString(); saveMeta(); try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {}
  if ((r.conflicts || []).length) { render(); notice(`${r.conflicts.length} item(s) were changed by ${r.conflicts[0].current.updatedBy || 'someone else'} first. Their version was kept; please check it.`); }
  else refreshSaveStatus();
  if (savePending) { clearTimeout(pushTimer); pushTimer = setTimeout(pushShared, 0); }
}
const SHARED_TEXT = { ok: 'Shared with all Post 44 volunteers', off: 'On this computer only', 'not-configured': 'On this computer only: shared storage isn’t set up yet', 'no-access': 'On this computer only: the server can’t open the Comms Queue Sheet', unauthorised: 'On this computer only: workspace key missing or wrong', unavailable: 'On this computer only: no server here', unreachable: 'Couldn’t reach Google; changes are waiting on this computer', 'google-error': 'Google returned an error; changes are waiting on this computer', error: 'Couldn’t save to shared storage' };
function sharedLine() { const ok = shared.status === 'ok'; return `<p class="status ${ok ? 'ok' : 'warn'}" id="shared-status">${ic('lock')} <span><strong>${html(ok && savePending ? 'Saved on this computer. Sharing your changes…' : SHARED_TEXT[shared.status] || SHARED_TEXT.off)}</strong>${ok && !savePending && shared.at ? ` · last synced ${html(fmtWhen(shared.at))}` : ''}${!ok && shared.message ? `<br><small>${html(shared.message)}</small>` : ''}</span></p>`; }
const queueFor = (rowId) => queueRows.find((q) => q.rowId === rowId);
const QUEUE_LABEL = { 'Needs review': 'Needs review', 'APPROVED - FACEBOOK': 'Approved, waiting to be posted', Published: 'Published', Skip: 'Skipped', 'Needs re-review - calendar changed': 'Needs another look: the calendar changed' };
async function queueFacebook(date, status) {
  const p = cur(), s2 = socialDraft(p, date), by = whoAmI();
  if(status==='APPROVED - FACEBOOK'&&!canSend()||status==='Needs review'&&!canEdit()){notice('Your role cannot perform that action.');return;}
  const issue=draftIssue(s2.text,p.events); if(issue){notice(issue);return;}
  if (!by) { notice(page === 'social' ? 'Add your name first (top of this page).' : 'Please ask for your setup link first, so your name is recorded.'); return; }
  if(p.id!=='post44'){notice('Sample posts are local only.');return;}
  if (status === 'APPROVED - FACEBOOK' && !s2.text.trim()) { notice('There’s nothing to approve for that day.'); return; }
  const evs = occurrences(p, date, date).filter((e) => channelOn(e, 'social') && live(e));
  const r = await callServer('/api/store', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'queue', by, item: { rowId: `FBDAY-${date}`, type: 'Daily Facebook post', date: new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }), title: `${fmtDay(date)} at Post 44`, datetime: evs.map((e) => timeText(e)).filter(Boolean).join('; '), location: evs.map((e) => e.location).filter(Boolean).join('; '), draft: s2.text, status, teamupId: evs.map((e) => e.teamupUid).filter(Boolean).join(' ') } }) });
  if (r.status === 'test-mode') {notice(r.message||'Preview only: nothing was queued.');return;}
  if (r.status === 'ok') { const q = queueFor(`FBDAY-${date}`); if (q) q.status = status; else queueRows.push({ rowId: `FBDAY-${date}`, status }); render();
    if (status === 'APPROVED - FACEBOOK') notice(`Approved. The post for ${fmtLong(date)} is waiting to go on Facebook.`, () => queueFacebook(date, 'Needs review')); else notice('Moved back to “To do”.'); }
  else notice(`That didn’t work. Please text ${helpWho(p)}. Nothing you’ve done is lost.`);
}

// ---------- approved hand-offs (to Make via the server) ----------
const HANDOFF_TEXT = { 'test-mode': 'Test run: nothing was sent', 'handed-off': 'Handed to Make', 'not-approved': 'Refused: not approved', 'not-configured': 'Not connected: server not set up', unauthorised: 'Not connected: workspace key missing or wrong', unavailable: 'Not connected: no server here', 'not-built': 'Not switched on yet', unreachable: 'Make didn’t respond', 'make-error': 'Make returned an error', error: 'Refused' };
function handoffLog(p, kind) {
  const rows = (p.handoffs || []).filter((h) => h.kind === kind).slice(-3).reverse();
  return rows.length ? `<ul class="handoff-log">${rows.map((h) => `<li><strong>${html(HANDOFF_TEXT[h.status] || h.status)}</strong> · ${html(fmtWhen(h.at))} · approved by ${html(h.by)}${h.message ? ` · ${html(h.message)}` : ''}</li>`).join('')}</ul>` : '';
}
async function handoff(kind, item, approval) {
  const p = cur();
  if(!canSend()||p.id!=='post44'){notice('Only a Post 44 reviewer or administrator can hand off reviewed content.');return;}
  const r = await callServer('/api/handoff', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, item, approval }) });
  p.handoffs = [...(p.handoffs || []), { kind, status: r.status, at: new Date().toISOString(), by: approval.by, message: r.status === 'test-mode' ? `would go to ${r.destination}` : (r.status === 'handed-off' ? '' : r.message || '') }].slice(-50);
  save(); render(); notice((HANDOFF_TEXT[r.status] || 'Refused') + '.');
  return r;
}

// ---------- actions ----------
function download(name, data, type) { const u = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 800); }
async function copy(text, done) { try { await navigator.clipboard.writeText(text); notice(done); } catch { notice('Copy was blocked by the browser. Select the text and copy it instead.'); } }
async function copyForWordPress(draft) {
  const plain = [draft.title, draft.body, draft.ctaLabel, draft.ctaUrl].filter(Boolean).join('\n\n');
  try {
    const formatted = new ClipboardItem({'text/html':new Blob([websiteContent(draft)],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})});
    await navigator.clipboard.write([formatted]);
    notice('Update copied. Open WordPress and paste it into the editor.');
  } catch {
    await copy(plain, 'Text copied. Paste it into WordPress and add any picture there.');
  }
}
async function action(a, el) {
  const p = cur();
  switch (a) {
    case 'goto-optimizer': if(page!=='graphics')go('graphics'); {const panel=$('#image-optimizer');panel.tabIndex=-1;panel.focus();panel.scrollIntoView();}break;
    case 'optimizer-browse': browseOptimizer();break;
    case 'optimizer-drive': optimizeDrive();break;
    case 'optimizer-download': if(opt.result){const name=opt.name.replace(/\.[^.]+$/,'');download(name+'-'+opt.result.profile+'.'+opt.result.ext,opt.result.blob,opt.result.blob.type);notice('Optimised copy downloaded. Original unchanged.');}break;
    case 'website-new': if(canEdit()){view.websiteId=websiteRecordKey(uid());render();}break;
    case 'website-use-event': useWebsiteEvent(p);break;
    case 'website-review': {
      if(!canReview()){notice('Reviewer access required.');break;}
      const issue=websiteValidation(p);if(issue){notice(issue);break;}
      const by=$('#website-review-by')?.value.trim();if(!by||!$('#website-review-ok')?.checked){notice('Enter your name and confirm the review.');break;}
      const d=websiteDraft(p);(p.review||={})[websiteKey(p)]={by,at:new Date().toISOString(),hash:hashText(websiteFingerprint(d,p.website,websiteSourceVersion(p,d)))};save();render();notice('Website draft reviewed. Nothing published.');break;
    }
    case 'website-paste': if(websiteReview(p))copyForWordPress(websiteDraft(p));else notice('Review the website draft first.');break;
    case 'website-copy': if(websiteReview(p))copy(websiteContent(websiteDraft(p)),'Website HTML copied. Paste it into the WordPress editor.');else notice('Review the website draft first.');break;
    case 'website-download': if(websiteReview(p)){const d=websiteDraft(p);download('post44-website-'+slug(d.title)+'.html',websiteContent(d),'text/html');notice('Reviewed website content downloaded. Nothing published.');}else notice('Review the website draft first.');break;
    case 'add-event': page = 'events'; editing = ''; pendingImage = undefined; draft = null; render(); break;
    case 'cancel-edit': editing = null; pendingImage = undefined; draft = null; render(); break;
    case 'delete-event': if (p.events.find((e) => e.id === editing)?.teamupUid) { notice('This event comes from Teamup. Delete it in Teamup.'); break; } if (confirm('Delete this event? A repeating event is deleted for every date.')) { p.events = p.events.filter((e) => e.id !== editing); save(); editing = null; render(); notice('Event deleted.'); } break;
    case 'drive-list': listArtwork(); break;
    case 'drive-choose': chooseArtwork(); break;
    case 'drive-upload': uploadArtwork(); break;
    case 'event-image': imageTarget = 'event'; $('#image-input').value = ''; $('#image-input').click(); break;
    case 'download-image': { const e = p.events.find((x) => x.id === editing); const src = pendingImage || e?.image; if (src) { const a2 = document.createElement('a'); a2.href = src; a2.download = slug(e?.title || 'event') + (src.startsWith('data:image/png') ? '.png' : '.jpg'); a2.click(); } break; }
    case 'import-teamup': $('#ics-input').value = ''; $('#ics-input').click(); break;
    case 'today-approve-fb': queueFacebook(dayAdd(todayAz(), 1), 'APPROVED - FACEBOOK'); break;
    case 'today-copy-fb': { const d = dayAdd(todayAz(), 1); copy(socialDraft(p, d).text, 'Copied. Paste it into Facebook, then come back.'); p.social[d] = { ...(p.social[d] || {}), status: 'scheduled' }; save(); render(); break; }
    case 'today-edit-fb': { const d = dayAdd(todayAz(), 1); view.socialWeek = weekStart(d); go('social'); setTimeout(() => document.querySelector(`[data-social-text="${d}"]`)?.focus(), 50); break; }
    case 'today-see-email': go('email'); break;
    case 'today-decide': view.eventFilter = 'review'; view.eventWindow = '30'; go('events'); break;
    case 'today-approve-email': { const by = whoAmI(); if (!by) { notice('Please ask for your setup link first, so your name is recorded.'); break; } const key = reviewKey(); p.review = { ...(p.review || {}), [key]: { by, at: new Date().toISOString(), hash: hashText(emailHtml(p)) } }; save(); render(); notice('Email approved. Thank you.', () => { delete p.review[key]; save(); render(); }); break; }
    case 'today-screens': { view.signDays = 7; page = 'signage'; render(); await drawSignagePreviews(); action('download-slides'); break; }
    case 'make-setup-link': { const n = ($('#setup-name')?.value || '').trim(); if (!n) { notice('Type the volunteer’s name first.'); break; } const enc = btoa(unescape(encodeURIComponent(JSON.stringify({ k: workspaceKey(), n })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); view.setupName = n; view.setupLink = `${location.origin}${location.pathname}#setup=${enc}`; render(); break; }
    case 'copy-setup-link': copy(view.setupLink, 'Link copied. Send it only to that volunteer.'); break;

    case 'sync-teamup': syncTeamup(false); break;
    case 'handoff-email': { const rv = emailReview(p); if (!rv) { notice('Review the email first.'); break; } const f=isAnnouncement()?todayAz():emailRange()[0]; const subject=emailSubject(p); handoff('email-draft', { subject, weekOf: f, name: `${subject} ${f}`.slice(0,120), html: emailHtml(p) }, { by: rv.by, at: rv.at }); break; }
    case 'connect-workspace': go('setup');$('#workspace-key').focus();break;
    case 'save-key': {const v=($('#workspace-key')?.value||'').trim(); try{if(v)localStorage.setItem(SERVER_KEY,v);else localStorage.removeItem(SERVER_KEY);}catch{} access={role:v?'checking':'local',configuredRoles:[],handoffMode:'test'};shared={status:'off',at:'',message:''};assetFiles=null;assetCache.clear();render();(async()=>{await checkAccess();render();if(v&&access.role!=='denied')await pullShared(false);notice(v?roleText():'Workspace key removed. Local drafts only.');})();break;}
    case 'goto-calendar': go('calendar'); break;
    case 'export-teamup': { const items = p.events.filter((e) => !e.teamupUid && !e.sentToTeamup && channelOn(e, 'calendar') && e.status !== 'cancelled'); const bad = items.filter(calIssue); if (!items.length) { notice('Nothing to send. Everything is in Teamup.'); break; } if (bad.length) { notice('Fix the events listed first.'); break; } if (!confirm(`Download ${items.length} event(s) for Teamup? They’ll be marked as sent so they can’t be sent twice.`)) break; download(`post-${slug(p.number)}-for-teamup-${todayAz()}.csv`, teamupCsv(p, items), 'text/csv;charset=utf-8'); items.forEach((e) => { e.sentToTeamup = todayAz(); }); save(); render(); notice('File downloaded. Import it into Teamup, then bring the Teamup file back in here.'); break; }
    case 'new-announcement': if(canEdit()){view.announcementId='announcement-'+uid();render();}break;
    case 'mark-reviewed': { if(emailIssue(p)){notice(emailIssue(p));break;} if(!canReview()){notice('Only reviewers or administrators can review.');break;} const by = $('#review-by').value.trim(); if (!by || !$('#review-ok').checked) { notice('Add your name and tick the box.'); break; } p.review = { ...(p.review || {}), [reviewKey()]: { by, at: new Date().toISOString(), hash: hashText(emailHtml(p)) } }; save(); render(); notice('Marked as reviewed.'); break; }
    case 'gfx-all': { const e = gfxSelected(p); document.querySelectorAll('canvas[data-gfx]').forEach((cv, i) => setTimeout(() => downloadCanvas(cv, `post-${slug(p.number)}-${e.date}-${slug(e.title)}-${cv.dataset.gfx}.png`), i * 400)); notice('Four graphics downloading.'); break; }
    case 'copy-email': copy(emailHtml(p), 'Email code copied. Paste it into a Constant Contact custom code email.'); break;
    case 'download-email': download(`post-${slug(p.number)}-email-${emailFileKey()}${emailReview(p) ? '' : '-DRAFT'}.html`, emailHtml(p), 'text/html'); notice('Email file downloaded. Nothing has been sent.'); break;
    case 'copy-today': {const t=socialDraft(p,todayAz()).text, issue=draftIssue(t,p.events);if(issue)notice(issue);else copy(t,'Post copied. Paste it into Facebook.');break;}
    case 'goto-social': go('social'); break;
    case 'email-prev': case 'email-next': {const f=dayAdd(weekStart(emailRange()[0]),a==='email-prev'?-7:7);view.emailFrom=f;view.emailTo=dayAdd(f,6);render();break;}
    case 'prev-week': view.socialWeek = dayAdd(view.socialWeek || weekStart(todayAz()), -7); render(); break;
    case 'next-week': view.socialWeek = dayAdd(view.socialWeek || weekStart(todayAz()), 7); render(); break;
    case 'play-slides': playSlides(); break;
    case 'stop-slides': stopSlides(); break;
    case 'download-slides': { const cvs = [...document.querySelectorAll('canvas[data-slide]')], evs = signEvents(p); cvs.forEach((cv, i) => setTimeout(() => downloadCanvas(cv, `post-${slug(p.number)}-${evs[i].date}-${slug(evs[i].title)}.png`), i * 400)); notice(`${cvs.length} slide(s) downloading.`); break; }
    case 'post-brandmark': imageTarget = 'brandmark'; $('#image-input').value = ''; $('#image-input').click(); break;
    case 'add-post': { const name = prompt('Post name (for example, Sample Memorial Post 12):'); if (!name?.trim()) break; const number = prompt('Post number:'); if (!number?.trim()) break; const np = newPost(name.trim(), number.trim()); db.posts[np.id] = np; db.selected = np.id; save(); go('setup'); notice('New Post created. Add its details.'); break; }
    case 'backup': download(`post-workspace-backup-${todayAz()}.json`, JSON.stringify(db, null, 2), 'application/json'); break;
    case 'restore': $('#restore-input').value = ''; $('#restore-input').click(); break;
  }
}
$('#restore-input').addEventListener('change', async (ev) => {
  const f = ev.target.files?.[0]; if (!f) return;
  try {
    const o = JSON.parse(await f.text());
    if (!o.posts || !Object.values(o.posts).every((x) => Array.isArray(x.events))) { notice('That is not a Post workspace backup.'); return; }
    if (!confirm('Replace everything saved in this browser with this backup?')) return;
    db = o; if (!db.posts[db.selected]) db.selected = Object.keys(db.posts)[0]; save(); go('home'); notice('Backup opened.');
  } catch { notice('That backup could not be opened.'); }
});
$('#ics-input').addEventListener('change', async (ev) => {
  const f = ev.target.files?.[0]; if (!f) return;
  const text = await f.text();
  if (!/BEGIN:VCALENDAR/.test(text)) { notice('That isn’t a calendar (.ics) file. Export iCalendar from Teamup.'); return; }
  const r = importTeamup(cur(), text); r.source = 'file';
  if (!r.count) { notice('No events found in that file.'); return; }
  save(); render(); notice(`Teamup import: ${r.added} new, ${r.updated} updated${r.missing ? `, ${r.missing} no longer in Teamup` : ''}.`);
});
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-page],[data-action],[data-edit],[data-social-copy],[data-social-reset],[data-slide-download],[data-gfx-download],[data-queue-review],[data-queue-approve]'); if (!t) return;
  if (t.dataset.queueReview) return queueFacebook(t.dataset.queueReview, 'Needs review');
  if (t.dataset.queueApprove) return queueFacebook(t.dataset.queueApprove, 'APPROVED - FACEBOOK');
  if (t.dataset.page) {
    if (t.dataset.emailMode) view.emailMode = t.dataset.emailMode;
    return go(t.dataset.page);
  }
  if (t.dataset.action) return action(t.dataset.action, t);
  const p = cur();
  if (t.dataset.edit) { assetFiles=null;assetStatus='';page = 'events'; editing = t.dataset.edit; pendingImage = undefined; draft = null; render(); }
  if (t.dataset.socialCopy) { const ta = document.querySelector(`[data-social-text="${t.dataset.socialCopy}"]`); const issue=draftIssue(ta.value,p.events);if(issue)notice(issue);else copy(ta.value, 'Post copied. Paste it into Facebook.'); }
  if (t.dataset.socialReset&&canEdit()) { const d = t.dataset.socialReset; if (p.social[d]) { delete p.social[d].text; } save(); render(); }
  if (t.dataset.gfxDownload) { const e = gfxSelected(p), k = t.dataset.gfxDownload; downloadCanvas(document.querySelector(`canvas[data-gfx="${k}"]`), `post-${slug(p.number)}-${e.date}-${slug(e.title)}-${k}.png`); }
  if (t.dataset.slideDownload) { const i = +t.dataset.slideDownload, e = signEvents(p)[i]; downloadCanvas(document.querySelector(`canvas[data-slide="${i}"]`), `post-${slug(p.number)}-${e.date}-${slug(e.title)}.png`); }
});
document.addEventListener('input', (ev) => {
  const t = ev.target, p = cur();
  if (t.dataset.socialText && canEdit()) {
    const d = t.dataset.socialText; p.social[d] = { ...(p.social[d] || {}), text: t.value, status: p.social[d]?.status || 'draft' }; save();
    const sec = t.closest('.day'), hint = sec?.querySelector('.controls .hint');
    if (hint && !/Your edited version/.test(hint.textContent)) hint.textContent = 'Your edited version.' + (/Picture available/.test(hint.textContent) ? ' Picture available from the event.' : '');
    const box = sec?.querySelector('.controls > div');
    if (box && !box.querySelector('[data-social-reset]')) box.insertAdjacentHTML('afterbegin', `<button class="quiet" data-social-reset="${d}">Use automatic draft</button>`);
  }
  if (t.id === 'email-intro'&&canEdit()) { setEditorial(p,'intro',t.value); refreshEmailPreview(p); }
  if(t.dataset.websiteField&&t.tagName!=='SELECT'&&canEdit()&&page==='website'){saveWebsite(p,{[t.dataset.websiteField]:t.value});refreshWebsitePreview(p);}
  if(t.dataset.announcementField&&canEdit()&&isAnnouncement()){
    setEditorial(p,t.dataset.announcementField,t.value);
    const selected=$('#announcement-select')?.selectedOptions[0];if(selected){const ed=emailEditorial(p);selected.textContent=ed.subject||ed.headline||'Untitled announcement';}
    refreshEmailPreview(p);
  }
});
document.addEventListener('change', (ev) => {
  const t = ev.target, p = cur();
  if (t.id === 'post-select') { view.announcementId='';view.websiteId='';db.selected = t.value; save(); go('home'); }
  if (t.dataset.socialStatus&&canEdit()) { const d = t.dataset.socialStatus; p.social[d] = { ...(p.social[d] || {}), status: t.value }; save(); notice('Status saved.'); }
  if (['cal-from', 'cal-to', 'email-from', 'email-to'].includes(t.id)) {
    const [pre, end] = t.id.split('-'); view[pre + (end === 'from' ? 'From' : 'To')] = t.value; if(pre==='email'&&end==='from'){view.emailTo=t.value?dayAdd(t.value,6):'';} render();
  }
  if (t.id === 'event-window' || t.id === 'event-filter') {view[t.id==='event-window'?'eventWindow':'eventFilter']=t.value;render();}
  if (canEdit()&&['email-featured','email-save1','email-save2'].includes(t.id)) {setEditorial(p,t.id.slice(6),t.value);render();}
  if (t.id === 'social-day') { view.socialDayIndex = Number(t.value); render(); $('#social-day').focus(); }
  if (t.id === 'sign-days') { view.signDays = +t.value; render(); }
  if (t.id === 'gfx-event') { view.gfx = t.value; render(); }
  if(t.id==='website-drafts'){view.websiteId=t.value;render();}
  if(t.dataset.websiteField&&t.tagName==='SELECT'&&canEdit()&&page==='website'){saveWebsite(p,{[t.dataset.websiteField]:t.value});render();}
  if(t.id==='opt-profile'){opt.profile=t.value;if(opt.source)runOptimizer(opt.source,opt.name);else renderOptimizer();}
  if(t.id==='opt-file'&&t.files?.[0])runOptimizer(t.files[0],t.files[0].name);
  if(t.id==='email-mode'){view.emailMode=t.value==='announcement'?'announcement':'weekly';render();}
  if(t.id==='announcement-select'){view.announcementId=t.value;render();}
  if (t.id === 'my-name') { try { localStorage.setItem('post44-my-name', t.value.trim()); } catch {} }
});
document.addEventListener('submit', (ev) => {
  ev.preventDefault(); const p = cur();
  if (ev.target.id === 'event-form') {
    if(!canEdit()){notice('Editor access required.');return;}
    const v = readEventForm(ev.target);
    if (!v.title || !/^\d{4}-\d{2}-\d{2}$/.test(v.date)) { notice('Add an event name and date.'); return; }
    if (v.end && v.start && v.end <= v.start) { notice('End time must be after start time.'); return; }
    const idx = p.events.findIndex((e) => e.id === editing);
    const base = idx >= 0 ? p.events[idx] : { id: uid(), image: '' };
    const next = { ...base, ...v, image: pendingImage ?? base.image ?? '' };
    if (base.teamupUid) { for (const k of ['title', 'date', 'start', 'end', 'location', 'details', 'repeat']) next[k] = base[k]; next.channels.calendar = true; }
    const shown = [...ev.target.querySelectorAll('[name^="cx-"]')].map((n) => n.name.slice(3));
    next.cancelledDates = [...new Set([...(base.cancelledDates || []).filter((d) => !shown.includes(d)), ...v.cancelledDates])].sort();
    next.cancelledHere = v.status === 'cancelled';
    next.imageOk = !!(next.image||next.assetId) && v.imageOk;
    if (idx >= 0) p.events[idx] = next; else p.events.push(next);
    pendingImage = undefined; draft = null; editing = null; save(); render(); notice('Event saved.');
  }
  if (ev.target.id === 'setup-form') {
    if(!isAdmin()){notice('Administrator access required.');return;}
    const fd = new FormData(ev.target);
    for (const k of ['name', 'number', 'location', 'address', 'website', 'newsletterTitle', 'facebook', 'who', 'place', 'emailMarkUrl', 'helpName', 'helpPhone', 'fbScheduledUntil']) p[k] = String(fd.get(k) ?? '').trim() || (['name', 'number', 'newsletterTitle'].includes(k) ? p[k] : '');
    save(); render(); notice('Post details saved.');
  }
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !$('#slideshow').hidden) stopSlides(); });
// A volunteer's setup link (#setup=…) saves their key and name on this device, then disappears from the address bar.
(() => {
  const m = location.hash.match(/^#setup=([A-Za-z0-9_-]+)$/); if (!m) return;
  try { history.replaceState(null, '', location.pathname + location.search); } catch {}
  try { const d = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))))); if (d.k) localStorage.setItem(SERVER_KEY, d.k); if (d.n) localStorage.setItem('post44-my-name', d.n); setTimeout(() => notice(`This ${/Mobi/.test(navigator.userAgent) ? 'phone' : 'computer'} is set up${d.n ? ` for ${d.n}` : ''}. Welcome!`), 300); }
  catch { setTimeout(() => notice('That setup link didn’t work. Please ask for a new one.'), 300); }
})();
render();
// Quietly refresh from Teamup on open when a key is saved and the last sync is over 30 minutes old.
(async () => { if (!workspaceKey()) return; await checkAccess(); await pullShared(true); const p = cur(), last = Date.parse(p.sync?.at || 0); if (!last || Date.now() - last > 30 * 60e3) await syncTeamup(true); })();
window.addEventListener('focus', () => { if (workspaceKey() && shared.status === 'ok') pullShared(true); });
