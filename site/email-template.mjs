// Email-safe branding. The hosted mark is the unmodified approved asset in Post 44's public repository.
// The administrator may replace its hosting URL with the same mark from Constant Contact's library.
import { cleanCopy } from './editorial.mjs';
export const POST44_MARK = 'https://raw.githubusercontent.com/sipepetersonpost44-jpg/post44-communications/efca9451dc84323c2ead05e8ecd9f9d7945495ec/site/assets/american-legion-brandmark.png';
const BLUE='#1B3D6D', RED='#D72131', FONT='Arial,Helvetica,sans-serif';
const h = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function safeHttps(value) {
  try { const u=new URL(String(value||'').trim()); return u.protocol==='https:'&&!u.username&&!u.password?u.href:''; } catch { return ''; }
}
const text = value => h(cleanCopy(value));
export function paragraphs(value) {
  return cleanCopy(value).split(/\n\n+/).filter(Boolean)
    .map(p=>`<p style="margin:0 0 14px;font:16px/1.6 ${FONT};color:#1d2733">${h(p).replace(/\n/g,'<br>')}</p>`).join('');
}
export function announcementIssue(ed={}) {
  if(!cleanCopy(ed.subject)||!cleanCopy(ed.headline)||!cleanCopy(ed.body))return 'Enter a subject, headline and message.';
  if(ed.imageUrl?.trim()&&(!safeHttps(ed.imageUrl)||!cleanCopy(ed.imageAlt)))return 'Use a public HTTPS image URL and describe the image.';
  if((ed.ctaUrl?.trim()||ed.ctaLabel?.trim())&&(!safeHttps(ed.ctaUrl)||!cleanCopy(ed.ctaLabel)))return 'Enter both the button text and a valid HTTPS link.';
  return '';
}
export function announcementRows(ed={}) {
  const image=safeHttps(ed.imageUrl), link=safeHttps(ed.ctaUrl);
  return `${image?`<tr><td align="center" style="padding:22px 24px 0"><img src="${h(image)}" alt="${text(ed.imageAlt)}" width="592" style="display:block;width:100%;max-width:592px;height:auto;border:0"></td></tr>`:''}
<tr><td style="padding:24px 28px 14px">${paragraphs(ed.body)||'<p style="margin:0 0 14px;color:#657181;font:16px/1.6 Arial">Your message will appear here.</p>'}
${link&&cleanCopy(ed.ctaLabel)?`<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${BLUE}" style="border-radius:4px"><a href="${h(link)}" style="display:inline-block;padding:12px 20px;color:#ffffff;font:bold 16px ${FONT};text-decoration:none">${text(ed.ctaLabel)}</a></td></tr></table>`:''}</td></tr>`;
}
export function brandEmail({post, subject, headline, subheading='', rows=''}) {
  const name=String(post.name||'American Legion'), post44=post.id==='post44';
  // Use the approved logo by default instead of an unbranded text-only header.
  const mark=safeHttps(post.emailMarkUrl)||(post44?POST44_MARK:'');
  const postNumber=name.match(/Post\s*\d+$/i)?.[0], nameTop=postNumber?name.slice(0,-postNumber.length).trim():name;
  const website=safeHttps(post.website);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(subject)}</title></head>
<body style="margin:0;padding:0;background-color:#eef1f4"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#eef1f4"><tr><td align="center" style="padding:14px 8px"><table role="presentation" align="center" width="640" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:100%;max-width:640px;background:#ffffff">
<tr><td style="padding:22px 26px 15px;border-bottom:4px solid ${RED}">
${mark?`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="43%" valign="middle" style="padding-right:16px;border-right:1px solid ${BLUE}"><img src="${h(mark)}" width="190" alt="American Legion" style="display:block;width:100%;max-width:190px;height:auto;border:0"></td><td valign="middle" style="padding-left:16px;color:${BLUE};font:20px/1.18 ${FONT}">${h(nameTop)}${postNumber?`<br><strong>${h(postNumber)}</strong>`:''}</td></tr></table>`:`<div style="font:bold 13px ${FONT};letter-spacing:2px;color:${BLUE}">AMERICAN LEGION</div><div style="font:22px ${FONT};color:${BLUE};margin-top:2px">${h(name)}</div>`}
${post44?`<div style="margin-top:14px;font:bold 15px ${FONT};color:${BLUE}">The <span style="font:bold italic 19px Georgia,serif;color:${RED}">Heart</span> of Old Town Scottsdale</div>`:''}</td></tr>
<tr><td bgcolor="${BLUE}" style="padding:20px 26px;color:#ffffff;font-family:${FONT}"><h1 style="margin:0;font-size:28px;line-height:1.24;font-weight:700;color:#ffffff">${h(headline)}</h1>${subheading?`<p style="margin:8px 0 0;font:16px/1.4 ${FONT};color:#ffffff">${h(subheading)}</p>`:''}</td></tr>
${rows}
<tr><td align="center" bgcolor="${BLUE}" style="border-top:4px solid ${RED};padding:22px 20px;color:#ffffff;font:14px/1.55 ${FONT}">${post44?'<strong style="font-size:16px">The Best DAMN Post in the West</strong><br>':''}American Legion ${h(name)}${post.address?`<br>${h(post.address)}`:''}${website?`<br><a href="${h(website)}" style="color:#ffffff;text-decoration:underline">${h(website.replace(/^https:\/\//,'').replace(/\/$/,''))}</a>`:''}</td></tr>
</table></td></tr></table></body></html>`;
}
