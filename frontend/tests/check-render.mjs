// Test the actual HTML render functions without a browser. Synthetic Jira rows only.
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8');
const start=source.indexOf("'use strict';");
const end=source.indexOf('var peekEl=');
const main=source.slice(start,end);
const getLine=name=>source.split('\n').find(line=>line.startsWith('function '+name+'('));
function load(LIVE){
 const ctx=vm.createContext({LIVE,document:{documentElement:{dataset:{}}}});
 vm.runInContext(main+'\n'+getLine('piPicker')+'\n'+getLine('sprintPicker'),ctx);
 return ctx;
}
const real=load(true);
vm.runInContext(`
 PI='26.4';HISTORY_PIS=['26.4','26.3'];tp.pi=PI;tp.sprint='Sprint 1';
 live={error:'',state:(p,u,n)=>['closed','closed','active','future'][n-1],
 get:(p,u,n)=>n===4?null:{dataStatus:'ready',committed:300,added:15,removed:9,revisedTotal:306,completed:n===3?null:285,originalCompleted:n===3?null:270,additionalCompleted:n===3?null:15}};
`,real);
const html=vm.runInContext('teamBody()',real);
assert.match(html,/90%/);assert.match(html,/300/);assert.match(html,/Jira · Story, Task, Bug/);
assert.ok(!/NaN|undefined/.test(html));
assert.equal(vm.runInContext('rowsFor(OV)[2].d',real),null);
assert.equal(vm.runInContext('rowsFor(OV)[3].c',real),null);
assert.equal(vm.runInContext("KPI[2].agg([rowsFor(OV)[2]])",real),null);
vm.runInContext("live.get=()=>({dataStatus:'error',message:'Denied'})",real);
const missing=vm.runInContext('teamBody()',real);
assert.match(missing,/Denied/);assert.ok(!missing.includes('>300<'));assert.ok(!/NaN|undefined/.test(missing));
const demo=load(false);
const illustrated=vm.runInContext('teamBody()',demo);
assert.ok(!/NaN|undefined/.test(illustrated));
assert.equal(vm.runInContext('rowsFor(OV)[0].c',demo),58);
console.log('PASS: real HTML chart/table rendering, active/future nulls, failure no mock replacement, unchanged illustrative data.');
