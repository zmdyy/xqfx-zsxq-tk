'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),JSZip=require('../jszip.min.js');
globalThis.JSZip=JSZip;if(!globalThis.crypto)globalThis.crypto=crypto.webcrypto;
const codec=require('../question-bank/bank-package.js');
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==';
const svg='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><text>原图 F₁</text></svg>');
const file=(bytes,name='backup.zip')=>({name,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),text:async()=>bytes.toString('utf8')});
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const fixture={format:'physics-training-bank-v1',exportedAt:'2026-10-14T00:00:00Z',questions:[{id:'Q1',stem:'具有原图、候选与历史的题目。',answer:'答案',source:'深圳市某学校.docx',sourceRefs:[{file:'深圳市某学校.docx',no:'1'}],revision:2,review:'approved',images:[{data:png,redrawPng:png,useRedraw:false,repair:{status:'approved',originalData:png,candidateData:svg}}],answerImages:[{data:png}],teacherHistoryV1:[{before:{images:[{data:png}],answerImages:[{data:svg}]}}],qualityEditHistory:[{before:{images:[{data:png}]},changes:{images:[{data:png}]}}]}],events:[{id:'E1',className:'801',items:[{id:'Q1',revision:2}]}],settings:[{id:'teacher-draft:Q1',value:{content:{images:[{data:png}],answer:'未保存的草稿'}}},{id:'bankImportHistoryV1',value:[{fileName:'原试卷.docx',addedIds:['Q1']}]},{id:'bankUpdateConflictsV2',value:[{previous:{images:[{data:png}]},incoming:{images:[{data:svg}]}}]}],meta:{试卷:{1:{tags:['密度']}}}};
(async()=>{
 for(const text of ['', 'abc','中文 F₁ R₀′', 'a'.repeat(100000)])assert.equal(codec.digestText(text),hash(Buffer.from(text)),'sync fingerprint matches independent SHA-256');
 const oldDraft=codec.clone(fixture);oldDraft.settings[0].value.baseFingerprint=JSON.stringify(oldDraft.questions[0]);const compact=(await codec.read(file((await codec.create(oldDraft,{type:'nodebuffer'})).blob))).bank.settings[0].value.baseFingerprint;assert.equal(compact,codec.fingerprint(oldDraft.questions[0]));assert.ok(compact.length<90);
 const before=JSON.stringify(fixture),packed=await codec.create(fixture,{type:'nodebuffer'});assert.equal(packed.resourceCount,2,'one binary resource per distinct content across live/history/draft/conflict data');assert.equal(JSON.stringify(fixture),before,'packing must not mutate source records');
 const zip=await JSZip.loadAsync(packed.blob),raw=JSON.parse(await zip.file('bank.json').async('text'));assert.equal(raw.format,codec.FORMAT);assert.equal(zip.file('teacher-bank-backup.json'),null);assert.ok(!JSON.stringify(raw).includes(png));assert.equal(raw.questions[0].images[0].data.$physicsAsset,raw.settings[0].value.content.images[0].data.$physicsAsset);
 const loaded=await codec.read(file(packed.blob));assert.deepEqual(loaded.bank,fixture,'restore every field, byte content, original/candidate/history/draft and user record');assert.equal(loaded.kind,'backup');
 const update=await codec.create({...fixture,bankVersion:'20261014-v2'},{kind:'update',type:'nodebuffer'});assert.equal((await codec.read(file(update.blob))).kind,'update','same schema supports update and backup');
 const unusual=codec.clone(fixture);unusual.questions[0].images[0].data=png.replace('iVBOR','iV\nBOR');unusual.questions[0].answerImages[0].data='data:image/svg+xml,<svg>F₁</svg>';const unusualBytes=(await codec.create(unusual,{type:'nodebuffer'})).blob;assert.deepEqual((await codec.read(file(unusualBytes))).bank,unusual,'retain source URL spelling and draft fingerprints');
 const otherPrefix=codec.clone(fixture);otherPrefix.questions[0].answerImages=[{data:png.replace('image/png','application/octet-stream')}];assert.equal((await codec.create(otherPrefix,{type:'nodebuffer'})).resourceCount,2,'dedup is by bytes, not URL prefix');
 async function corrupt(mutate,pattern){const z=await JSZip.loadAsync(packed.blob);await mutate(z);await assert.rejects(codec.read(file(await z.generateAsync({type:'nodebuffer'}))),pattern)}
 const asset=Object.keys(packed.manifest.resources)[0];
 await corrupt(async z=>z.remove(asset),/缺失/);
 await corrupt(async z=>z.file(asset,Buffer.from('broken image bytes')),/校验失败/);
 await corrupt(async z=>z.file('bank.json','{}'),/正文校验失败/);
 await corrupt(async z=>{const m=JSON.parse(await z.file('manifest.json').async('text'));m.schemaVersion=99;z.file('manifest.json',JSON.stringify(m))},/不支持/);
 async function changeBank(z,change){const b=JSON.parse(await z.file('bank.json').async('text'));change(b);const bytes=Buffer.from(JSON.stringify(b)),m=JSON.parse(await z.file('manifest.json').async('text'));m.bank={path:'bank.json',size:bytes.length,sha256:hash(bytes)};z.file('bank.json',bytes);z.file('manifest.json',JSON.stringify(m))}
 await corrupt(z=>changeBank(z,b=>b.questions.push(codec.clone(b.questions[0]))),/重复ID/);
 await corrupt(z=>changeBank(z,b=>b.questions[0].images[0].data.$physicsAsset='../secret'),/路径无效/);
 await corrupt(z=>changeBank(z,b=>b.questions[0].images[0].data.$physicsAsset='media/'+'0'.repeat(64)+'.bin'),/引用无效/);
 const old=new JSZip(),oldBank=codec.clone(fixture);oldBank.questions[0].images=[{ref:'media/original.png',repair:{candidateRef:'repair-candidates/preview.svg'}}];old.file('bank.json',JSON.stringify(oldBank));old.file('media/original.png',png.split(',')[1],{base64:true});old.file('repair-candidates/preview.svg','<svg/>');const oldRead=await codec.read(file(await old.generateAsync({type:'nodebuffer'})));assert.equal(oldRead.kind,'update');assert.equal(oldRead.bank.questions[0].images[0].data,png);assert.ok(oldRead.bank.questions[0].images[0].repair.candidateData.startsWith('data:image/svg+xml;base64,'));
 old.remove('media/original.png');await assert.rejects(codec.read(file(await old.generateAsync({type:'nodebuffer'}))),/缺少资源/);
 const oldBackup=new JSZip();oldBackup.file('teacher-bank-backup.json',JSON.stringify(fixture));assert.deepEqual((await codec.read(file(await oldBackup.generateAsync({type:'nodebuffer'})))).bank,fixture);assert.deepEqual((await codec.read(file(Buffer.from(JSON.stringify(fixture)),'backup.json'))).bank,fixture);
 const ambiguous=new JSZip();ambiguous.file('bank.json',JSON.stringify(fixture));ambiguous.file('teacher-bank-backup.json',JSON.stringify(fixture));await assert.rejects(codec.read(file(await ambiguous.generateAsync({type:'nodebuffer'}))),/多个题库入口/);
 const imageOnly=codec.clone(fixture);imageOnly.questions[0].stem='';assert.equal((await codec.read(file((await codec.create(imageOnly,{type:'nodebuffer'})).blob))).bank.questions[0].stem,'');
 const chunkZip=new JSZip(),write=(ref,bytes)=>chunkZip.file(ref,bytes),chunker=codec.chunkWriter(write,fixture.exportedAt),media=codec.resourcePacker(write);
 const questions=[fixture.questions[0],...Array.from({length:256},(_,i)=>({id:'split-'+i,stem:'分块试题 '+i,images:[{data:png}]}))];
 const settings=[...fixture.settings,{id:'meta',value:fixture.meta}];
 for(const [store,rows] of Object.entries({questions,events:fixture.events,settings}))for(const row of rows)await chunker.append(store,await media.pack(row));
 await chunker.finish({workspaceInfo:{name:'原题库'}},media.resources);
 const chunkBytes=await chunkZip.generateAsync({type:'nodebuffer'}),chunked=await codec.read(file(chunkBytes),{previewChunks:true});
 const manifest=chunked.manifest,paths=manifest.sections.questions.chunks.map(chunk=>chunk.path);
 assert.deepEqual(manifest.sections.questions.chunks.map(chunk=>chunk.count),[256,1]);
 assert.equal(chunked.resourceCount,2);
 assert.equal(chunked.bank.workspaceInfo.name,'原题库');
 assert.deepEqual(chunked.questionIds,questions.map(q=>q.id));
 const restored=(await codec.read(file(chunkBytes))).bank;
 assert.deepEqual(restored.questions,questions);assert.deepEqual(restored.events,fixture.events);assert.deepEqual(restored.settings,settings);
 assert.deepEqual(restored.meta,fixture.meta);
 async function corruptChunks(change,expected){
  const zip=await JSZip.loadAsync(chunkBytes),index=JSON.parse(await zip.file('manifest.json').async('text'));
  await change(zip,index);
  zip.file('manifest.json',JSON.stringify(index));
  await assert.rejects(codec.read(file(await zip.generateAsync({type:'nodebuffer'})),{previewChunks:true}),expected);
 }
 await corruptChunks(zip=>zip.remove(paths[1]),/缺少分块/);
 await corruptChunks(zip=>zip.file(paths[1],'[]'),/分块校验失败/);
 await corruptChunks((zip,index)=>{index.sections.questions.chunks.reverse()},/分块清单无效/);
 await corruptChunks((zip,index)=>{index.sections.questions.count++},/总记录数不符/);
 await corruptChunks(async(zip,index)=>{
  const rows=JSON.parse(await zip.file(paths[1]).async('text'));rows[0].id=questions[0].id;
  const bytes=Buffer.from(JSON.stringify(rows));zip.file(paths[1],bytes);
  Object.assign(index.sections.questions.chunks[1],{size:bytes.length,sha256:hash(bytes)});
 },/重复ID/);
 const literal=codec.clone(fixture);literal.questions[0].stem=png;assert.equal((await codec.read(file((await codec.create(literal,{type:'nodebuffer'})).blob))).bank.questions[0].stem,png);
 require('../question-bank/bank-version-update.js');const legacyEdited={id:'legacy-edit',stem:'教师在旧审核界面修改过的题干。',answer:'原答案',images:[],qualityEditHistory:[{label:'教师修改',before:{answer:'旧答案'},changes:{answer:'原答案'}}],revision:2};const comparison=globalThis.PhysicsBankVersionUpdate.compare([legacyEdited],[{...legacyEdited,stem:'包里的不同题干',revision:99}]);assert.equal(comparison.conflicts.length,1,'legacy teacher history is protected even without teacherEditedAt');
 const empty={format:'physics-training-bank-v1',questions:[],events:[],settings:[],meta:{}};assert.equal((await codec.read(file((await codec.create(empty,{type:'nodebuffer'})).blob))).bank.questions.length,0);await assert.rejects(codec.create(empty,{kind:'update'}),/没有题目/);
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),child=require('node:child_process'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'bank-convert-'));try{const source=path.join(dir,'legacy.json'),target=path.join(dir,'v2.zip');fs.writeFileSync(source,JSON.stringify(fixture));child.execFileSync(process.execPath,[path.resolve(__dirname,'../tools/convert-question-bank-package.cjs'),source,target],{stdio:'pipe'});assert.deepEqual((await codec.read(file(fs.readFileSync(target)))).bank,fixture);assert.equal(fs.readFileSync(source,'utf8'),JSON.stringify(fixture));assert.throws(()=>child.execFileSync(process.execPath,[path.resolve(__dirname,'../tools/convert-question-bank-package.cjs'),source,target],{stdio:'pipe'}));}finally{fs.rmSync(dir,{recursive:true,force:true})}
 console.log('PASS: V3 chunk order, counts, checksum, missing and duplicate records; V2 and legacy roundtrip, dedup and corrupt resources');
})().catch(e=>{console.error(e);process.exitCode=1});
