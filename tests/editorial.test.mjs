import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyAudience, permitted, cleanTitle, cleanCopy, publicCopy, draftIssue} from '../site/editorial.mjs';
import {checkKey, maySave, mayQueue, liveHandoff} from '../netlify/lib/common.mjs';
import handoff from '../netlify/functions/handoff.mjs';
test('private setup, appointments and internal notes cannot leak to public channels, even when legacy flags say yes',()=>{
 for(const e of [{title:'SET UP PATRIOTS HALL FOR BIG BAND',audience:'public'},{title:'Major Tom Service Officer - Appointments only'},{title:'Executive Board Meeting'},{title:'Saturday Breakfast',details:'Staff only'}]) {
  assert.equal(classifyAudience(e),'internal');
  for(const channel of ['email','social','signage']) assert.equal(permitted({...e,channels:{email:true,social:true,signage:true}},channel),false);
 }
});
test('member meeting is email only; unknown event needs classification',()=>{
 const m={title:'Legionnaire General Meeting'};assert.equal(permitted(m,'email'),true);assert.equal(permitted(m,'social'),false);assert.equal(permitted(m,'signage'),false);
 assert.equal(permitted({title:'Unknown'},'email'),false);assert.equal(permitted({title:'Unknown',audience:'public'},'social'),true);
 assert.equal(permitted({title:'Sunday Breakfast',missingFromTeamup:true},'email'),false);
});
test('event name, decode, strip signatures and private sections; retain original source',()=>{
 assert.equal(cleanTitle({title:'Bar Bingo!!! - (ALR)'}),'Bar Bingo – Riders');
 assert.equal(cleanTitle({title:'Auxilery Happy Hour'}),'Auxiliary Happy Hour');
 assert.equal(cleanTitle({title:'Saturday Breakfast at Post 44'}),'Saturday Breakfast');
 assert.equal(cleanCopy('Bacon &amp;amp; Eggs<br>Join us!\nMike Moore\nInternal Notes: staff meeting'),'Bacon & Eggs\nJoin us!');
 assert.equal(cleanCopy('See you on Sunday. JVV'),'See you on Sunday.');
 assert.equal(publicCopy({details:'A &amp; B',publicCopy:'New copy'}),'New copy');
 assert.ok(draftIssue('Today: SET UP PATRIOTS HALL FOR BIG BAND',[{title:'SET UP PATRIOTS HALL FOR BIG BAND'}]));
 assert.equal(draftIssue('Big Band Show & Dance',[{title:'SET UP PATRIOTS HALL FOR BIG BAND'}]),'');
});
test('role keys enforce permissions and preview fails closed',async()=>{
 process.env.WORKSPACE_KEY='test-admin-key-123456';
 process.env.WORKSPACE_EDITOR_KEY='test-editor-key-123456';
 process.env.WORKSPACE_REVIEWER_KEY='test-reviewer-key-123456';
 process.env.HANDOFF_MODE='live';
 const req=k=>new Request('https://test/api/access',{headers:{'x-workspace-key':k}});
 assert.equal(checkKey(req(process.env.WORKSPACE_KEY)).role,'admin');
 assert.equal(checkKey(req(process.env.WORKSPACE_EDITOR_KEY)).role,'editor');
 assert.equal(checkKey(req(process.env.WORKSPACE_REVIEWER_KEY)).role,'reviewer');
 assert.equal(checkKey(req('wrong')).ok,false);
 assert.equal(maySave('editor','event:x'),true);assert.equal(maySave('editor','settings:post44'),false);assert.equal(maySave('editor','review:x'),false);
 assert.equal(maySave('reviewer','review:x'),true);assert.equal(maySave('reviewer','social:x'),false);
 assert.equal(mayQueue('editor','APPROVED - FACEBOOK'),false);assert.equal(mayQueue('reviewer','APPROVED - FACEBOOK'),true);
 assert.equal(liveHandoff({deploy:{context:'deploy-preview'}}),false);assert.equal(liveHandoff({deploy:{context:'production'}}),true);assert.equal(liveHandoff(),false);
 const makeReq=(k)=>new Request('https://test/api/handoff',{method:'POST',headers:{'x-workspace-key':k,'content-type':'application/json'},body:JSON.stringify({kind:'email-draft',approval:{by:'Test',at:'2026-12-19T00:00:00Z'},item:{subject:'Test',weekOf:'2026-12-21',name:'Test Draft',html:'<p>Test</p>'}})});
 assert.equal((await handoff(makeReq(process.env.WORKSPACE_EDITOR_KEY),{deploy:{context:'deploy-preview'}})).status,403);
 const res=await handoff(makeReq(process.env.WORKSPACE_REVIEWER_KEY),{deploy:{context:'deploy-preview'}});
 assert.equal((await res.json()).status,'test-mode');
});

test('Post 44 holiday source titles are recognized',()=>{
 assert.equal(classifyAudience({title:'New Years Eve-John & Viva Lost Wages'}),'public');
 assert.equal(cleanTitle({title:'New Years Eve-John & Viva Lost Wages'}),'New Year’s Eve – Viva Lost Wages');
 assert.equal(classifyAudience({title:'OPEN 11am - LAST CALL 3:30pm'}),'public');
});
