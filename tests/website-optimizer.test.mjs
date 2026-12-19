import {test} from 'node:test';
import assert from 'node:assert/strict';
import {websiteEligible,websiteIssue,websiteContent,websiteTarget,websiteFingerprint,websitePreview,websiteRecordKey} from '../site/website-editor.mjs';
import {fitDimensions,reduction,IMAGE_PROFILES} from '../site/image-optimizer.mjs';
const site='https://azpost44.org/';
const draft={kind:'news',title:'Christmas at Post 44',body:'Welcome everyone.\n\nJoin us at the Post.',imageUrl:'https://azpost44.org/art.webp',imageAlt:'Christmas flyer',ctaLabel:'Calendar',ctaUrl:'https://azpost44.org/'};
test('website event channel keeps private, member-only, unconfirmed and opted-out events out',()=>{
  assert.ok(websiteEligible({title:'Saturday Breakfast',status:'confirmed'}));
  for(const ev of [{title:'Committee meeting'},{title:'Membership meeting'},{title:'Bingo',status:'tentative'},{title:'Bingo',cancelled:true},{title:'Bingo',channels:{website:false}},{title:'Bingo',missingFromTeamup:true}])assert.equal(websiteEligible(ev),false);
});
test('website draft validates fields and refuses private notes, wrong website target, or unsafe media',()=>{
  assert.equal(websiteIssue(draft,[],site),'');
  assert.match(websiteIssue({...draft,body:'Internal notes: private'},[],site),/private/i);
  assert.match(websiteIssue({...draft,title:'Membership meeting'},[{title:'Membership meeting'}],site),/not cleared/);
  assert.match(websiteIssue({...draft,kind:'page',pageUrl:'https://example.com/page'},[],site),/existing page URL/);
  assert.equal(websiteIssue({...draft,kind:'page',pageUrl:'https://azpost44.org/membership/'},[],site),'');
  assert.match(websiteIssue({...draft,imageUrl:'javascript:alert(1)'},[],site),/HTTPS/);
  assert.match(websiteIssue({...draft,ctaUrl:'http://example.com'},[],site),/HTTPS/);
});
test('website exports only escaped content and checks destination and source revision',()=>{
  const html=websiteContent({...draft,title:'<script>alert(1)</script>',body:'A & B\n\nSecond paragraph.'});
  assert.doesNotMatch(html,/<script|javascript:/);
  assert.match(html,/A &amp; B/);
  assert.match(html,/loading="lazy"/);
  assert.match(html,/alt="Christmas flyer"/);
  assert.equal(websiteTarget({kind:'home'},site),site);
  assert.ok(websitePreview(draft,{name:'Post 44'}).includes('American Legion Post 44'));
  assert.notEqual(websiteFingerprint(draft,site,'a'),websiteFingerprint(draft,site,'b'));
  assert.notEqual(websiteFingerprint(draft,site),websiteFingerprint({...draft,body:'New wording'},site));
  assert.equal(websiteRecordKey('abc-123'),'website-abc-123');
});
test('optimiser preserves aspect ratio, never upscales, and has channel-appropriate formats',()=>{
  assert.deepEqual(fitDimensions(2400,1800,1200),{width:1200,height:900});
  assert.deepEqual(fitDimensions(600,400,1200),{width:600,height:400});
  assert.deepEqual(fitDimensions(1800,2400,1600),{width:1200,height:1600});
  assert.equal(IMAGE_PROFILES.email.mime,'image/jpeg');
  assert.equal(IMAGE_PROFILES.web.mime,'image/webp');
  assert.equal(reduction(2000000,400000),80);
});
