'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');

(async () => {
    const server = http.createServer((req, res) => {
        const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
        const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
            res.writeHead(404).end();
            return;
        }
        res.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript'
            : file.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8');
        res.end(fs.readFileSync(file));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const browser = await chromium.launch({
        headless:true,
        executablePath:process.env.CHROMIUM_EXECUTABLE,
        args:process.env.CHROMIUM_ARGS ? JSON.parse(process.env.CHROMIUM_ARGS) : ['--no-sandbox']
    });
    try {
        const page = await browser.newPage({viewport:{width:1500,height:950}});
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto('http://127.0.0.1:' + server.address().port);
        await page.evaluate(()=>dataStartupPromise);
        await page.evaluate(() => {
            const questionScores = {
                '1':{score:0,maxScore:2,studentAnswer:'B',correctAnswer:'A'},
                '2':{score:2,maxScore:4,answerColumnPresent:true},
                '3':{score:1,studentAnswer:'D、Ａ',correctAnswer:'AD'},
                '4':{score:2},
                '全卷':{score:5,maxScore:10,summaryOf:['1','2','3','4']},
                ...Object.fromEntries(Array.from({length:34},(_,i)=>[String(i+5),{score:1,maxScore:1}]))
            };
            const students = [
                {name:'同名样本',class:'01班',subjects:{
                    总分:{score:100,gradeRank:1},物理:{score:40,gradeRank:2,subScores:questionScores},
                    数学:{score:0,gradeRank:2,subScores:{1:{score:3,maxScore:3}}},英语:{score:50,gradeRank:1}
                }},
                {name:'同名样本',class:'02班',subjects:{
                    总分:{score:90,gradeRank:2},物理:{score:60,gradeRank:1,subScores:{
                        1:{score:2,maxScore:2,studentAnswer:'A',correctAnswer:'A'},2:{score:'--',maxScore:4},3:{score:4,maxScore:4}
                    }},数学:{score:30,gradeRank:1}
                }},
                {name:'无小题样本',class:'03班',subjects:{总分:{score:55,gradeRank:3},物理:{score:25,gradeRank:3,subScores:{1:{score:'',maxScore:2}}}}}
            ];
            const headers = ['总分','物理','数学','英语'].map(name=>({name}));
            const batch = {id:'item-detail',label:'小题模拟考试',combinedStudentData:students,allSubjectHeaders:headers};
            DataPool.batches.push(batch);
            DataPool.currentBatchId = batch.id;
            combinedStudentData = students;
            allSubjectHeaders = headers;
            document.getElementById('fullMark_数学').value = '120';
            applyDuplicateDisplayNames(students);
            window.copiedPersonalInk=[];
            const fillText=CanvasRenderingContext2D.prototype.fillText;
            CanvasRenderingContext2D.prototype.fillText=function(text,...args){
                if(this.canvas.width>=2000&&['A','B','D、Ａ'].includes(text))window.copiedPersonalInk.push([text,this.fillStyle]);
                return fillText.call(this,text,...args);
            };
            Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async ([item])=>{
                const blob = await item.getType('image/png');
                window.copiedPersonalPng = [...new Uint8Array(await blob.slice(0,24).arrayBuffer())];
            }}});
        });
        await page.click('[data-tab="tab-personal"]');
        const table=page.locator('#rankingTableOutput table');
        assert.equal(await table.getByText('无小题样本',{exact:true}).count(),2);
        assert.equal(await table.getByRole('button',{name:/无小题样本/}).count(),0);
        await table.locator('tbody tr').first().locator('[data-item-subject=""]').click();
        const details=page.getByRole('dialog',{name:/同名样本.*01班/});
        await details.getByText(/小题模拟考试/).waitFor();
        const subjects=details.getByRole('group',{name:'选择科目'});
        assert.deepEqual(await subjects.getByRole('button').allTextContents(),['物理','数学']);
        await subjects.getByRole('button',{name:'物理',exact:true}).click();
        assert.match(await details.locator('#personalItemTitle').textContent(), /物理 40 \/ 70$/);
        assert.match(await details.locator('[data-report-image-caption]').getAttribute('data-report-image-caption'), /物理 40 \/ 70$/);
        const detailRows=details.locator('tbody tr');
        assert.deepEqual((await detailRows.nth(0).locator('td').allTextContents()).map(v=>v.trim()),
            ['1','0 / 2','B','A','0%','50% · 2人','-50 个百分点']);
        assert.equal(await detailRows.nth(0).locator('.personal-item-wrong-option').textContent(),'B');
        assert.equal(await detailRows.nth(1).locator('.personal-item-wrong-option').count(),0);
        assert.equal(await detailRows.nth(2).locator('.personal-item-wrong-option').count(),0,'multi-select is compared independently of order and punctuation');
        assert.equal(await detailRows.nth(1).locator('td').nth(2).textContent(),'空白');
        assert.equal(await detailRows.nth(1).locator('td').nth(5).textContent(),'50% · 1人');
        assert.equal(await detailRows.nth(2).locator('td').nth(4).textContent(),'25%');
        assert.equal(await detailRows.nth(2).locator('td').nth(5).textContent(),'62.5% · 2人');
        assert.equal(await detailRows.nth(3).locator('td').nth(1).textContent(),'2 / —');
        assert.equal(await detailRows.nth(3).locator('td').nth(4).textContent(),'—');
        assert.equal(await detailRows.count(),38);
        await details.getByRole('button',{name:'复制图片'}).click();
        await page.waitForFunction(()=>window.copiedPersonalPng);
        const personalImage=Buffer.from(await page.evaluate(()=>window.copiedPersonalPng));
        assert.equal(personalImage.subarray(1,4).toString(),'PNG');
        assert.ok(personalImage.readUInt32BE(20)>2000,'copied PNG includes all rows beyond the scroll viewport');
        const inks=await page.evaluate(()=>window.copiedPersonalInk);
        assert.ok(inks.some(([text,color])=>text==='B'&&color==='#b91c1c'),'wrong choice stays red in the copied image');
        assert.ok(inks.some(([text,color])=>text==='A'&&color==='#15803d'),'correct choice stays green in the copied image');
        await subjects.getByRole('button',{name:'数学',exact:true}).click();
        assert.match(await details.locator('table').innerText(),/3 \/ 3/);
        assert.match(await details.locator('#personalItemTitle').textContent(), /数学 0 \/ 120$/);
        await details.getByRole('button',{name:'关闭小题对比'}).click();
        await table.locator('tbody tr').first().locator('[data-item-subject="物理"]').click();
        const otherDetails=page.getByRole('dialog',{name:/同名样本.*02班/});
        assert.match(await otherDetails.locator('#personalItemTitle').textContent(), /物理 60 \/ 70$/);
        assert.equal(await otherDetails.locator('tbody tr').first().locator('td').nth(4).textContent(),'100%');
        await otherDetails.press('Escape');
        console.log('PASS personal items: exact ranked student, valid subjects, answers, current-exam rates, zero/missing data and PNG clipboard');
        assert.deepEqual(errors, []);
    } finally {
        await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
