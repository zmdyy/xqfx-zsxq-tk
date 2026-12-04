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
const sameParagraph='18．如图，探究平面镜成像。\n19．如图，探究感应电流的方向。';
const joined=parse([
 b(sameParagraph,[{media:'mirror',position:'18．如图'},{media:'magnet',position:sameParagraph}]),
 b('参考答案与试题解析'),
 b('18．【答案】B、A\n19．【答案】感应电流方向改变')
]);
assert.deepEqual(plain(joined.questions.map(q=>[q.n,q.text,q.images[0].media])),[
 ['18','如图，探究平面镜成像。','mirror'],['19','如图，探究感应电流的方向。','magnet']
]);
assert.equal(joined.answers.get('19').text,'感应电流方向改变');
const inline=parse([
 b('1.第一题\n【答案】B'),b('【解析】用于说明第一题。',['explanation']),
 b('2.第二题'),b('【答案】C')
]);
assert.equal(inline.questions[0].text,'第一题');
assert.equal(inline.answers.get('1').text,'【答案】B\n【解析】用于说明第一题。');
assert.deepEqual(plain(inline.answers.get('1').images),['explanation']);
assert.equal(inline.questions[1].text,'第二题');
const scored=parse([
 b('24．已有题面'),b('25．（4分）'),b('（1）由图乙可得，电阻R＝10Ω（1分）'),
 b('（2）由图乙可知，功率P＝0.2W（2分）')
]);
assert.deepEqual(plain(scored.questions.map(q=>q.n)),['24']);
assert.match(scored.answers.get('25').text,/10Ω/);
assert.match(scored.warnings.join(),/未找到对应题干的答案：第 25 题/);
const scoredPrompt=parse([b('25．（4分）'),b('（1）根据图乙，电阻R＝____（1分）。')]);
assert.equal(scoredPrompt.questions[0].n,'25');
const dates=parse([
 b('一、填空题：本题共3小题'),b('1.柳琴音调'),b('2．2026年5月12日，火箭飞行时形成水母状尾迹。',['尾迹图']),
 b('3.芭蕾舞演员单脚跪立'),b('1.【答案】音调'),b('2.【答案】凝华'),b('3.【答案】压强')
]);
assert.deepEqual(plain(dates.questions.map(q=>[q.n,q.text])),[
 ['1','柳琴音调'],['2','2026年5月12日，火箭飞行时形成水母状尾迹。'],['3','芭蕾舞演员单脚跪立']
]);
assert.deepEqual(plain(dates.questions[1].images),['尾迹图']);
assert.equal(dates.answers.get('2').text,'凝华');
assert.deepEqual(plain(dates.warnings),[]);

const compact=parse([
 b('13.选择题甲'),b('14.选择题乙'),b('二、填空题：本题共3小题'),
 b('15.2026 年 5 月，我国首件月壤纤维样品进入中国空间站。\n16.2026 年春晚表演中，无人机升空。'),
 b('17.我国复兴号高速列车'),b('参考答案'),
 b('13～14．BD'),b('15.【答案】熔化'),b('16.【答案】运动'),b('17.【答案】机械能')
]);
assert.deepEqual(plain(compact.questions.map(q=>q.n)),['13','14','15','16','17']);
assert.equal(compact.questions[3].text,'2026 年春晚表演中，无人机升空。');
assert.equal(compact.answers.get('13').text,'B');
assert.equal(compact.answers.get('14').text,'D');
assert.equal(compact.answers.get('16').text,'运动');
assert.deepEqual(plain(compact.warnings),[]);
const inlineChoices=parse([
 b('1.选择题甲'),b('2.选择题乙'),b('3.选择题丙'),b('参考答案'),
 b('1.B；2．AC 3：D')
]);
assert.deepEqual(plain([...inlineChoices.answers.values()].map(q=>[q.n,q.text])),[['1','B'],['2','AC'],['3','D']]);
const taggedRange=parse([b('1.甲'),b('2.乙'),b('1~2.【答案】BD')]);
assert.equal(taggedRange.answers.get('2').text,'D');
const missingDate=parse([b('1.题面'),b('3.题面'),b('1.【答案】甲'),b('2.【答案】乙')]);
assert.match(missingDate.warnings.join(),/题号不连续/);
assert.match(missingDate.warnings.join(),/未找到对应题干的答案：第 2 题/);
const groupedChoices=parse([
 b('一、选择题：本题共6小题'),...Array.from({length:6},(_,i)=>b((i+1)+'．题干')),
 b('答案解析部分'),
 b('【答案】1．B\n2．C'),b('3．B'),
 b('【知识点】共用说明'),b('【解析】共用思路'),
 b('1．第一题解析，故答案为：B。'),b('2．第二题解析，故答案为：C。',['说明图']),
 b('3．第三题解析，故答案为：D。'),
 b('4．【答案】D'),b('【答案】5．C'),b('6．D')
]);
assert.deepEqual(plain([...groupedChoices.answers.values()].map(q=>q.text.split('\n')[0])),['B','C','B','D','C','D']);
assert.match(groupedChoices.answers.get('1').text,/【共用说明】第 1、2、3 题/);
assert.match(groupedChoices.answers.get('2').text,/第二题解析/);
assert.doesNotMatch(groupedChoices.answers.get('2').text,/第一题解析|第三题解析/);
assert.deepEqual(plain(groupedChoices.answers.get('2').images),['说明图']);
assert.deepEqual(plain(groupedChoices.warnings),['第 3 题参考答案与解析结论不一致（B / D）']);
const numberedQuantity=parse([
 b('三、填空题：本题共3小题'),b('17．继电器原理'),
 {...b('18．1标准大气压的值为________，如图所示。',['汽油机图']),questionNumberRun:18},
 b('19．灯泡串并联'),b('答案解析部分'),
 b('17．【答案】电灯'),b('18．【答案】1.013×10⁵ Pa；压缩'),b('19．【答案】甲')
]);
assert.deepEqual(plain(numberedQuantity.questions.map(q=>q.n)),['17','18','19']);
assert.match(numberedQuantity.questions[1].text,/^1标准大气压/);
assert.deepEqual(plain(numberedQuantity.questions[1].images),['汽油机图']);
assert.equal(numberedQuantity.answers.get('18').text,'1.013×10⁵ Pa；压缩');
assert.deepEqual(plain(numberedQuantity.warnings),[]);
const decimalContinuation=parse([
 b('1．测量结果'),{...b('2.36 Pa'),questionNumberRun:2},b('2．其他题干'),
 b('1．【答案】测得'),{...b('2.36 Pa'),questionNumberRun:2},b('2．【答案】乙')
]);
assert.match(decimalContinuation.questions[0].text,/2\.36 Pa/);
assert.equal(decimalContinuation.answers.get('1').text,'测得\n2.36 Pa');
console.log('DOCX import boundary regression passed');


