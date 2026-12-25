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

test('帮助内容及搜索词仅按文本展示，三栏操作指引提供对照表',async()=>{
  const {readManual,chapters,guide}=await source;
  for(const tab of [0,1,2])assert.match(guide(tab),/<table .*?<thead>/);
  const text='## 1. <script>\n### 1.1 说明\n| 名称 | 效果 |\n|---|---|\n| <img> | onclick="a" |';
  const html=chapters(readManual(text),'','<img>');
  assert.doesNotMatch(html,/<script>|<img>/);
  assert.match(html,/<mark>&lt;img&gt;<\/mark>/);
});
