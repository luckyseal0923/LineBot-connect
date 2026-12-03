import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCard, buildCard } from './flex-message.mjs';

test('card produces a LINE Flex bubble with a safe URI action', () => {
  const card={title:'資訊更新',summary:'摘要',date:'2026-12-04',tags:['教學'],url:'https://example.org/article'};
  assert.equal(validateCard(card),true);
  const message=buildCard(card);
  assert.equal(message.type,'flex');
  assert.equal(message.contents.footer.contents[0].action.uri,card.url);
});
test('postback and text share actions are explicitly constructed by the server', () => {
  const token='lbc1:'+ 'A'.repeat(43);
  const message=buildCard({title:'標題',summary:'摘要'}, {postbacks:[{label:'喜歡',data:token}],shareText:'標題 https://example.org'});
  const actions=message.contents.footer.contents.map(item=>item.action);
  assert.deepEqual(actions[0],{type:'postback',label:'喜歡',data:token});
  assert.equal(actions[1].uri,'https://line.me/R/share?text='+encodeURIComponent('標題 https://example.org'));
  assert.throws(()=>buildCard({title:'標題',summary:'摘要'},{postbacks:[{label:'喜歡',data:'injected'}]}));
});
test('rejects unsupported actions, insecure URLs and oversized fields', () => {
  const valid={title:'標題',summary:'摘要'};
  for(const change of [{actions:[]},{url:'javascript:alert(1)'},{url:'https://user:password@example.org/'},{title:'x'.repeat(121)},{tags:Array(9).fill('x')}]) {
    assert.equal(validateCard({...valid,...change}),false);
  }
});
