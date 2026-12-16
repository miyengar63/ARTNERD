// Synthetic browser test. Requires Playwright and a Chromium installation.
// Runs original frontend source with the Vite flag substituted, using a fake same-origin API.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let isLive=true, fail=false, requests=0, refreshes=0;
const states={overview:['closed','closed','active','future'],'Shift Planning':['closed','closed','active','future'],'FEPLAS KPI Dashboard':['closed','closed','active','future'],'Validation Portal':['closed','closed','active','future']};
const historical=Object.fromEntries(Object.keys(states).map(k=>[k,['closed','closed','closed','closed']]));
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');const send=(code,type,body)=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store'});res.end(body)};
  try {
    if(url.pathname==='/api/jira/live/config'){requests++;if(url.searchParams.get('refresh'))refreshes++;
      if(fail)return send(502,'application/json',JSON.stringify({message:'Synthetic access denied'}));
      return send(200,'application/json',JSON.stringify({mode:'jira',currentPi:'26.4',pis:[{id:'26.4',states},{id:'26.3',states:historical}]}))}
    if(url.pathname==='/api/jira/live/sprint'){requests++;const pi=url.searchParams.get('pi'),scope=url.searchParams.get('scope'),slot=Number(url.searchParams.get('slot'));
      const active=pi==='26.4'&&slot===3, count=scope==='overview'?3:1;
      const committed=100*count,added=5*count,removed=3*count, revisedTotal=102*count;
      return send(200,'application/json',JSON.stringify({source:'jira',state:active?'active':'closed',pi,slot,dataStatus:'ready',committed,added,removed,revisedTotal,
        originalCompleted:active?null:90*count,additionalCompleted:active?null:5*count,completed:active?null:95*count,readAt:'2026-12-16T06:00:00Z'}))}
    if(url.pathname==='/src/main.jsx'){let s=await readFile(path.join(root,'src/main.jsx'),'utf8');s=s.replace("import './styles.css';","");return send(200,'text/javascript',s)}
    if(url.pathname==='/src/jira-live.js'){let s=await readFile(path.join(root,'src/jira-live.js'),'utf8');s=s.replace("import.meta.env.VITE_JIRA_LIVE === 'true'",String(isLive));return send(200,'text/javascript',s)}
    if(url.pathname==='/src/styles.css')return send(200,'text/css',await readFile(path.join(root,'src/styles.css')));
    if(url.pathname==='/'){let html=await readFile(path.join(root,'index.html'),'utf8');html=html.replace('</head>','<link rel="stylesheet" href="/src/styles.css"></head>');return send(200,'text/html',html)}
    send(404,'text/plain','');
  }catch(e){send(500,'text/plain',e.message)}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
try {
 const page=await browser.newPage({viewport:{width:1366,height:768}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);
 await page.waitForFunction(()=>document.querySelector('.dim[data-id="team-performance"] .big')?.textContent==='90%');
 await page.locator('.dim[data-id="team-performance"]').click();
 await page.waitForSelector('#tp');
 await page.locator('[data-sprint-toggle]').click();
 await page.locator('[data-sprint-choice="Sprint 1"]').click();
 await page.waitForFunction(()=>document.querySelector('#tp .kpis article:last-child .kn')?.textContent.includes('90'));
 assert.ok((await page.locator('#tp table tbody tr').first().innerText()).includes('300'));
 await page.locator('[data-tpuc="Shift Planning"]').click();
 await page.waitForFunction(()=>document.querySelector('#tp tbody tr td:nth-child(6)')?.textContent==='100');
 await page.locator('[data-sprint-toggle]').click();
 await page.locator('[data-sprint-choice="Sprint 3"]').click();
 await page.waitForFunction(()=>document.querySelector('#tp tbody tr:nth-child(3) td:nth-child(6)')?.textContent==='100');
 assert.equal(await page.locator('#tp tbody tr:nth-child(3) td:nth-child(9)').innerText(),'');
 assert.ok((await page.locator('#tp .kpis article:last-child .kn').innerText()).includes('N/A'));
 await page.locator('[data-pi-toggle]').click();
 await page.locator('[data-pi-choice="26.3"]').click();
 await page.waitForFunction(()=>document.querySelector('#tp tbody tr:nth-child(4) td:nth-child(6)')?.textContent==='100');
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('#drawer')?.classList.contains('open'));
 fail=true;
 await page.locator('[data-refresh]').click();
 await page.waitForFunction(()=>document.querySelector('.dim[data-id="team-performance"] .big')?.textContent==='N/A');
 assert.equal(refreshes,1);
 await page.locator('.dim[data-id="team-performance"]').click();
 await page.waitForFunction(()=>document.querySelector('#tp .summary')?.textContent.includes('Synthetic access denied'));
 assert.ok(!(await page.locator('#tp tbody tr').first().innerText()).includes('100'));
 assert.deepEqual(errors,[]);
 isLive=false; const before=requests;
 await page.goto(url);
 await page.waitForSelector('.dim[data-id="team-performance"]');
 assert.equal(await page.locator('.tag-ill').innerText(),'Illustrative data');
 await page.locator('.dim[data-id="team-performance"]').click();
 await page.waitForSelector('#tp');
 assert.equal(requests,before);
 assert.deepEqual(errors,[]);
 console.log('PASS: live UI fixture, team/PI/sprint transitions, active completion blank, refresh failure unavailable, illustrative demo makes no Jira requests.');
}finally{await browser.close();server.close();}
