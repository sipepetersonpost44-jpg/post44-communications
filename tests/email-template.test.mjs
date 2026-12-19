import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brandEmail, announcementRows, announcementIssue, safeHttps, POST44_MARK } from '../site/email-template.mjs';
const post={id:'post44',name:'Sipe-Peterson Post 44',address:'7145 E. 2nd Street, Scottsdale, AZ 85251',website:'https://azpost44.org'};
const draft={subject:'Post news',headline:'A special announcement',body:'First paragraph.\n\nSecond paragraph.',ctaLabel:'Details',ctaUrl:'https://azpost44.org'};
test('both layouts retain the approved hosted mark, lockup and address',()=>{
  for(const [headline,rows] of [['This Week at Post 44','<tr><td>Monday Bingo</td></tr>'],[draft.headline,announcementRows(draft)]]){
    const email=brandEmail({post,subject:'Subject',headline,rows});
    for(const str of [POST44_MARK,'American Legion','Sipe-Peterson','Post 44','Old Town Scottsdale','The Best DAMN Post in the West',post.address,headline])assert.ok(email.includes(str),str);
    assert.match(email,/width="640"/);
    assert.doesNotMatch(email,/deploy-preview-/);
  }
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
  assert.equal(safeHttps('https://username:password@example.com'), '');
  assert.equal(safeHttps('data:image/png;base64,abc'), '');
});
test('headline and message are escaped, private notes removed and unsafe URLs never exported',()=>{
  const rows=announcementRows({...draft,body:'Hello & welcome.\n\nInternal notes: private note',imageUrl:'javascript:alert(1)',ctaUrl:'javascript:alert(1)'});
  const email=brandEmail({post,subject:'A & B',headline:'<script>alert(1)</script>',rows});
  assert.match(email,/Hello &amp; welcome/);
  assert.match(email,/&lt;script&gt;/);
  assert.doesNotMatch(email,/<script|javascript:|private note/);
  const override=brandEmail({post:{...post,emailMarkUrl:'https://example.com/approved.png'},headline:'Test'});
  assert.match(override,/https:\/\/example.com\/approved.png/);
});
