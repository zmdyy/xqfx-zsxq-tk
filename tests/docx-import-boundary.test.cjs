/* Regression cases for Word import. Run: node tests/docx-import-boundary.test.cjs */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../question-bank/app.js'),'utf8');
const start=source.indexOf('function parseDocxBlocks(');
const end=source.indexOf('async function prepareDocx(',start);
assert.ok(start>=0&&end>start,'Word import parser missing');
const parse=vm.runInNewContext('('+source.slice(start,end).trim()+')');
const b=(text,images=[])=>({text,images});
const plain=x=>JSON.parse(JSON.stringify(x));
const r=parse([
 b('一、单选题：本大题共5小题'),b('1.甲'),b('2.乙\n第二行'),b('3.丙'),
 b('共用背景材料（完成各小题）',['shared']),b('4.丁',['wing']),b('5.戊'),
 b('二、实验探究题：本大题共1小题'),b('6.实验\n（1）内容'),
 b('1.【答案】A'),b('2.【答案】A'),b('3.【答案】D'),b('4~5.【答案】C 、D'),
 b('6.【答案】计算',['drawing']),b('0.2'),b('2.36')
]);
assert.deepEqual(plain(r.questions.map(q=>q.n)),['1','2','3','4','5','6']);
assert.equal(r.questions[0].type,'选择题');
assert.equal(r.questions[1].text,'乙\n第二行');
assert.equal(r.questions[5].type,'实验题');
assert.deepEqual(plain(r.questions[2].images),[]);
assert.deepEqual(plain(r.questions[3].images),['shared','wing']);
assert.deepEqual(plain(r.questions[4].images),['shared']);
assert.equal(r.answers.size,6);
assert.equal(r.answers.get('1').text,'A');
assert.equal(r.answers.get('2').text,'A');
assert.equal(r.answers.get('4').text,'C');
assert.equal(r.answers.get('5').text,'D');
assert.equal(r.answers.get('6').text,'计算\n0.2\n2.36');
assert.deepEqual(plain(r.answers.get('6').images),['drawing']);
assert.deepEqual(plain(r.warnings),[]);
const old=parse([b('1.原题'),b('答案解析部分'),b('1.【答案】B'),b('0.4')]);
assert.equal(old.answers.get('1').text,'B\n0.4');
assert.throws(()=>parse([b('1.甲'),b('1.乙')]),/题号重复/);
assert.throws(()=>parse([b('1.甲'),b('2.乙'),b('1~2.【答案】A')]),/无法安全拆分/);
console.log('DOCX import boundary regression passed');