/* Structural fixtures based on the two topic handouts (not copies of their full text). */
const drawingBlocks=[b('专题三　作图题')];
const drawingGroups=[['光学作图',[['光的反射与平面镜成像作图',5],['光的折射作图',5],['透镜作图',4]]],['力学作图',[['受力分析作图',7],['杠杆、滑轮作图',7]]],['电学作图',[['电路设计与连接',4],['家庭电路作图',4],['电磁作图',4]]]];
for(const [name,sections] of drawingGroups){
 drawingBlocks.push(b('类型'+name,['badge']));
 let n=0;
 for(const [j,[section,count]] of sections.entries()){
  drawingBlocks.push(b('('+['一','二','三'][j]+')'+section));
  drawingBlocks.push(b('作图的规范化要求：'),b('1．线条要规范。'),b('2．注意方向。'));
  for(let i=0;i<count;i++){
   n++;drawingBlocks.push(b(n+'．如图'+n+'所示，请画出示意图。'),b('',[name+'-q'+n]),b('图'+n));
  }
 }
}
drawingBlocks.push(b('答案'));
for(const [i,[name,sections]] of drawingGroups.entries()){
 const count=sections.reduce((sum,s)=>sum+s[1],0);
 drawingBlocks.push(b('类型'+(i+1)+'　'+name));
 for(let n=1;n<=count;n+=2){
  if(n===count)drawingBlocks.push(b(n+'．如图'+n+'所示'),b('',[name+'-a'+n]));
  else drawingBlocks.push(b(n+'．如图'+n+'所示　　 '+(n+1)+'.如图'+(n+1)+'所示'),b('',[name+'-a'+n,name+'-a'+(n+1)]),b('图'+n+'　图'+(n+1)));
 }
}
const drawing=parse(drawingBlocks);
assert.equal(drawing.questions.length,40);
assert.equal(drawing.answers.size,40);
assert.deepEqual(plain(drawing.warnings),[]);
assert.equal(new Set(drawing.questions.map(q=>q.n)).size,40);
for(const q of drawing.questions){
 assert.equal(q.type,'作图题');assert.ok(q.subtopic);
 assert.deepEqual(plain(q.images),[q.topic+'-q'+q.localNo]);
 assert.deepEqual(plain(drawing.answers.get(q.n).images),[q.topic+'-a'+q.localNo]);
}
const calcBlocks=[b('专题五　计算题')];
const calcGroups=[['力学',11],['电学',9],['敏感电阻',6]];
for(const [name,count] of calcGroups){
 calcBlocks.push(b('类型'+name,['badge']));
 for(let n=1;n<=count;n++){
  calcBlocks.push(b((name==='力学'&&n===11?5:n)+'．如图'+n+'所示，求物理量。'),b('',[name+'-q'+n]));
  if(n===1)calcBlocks.push(b('点拨　回顾公式。'),b('解：(1) 待填写公式＝'));
 }
}
calcBlocks.push(b('答案'));
for(const [i,[name,count]] of calcGroups.entries()){
 calcBlocks.push(b('类型'+(i+1)+'　'+name));
 for(let n=1;n<=count;n++)calcBlocks.push(b(n+'．解：'+n+' N'));
}
const calc=parse(calcBlocks);
assert.equal(calc.questions.length,26);
assert.equal(calc.answers.size,26);
assert.equal(calc.questions[10].originalNo,'5');
assert.equal(calc.questions[10].n,'力学-11');
assert.equal(calc.answers.get('力学-11').text,'解：11 N');
assert.equal(calc.questions[0].hint,'回顾公式。');
assert.equal(calc.questions[0].guided,true);
assert.equal(calc.questions[0].type,'计算题');
assert.match(calc.warnings.join(),/原题号 5 重复/);
const incompleteDrawing=parse([b('专题三 作图题'),b('类型光学作图'),b('1．如图1，请画图'),b('类型力学作图'),b('1．如图1，请画图'),b('答案'),b('类型1 光学作图'),b('1．如图1所示'),b('类型2 力学作图'),b('1．如图1所示'),b('', ['answer'])]);
assert.match(incompleteDrawing.warnings.join(),/缺少有效参考答案：光学作图-1/);

console.log('Topic import structural fixtures passed: 40 drawing + 26 calculation questions');
