// Public website content drafts. No WordPress credentials, writes or publishing from the browser.
import { cleanCopy, cleanTitle, permitted } from './editorial.mjs';
import { safeHttps } from './email-template.mjs';
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const WEBSITE_KINDS={'news':'New news or event post','home':'Homepage update','page':'Existing page or post update'};
const privateMarker=/\b(?:internal notes?|private notes?|staff notes?|admin notes?|not for publication|do not publish)\s*[:\-]/i;
export function websiteEligible(e){return permitted(e,'website')&&!e.cancelled&&e.status!=='cancelled'&&e.status!=='tentative';}
export function websiteIssue(d={},events=[],site='https://azpost44.org/') {
  if(!Object.hasOwn(WEBSITE_KINDS,d.kind||'news'))return 'Choose the type of website update.';
  const text=[d.title,d.body,d.ctaLabel,d.imageAlt].join(' ');
  if(privateMarker.test(text))return 'Remove private or internal notes before preparing public website content.';
  if(!cleanCopy(d.title)||!cleanCopy(d.body))return 'Add a headline and content.';
  for(const e of events) if(!permitted(e,'website')){
    const names=[cleanTitle(e),String(e.title||'')].map(n=>n.toLowerCase()).filter(n=>n.length>=8);
    if(names.some(n=>text.toLowerCase().includes(n)))return 'This draft mentions an event not cleared for the public website.';
  }
  if(d.kind==='page'){
    const dest=safeHttps(d.pageUrl),home=safeHttps(site);
    if(!dest||!home||new URL(dest).hostname.replace(/^www\./,'')!==new URL(home).hostname.replace(/^www\./,''))return 'Enter an existing page URL on the Post website.';
  }
  if(d.imageUrl?.trim()&&(!safeHttps(d.imageUrl)||!cleanCopy(d.imageAlt)))return 'Use a public HTTPS image URL and add its description.';
  if((d.ctaUrl?.trim()||d.ctaLabel?.trim())&&(!safeHttps(d.ctaUrl)||!cleanCopy(d.ctaLabel)))return 'Enter both a button label and HTTPS link.';
  return '';
}
export function websiteTarget(d,site='https://azpost44.org/') {
  return d.kind==='page'?safeHttps(d.pageUrl):d.kind==='home'?safeHttps(site):'';
}
export function websiteContent(d={}) {
  const src=safeHttps(d.imageUrl),link=safeHttps(d.ctaUrl);
  const paras=cleanCopy(d.body).split(/\n\n+/).filter(Boolean).map(p=>`<p>${h(p).replace(/\n/g,'<br>')}</p>`).join('\n');
  return `<section class="post44-update"><h2>${h(cleanCopy(d.title))}</h2>${src?`<figure><img src="${h(src)}" alt="${h(cleanCopy(d.imageAlt))}" loading="lazy" decoding="async" style="max-width:100%;height:auto"></figure>`:''}${paras}${link&&cleanCopy(d.ctaLabel)?`<p><a href="${h(link)}">${h(cleanCopy(d.ctaLabel))}</a></p>`:''}</section>`;
}
export function websitePreview(d,post) {
  const sample={...d,title:cleanCopy(d.title)||'Your website headline',body:cleanCopy(d.body)||'Your website content will appear here.'};
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#f1f4f8;color:#243144;font:17px/1.65 Arial,Helvetica,sans-serif}header{background:#0c1d33;border-bottom:4px solid #D72131;color:white;font-weight:bold;padding:14px 24px}main{background:white;max-width:780px;margin:20px auto;padding:24px;box-sizing:border-box}h2{font-size:28px;line-height:1.2;color:#1B3D6D;margin:0 0 18px}figure{margin:0 0 16px}img{display:block;max-height:600px;object-fit:contain}a{color:#1B3D6D;font-weight:bold;overflow-wrap:anywhere}p{overflow-wrap:anywhere}@media(max-width:520px){main{margin:10px;padding:18px}header{padding:12px}}</style></head><body><header>American Legion ${h(post.name)}</header><main>${websiteContent(sample)}</main></body></html>`;
}
export function websiteRecordKey(id){return 'website-'+String(id).replace(/[^a-zA-Z0-9_-]/g,'').slice(0,80);}
export function websiteFingerprint(d,site,sourceVersion=''){
  return JSON.stringify({kind:d.kind||'news',target:websiteTarget(d,site),content:websiteContent(d),sourceVersion});
}
