'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const sample=()=>({round:2,phase:'turn',me:'A',players:[{id:'A',seat:2,name:'甲'},{id:'B',seat:3,name:'<乙>'}],
 sheet:{seat:2,scan:[[3,0,5,0],[2,5,3,6]]},checks:{shadows:[3]}});
test('基因库排序不改动扫描结果，零值、昵称和头像正确，不能从公屏打开',async()=>{
 const {genePanel,geneSnapshot}=await import('../public/gene-panel.js');
 const s=sample(),before=structuredClone(s);
 const html=genePanel(s);
 assert.match(html,/02.*我.*03.*&lt;乙&gt;/);
 assert.match(html,/avatar-shadow/);
 assert.match(genePanel(s,'2'),/data-scan-seat="3".*data-scan-seat="2"/);
 assert.match(genePanel(s,'-2'),/data-scan-seat="2".*data-scan-seat="3"/);
 assert.deepEqual(s,before);
 for(const me of ['host','screen',null,'B']){
   assert.equal(genePanel({...s,me}),'');
   assert.equal(geneSnapshot({...s,me}),null);
 }
});
test('笔记存入快照不会覆盖已有估计，武力与战斗力分开，重复操作不重复记入',async()=>{
 const {mergeScan}=await import('../public/notebook.js');
 const s=sample();
 const rows=[{text:'已有线索',seats:[],round:2,pin:true}],stats=[[2,2,5,9,0,null],[3,1,null,0,4,1]];
 const merged=mergeScan(s,rows,stats);
 assert.equal(merged.rows.length,2);assert.deepEqual(merged.rows[0],rows[0]);
 assert.match(merged.rows[1].text,/02 号 · 武力 5 .*\n03 号 · 武力 0/);
 assert.deepEqual(merged.stats.find(r=>r[0]===2),[2,2,5,9,0,6]);
 assert.deepEqual(merged.stats.find(r=>r[0]===3&&r[1]===2),[3,2,null,null,5,0]);
 assert.deepEqual(mergeScan(s,merged.rows,merged.stats),merged);
 assert.equal(stats.length,2);
});
