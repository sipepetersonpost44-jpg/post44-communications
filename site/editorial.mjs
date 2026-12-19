// Communications policy: source facts remain in TeamUp; only approved public/member copy flows out.
export const AUDIENCES = {auto:'Automatic classification', public:'Public promotion', members:'Members only', internal:'Internal / staff only', review:'Needs classification'};
const PRIVATE = /\b(?:set[ -]?up|tear[ -]?down|room set|clean[ -]?up|staff only|internal|private|office hours|appointment[s]? only|service officer|planning meeting|committee meeting|board meeting|executive (?:committee|board)|inventory|rehearsal|prep(?:aration)?)\b/i;
const MEMBER = /\b(?:meeting|membership|poppy making|training|general assembly)\b/i;
const PUBLIC = /\b(?:breakfast|brunch|lunch|dinner|buffet|bingo|karaoke|happy hour|raffle|queen of hearts|music|band|show|dance|concert|motown|entertainment|birthday|anniversary|celebrat\w*|party|fundraiser|parade|parada|pajama|holiday|christmas|new year(?:[’\x27]?s)?|thanksgiving|veterans day|memorial day|remembrance|closed|open\s*(?:at\s*)?\d|opening hours|football|soccer|ceremony|trivia|fish fry|steak night|game day)\b/i;
export function classifyAudience(event) {
  const title = String(event.title || '');
  // Never automatically expose clearly private source entries, even with an old 'public' default.
  if (PRIVATE.test(title) || /\b(?:private event|internal only|staff only|not for publication|do not publish)\b/i.test(event.details || '')) return 'internal';
  if (['public','members','internal','review'].includes(event.audience)) return event.audience;
  if (MEMBER.test(title)) return 'members';
  if (PUBLIC.test(title) || /^open\b.*\blast call\b/i.test(title) || /\bnew years? eve\b/i.test(title)) return 'public';
  return 'review';
}
export function permitted(event, channel) {
  if (channel === 'calendar') return event.channels?.calendar !== false;
  if (event.missingFromTeamup) return false;
  const audience = classifyAudience(event);
  if (audience === 'internal' || audience === 'review' || (audience === 'members' && channel !== 'email')) return false;
  return event.channels?.[channel] !== false;
}
const ENTITIES = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',rsquo:'’',lsquo:'‘',rdquo:'”',ldquo:'“',hellip:'…'};
export function decodeText(value) {
  let s = String(value || '');
  for (let i=0;i<3;i++) s=s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(m,k)=>{
    if (k[0]==='#') { const cp=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):parseInt(k.slice(1),10); return cp>0 && cp<=0x10ffff && !(cp>=0xd800 && cp<=0xdfff)?String.fromCodePoint(cp):''; }
    return ENTITIES[k.toLowerCase()] ?? m;
  });
  return s.replace(/<\s*(?:br\s*\/?|\/p|\/div|\/li)\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/\r/g,'').replace(/[\u200b\uFEFF]/g,'');
}
export function cleanTitle(event) {
  if (event.cleanTitle?.trim()) return decodeText(event.cleanTitle).replace(/\s+/g,' ').trim();
  let t = decodeText(event.title).replace(/\s+/g,' ').trim();
  if (/^(?:saturday breakfast)(?: at post 44)?$/i.test(t)) return 'Saturday Breakfast';
  if (/^sunday breakfast(?: in the lounge)?$/i.test(t)) return 'Sunday Breakfast in the Lounge';
  if (/^auxil(?:e|i)ry happy hour$/i.test(t) || /^auxilery happy hour$/i.test(t)) return 'Auxiliary Happy Hour';
  if (/^bingo$/i.test(t)) return event.date && new Date(event.date+'T12:00:00Z').getUTCDay()===1 ? 'Monday Bingo' : 'Bingo';
  if (/^bar bingo\b/i.test(t)) {
    const org=t.match(/\b(ALR|AUX(?:ILIARY)?|SAL|Legion|All)\b/i)?.[1]?.toLowerCase();
    return 'Bar Bingo'+(org?' – '+({alr:'Riders',aux:'Auxiliary',auxiliary:'Auxiliary',sal:'SAL',legion:'Legion',all:'All'})[org]:'');
  }
  if (/^us space force\s+7th birthday$/i.test(t)) return 'U.S. Space Force – 7th Birthday';
  if (/^post closed$/i.test(t)) return 'Post Closed';
  if (/^open\b.*last call/i.test(t)) return /12-24$/.test(event.date||'')?'Christmas Eve Hours':t;
  if (/^new years? eve.*viva lost wages/i.test(t)) return 'New Year’s Eve – Viva Lost Wages';
  if (/^barbs new year day pajama party/i.test(t)) return 'Barb’s New Year’s Day Pajama Party';
  if (/^new year karaoke with john/i.test(t)) return 'New Year’s Day Karaoke with John';
  if (/^the ultimate big band show & dance$/i.test(t)) return 'The Ultimate Big Band Show & Dance';
  return t.replace(/!{2,}/g,'!').replace(/\s*-\s*$/, '');
}
export function cleanCopy(value) {
  let s=decodeText(value);
  // Explicit private sections, staff bylines/initials and social hashtags do not belong in member-facing copy.
  s=s.split(/(?:^|\s)(?:internal notes?|private notes?|staff notes?|admin notes?|not for publication|do not publish)\s*[:\-]/i)[0];
  s=s.replace(/(?:^|\n)\s*(?:Mike Moore|JVV|CL)\s*(?=\n|$)/gi,'').replace(/\s+(?:Mike Moore|JVV|CL)\s*$/i,'');
  return s.replace(/^[ \t]*#[ \t]*\w+(?:[ \t]+#[ \t]*\w+)*\s*$/gm,'')
    .replace(/[\t ]+/g,' ').replace(/\n[ \t]+/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}
export const publicCopy = (event) => cleanCopy(event.publicCopy?.trim() ? event.publicCopy : event.details);
export function draftIssue(text, events) {
  const d=String(text||'').toLowerCase();
  if (/\b(?:internal notes?|private notes?|staff notes?|admin notes?|not for publication|do not publish)\s*:/i.test(d)) return 'Remove private notes from the draft.';
  for (const e of events) {
    const raw=String(e.title||'').trim().toLowerCase(), title=cleanTitle(e).toLowerCase();
    if (!permitted(e,'social') && [raw,title].some(x=>x.length>=8 && d.includes(x))) return 'This draft mentions an event not cleared for social promotion. Remove it or use the automatic draft.';
  }
  return '';
}
export const occurrenceKey = e => e.id+'|'+e.date;
