'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const text=readFileSync(resolve(__dirname,'../public/manual.txt'),'utf8');
const source=import('../public/handbook.js');
const count=(s,re)=>(s.match(re)||[]).length;

test('上传手册每个表格逐行保留列名、单元格和顺序',async()=>{
  const {readManual,chapters}=await source;
  const book=readManual(text),html=chapters(book);
  assert.equal(book.length,17);
  const input=text.split(/\r?\n/).filter(line=>line.startsWith('|')&&!line.startsWith('|---'))
    .map(line=>line.slice(1,-1).split('|').map(v=>v.replaceAll('`','').trim()));
  const output=[...html.matchAll(/<tr>(.*?)<\/tr>/g)].map(match=>
    [...match[1].matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map(cell=>cell[1]));
  assert.deepEqual(output,input);
  assert.equal(count(html,/<table /g),19);
  assert.equal(count(html,/scope="row"/g),135);
  assert.match(html,/data-key="使用时机"/);
  assert.match(html,/data-key="初始库存"/);
  assert.match(html,/<pre>1 张水 \+ 1 张粮食<\/pre>/);
});

test('速查定位单表，房号精确匹配，果汁可查到手册中的酒',async()=>{
  const {readManual,chapters,guide}=await source;
  const book=readManual(text);
  for(const [key,rows] of [['3.2',14],['14.1',18],['15.1',15],['15.2',6]]){
    assert.equal(count(chapters(book,key),/scope="row"/g),rows);
    assert.ok(guide().includes('data-id="'+key+'"'));
  }
  const lookup=query=>chapters(book,'',query);
  assert.match(lookup('b301'),/<mark>B301<\/mark>/);
  assert.match(lookup('101'),/水塔/);
  assert.doesNotMatch(lookup('101'),/控制室/);
  assert.match(lookup('果汁'),/丢弃所有道具卡/);
  assert.match(lookup('酒'),/饮品师/);
  assert.match(lookup('.*(?:'),/没有找到/);
  assert.match(lookup('药片'),/不超过生命值上限/);
});

test('按节目名搜到手册职业，显示本版对应关系，保留原职业技能',async()=>{
  const {readManual,chapters,guide}=await source;
  const book=readManual(text);
  for(const [query,job] of [['调酒师','饮品师'],['暗影猎人','暗影使者'],['霸道总裁','富豪'],['武器专家','雇佣兵']]){
    const result=chapters(book,'',query);
    assert.ok(result.includes('「'+query+'」在本版按「'+job+'」查阅'));
    assert.ok(result.includes('<mark>'+job+'</mark>'));
    assert.ok(guide(1,true).includes(query));
  }
  assert.doesNotMatch(chapters(book,'','黑客'),/rule-alias/);
});

test('说明书按阶段展开对应指引，12 个速查入口均可直达手册原文',async()=>{
  const {readManual,chapters,guide}=await source;
  const book=readManual(text);
  for(const phase of ['talk','turn','playback','rations','items','dice','review','ended']){
    const html=guide(0,true,{phase});
    const sections=[...html.matchAll(/<details class="guide-block" open><summary>([^<]+)/g)];
    assert.deepEqual(sections.map(m=>m[1]),[['talk','turn'].includes(phase)?'开局与行动':'八步结算']);
    const links=[...html.matchAll(/data-act="book" class="rule-link" data-id="([^"]+)"/g)];
    assert.equal(links.length,12);
    for(const [,id] of links)assert.match(chapters(book,id),/data-chapter=/);
  }
});

test('帮助内容及搜索词仅按文本展示，三栏操作指引提供对照表',async()=>{
  const {readManual,chapters,guide}=await source;
  for(const tab of [0,1,2])assert.match(guide(tab),/<table .*?<thead>/);
  const text='## 1. <script>\n### 1.1 说明\n| 名称 | 效果 |\n|---|---|\n| <img> | onclick="a" |';
  const html=chapters(readManual(text),'','<img>');
  assert.doesNotMatch(html,/<script>|<img>/);
  assert.match(html,/<mark>&lt;img&gt;<\/mark>/);
});
