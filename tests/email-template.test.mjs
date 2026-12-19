import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brandEmail, announcementRows, announcementIssue, safeHttps, POST44_MARK, emailSection, emailEventCard, emailFeature, dateRangeLabel, previewEmail } from '../site/email-template.mjs';
const post={id:'post44',name:'Sipe-Peterson Post 44',address:'7145 E. 2nd Street, Scottsdale, AZ 85251',website:'https://azpost44.org'};
const draft={subject:'Post news',headline:'A special announcement',subheading:'Date and time',body:'First paragraph.\n\nSecond paragraph.',ctaLabel:'Details',ctaUrl:'https://azpost44.org'};
test('both templates use actual Constant Contact banner, colours, and complete footer',()=>{
  for(const [headline,rows] of [['December 21–27, 2026',emailSection('This Week at Scottsdale American Legion',emailEventCard({date:'Monday, December 21',title:'Monday Bingo',time:'3:00 PM'}))],[draft.headline,announcementRows(draft)]]){
    const email=brandEmail({post,subject:'Subject',headline,rows});
    for(const str of [POST44_MARK,'Scottsdale American Legion','Sipe-Peterson Post 44','THE HEART OF OLD TOWN','EST. 1935','The Best Damn Post in the West!','7145 East 2nd Street','480-941-0130','480-941-9053','Facebook','Instagram','VETERANS HELPING VETERANS','VIEW POST CALENDAR','#0c1d33','#16345c','#D72131','#F2F7FC',headline,'[[trackingImage]]'])assert.ok(email.includes(str),str);
    assert.match(email,/max-width:640px/);
    assert.doesNotMatch(previewEmail(email),/\[\[trackingImage\]\]/);
    assert.doesNotMatch(email,/deploy-preview-|raw.githubusercontent/);
  }
});
test('event cards match the actual pale-blue cards and alternate accent with cancellation status',()=>{
  const card=emailEventCard({date:'Monday, December 21',title:'Monday Bingo',time:'3:00 PM',alternate:true});
  assert.ok(card.includes('bgcolor="#F2F7FC"'));assert.ok(card.includes('height="4" bgcolor="#D72131"'));assert.match(card,/Monday Bingo/);
  assert.match(emailEventCard({title:'Cancelled Event',cancelled:true}),/CANCELLED/);
  assert.match(emailEventCard({title:'Tentative Event',tentative:true}),/Details to be confirmed/);
  assert.match(emailFeature({label:'Featured',title:'Christmas',date:'Thursday, December 24',details:'Public message',imageUrl:'https://example.org/art.png'}),/Public message/);
  assert.equal(dateRangeLabel('2026-12-21','2026-12-27'),'December 21–27, 2026');
  assert.equal(dateRangeLabel('2026-12-28','2027-01-03'),'December 28, 2026 – January 3, 2027');
});
test('standalone email only renders entered content and safe optional media',()=>{
  assert.equal(announcementIssue(draft),'');
  const rows=announcementRows(draft);
  assert.match(rows,/First paragraph\.<\/p><p/);
  assert.match(rows,/Second paragraph/);
  assert.match(rows,/href="https:\/\/azpost44.org\/"/);
  assert.doesNotMatch(rows,/Monday Bingo/);
  assert.equal(announcementIssue({...draft,headline:''}),'Enter a subject, headline and message.');
  assert.match(announcementIssue({...draft,imageUrl:'https://example.com/image.png'}),/describe the image/);
  assert.match(announcementIssue({...draft,ctaUrl:'javascript:alert(1)'}),/HTTPS link/);
  assert.equal(safeHttps('https://username:password@example.com'),'');
  assert.equal(safeHttps('data:image/png;base64,abc'),'');
});
test('escaped text, no private notes or unsafe URLs, locked Post 44 masthead',()=>{
  const rows=announcementRows({...draft,body:'Hello & welcome.\n\nInternal notes: private note',imageUrl:'javascript:alert(1)',ctaUrl:'javascript:alert(1)'});
  const email=brandEmail({post,subject:'A & B',headline:'<script>alert(1)</script>',rows});
  assert.match(email,/Hello &amp; welcome/);
  assert.match(email,/&lt;script&gt;/);
  assert.doesNotMatch(email,/<script|javascript:|private note/);
  const override=brandEmail({post:{...post,emailMarkUrl:'https://example.com/old-logo.png'},headline:'Test'});
  assert.ok(override.includes(POST44_MARK));assert.doesNotMatch(override,/old-logo.png/);
});
