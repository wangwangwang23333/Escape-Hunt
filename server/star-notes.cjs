'use strict';

// This ledger belongs to the authenticated player. No cell is a game action.
const fields = new Set(['type', 'id', 'revision', 'text', 'cell', 'mark', 'comment']);
const marks = new Set(['', 'danger', 'safe', 'plan']);
const cell = i => Number.isInteger(i) && i >= 0 && i < 144;
const starRules = {
  label:'格子',
  validId:id => typeof id === 'string' && (id === 'legacy' || /^[a-f0-9]{24}$/.test(id)),
  validKey:key => cell(Number(key)) && String(Number(key)) === key,
  validCell:cell,
  validMark:mark => marks.has(mark)
};
const record = v => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const text = (v, limit) => typeof v === 'string' && v.length <= limit && v.isWellFormed() &&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v);

// Saves predating notebooks have no ID. Only a new match assigns a fresh one.
function blank(id = 'legacy') {
  return {id, revision:0, text:'', cells:{}};
}

function valid(note, rules = starRules) {
  return record(note) && Object.keys(note).length === 4 &&
    rules.validId(note.id) &&
    Number.isSafeInteger(note.revision) && note.revision >= 0 && text(note.text, 1000) &&
    record(note.cells) && Object.entries(note.cells).every(([key, entry]) =>
      rules.validKey(key) && record(entry) && Object.keys(entry).length === 2 &&
      rules.validMark(entry.mark) && text(entry.text, 80) && (entry.mark || entry.text));
}

function update(note, data, rules = starRules) {
  function check(ok, message, status = 400) {
    if (!ok) throw Object.assign(new Error(message), {status});
  }
  check(data.id === note.id && data.revision === note.revision, '笔记已更新，请刷新后再保存', 409);
  const writing = Object.hasOwn(data, 'text'), marking = Object.hasOwn(data, 'cell');
  check(Object.keys(data).every(key => fields.has(key)) && (writing || marking) &&
    marking === Object.hasOwn(data, 'mark') && marking === Object.hasOwn(data, 'comment'), '请检查笔记字段');
  if (writing) check(text(data.text, 1000), '请输入有效的笔记，最多 1000 个字符');
  const cells = {...note.cells};
  if (marking) {
    check(rules.validCell(data.cell) && rules.validMark(data.mark), '请选择有效的' + rules.label + '和标记');
    check(text(data.comment, 80), '请输入有效的' + rules.label + '备注，最多 80 个字符');
    if (data.mark || data.comment) cells[data.cell] = {mark:data.mark, text:data.comment};
    else delete cells[data.cell];
  }
  return {id:note.id, revision:note.revision + 1, text:writing ? data.text : note.text, cells};
}

module.exports = {blank, valid, update};
