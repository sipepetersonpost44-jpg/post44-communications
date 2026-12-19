// Canonical Post 44 email branding, matched to the actual Constant Contact drafts
// "Post 44 This Week 2026-12-21", "Merry Christmas 2026" and "Ring in 2027".
import { cleanCopy } from './editorial.mjs';
const CC='https://files.constantcontact.com/77675c6e401/';
export const POST44_MARK=CC+'bff64eef-53bf-441a-ba6a-998865779106.png';
const FACEBOOK=CC+'a0b87445-7f63-48c2-bd54-bf1aa45eb052.png';
const INSTAGRAM=CC+'577c6f04-825e-4654-abd0-97570d40a218.png';
const CALENDAR='https://teamup.com/c/smP8yX/Post-44-Calendar';
const DARK='#0c1d33', HEADING='#16345c', BLUE='#1B3D6D', RED='#D72131', PALE='#F2F7FC', FONT='Arial,Helvetica,sans-serif';
const h = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function safeHttps(value) {
  try { const u=new URL(String(value||'').trim()); return u.protocol==='https:'&&!u.username&&!u.password?u.href:''; } catch { return ''; }
}
const text=value=>h(cleanCopy(value));
const spacer='<tr><td height="14" style="height:14px;line-height:14px;font-size:1px">&nbsp;</td></tr>';
const image=(src,alt)=>`<img src="${h(src)}" width="584" class="fluid" alt="${h(alt)}" style="display:block;width:100%;max-width:584px;height:auto;border:0;margin:0 auto 20px">`;
const button=(label,url)=>`<a href="${h(url)}" style="display:inline-block;background:${RED};color:#ffffff;padding:15px 24px;text-decoration:none;font-weight:bold">${h(label)}</a>`;
export function paragraphs(value) {
  return cleanCopy(value).split(/\n\n+/).filter(Boolean).map(p=>`<p style="margin:0 0 16px;font:16px/26px ${FONT};color:#333333">${h(p).replace(/\n/g,'<br>')}</p>`).join('');
}
export function emailSection(label,content,{accent=RED,stars=true,align='center'}={}) {
  return `${spacer}${label?`<tr><td bgcolor="${accent}" align="center" style="padding:13px;color:#ffffff;font: bold 12px ${FONT};letter-spacing:2px;text-transform:uppercase">${stars?'★ ':''}${h(label)}${stars?' ★':''}</td></tr>`:''}<tr><td bgcolor="#ffffff" class="mobile-pad" align="${align}" style="padding:28px;color:#333333;font:16px/26px ${FONT}">${content}</td></tr>`;
}
export function emailEventCard({date,title,time,location='',cancelled=false,tentative=false,alternate=false}) {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${PALE}" style="margin-bottom:12px"><tr><td height="4" bgcolor="${alternate?RED:BLUE}"></td></tr><tr><td align="left" style="padding:22px"><p style="margin:0 0 10px;color:${RED};font-size:12px;font-weight:bold;text-transform:uppercase">${h(date)}</p><p style="margin:0 0 6px;color:${cancelled?'#6b7280':BLUE};font-size:21px;font-weight:bold;${cancelled?'text-decoration:line-through':''}">${h(title)}</p>${cancelled?`<p style="margin:0;color:${RED};font-size:15px;font-weight:bold">CANCELLED</p>`:`<p style="margin:0;color:${RED};font-size:15px;font-weight:bold">${h(time)}${tentative?' · Details to be confirmed':''}</p>${location?`<p style="margin:4px 0 0;color:#333333;font-size:14px">${h(location)}</p>`:''}`}</td></tr></table>`;
}
export function emailFeature({label,title,date,time,details,location,imageUrl,imageAlt}) {
  const src=safeHttps(imageUrl);
  return emailSection(label,`${src?image(src,imageAlt||title):''}<p style="margin:0 0 8px;font-size:21px;color:${BLUE};font-weight:bold">${h(title)}</p><p style="margin:0 0 14px;color:${RED};font-weight:bold">${h(date)}${time?' · '+h(time):''}</p>${location?`<p style="margin:0 0 14px">${h(location)}</p>`:''}${paragraphs(details)}`);
}
export function dateRangeLabel(from,to) {
  const a=new Date(from+'T12:00:00Z'), b=new Date(to+'T12:00:00Z');
  const fmt=(d,opts)=>d.toLocaleDateString('en-US',{...opts,timeZone:'UTC'});
  if(a.getUTCFullYear()===b.getUTCFullYear()&&a.getUTCMonth()===b.getUTCMonth())return fmt(a,{month:'long',day:'numeric'})+'–'+b.getUTCDate()+', '+b.getUTCFullYear();
  if(a.getUTCFullYear()===b.getUTCFullYear())return fmt(a,{month:'long',day:'numeric'})+' – '+fmt(b,{month:'long',day:'numeric',year:'numeric'});
  return fmt(a,{month:'long',day:'numeric',year:'numeric'})+' – '+fmt(b,{month:'long',day:'numeric',year:'numeric'});
}
export function announcementIssue(ed={}) {
  if(!cleanCopy(ed.subject)||!cleanCopy(ed.headline)||!cleanCopy(ed.body))return 'Enter a subject, headline and message.';
  if(ed.imageUrl?.trim()&&(!safeHttps(ed.imageUrl)||!cleanCopy(ed.imageAlt)))return 'Use a public HTTPS image URL and describe the image.';
  if((ed.ctaUrl?.trim()||ed.ctaLabel?.trim())&&(!safeHttps(ed.ctaUrl)||!cleanCopy(ed.ctaLabel)))return 'Enter both the button text and a valid HTTPS link.';
  return '';
}
export function announcementRows(ed={}) {
  const src=safeHttps(ed.imageUrl),link=safeHttps(ed.ctaUrl);
  return emailSection(cleanCopy(ed.subheading)||'Member announcement',`${src?image(src,cleanCopy(ed.imageAlt)):''}${paragraphs(ed.body)||'<p style="margin:0 0 14px;color:#657181;font:16px/26px Arial">Your message will appear here.</p>'}${link&&cleanCopy(ed.ctaLabel)?button(cleanCopy(ed.ctaLabel),link):''}`,{stars:false});
}
export function previewEmail(source){return source.replace('[[trackingImage]]','');}
export function brandEmail({post,subject,headline,subheading='',rows=''}) {
  const name=String(post.name||'American Legion'),post44=post.id==='post44';
  const website=safeHttps(post.website)||'https://azpost44.org/';
  const mark=post44?POST44_MARK:safeHttps(post.emailMarkUrl);
  const masthead=post44?`<tr><td align="center" style="padding:14px;color:#9cc3e8;font-size:11px;letter-spacing:1px">★ SCOTTSDALE AMERICAN LEGION · THE HEART OF OLD TOWN · EST. 1935 ★</td></tr><tr><td bgcolor="#ffffff" align="center" style="padding:18px"><a href="${h(website)}">${image(mark,'Scottsdale American Legion Sipe-Peterson Post 44')}</a></td></tr>`:`<tr><td bgcolor="#ffffff" align="center" style="padding:18px;color:${BLUE}">${mark?image(mark,'American Legion'):''}<strong>${h(name)}</strong></td></tr>`;
  const footer=post44?`${spacer}<tr><td bgcolor="#ffffff" align="center" style="padding:28px">${button('VIEW POST CALENDAR',CALENDAR)}</td></tr><tr><td bgcolor="${PALE}" align="center" style="padding:32px;color:#333333;font-size:18px"><p style="color:${RED};font-size:13px;font-weight:bold">VETERANS HELPING VETERANS</p>“Since 1935: a place for veterans to gather, families to belong, and Scottsdale to come together.”</td></tr>
<tr><td align="center" style="padding:34px 24px;color:#DCEBFA;font-size:14px;line-height:24px"><p style="color:${RED}">★ ★ ★</p><strong style="font-size:19px;color:#ffffff">Scottsdale American Legion</strong><br>Sipe-Peterson Post 44<br>Est. 1935 · The Heart of Old Town<p>7145 East 2nd Street<br>Scottsdale, AZ 85251<br>Post: <a style="color:#DCEBFA" href="tel:4809410130">480-941-0130</a><br>Club: <a style="color:#DCEBFA" href="tel:4809419053">480-941-9053</a></p><a href="https://www.facebook.com/azpost44"><img width="36" src="${FACEBOOK}" alt="Facebook" style="border:0"></a> &nbsp; <a href="https://www.instagram.com/azpost44/"><img width="36" src="${INSTAGRAM}" alt="Instagram" style="border:0"></a><p style="color:#9cc3e8;font-size:11px">SERVICE · COMMUNITY · FELLOWSHIP</p><strong>The Best Damn Post in the West!</strong></td></tr>`:`<tr><td align="center" style="padding:34px 24px;color:#DCEBFA;font-size:14px;line-height:24px"><strong>${h(name)}</strong><br>${h(post.address||'')}${safeHttps(post.website)?`<br><a href="${h(website)}" style="color:#DCEBFA">${h(website)}</a>`:''}</td></tr>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${h(subject)}</title><style>body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table{border-collapse:collapse} @media only screen and (max-width:640px){.container{width:100%!important}.mobile-pad{padding:20px!important}.fluid{width:100%!important;height:auto!important}}</style></head><body bgcolor="${DARK}" style="margin:0;background:${DARK};font-family:${FONT}">[[trackingImage]]<table role="presentation" width="100%" bgcolor="${DARK}" cellspacing="0" cellpadding="0"><tr><td align="center"><table role="presentation" class="container" width="100%" style="max-width:640px" cellspacing="0" cellpadding="0">${masthead}${spacer}<tr><td bgcolor="${HEADING}" align="center" style="padding:24px;color:#ffffff"><h1 style="margin:0;font-size:30px;line-height:1.25;font-weight:bold;color:#ffffff">${h(headline)}</h1>${subheading?`<p style="margin:8px 0 0;color:#ffffff;font-size:16px">${h(subheading)}</p>`:''}</td></tr>${rows}${footer}</table></td></tr></table></body></html>`;
}
