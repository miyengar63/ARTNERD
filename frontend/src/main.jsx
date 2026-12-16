import './styles.css';
import { LIVE, makeLive } from './jira-live.js';
(function(){
'use strict';
/* ---------------- data ---------------- */
var PI=LIVE?'': '26.4', ACTIVE_SPRINT='Sprint 3', live=null, liveInitialized=false;
document.documentElement.dataset.jiraLive=String(LIVE);
var TARGETS={cycle:6.0,ratio:20,pred:85};
// Existing dummy defect counts represent High, Critical and Blocker only; real severity filtering requires Jira data.
var MOCK={
 'Shift Planning':{'Sprint 1':{s:[5,7,6,4,8,6],c:24,d:20,i:18,u:4},'Sprint 2':{s:[6,5,9,7,6,5],c:22,a:5,r:5,d:22,i:8,u:13},'Sprint 3':{s:[4,6,5,7,8,6],c:20,d:20,i:14,u:4},'Sprint 4':{s:[5,4,6,7,5,8],c:25,a:5,r:5,d:19,i:6,u:10}},
 'FEPLAS KPI Dashboard':{'Sprint 1':{s:[4,5,7,6,5],c:18,d:16,i:12,u:2},'Sprint 2':{s:[5,6,4,8,5],c:30,a:5,r:0,d:30,i:5,u:9},'Sprint 3':{s:[3,5,6,5,7],c:21,d:19,i:13,u:2},'Sprint 4':{s:[4,5,5,6,4],c:22,a:4,r:2,d:24,i:4,u:8}},
 'Validation Portal':{'Sprint 1':{s:[7,8,6,9,7],c:16,d:13,i:15,u:5},'Sprint 2':{s:[6,7,8,5,6],c:18,a:5,r:4,d:18,i:6,u:11},'Sprint 3':{s:[5,6,7,8,6],c:19,d:19,i:12,u:3},'Sprint 4':{s:[6,5,7,6,8],c:20,r:3,d:17,i:5,u:9}}
};
var HISTORY_PIS=['26.4','26.3','26.2','26.1','25.4'];
var HISTORY={}; HISTORY['26.4']=MOCK;
HISTORY_PIS.slice(1).forEach(function(id,h){var data={};Object.keys(MOCK).forEach(function(n,u){data[n]={};Object.keys(MOCK[n]).forEach(function(sp,j){var b=MOCK[n][sp], c=Math.max(8,b.c+((h+u+j)%5)-2), a=(h+j+u)%3===0?4:0, r=(h+j+u)%4===0?3:0;data[n][sp]={s:b.s.map(function(v,k){return Math.max(1,v+((h+j+k)%3)-1+(h%2))}),c:c,a:a,r:r,d:Math.min(c+a-r,Math.max(0,c-((h+j+u)%7))),i:Math.max(0,b.i+h-j),u:Math.max(0,b.u+((h+j)%4)-1)};});});HISTORY[id]=data;});
// Illustrative completion split; replace with sprint-start issue baseline and Jira history.
Object.values(HISTORY).forEach(data=>Object.values(data).forEach(team=>Object.values(team).forEach(r=>{r.extraDone=Math.min(r.a||0,r.d);r.originalDone=r.d-r.extraDone;})));
if(LIVE)HISTORY_PIS=[];
var UCS=Object.keys(MOCK),SPR=['Sprint 1','Sprint 2','Sprint 3','Sprint 4'],OV='overview';
var sum=function(a,f){return a.reduce(function(x,y){return x+f(y)},0)};
var fmt=function(v,d){if(v==null||!Number.isFinite(v))return '—';d=d||0;return v.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d})};
var esc=function(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};

function rowsFor(uc,pi){
  pi=pi||PI;
  var names=uc===OV?UCS:[uc], demo=HISTORY[pi]||MOCK;
  return SPR.filter(function(sp){return LIVE||pi!==PI||SPR.indexOf(sp)<=SPR.indexOf(ACTIVE_SPRINT)}).map(function(sp,idx){
    var p=names.map(function(n){return demo[n][sp]}),stories=p.reduce(function(a,x){return a.concat(x.s)},[]);
    var r={active:pi===PI&&sp===ACTIVE_SPRINT,sprint:sp,cycle:stories.length?sum(stories,function(x){return x})/stories.length:0,n:stories.length,a:sum(p,function(x){return x.a||0}),r:sum(p,function(x){return x.r||0}),c:sum(p,function(x){return x.c}),d:sum(p,function(x){return x.d}),originalDone:sum(p,x=>x.originalDone),extraDone:sum(p,x=>x.extraDone),i:sum(p,function(x){return x.i}),u:sum(p,function(x){return x.u})};
    if(LIVE){
      var st=live?live.state(pi,uc,idx+1):'unmapped', row=live&&live.get(pi,uc,idx+1);
      r.state=st;r.active=st==='active';r.future=st==='future';r.closed=st==='closed';r.ready=!!row&&row.dataStatus==='ready';
      r.dataStatus=r.ready?'ready':st==='future'?'future':row?row.dataStatus:st==='unmapped'?'unmapped':'loading';
      r.message=row&&row.message; r.c=r.ready?row.committed:null;r.a=r.ready?row.added:null;r.r=r.ready?row.removed:null;
      r.d=r.ready&&r.closed?row.completed:null;r.originalDone=r.ready&&r.closed?row.originalCompleted:null;r.extraDone=r.ready&&r.closed?row.additionalCompleted:null;
    }else{r.closed=!r.active;r.ready=true;}
    return r;
  });
}
function leakage(r){var total=r.i+r.u;return total?r.u/total*100:0;}
function totalScope(r){return r.c==null?null:r.c+(r.a||0)-(r.r||0)}
function completion(r){var t=totalScope(r);return t&&r.d!=null?r.d/t*100:null}
function predictability(r){return r.c&&r.originalDone!=null?Math.min(100,r.originalDone/r.c*100):null}
function predTone(v){return v==null?'warn':v>=85&&v<=100?'good':v>=80&&v<85?'warn':v>100?'warn':'bad'}
function finalized(rs){return rs.filter(r=>r.closed!==undefined?r.closed:!r.active)}
function availableFinal(rs){var closed=finalized(rs);return closed.length&&(!LIVE||(!rs.some(r=>r.state==='unmapped')&&closed.every(r=>r.ready)))?closed:[]}
var KPI=[
 {k:'cycle',label:'Cycle time',better:'lower',target:TARGETS.cycle,unit:'days',dec:1,per:function(r){return r.cycle},agg:function(rs){var n=sum(rs,function(r){return r.n});return n?sum(rs,function(r){return r.cycle*r.n})/n:0}},
 {k:'ratio',label:'UAT Defect Leakage',better:'lower',target:TARGETS.ratio,unit:'%',dec:1,per:function(r){return r.active||r.future?null:leakage(r)},agg:function(rs){rs=rs.filter(r=>!r.active&&!r.future);if(!rs.length)return null;return leakage({i:sum(rs,function(r){return r.i}),u:sum(rs,function(r){return r.u})})}},
 {k:'pred',label:'Sprint Predictability',better:'higher',target:TARGETS.pred,unit:'%',dec:0,per:r=>r.closed&&r.ready?predictability(r):null,agg:function(rs){rs=availableFinal(rs);if(!rs.length)return null;return predictability({c:sum(rs,r=>r.c),originalDone:sum(rs,r=>r.originalDone)})}}
];
var meets=function(k,v){if(v===null)return false;if(k.k==='pred')return v!==null&&predTone(v)==='good';var s=v;return k.better==='lower'?s<=k.target:s>=k.target};

/* Six dimensions. Values on the cards are taken from the working proposal; the rest is illustrative. */
var PIS=['25.3','25.4','26.1','26.2','26.3','26.4'];
var DIMS=[
 {id:'value-strategy',name:'Value & Strategy',big:'70%',label:'KR coverage',foot:'Target 90%',tone:'warn',chip:'Watch',
  spark:[52,58,62,66,69,70],
  peek:[['Objectives under 65% coverage','2 of 4','bad'],['Gap to target','20 pts','warn'],['Best covered','Modernize planning core']],
  trend:{labels:PIS,values:[52,58,62,66,69,70],target:90,unit:'%',title:'KR coverage by PI',sub:'Share of key results with committed work'},
  list:{title:'Coverage by objective',sub:'Target 90% each',rows:[
    {n:'Modernize planning core',v:85,t:90},{n:'Shift automation',v:72,t:90},{n:'Customer onboarding',v:64,t:90},{n:'Data platform',v:58,t:90}],unit:'%'},
  insights:['Two objectives are below 65% key-result coverage.','Both depend on candidates that are not yet ready for next-PI planning (see Pipeline & Outlook).']},
 {id:'delivery',name:'Delivery',big:'24 / 28',label:'PI-end forecast',foot:'4 baseline items at risk',tone:'warn',chip:'At risk',
  spark:[27,26,25,24],
  peek:[['Baseline items','28'],['Forecast at PI end','24','warn'],['At risk','4 items','bad']],
  trend:{labels:['S1','S2','S3','S4'],values:[27,26,25,24],target:28,unit:'',title:'Forecast at PI end, by sprint',sub:'Baseline items expected to be done (baseline: 28)'},
  list:{title:'Baseline items at risk',sub:'Four items drive the gap',rows:[
    {n:'Roster optimizer v2',note:'Depends on the data platform release',chip:'At risk',tone:'bad'},
    {n:'Shift swap workflow',note:'Scope not final',chip:'At risk',tone:'bad'},
    {n:'FEPLAS export',note:'Capacity gap in sprint 4',chip:'Watch',tone:'warn'},
    {n:'Validation rules engine',note:'Vendor delivery slipped',chip:'At risk',tone:'bad'}]},
  insights:['The forecast fell by one item in every sprint.','Three of the four items are blocked by an upstream dependency, not by team capacity.'],
  decision:{n:'01',t:'Decide scope of four at-risk baseline items'}},
 {id:'team-performance',name:'Team Performance',big:'STABLE',label:'Throughput trend',foot:'Team-local trend',tone:'good',chip:'Stable',team:true,
  spark:null,peek:null},
 {id:'investment',name:'Investment',big:'20%',label:'Modernization share',foot:'Review capacity mix',tone:'warn',chip:'Watch',
  spark:[12,14,15,18,19,20],
  peek:[['Modernization share','20%','warn'],['Illustrative target','30%'],['Largest share','Features · 52%']],
  trend:{labels:PIS,values:[12,14,15,18,19,20],target:30,unit:'%',title:'Modernization share by PI',sub:'Share of ART capacity (illustrative target 30%)'},
  list:{title:'Capacity mix, PI 26.4',sub:'Share of planned capacity',rows:[
    {n:'Features',v:52},{n:'Modernization',v:20,t:30},{n:'Technical debt',v:13},{n:'Run & maintenance',v:15}],unit:'%'},
  insights:['Modernization has grown every PI but is still 10 points under the illustrative target.','Feature work takes more than half of capacity.'],
  decision:{n:'02',t:'Review modernization capacity'}},
 {id:'pipeline-outlook',name:'Pipeline & Outlook',big:'66%',label:'Next PI readiness',foot:'21 / 32 candidates',tone:'warn',chip:'Watch',
  spark:[38,44,50,56,61,66],
  peek:[['Ready for planning','21 of 32','good'],['Need refinement','7','warn'],['Need discovery','4','bad']],
  trend:{labels:['W-5','W-4','W-3','W-2','W-1','Now'],values:[38,44,50,56,61,66],target:80,unit:'%',title:'Next-PI readiness, last six weeks',sub:'Candidates refined and estimated (illustrative target 80%)'},
  list:{title:'Candidates by readiness',sub:'32 candidates for the next PI',rows:[
    {n:'Ready for planning',v:21,t:null,max:32,tone:'good'},{n:'Needs refinement',v:7,max:32,tone:'warn'},{n:'Needs discovery',v:4,max:32,tone:'bad'}],unit:''},
  insights:['Readiness is rising by about five points a week.','At this pace the illustrative 80% mark is reached about three weeks from now.']},
 {id:'product-success',name:'Product Success',big:'68%',label:'User adoption',foot:'Target 85%',tone:'bad',chip:'Off track',
  spark:[52,56,60,63,66,68],
  peek:[['Adoption','68%','bad'],['Gap to target','17 pts','bad'],['Lowest','Validation Portal · 59%']],
  trend:{labels:PIS,values:[52,56,60,63,66,68],target:85,unit:'%',title:'User adoption by PI',sub:'Active users of released features'},
  list:{title:'Adoption by use case',sub:'Target 85% each',rows:[
    {n:'Shift Planning',v:74,t:85},{n:'FEPLAS KPI Dashboard',v:71,t:85},{n:'Validation Portal',v:59,t:85}],unit:'%'},
  insights:['Adoption improves every PI, but at the current pace the target is not reached this year.','Validation Portal is 26 points under target.'],
  decision:{n:'03',t:'Address adoption gap'}}
];
var byId=function(id){return DIMS.filter(function(d){return d.id===id})[0]};

/* team performance numbers used on the cockpit */
function teamKpis(){var rs=rowsFor(OV);return KPI.map(function(k){var v=k.agg(rs);return{k:k,v:v,ok:meets(k,v)}})}
function teamThroughput(){return rowsFor(OV).filter(r=>!LIVE||(r.ready&&r.closed)).map(function(r){return r.d})}

/* ---------------- small svg helpers ---------------- */
function spark(vals,tone,w,h){
  if(!vals.length)return '';if(vals.length===1)vals=[vals[0],vals[0]];w=w||84;h=h||26;var min=Math.min.apply(null,vals),max=Math.max.apply(null,vals),r=(max-min)||1;
  var pts=vals.map(function(v,i){return[3+i*(w-6)/(vals.length-1),h-4-(v-min)/r*(h-8)]});
  var last=pts[pts.length-1];
  return '<svg class="spark" viewBox="0 0 '+w+' '+h+'" aria-hidden="true"><polyline points="'+pts.map(function(p){return p.join(',')}).join(' ')+'" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/><circle cx="'+last[0]+'" cy="'+last[1]+'" r="3.2" fill="var(--'+tone+')"/></svg>';
}
function kspark(vals,hi){
  if(vals.some(v=>v==null)||vals.length<2)return '';
  var w=96,h=34,min=Math.min.apply(null,vals),max=Math.max.apply(null,vals),r=(max-min)||1;
  var pts=vals.map(function(v,i){return[4+i*(w-8)/(vals.length-1),h-5-(v-min)/r*(h-10)]});
  return '<svg class="kspark" viewBox="0 0 '+w+' '+h+'" aria-hidden="true"><polyline points="'+pts.map(function(p){return p.join(',')}).join(' ')+'" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/>'+pts.map(function(p,i){return '<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+(i===hi?3.6:2)+'" fill="'+(i===hi?'var(--accent)':'var(--card)')+'" stroke="var(--accent)" stroke-width="1.5"/>'}).join('')+'</svg>';
}
/* one chart builder: line with target, or grouped bars with per-bar colours and value labels */
function chart(o){
  var W=360,H=210,L=34,R=8,T=18,B=28,pw=W-L-R,ph=H-T-B,labels=o.labels,n=labels.length;
  var all=[].concat.apply([],o.series.map(function(s){return s.v})).concat(o.target!=null?[o.target]:[]);
  var max=Math.max.apply(null,all),min=0,ticks=4,sel=o.sel==null?-1:o.sel;
  if(o.type==='line'){var step=o.step||.5;min=Math.floor((Math.min.apply(null,all)-step*.6)/step)*step;max=Math.ceil((Math.max.apply(null,all)+step*.6)/step)*step;ticks=Math.round((max-min)/step);if(ticks>6){var s2=Math.ceil((max-min)/5/5)*5||1;min=Math.floor(min/s2)*s2;max=Math.ceil(max/s2)*s2;ticks=Math.round((max-min)/s2)}}
  else if(o.percent){max=100;min=0;ticks=5}
  else{var st=max>40?20:max>20?10:5;max=Math.max(st,Math.ceil(max/st)*st);ticks=max/st}
  var y=function(v){return T+ph-(v-min)/(max-min)*ph},band=pw/n,f=o.fmt||function(v){return Math.round(v)};
  var out='<svg class="ch" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(o.aria||'chart')+'">';
  for(var i=0;i<=ticks;i++){var v=min+(max-min)*i/ticks;out+='<line class="grid" x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text x="'+(L-6)+'" y="'+(y(v)+4)+'" text-anchor="end">'+f(v)+'</text>'}
  labels.forEach(function(l,i){out+='<text class="'+(sel===i?'sel':'')+'" x="'+(L+band*i+band/2)+'" y="'+(H-8)+'" text-anchor="middle">'+esc(String(l).replace('Sprint ','S'))+'</text>'});
  if(o.type==='line'){
    var pts=o.series[0].v.map(function(v,i){return[L+band*i+band/2,y(v)]});
    out+='<defs><linearGradient id="g'+(o.gid||'a')+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs><path d="M'+pts[0][0]+','+y(min)+' L'+pts.map(function(p){return p.join(',')}).join(' L')+' L'+pts[n-1][0]+','+y(min)+' Z" fill="url(#g'+(o.gid||'a')+')"/>';
    if(o.target!=null)out+='<line class="tgt" x1="'+L+'" x2="'+(W-R)+'" y1="'+y(o.target)+'" y2="'+y(o.target)+'"/>';
    out+='<polyline points="'+pts.map(function(p){return p.join(',')}).join(' ')+'" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>';
    pts.forEach(function(p,i){var on=o.emph==='last'?i===n-1:(sel===i);out+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+(on?6:3.5)+'" fill="'+(on?'var(--accent)':'var(--card)')+'" stroke="var(--accent)" stroke-width="2"/>';
      if(on||sel<0)out+='<text class="sel" x="'+p[0]+'" y="'+(p[1]-12)+'" text-anchor="middle" stroke="var(--card)" stroke-width="4" paint-order="stroke">'+f(o.series[0].v[i])+'</text>'});
  }else{
    var m=o.series.length,bw=Math.min(m===1?38:24,(band-14)/m);
    o.series.forEach(function(s,si){s.v.forEach(function(v,i){
      if(v==null){if(o.missing)out+='<text x="'+(L+band*i+band/2)+'" y="'+(T+ph/2)+'" text-anchor="middle">N/A</text><text x="'+(L+band*i+band/2)+'" y="'+(T+ph/2+14)+'" text-anchor="middle" style="font-size:9px">'+esc(o.missing)+'</text>';return;} var visible=o.series.filter(function(q){return q.v[i]!=null}), count=visible.length, pos=visible.indexOf(s); var x=L+band*i+band/2-(count*bw+(count-1)*3)/2+pos*(bw+3),on=sel<0||sel===i,col=s.colors?s.colors[i]:s.color;
      out+='<rect x="'+x+'" y="'+y(v)+'" width="'+bw+'" height="'+Math.max(0,y(0)-y(v))+'" rx="4" fill="'+col+'" opacity="'+(on?1:.3)+'"/><text class="sel" x="'+(x+bw/2)+'" y="'+(y(v)-5)+'" text-anchor="middle" opacity="'+(on?1:.3)+'">'+(s.tip?esc(s.tip[i]):v)+'</text>'})});
    if(o.target!=null)out+='<line class="tgt" x1="'+L+'" x2="'+(W-R)+'" y1="'+y(o.target)+'" y2="'+y(o.target)+'"/>';
  }
  return out+'</svg>';
}
function statusOf(v,t){var r=v/t;return r>=1?'good':r>=.8?'warn':'bad'}

/* ---------------- cockpit ---------------- */
var ICONS={
 'value-strategy':'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
 'delivery':'<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
 'team-performance':'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.4c2 .7 3.5 2.4 3.5 5.6"/>',
 'investment':'<path d="M12 3v9h9"/><path d="M20.5 15A9 9 0 1 1 9 3.5"/>',
 'pipeline-outlook':'<path d="M3 4h18l-7 8.5V19l-4 2v-8.5z"/>',
 'product-success':'<circle cx="12" cy="12" r="9"/><path d="M8 14c1 1.5 2.4 2.2 4 2.2s3-.7 4-2.2M9 9.5h.01M15 9.5h.01"/>'};
var icon=function(id,cls){return '<span class="ic '+(cls||'')+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+ICONS[id]+'</svg></span>'};

function peekIn(d){
  var rows;
  if(d.team){rows=teamKpis().map(function(x){return['<span>'+x.k.label+(LIVE&&x.k.k!=='pred'?' · Sample':'')+'</span>','<b>'+(x.v===null?'N/A':fmt(x.v,x.k.dec)+(x.k.unit==='%'?'%':' d'))+' <span class="st" style="margin-left:6px;--tc:var(--'+(x.k.k==='pred'?predTone(x.v):x.ok?'good':'warn')+')">'+(x.v===null?'Pending':x.ok?'On target':'Off target')+'</span></b>']})}
  else rows=d.peek.map(function(p){return['<span>'+esc(p[0])+'</span>','<b'+(p[2]?' style="color:var(--'+(p[2]==='bad'?'bad-ink':p[2]==='warn'?'warn-ink':'good-ink')+')"':'')+'>'+esc(p[1])+'</b>']});
  return '<div class="peek-in"><div class="ph">Quick look</div>'+rows.map(function(r){return '<div class="pk">'+r[0]+r[1]+'</div>'}).join('')+'<div class="pk-foot"><span>→</span>'+'View Detailed Insights'+'</div></div>';
}
function actionFor(d){
  if(d.tone==='good')return '';
  var actions={'value-strategy':'Prioritize work for uncovered key results','pipeline-outlook':'Accelerate refinement and discovery for next PI','team-performance':'Review off-target team indicators'};
  var message=d.decision?d.decision.t:(actions[d.id]||'Review corrective action');
  return '<div class="action-strip"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3L2 21h20L12 3zM12 9v5m0 3v1"/></svg><span><strong>'+(d.tone==='bad'?'Priority action':'Management action')+'</strong>'+esc(message)+'</span></div>';
}
function cockpit(){
  var cnt={good:0,warn:0,bad:0};DIMS.forEach(function(d){cnt[d.tone]++});
  var cards=DIMS.map(function(d){
    var sp=d.team?spark(teamThroughput(),d.tone):spark(d.spark,d.tone);
    return '<a class="dim t-'+d.tone+'" href="#'+d.id+'" data-id="'+d.id+'" aria-label="'+esc(d.name+': '+d.big+', '+d.label+'. '+d.foot+'. Status '+d.chip+'. Open details')+'">'+
      '<div class="face"><div class="dim-head">'+icon(d.id)+'<h2>'+esc(d.name)+'</h2><span class="st">'+d.chip+'</span></div>'+
      '<div class="dim-mid"><div class="big">'+esc(d.big)+'</div><div class="lab">'+esc(d.label)+'</div></div>'+
      '<div class="dim-foot"><span>'+esc(d.foot)+'</span>'+sp+'</div>'+actionFor(d)+'</div>'+peekIn(d)+'</a>';
  }).join('');

  return '<header class="hero"><div class="crumbs">NERD ART • STRATEGY TO EXECUTION</div><h1>Executive Steering Cockpit</h1>'+
   '<p class="lede">'+(LIVE?'ART Sync: Jira Story Points and illustrative steering indicators.':'Illustrative ART Sync start screen: six dimensions, visible trends and explicit management attention.')+'<span class="tag-ill">'+(LIVE?'Jira SP · other data illustrative':'Illustrative data')+'</span></p>'+
   '<div class="health" aria-label="Overall status"><button type="button" class="hp g" data-tone="good" aria-pressed="false"><i></i>'+cnt.good+' on track</button><button type="button" class="hp w" data-tone="warn" aria-pressed="false"><i></i>'+cnt.warn+' to watch</button><button type="button" class="hp b" data-tone="bad" aria-pressed="false"><i></i>'+cnt.bad+' off track</button></div></header>'+
   '<section class="grid" aria-label="Six steering dimensions">'+cards+'</section>';
}

/* ---------------- slide-over shell ---------------- */
function shell(d,body){
  var chips=DIMS.map(function(x){return '<a class="chip'+(x.id===d.id?' on':'')+'" href="#'+x.id+'"'+(x.id===d.id?' aria-current="page"':'')+'><span class="sq '+x.tone+'"></span>'+esc(x.name)+'</a>'}).join('');
  return '<a class="scrim" href="#cockpit" aria-label="Close details" tabindex="-1"></a><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="vh">'+
   '<div class="sheet-top"><nav class="switch" aria-label="Jump to another dimension">'+chips+'</nav><a class="x" href="#cockpit"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>Close</a></div>'+
   '<div class="sbody" style="--tc:var(--'+d.tone+')"><div class="dhead">'+icon(d.id)+'<h1 tabindex="-1" id="vh">'+esc(d.name)+'</h1><span class="st">'+d.chip+'</span></div>'+body+
   '<p class="foot">'+(LIVE?'Sprint Predictability uses Jira; remaining metrics are illustrative.':'Illustrative data for the working proposal. Team Performance shows the current ART KPI dashboard.')+'</p></div></div>';
}

/* ---------------- generic drill-down ---------------- */
function generic(d){
  var t=d.trend,vals=t.values,last=vals[vals.length-1],prev=vals[vals.length-2],diff=last-prev,u=t.unit;
  var better=t.target!=null&&last<=t.target?true:true;
  var stats='<div class="stats"><div class="card stat"><small>'+esc(d.label)+'</small><strong class="'+d.tone+'">'+esc(d.big)+'</strong><em>'+esc(d.foot)+'</em></div>'+
    '<div class="card stat"><small>Target</small><strong>'+fmt(t.target)+u+'</strong><em>Gap '+fmt(Math.abs(t.target-last))+(u==='%'?' pts':' items')+'</em></div>'+
    '<div class="card stat"><small>Change vs previous period</small><strong>'+(diff>=0?'▲ ':'▼ ')+fmt(Math.abs(diff))+(u==='%'?' pts':'')+'</strong><em>'+esc(t.labels[t.labels.length-2])+' → '+esc(t.labels[t.labels.length-1])+'</em></div></div>';
  var trend='<article class="card panel"><h3>'+esc(t.title)+'</h3><p class="sub">'+esc(t.sub)+'</p><div class="lg"><span><i style="background:var(--accent)"></i>'+esc(d.label)+'</span><span><span class="tl"></span>Target '+fmt(t.target)+u+'</span></div>'+
    chart({type:'line',labels:t.labels,series:[{v:vals}],target:t.target,emph:'last',gid:d.id,step:u==='%'?10:1,fmt:function(v){return fmt(v)+(u==='%'?'%':'')},aria:t.title})+'</article>';
  var L=d.list,rows=L.rows.map(function(r){
    var tone=r.tone||(r.v!=null&&r.t?statusOf(r.v,r.t):r.v!=null?'none':'none'),max=r.max||100,pct=r.v!=null?Math.min(100,r.v/max*100):0;
    var right=r.chip?'<span class="st '+r.tone+'" style="--tc:var(--'+r.tone+')">'+r.chip+'</span>':'<span class="val">'+fmt(r.v)+(L.unit||'')+(r.max?' / '+r.max:'')+'</span>';
    var mark=r.t?'<u style="left:'+Math.min(100,r.t/max*100)+'%" title="Target"></u>':'';
    return '<div class="row"><span class="nm">'+esc(r.n)+'</span>'+right+(r.note?'<span class="nt">'+esc(r.note)+'</span>':'')+(r.v!=null?'<div class="meter" aria-hidden="true"><i class="'+tone+'" style="width:'+pct+'%"></i>'+mark+'</div>':'')+'</div>';
  }).join('');
  var list='<article class="card panel"><h3>'+esc(L.title)+'</h3><p class="sub">'+esc(L.sub)+'</p><div class="rows">'+rows+'</div></article>';
  var ins='<article class="card panel" style="margin-top:16px"><h3>What stands out</h3><ul class="ins">'+d.insights.map(function(x){return '<li>'+esc(x)+'</li>'}).join('')+'</ul></article>';
  var dec=d.decision?'<div class="decision"><div><small>Decision required · '+d.decision.n+'</small><strong>'+esc(d.decision.t)+'</strong></div><span>Raise at the next ART Sync</span></div>':'';
  return stats+'<div class="two">'+trend+list+'</div>'+ins+dec;
}

/* ---------------- team performance = the current dashboard ---------------- */
function defaultSprint(p){if(LIVE){if(p!==PI)return 'all';return SPR.find((s,i)=>live&&live.state(p,tp?tp.uc:OV,i+1)==='active')||'all'}return p===PI?ACTIVE_SPRINT:'all'}
function sprintStatus(p,sp){if(sp==='all')return 'PI aggregate';if(LIVE){var st=live&&live.state(p,tp.uc,SPR.indexOf(sp)+1);return ({closed:'Completed',active:'In progress',future:'Not started',unmapped:'Not mapped'})[st]||'Not mapped'}return p!==PI||SPR.indexOf(sp)<SPR.indexOf(ACTIVE_SPRINT)?'Completed':sp===ACTIVE_SPRINT?'In progress':'Not started'}
var tp={uc:OV,sprint:defaultSprint(PI),pi:PI};
function scopeChart(rows,idx){var max=Math.max(10,Math.ceil(Math.max.apply(null,rows.map(r=>Math.max(r.c,totalScope(r),r.d,r.a,r.r)))/10)*10), y=v=>182-v/max*164, out='<svg class="ch" viewBox="0 0 360 222" role="img" aria-label="Story Points by sprint">';for(var j=0;j<=5;j++){var v=max*j/5;out+='<line class="grid" x1="34" x2="352" y1="'+y(v)+'" y2="'+y(v)+'"/><text x="28" y="'+(y(v)+4)+'" text-anchor="end">'+v+'</text>'}rows.forEach(function(r,i){if(LIVE&&!r.ready){var cx=34+(i+.5)*318/rows.length;out+='<text x="'+cx+'" y="100" text-anchor="middle">'+(r.future?'Not started':r.dataStatus==='loading'?'Loading…':'N/A')+'</text><text x="'+cx+'" y="202" text-anchor="middle">S'+(i+1)+'</text>';return;}var bars=[[r.c,'#4385d8','Original']];if(r.a||r.r)bars.push([Math.max(r.a||0,r.r||0),'#a36bd5','Scope change: +'+(r.a||0)+' / -'+(r.r||0)],[totalScope(r),'#64748b','Total']);if(r.closed&&r.d!=null)bars.push([r.d,'var(--'+predTone(predictability(r))+')','Completed']);var center=34+(i+.5)*318/rows.length,w=Math.min(17,318/rows.length/5);bars.forEach(function(b,j){var x=center-(bars.length*(w+3)-3)/2+j*(w+3);if(b[2]==='Completed'){var opacity=idx<0||idx===i?1:.35;[[r.originalDone,0,b[1],'Original completed'],[r.extraDone,r.originalDone,'#a36bd5','Additional completed']].forEach(function(seg){if(!seg[0])return;out+='<rect x="'+x+'" y="'+y(seg[0]+seg[1])+'" width="'+w+'" height="'+(y(seg[1])-y(seg[0]+seg[1]))+'" fill="'+seg[2]+'" opacity="'+opacity+'"><title>'+seg[3]+': '+seg[0]+' SP</title></rect><text x="'+(x+w/2)+'" y="'+((y(seg[1])+y(seg[0]+seg[1]))/2)+'" text-anchor="middle" dominant-baseline="central" style="fill:#fff;font-size:'+Math.min(10,Math.max(6,(y(seg[1])-y(seg[0]+seg[1]))-1))+'px;font-weight:700;paint-order:stroke;stroke:#263044;stroke-width:0.8px;stroke-linejoin:round">'+fmt(seg[0],Number.isInteger(seg[0])?0:1)+'</text>'});out+='<text x="'+(x+w/2)+'" y="'+(y(r.d)-4)+'" text-anchor="middle" style="font-size:10px;font-weight:600">'+r.d+'</text>';return;}out+='<rect x="'+x+'" y="'+y(b[0])+'" width="'+w+'" height="'+(182-y(b[0]))+'" rx="3" fill="'+b[1]+'" opacity="'+(idx<0||idx===i?1:.35)+'"><title>'+b[2]+': '+b[0]+' SP</title></rect><text x="'+(x+w/2)+'" y="'+(y(b[0])-4)+'" text-anchor="middle" style="font-size:10px;font-weight:600">'+(b[2].indexOf('Scope change')===0?((r.a>0?'<tspan x="'+(x+w/2)+'" dy="'+(r.r>0?-11:0)+'">+'+r.a+'</tspan>':'')+(r.r>0?'<tspan x="'+(x+w/2)+'" dy="'+(r.a>0?11:0)+'">−'+r.r+'</tspan>':'')):b[0])+'</text>'});out+='<text x="'+center+'" y="202" text-anchor="middle">S'+(i+1)+'</text>';if(r.closed&&predictability(r)!=null)out+='<text x="'+center+'" y="217" text-anchor="middle" style="fill:var(--'+predTone(predictability(r))+')">'+fmt(predictability(r),0)+'%</text>'});return out+'</svg>'}
function teamBody(){
  var rows=rowsFor(tp.uc,tp.pi),idx=tp.sprint==='all'?-1:SPR.indexOf(tp.sprint),scope=idx<0?rows:[rows[idx]];
  function tab(u){return '<button class="'+(tp.uc===u?'on':'')+'" data-tpuc="'+esc(u)+'">'+esc(u===OV?'ART Overview':u)+'</button>'}
  var tabs='<div class="scope-nav"><div class="overview-group"><button class="overview-btn '+(tp.uc===OV?'active':'')+'" data-tpuc="'+esc(OV)+'">▦ ART Overview</button></div><div class="use-group"><small>USE CASES (3)</small><div class="tabs">'+UCS.map(tab).join('')+'</div></div></div>';
  var seg='<div class="tp-bar">'+piPicker()+sprintPicker()+'</div>';
  var data=KPI.map(function(k){var v=k.agg(scope);return{k:k,v:v,ok:meets(k,v)}});
  var on=data.filter(function(x){return x.ok}),off=data.filter(function(x){return x.v!==null&&!x.ok}),pending=data.filter(function(x){return x.v===null});
  var text=pending.length?pending.map(x=>x.k.label+': '+(x.k.k==='ratio'?'awaiting UAT deployment':'awaiting sprint closure')).join('. ')+'. '+(off.length?'Requires attention: '+off.map(x=>x.k.label).join(', ')+'.':''):off.length===0?'All KPIs are meeting their targets.':[on.length?'On target: '+on.map(function(x){return x.k.label}).join(', ')+'.':'','Requires attention: '+off.map(function(x){return x.k.label}).join(', ')+'.'].filter(Boolean).join(' ');
  if(LIVE){var pred=data.find(x=>x.k.k==='pred'), status=pred.v==null?'Awaiting complete Jira sprint data or sprint closure.':(pred.ok?'On target: ':'Requires attention: ')+fmt(pred.v,0)+'% Sprint Predictability.';text=status+' Cycle Time and UAT Defect Leakage are illustrative.';if(live&&live.error)text='Jira unavailable: '+live.error+' · Other KPIs illustrative.';else{var problem=scope.find(r=>r.message);if(problem)text+=' '+problem.message;}on=data.filter(x=>x.k.k==='pred'&&x.ok);off=data.filter(x=>x.k.k==='pred'&&x.v!==null&&!x.ok);pending=data.filter(x=>x.k.k==='pred'&&x.v===null);}
  var sumry='<section class="card summary"><div><h3>Delivery summary · PI '+tp.pi+(idx>=0?' · '+SPR[idx]:'')+'</h3><p>'+esc(text)+'</p></div><span class="badge '+(off.length||LIVE&&pending.length?'warn':'good')+'">'+(LIVE?(pending.length?'Jira pending':on.length?'Predictability on target':'Predictability off target'):on.length+' of '+(data.length-pending.length)+' KPIs on target')+'</span></section>';
  var cards=data.map(function(x){
    var k=x.k,series=(LIVE?rows:((k.k==='pred'||k.k==='ratio')?rows.filter(r=>!r.active):rows)).map(k.per),ref=idx<0?-1:idx,delta;
    if(x.v===null)return '<article class="card kpi"><div class="kh"><span class="kt">'+k.label+(LIVE&&k.k!=='pred'?' · Sample':'')+'</span><span class="badge">Pending</span></div><div class="kv"><div class="kn">N/A</div></div><div class="kf"><span>'+(k.k==='ratio'?'Awaiting UAT deployment':LIVE?'Awaiting Jira data or closure':'Awaiting sprint closure')+'</span><span>Target '+(k.k==='ratio'?'≤ '+TARGETS.ratio:'≥ '+TARGETS.pred)+'%</span></div></article>';
    if(idx<0)delta='<span>PI aggregate</span>';
    else if(idx===0)delta='<span>First sprint of the PI</span>';
    else if(series[idx]==null||series[idx-1]==null)delta='<span>Previous sprint unavailable</span>';else{var dv=series[idx]-series[idx-1],good=k.better==='lower'?dv<=0:dv>=0;delta='<span><span class="d '+(good?'good':'bad')+'">'+(dv===0?'•':dv<0?'▼':'▲')+' '+fmt(Math.abs(dv),k.dec)+' '+(k.unit==='%'?'%':'d')+'</span> vs '+SPR[idx-1]+'</span>'}
    return '<article class="card kpi"><div class="kh"><span class="kt">'+k.label+(LIVE&&k.k!=='pred'?' · Sample':'')+'</span><span class="badge '+(x.k.k==='pred'?predTone(x.v):x.ok?'good':'warn')+'">'+(k.k==='pred'?(predTone(x.v)==='good'?'On target':predTone(x.v)==='bad'?'Off target':'Needs attention'):(x.ok?'✓ On target':'▲ Off target'))+'</span></div><div class="kv"><div class="kn">'+fmt(x.v,k.dec)+'<small>'+(k.unit==='%'?'%':'days')+'</small></div>'+kspark(series,ref)+'</div><div class="kf">'+delta+'<span>Target '+(k.better==='lower'?'≤':'≥')+' '+fmt(k.target,k.unit==='%'?0:k.dec)+(k.unit==='%'?'%':' days')+'</span></div></article>'}).join('');
  var labs=rows.map(function(r){return r.sprint});
  var within=function(r){return Number(leakage(r).toFixed(1))<=TARGETS.ratio};
  var c1='<article class="card panel"><h3>Cycle time</h3><p class="sub">Average days &bull; In Progress → Done'+(LIVE?' &bull; Illustrative':'')+'</p><div class="lg"><span><i style="background:var(--accent)"></i>Cycle time</span><span><span class="tl"></span>Target 6.0 days</span></div>'+chart({type:'line',labels:labs,series:[{v:rows.map(function(r){return r.cycle})}],target:TARGETS.cycle,sel:idx,gid:'tp',fmt:function(v){return fmt(v,1)},aria:'Cycle time by sprint'})+'</article>';
  var pendingUat=function(r){return LIVE?(r.active||r.future||r.state==='unmapped'):(tp.pi===PI&&r.sprint===ACTIVE_SPRINT)};
  var c2='<article class="card panel"><h3>UAT Defect Leakage</h3><p class="sub">High, Critical and Blocker Defects'+(LIVE?' &bull; Illustrative':'')+'</p><div class="lg"><span><i style="background:var(--bar-good)"></i>On target</span><span><i style="background:var(--bar-warn)"></i>Off target</span><span><span class="tl"></span>Target '+TARGETS.ratio+'% (provisional)</span></div>'+chart({type:'bar',percent:true,target:TARGETS.ratio,missing:'Awaiting UAT',fmt:v=>fmt(v,0)+'%',labels:labs,sel:idx,aria:'UAT defect leakage by sprint',series:[{v:rows.map(r=>pendingUat(r)?null:leakage(r)),tip:rows.map(r=>fmt(leakage(r),1)+'%'),colors:rows.map(r=>leakage(r)<=TARGETS.ratio?'var(--bar-good)':'var(--bar-warn)')}]})+'</article>';
  var c3='<article class="card panel"><h3>Committed vs completed Story Points</h3>'+(LIVE?'<p class="sub">Jira · Story, Task, Bug · Done category (includes Cancelled)</p>':'')+'<div class="lg"><span><i style="background:#4385d8"></i>Original</span><span><i style="background:#a36bd5"></i>Scope change (+/−)</span><span><i style="background:#64748b"></i>Total</span><span><i style="background:#a36bd5"></i>Additional completed</span><span>Original completed: <b style="color:var(--good)">≥85%</b> / <b style="color:var(--warn)">80–84%</b> / <b style="color:var(--bad)">&lt;80%</b></span></div>'+scopeChart(rows,idx)+'</article>';
  var tr=function(label,r,cls){var cy=r.n?(r.sd!==undefined?r.sd/r.n:r.cycle):0,ra=r.uatLeakage!==undefined?r.uatLeakage:leakage(r),pr=r.finalPred!==undefined?r.finalPred:predictability(r),co=r.finalCompletion!==undefined?r.finalCompletion:completion(r),a=r.a||0,removed=r.r||0,points=v=>v==null?'—':fmt(v,Number.isInteger(v)?0:2);
    var noSP=LIVE&&r.c==null;
    return '<tr class="'+cls+'"><td>'+label+'</td><td>'+fmt(cy,1)+' days</td><td>'+r.i+'</td><td>'+(pendingUat(r)?'':r.u)+'</td><td>'+(pendingUat(r)||ra===null?'':fmt(ra,0)+'%')+'</td><td>'+points(r.c)+'</td><td>'+ (noSP?'—':a||removed?'+'+points(a)+' / −'+points(removed)+' (net '+(a-removed>0?'+':'')+points(a-removed)+' SP)':'—')+'</td><td>'+points(totalScope(r))+'</td><td>'+(r.active||r.d==null?'':points(r.d))+'</td><td>'+(r.active||r.d==null?'':points(r.originalDone))+'</td><td>'+(r.active||r.d==null?'':points(r.extraDone))+'</td><td>'+(r.active||co===null?'':fmt(co,0)+'%')+'</td><td>'+(r.active||pr===null?'':'<span class="rt '+predTone(pr)+'">'+fmt(pr,0)+'%</span>')+'</td></tr>'};
  var uatRows=rows.filter(function(r){return !pendingUat(r)});
  var closed=availableFinal(rows),finalScope={c:sum(closed,r=>r.c),a:sum(closed,r=>r.a),r:sum(closed,r=>r.r),d:sum(closed,r=>r.d),originalDone:sum(closed,r=>r.originalDone),extraDone:sum(closed,r=>r.extraDone)};
  var started=rows.filter(r=>!r.future), completeScope=!LIVE||started.every(r=>r.ready);
  var tot={finalPred:closed.length?predictability(finalScope):null,finalCompletion:closed.length?completion(finalScope):null,uatLeakage:uatRows.length?leakage({i:sum(uatRows,r=>r.i),u:sum(uatRows,r=>r.u)}):null,n:sum(rows,r=>r.n),sd:sum(rows,r=>r.cycle*r.n),i:sum(rows,r=>r.i),u:sum(uatRows,r=>r.u),c:completeScope?sum(started,r=>r.c):null,a:completeScope?sum(started,r=>r.a):null,r:completeScope?sum(started,r=>r.r):null,d:closed.length?finalScope.d:null,originalDone:finalScope.originalDone,extraDone:finalScope.extraDone};
  var table='<section class="card panel" style="margin-top:16px"><h3>Sprint details · Story Points</h3><p class="sub">Predictability = originally committed SP completed / original planned SP. Removed original scope remains in the baseline. '+(LIVE?'Story Point data is retrieved from Jira. Cycle time and defect columns are illustrative.':'Completion split is illustrative.')+' Scope completion = completed / revised total. Scope change shows added and removed SP separately. Defect counts are illustrative High, Critical and Blocker counts. UAT fields are blank for the active sprint; PI leakage, completed SP, scope completion and predictability use completed sprints only; planned and total SP include the active sprint.</p><div class="tw"><table><thead><tr><th>SPRINT</th><th>CYCLE TIME</th><th>INT DEFECTS</th><th>UAT DEFECTS</th><th>UAT DEFECT LEAKAGE</th><th>PLANNED SP</th><th>SCOPE CHANGE SP (+ / −)</th><th>TOTAL SP</th><th>COMPLETED SP</th><th>ORIGINAL COMPLETED SP</th><th>ADDITIONAL COMPLETED SP</th><th>SCOPE COMPLETION</th><th>PREDICTABILITY</th></tr></thead><tbody>'+rows.map(function(r,i){return tr(r.sprint,r,i===idx?'sel':'')}).join('')+tr('PI '+tp.pi,tot,'tot')+'</tbody></table></div></section>';
  return tabs+seg+'<div class="tp-content">'+sumry+'<section class="kpis">'+cards+'</section><section class="charts pointer-off">'+c1+c2+c3+'</section>'+table+'</div>';
}

/* ---------------- peek (hover preview) ---------------- */
var peekEl=document.getElementById('peek'),peekTimer=null;
function peekHTML(d){
  var rows;
  if(d.team){rows=teamKpis().map(function(x){return['<span>'+x.k.label+(LIVE&&x.k.k!=='pred'?' · Sample':'')+'</span>','<b>'+(x.v===null?'N/A':fmt(x.v,x.k.dec)+(x.k.unit==='%'?'%':' days'))+' <span class="st '+(x.k.k==='pred'?predTone(x.v):x.ok?'good':'warn')+'" style="margin-left:6px">'+(x.v===null?'Pending':x.ok?'On target':'Off target')+'</span></b>']})}
  else rows=d.peek.map(function(p){return['<span>'+esc(p[0])+'</span>','<b'+(p[2]?' style="color:var(--'+(p[2]==='bad'?'bad-ink':p[2]==='warn'?'warn-ink':'good-ink')+')"':'')+'>'+esc(p[1])+'</b>']});
  var tp1=d.team?teamThroughput():d.spark;
  return '<h4>Preview · '+esc(d.name)+'</h4>'+rows.map(function(r){return '<div class="pk">'+r[0]+r[1]+'</div>'}).join('')+
    '<div class="pk" style="align-items:flex-end"><span>'+(d.team?'Throughput, 4 sprints':'Trend')+'</span>'+spark(tp1,d.tone,110,30)+'</div>'+
    '<div class="pk-foot">'+'View Detailed Insights →'+'</div>';
}
function showPeek(card){
  var d=byId(card.getAttribute('data-id'));if(!d)return;
  peekEl.innerHTML=peekHTML(d);
  var r=card.getBoundingClientRect(),w=Math.max(r.width,300);
  peekEl.style.width=w+'px';
  peekEl.style.left=Math.min(Math.max(8,r.left),window.innerWidth-w-8)+'px';
  peekEl.style.top='0px';peekEl.classList.remove('on');
  var h=peekEl.offsetHeight,below=r.bottom+6,top=(below+h<window.innerHeight-8)?below:Math.max(8,r.top-h-6);
  peekEl.style.top=top+'px';
  requestAnimationFrame(function(){peekEl.classList.add('on')});
}
function hidePeek(){clearTimeout(peekTimer);peekEl.classList.remove('on')}

/* ---------------- routing + opening styles ---------------- */
var app=document.getElementById('app'),drawer=document.getElementById('drawer');
var lastId=null,origin=null,anims=[],ghosts=[],tok=0,isOpen=false;
var STYLE='container';
var reduce=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)||!Element.prototype.animate;
var EASE='cubic-bezier(.2,0,0,1)';
function A(el,kf,o){var a=el.animate(kf,Object.assign({fill:'both',easing:EASE},o));anims.push(a);return a}
function cancelAll(){anims.forEach(function(a){try{a.cancel()}catch(e){}});anims=[];ghosts.forEach(function(g){if(g.parentNode)g.parentNode.removeChild(g)});ghosts=[];drawer.style.perspective=''}
function setMode(on){document.body.className=document.body.className.replace(/\brx-\w+/g,'').trim();if(on)document.body.classList.add('rx-'+STYLE)}
function box(r){return{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'}}
function makeGhost(card,r){
  var cs=getComputedStyle(card),g=document.createElement('div');
  g.className='ghost';
  g.style.cssText='position:fixed;left:'+r.left+'px;top:'+r.top+'px;width:'+r.width+'px;height:'+r.height+'px;border-radius:22px;overflow:hidden;pointer-events:none;padding:18px 20px;display:flex;flex-direction:column;box-sizing:border-box;border:1px solid '+cs.borderTopColor+';background-image:'+cs.backgroundImage+';background-color:'+cs.backgroundColor+';--tc:'+cs.getPropertyValue('--tc')+';';
  var f=card.querySelector('.face').cloneNode(true);f.style.cssText='flex:1;opacity:1';g.appendChild(f);ghosts.push(g);return g;
}
function cardOf(id){return id?app.querySelector('.dim[data-id="'+id+'"]'):null}
function toneVar(id){var d=byId(id);return 'var(--'+(d?d.tone:'accent')+')'}
function openAnim(d){
  var sh=drawer.querySelector('.sheet'),sc=drawer.querySelector('.scrim'),R=sh.getBoundingClientRect(),card=cardOf(d.id),r=card&&card.getBoundingClientRect(),st=STYLE;
  cancelAll();
  if(reduce)return;
  A(sc,[{opacity:0},{opacity:1}],{duration:300});
  if(!r&&(st==='container'||st==='flip'||st==='ripple'))st='fade';
  var g;
  if(!r){A(sh,[{opacity:0},{opacity:1}],{duration:220});}
  else {
    g=makeGhost(card,r);drawer.insertBefore(g,sh);
    A(g,[Object.assign(box(r),{borderRadius:'22px'}),Object.assign(box(R),{borderRadius:'26px 0 0 26px'})],{duration:460});
    A(g.firstChild,[{opacity:1},{opacity:0}],{duration:180});
    A(sh,[{opacity:0},{opacity:1}],{duration:220,delay:270,easing:'linear'});
  }
  var t=tok;
  Promise.all(anims.map(function(a){return a.finished})).then(function(){if(t===tok){ghosts.forEach(function(x){if(x.parentNode)x.parentNode.removeChild(x)});ghosts=[];drawer.style.perspective=''}},function(){});
}
function closeAnim(done){
  var sh=drawer.querySelector('.sheet'),sc=drawer.querySelector('.scrim'),card=cardOf(lastId),cr=card&&card.getBoundingClientRect(),st=STYLE,t=++tok;
  cancelAll();
  if(!sh||reduce){done();return}
  var R=sh.getBoundingClientRect();
  if(!cr&&(st==='container'||st==='flip'||st==='ripple'))st='fade';
  A(sc,[{opacity:1},{opacity:0}],{duration:280});
  if(!cr) A(sh,[{opacity:1},{opacity:0}],{duration:200});
  else {
    var g=makeGhost(card,cr);g.firstChild.style.opacity=0;drawer.insertBefore(g,sh);
    A(g,[Object.assign(box(R),{borderRadius:'26px 0 0 26px'}),Object.assign(box(cr),{borderRadius:'22px'})],{duration:400});
    A(g.firstChild,[{opacity:0},{opacity:1}],{duration:200,delay:150});
    A(sh,[{opacity:1},{opacity:0}],{duration:150,easing:'linear'});
  }
  Promise.all(anims.map(function(a){return a.finished})).then(function(){if(t===tok){cancelAll();done()}},function(){});
}
function finishClose(){drawer.classList.remove('open');drawer.setAttribute('aria-hidden','true');document.body.style.overflow='';anims=[];
  var c=cardOf(lastId);if(c){c.classList.add('peek-reset');c.focus({preventScroll:true});}lastId=null}
function route(){
  hidePeek();
  var id=(location.hash||'').replace('#',''),d=byId(id);
  if(!app.firstChild){app.innerHTML=cockpit()}
  if(d){
    var wasOpen=isOpen;
    if(!wasOpen){tok++;cancelAll()}
    drawer.innerHTML=shell(d,d.team?'<div id="tp">'+teamBody()+'</div>':generic(d));
    drawer.classList.add('open');drawer.setAttribute('aria-hidden','false');document.body.style.overflow='hidden';
    var sh=drawer.querySelector('.sheet'),h=document.getElementById('vh');
    lastId=d.id;document.title=d.name+' · Executive Steering Cockpit';
    if(wasOpen){var sb=drawer.querySelector('.sbody');if(sb&&!reduce)sb.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:240,easing:EASE})}
    else{isOpen=true;setMode(true);openAnim(d)}
    if(h)h.focus({preventScroll:true});if(LIVE&&d.team)loadSelected();
  }else{
    document.title='Executive Steering Cockpit';
    if(isOpen){app.querySelectorAll('.dim').forEach(function(c){c.classList.add('peek-reset')});isOpen=false;setMode(false);closeAnim(finishClose)}
  }
}
function piPicker(){return '<div class="pi-modern"><button type="button" class="pi-trigger" data-pi-toggle aria-expanded="false" aria-controls="pi-menu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18"/></svg><span>'+(tp.pi?'PI '+tp.pi:'PI not configured')+(tp.pi&&tp.pi===PI?' &middot; Current':'')+'</span></button><div class="pi-menu" id="pi-menu" hidden><div class="pi-menu-title">SELECT PROGRAM INCREMENT</div>'+HISTORY_PIS.map(function(p){return '<button type="button" class="pi-option" data-pi-choice="'+p+'" aria-pressed="'+(tp.pi===p)+'"><span class="pi-option-icon '+(p===PI?'current':'')+'">'+(p===PI?'&#10003;':'&#8634;')+'</span><span class="pi-option-copy"><strong>PI '+p+'</strong><small>'+(p===PI?'Current PI':'Historical PI')+'</small></span>'+(tp.pi===p?'<span class="pi-check">&#10003;</span>':'')+'</button>'}).join('')+'</div></div>'}
function refreshTeam(quiet){var root=document.getElementById('tp');if(!root)return;var tmp=document.createElement('div');tmp.innerHTML=teamBody();if(quiet){root.querySelector('.tp-content').replaceWith(tmp.querySelector('.tp-content'));return;}root.querySelectorAll('[data-tpuc],[data-tpsp]').forEach(function(b){var attr=b.hasAttribute('data-tpuc')?'data-tpuc':'data-tpsp',fresh=Array.from(tmp.querySelectorAll('['+attr+']')).find(function(x){return x.getAttribute(attr)===b.getAttribute(attr)});if(fresh){b.className=fresh.className;b.innerHTML=fresh.innerHTML;if(fresh.hasAttribute('aria-checked'))b.setAttribute('aria-checked',fresh.getAttribute('aria-checked'));}});root.querySelector('.tp-bar').replaceWith(tmp.querySelector('.tp-bar'));var content=tmp.querySelector('.tp-content');content.classList.add('reveal');root.querySelector('.tp-content').replaceWith(content);if(LIVE)loadSelected();}
function sprintPicker(){return '<div class="pi-modern sprint-modern"><button type="button" class="pi-trigger" data-sprint-toggle aria-expanded="false" aria-controls="sprint-menu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 3 8l9 5 9-5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/></svg><span>'+(tp.sprint==='all'?'All Sprints':tp.sprint)+(tp.sprint!=='all'&&sprintStatus(tp.pi,tp.sprint)==='In progress'?' &middot; Active':'')+'</span></button><div class="pi-menu" id="sprint-menu" hidden><div class="pi-menu-title">SELECT SPRINT</div>'+['all'].concat(SPR).map(function(sp){var st=sprintStatus(tp.pi,sp);return '<button type="button" class="pi-option" data-sprint-choice="'+sp+'" aria-pressed="'+(tp.sprint===sp)+'" '+((st==='Not started'||st==='Not mapped')?'disabled':'')+'><span class="pi-option-icon '+(st==='In progress'?'current':'')+'">'+(sp==='all'?'&#9638;':st==='Completed'?'&#10003;':st==='In progress'?'&#9679;':'&#9719;')+'</span><span class="pi-option-copy"><strong>'+(sp==='all'?'All Sprints':sp)+'</strong><small>'+st+'</small></span>'+(tp.sprint===sp?'<span class="pi-check">&#10003;</span>':'')+'</button>'}).join('')+'</div></div>'}
function placeMenus(){document.querySelectorAll('#tp .pi-menu:not([hidden])').forEach(function(m){var t=m.previousElementSibling,r=t.getBoundingClientRect(),h=m.offsetHeight;m.style.left=Math.max(8,Math.min(r.left,innerWidth-m.offsetWidth-8))+'px';m.style.top=Math.max(8,Math.min(r.bottom+6,innerHeight-h-8))+'px'})}
function closeMenus(){document.querySelectorAll('#tp .pi-menu').forEach(function(m){m.hidden=true;m.previousElementSibling.setAttribute('aria-expanded','false')})}
window.addEventListener('resize',placeMenus);document.addEventListener('scroll',placeMenus,true);
document.addEventListener('click',function(e){var t=e.target.closest('[data-pi-toggle],[data-sprint-toggle]'),p=e.target.closest('[data-pi-choice]'),sp=e.target.closest('[data-sprint-choice]');if(t){var m=t.nextElementSibling,was=m.hidden;closeMenus();if(was){m.hidden=false;t.setAttribute('aria-expanded','true');placeMenus();var selected=m.querySelector('[aria-pressed=true]');if(selected)selected.focus({preventScroll:true})}}else if(p){tp.pi=p.dataset.piChoice;tp.sprint=defaultSprint(tp.pi);refreshTeam();document.querySelector('[data-pi-toggle]').focus({preventScroll:true})}else if(sp&&!sp.disabled){tp.sprint=sp.dataset.sprintChoice;refreshTeam();document.querySelector('[data-sprint-toggle]').focus({preventScroll:true})}else if(!e.target.closest('.pi-modern'))closeMenus()});
document.addEventListener('keydown',function(e){var m=document.querySelector('#tp .pi-menu:not([hidden])');if(!m)return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();var t=m.previousElementSibling;closeMenus();t.focus()}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();var a=Array.from(m.querySelectorAll('button:not(:disabled)')),i=a.indexOf(document.activeElement);a[(i+(e.key==='ArrowDown'?1:a.length-1))%a.length].focus()}},true);
window.addEventListener('hashchange',route);
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&byId((location.hash||'').replace('#',''))){e.preventDefault();location.hash='cockpit'}else if(e.key==='Tab'&&!isOpen){app.querySelectorAll('.peek-reset').forEach(function(c){c.classList.remove('peek-reset')})}});


// Mouse interaction must not reactivate the keyboard-restored Quick Look.
app.addEventListener('pointermove',function(e){
  if(isOpen||drawer.classList.contains('open'))return;
  app.classList.add('pointer-mode');
  var c=e.target.closest('.dim');
  if(c)c.classList.remove('peek-reset');
});
document.addEventListener('keydown',function(e){
  if(e.key==='Tab'&&!isOpen&&!drawer.classList.contains('open'))app.classList.remove('pointer-mode');
});
/* Header status highlights are temporary: hover in, hover out. */
function highlightStatus(button){
 var tone=button ? button.dataset.tone : null;
 app.querySelectorAll('button[data-tone]').forEach(function(b){b.setAttribute('aria-pressed',String(b===button))});
 app.querySelectorAll('.dim').forEach(function(c){c.classList.toggle('attention-glow',!!tone&&c.classList.contains('t-'+tone))});
}
app.addEventListener('pointerover',function(e){
 var button=e.target.closest('button[data-tone]');
 if(button&&e.pointerType!=='touch'&&!isOpen)highlightStatus(button);
});
app.addEventListener('pointerout',function(e){
 var button=e.target.closest('button[data-tone]');
 if(button&&(!e.relatedTarget||!button.contains(e.relatedTarget)))highlightStatus(null);
});
app.addEventListener('pointerleave',function(){highlightStatus(null)});
app.addEventListener('focusin',function(e){
 var button=e.target.closest('button[data-tone]');
 if(button&&button.matches(':focus-visible')&&!isOpen)highlightStatus(button);
});
app.addEventListener('focusout',function(e){
 if(e.target.closest('button[data-tone]'))highlightStatus(null);
});
window.addEventListener('blur',function(){highlightStatus(null)});

document.addEventListener('change',function(e){if(e.target.matches('[data-tppi]')){tp.pi=e.target.value;tp.sprint=defaultSprint(tp.pi);refreshTeam();}});
document.addEventListener('click',function(e){
  var u=e.target.closest&&e.target.closest('[data-tpuc]'),s=e.target.closest&&e.target.closest('[data-tpsp]');
  if(u){tp.uc=u.getAttribute('data-tpuc');if(LIVE&&tp.sprint!=='all'&&['Not started','Not mapped'].includes(sprintStatus(tp.pi,tp.sprint)))tp.sprint=defaultSprint(tp.pi);refreshTeam()}
  if(s){tp.sprint=s.getAttribute('data-tpsp');refreshTeam()}
});
function updateLiveCard(){
  if(!LIVE||!app.firstChild)return;
  var d=byId('team-performance'), pred=teamKpis().find(x=>x.k.k==='pred');
  d.big=pred.v==null?'N/A':fmt(pred.v,0)+'%';d.label='Sprint Predictability';d.foot=pred.v==null?'Jira data pending':'Jira · Current PI';
  d.tone=pred.v==null?'warn':predTone(pred.v);d.chip=pred.v==null?'Pending':pred.v>=85?'On track':pred.v>=80?'Watch':'Off track';
  var temp=document.createElement('div');temp.innerHTML=cockpit();
  var old=cardOf(d.id),fresh=temp.querySelector('.dim[data-id="team-performance"]');
  if(old&&fresh){old.classList.remove('t-good','t-warn','t-bad');old.classList.add('t-'+d.tone);old.innerHTML=fresh.innerHTML;old.setAttribute('aria-label',fresh.getAttribute('aria-label'));}
  var counts={good:0,warn:0,bad:0};DIMS.forEach(x=>counts[x.tone]++);
  app.querySelectorAll('.health [data-tone]').forEach(b=>{var text=b.textContent.replace(/^\d+/,String(counts[b.dataset.tone]));b.innerHTML='<i></i>'+esc(text)});
  var head=drawer.querySelector('.dhead');if(head&&lastId===d.id){var status=head.querySelector('.st');if(status)status.textContent=d.chip;var sb=drawer.querySelector('.sbody');if(sb)sb.style.setProperty('--tc','var(--'+d.tone+')')}
}
function liveChanged(){if(!LIVE)return;updateLiveCard();if(isOpen&&lastId==='team-performance')refreshTeam(true);}
async function loadScope(pi,scope,priority){
  if(!live||!live.config)return;
  var slots=[1,2,3,4];if(priority>0)slots=[priority].concat(slots.filter(x=>x!==priority));
  var cfg=live.config;for(var slot of slots){if(live.config!==cfg)break;await live.load(pi,scope,slot);}
}
function loadSelected(){if(LIVE&&live&&live.config){loadScope(tp.pi,tp.uc,SPR.indexOf(tp.sprint)+1);}}
var liveBusy=false;
async function initializeLive(refresh){
  if(liveBusy)return;
  liveBusy=true;
  var previousPI=PI, followedCurrent=tp.pi===PI, followedDefault=tp.sprint===defaultSprint(tp.pi);
  try{
    var cfg=await live.configure(refresh);if(cfg){PI=cfg.currentPi;HISTORY_PIS=cfg.pis.map(p=>p.id);
      if(!liveInitialized||!HISTORY_PIS.includes(tp.pi)||(followedCurrent&&previousPI!==PI)){tp.pi=PI;tp.sprint=defaultSprint(tp.pi);liveInitialized=true;}
      else if((followedCurrent&&followedDefault)||(tp.sprint!=='all'&&['Not mapped','Not started'].includes(sprintStatus(tp.pi,tp.sprint))))tp.sprint=defaultSprint(tp.pi);
      updateLiveCard();if(isOpen&&lastId==='team-performance')refreshTeam();
      await loadScope(PI,OV,SPR.indexOf(defaultSprint(PI))+1);
      if(tp.uc!==OV||tp.pi!==PI)loadSelected();
    }
  }finally{liveBusy=false;document.dispatchEvent(new CustomEvent('jira:refresh-done'));}
}
route();
if(LIVE){
  live=makeLive(liveChanged,stamp=>document.dispatchEvent(new CustomEvent('jira:stamp',{detail:stamp})));
  document.addEventListener('jira:refresh',()=>initializeLive(true));
  initializeLive(false);
  // A new PI becomes current even when the live cockpit is left open.
  setInterval(async()=>{if(!document.hidden&&!liveBusy&&await live.mappingChanged())initializeLive(false)},300000);
}
})();


(function(){
 const hero=document.querySelector('#app > .hero'); if(!hero)return;
 const bar=document.createElement('div');bar.className='hero-tools';bar.setAttribute('aria-label','Dashboard preferences');
 const moon='<svg viewBox="0 0 24 24"><path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z"/></svg>';
 const sun='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></svg>';

 hero.append(bar);const liveMode=document.documentElement.dataset.jiraLive==='true';let lang='en',last=liveMode?null:new Date(),mode='single';
 const get=k=>{try{return localStorage.getItem(k)}catch(e){return null}};const save=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
 const root=document.documentElement;
 const palettes=[['linear-gradient(120deg,#e0e8f5,#e7eaf4 55%,#e9e4ef)','#293b58'],['linear-gradient(120deg,#dce6f8,#e9e2f4 55%,#f3e1e8)','#34364f'],['linear-gradient(120deg,#425b7e,#596c91 55%,#7c7899)','#ffffff'],['linear-gradient(120deg,#e8edf3,#f2f3f7)','#26354a']];
 function palette(i){root.style.setProperty('--preview-gradient',palettes[i][0]);root.style.setProperty('--preview-ink',palettes[i][1]);save('preview-palette',i)}
 function stamp(){let t=bar.querySelector('time');t.dateTime=last?last.toISOString():'';t.textContent=last?new Intl.DateTimeFormat(lang==='de'?'de-DE':'en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(last):'—';bar.querySelector('small').textContent=lang==='de'?'Zuletzt aktualisiert':'Last Refreshed';t.title=last?last.toString():'No successful Jira refresh'}
 function render(){let dark=root.dataset.theme==='dark';bar.dataset.mode=mode;let l=mode==='single'?`<button data-lang="${lang==='en'?'de':'en'}" title="${lang==='en'?'Switch to German':'Switch to English'}">${lang==='en'?'DE':'EN'}</button>`:['en','de'].map(v=>`<button data-lang="${v}" aria-pressed="${v===lang}">${v.toUpperCase()}</button>`).join('');let t=mode==='single'?`<button data-theme-choice="${dark?'light':'dark'}" aria-label="${dark?'Switch to Light Mode':'Switch to Dark Mode'}" title="${dark?'Switch to Light Mode':'Switch to Dark Mode'}">${dark?sun:moon}</button>`:['light','dark'].map(v=>`<button data-theme-choice="${v}" aria-label="${v} theme" aria-pressed="${v===root.dataset.theme}">${v==='light'?sun:moon}${mode==='segmented'?(v==='light'?' Light':' Dark'):''}</button>`).join('');bar.innerHTML=`<span class="choice-group">${l}</span><span class="tool-divider"></span><span class="choice-group">${t}</span><span class="tool-divider"></span><button data-refresh aria-label="Refresh data"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 9a8.8 8.8 0 0 1 16.2-2L21 9M20.5 15a8.8 8.8 0 0 1-16.2 2L3 15" fill="none" stroke-linecap="round"/><path d="M15 9.5 21.8 10 21.5 3.2Z M9 14.5 2.2 14 2.5 20.8Z" fill="currentColor" stroke="none"/></svg></button><span class="refresh-stamp" aria-live="polite"><small></small><time></time></span>`;stamp()}
 function language(v){lang=v;save('cockpit-lang',v);hero.querySelector('.crumbs').textContent=v==='de'?'NERD ART • VON DER STRATEGIE ZUR UMSETZUNG':'NERD ART • STRATEGY TO EXECUTION';hero.querySelector('h1').textContent=v==='de'?'Executive Steuerungscockpit':'Executive Steering Cockpit';hero.querySelectorAll('[data-tone]').forEach(b=>{const n=b.textContent.match(/\d+/)[0];b.innerHTML='<i></i>'+n+' '+(v==='de'?{good:'im Plan',warn:'beobachten',bad:'kritisch'}:{good:'on track',warn:'to watch',bad:'off track'})[b.dataset.tone]});render()}
 root.dataset.theme=get('cockpit-theme')==='dark'?'dark':'light';mode='single';palette(0);language(get('cockpit-lang')==='de'?'de':'en');
 bar.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.lang){language(b.dataset.lang);bar.querySelector('[data-lang]').focus({preventScroll:true})}else if(b.dataset.themeChoice){root.dataset.theme=b.dataset.themeChoice;save('cockpit-theme',root.dataset.theme);render();bar.querySelector('[data-theme-choice]').focus({preventScroll:true})}else if(b.hasAttribute('data-refresh')){b.disabled=true;b.classList.add('refreshing');if(liveMode){document.dispatchEvent(new CustomEvent('jira:refresh'))}else setTimeout(()=>{last=new Date();stamp();b.disabled=false;b.classList.remove('refreshing')},650)}});

 if(liveMode){document.addEventListener('jira:stamp',e=>{var next=new Date(e.detail);if(!isNaN(next)&&(!last||next>last)){last=next;stamp()}});document.addEventListener('jira:refresh-done',()=>{var b=bar.querySelector('[data-refresh]');if(b){b.disabled=false;b.classList.remove('refreshing')}});}

})();

(()=>{const hero=document.querySelector('#app > .hero');if(!hero)return;const cap=document.createElement('button');cap.className='mod-cap';cap.dataset.status='risk';cap.type='button';cap.innerHTML='<span>Modernization Progress</span><span class="mod-track"><span class="mod-fill"></span><span class="mod-mark"></span></span><span>62% / 70%</span><span class="mod-status">At risk</span><span aria-hidden="true">&#8250;</span>' ;cap.title='Actual 62%, planned 70%, at risk. Click for details.';hero.after(cap);const dialog=document.createElement('dialog');dialog.className='mod-dialog';dialog.dataset.status=cap.dataset.status;dialog.setAttribute('aria-label','Modernization Progress');dialog.innerHTML="<button class=\"mod-close\" aria-label=\"Close\">×</button><div class=\"mx-eyebrow\">NERD ART &bull; STRATEGIC TRANSFORMATION</div><h2>Modernization Progress <span class=\"mx-status\">● At risk</span></h2><div class=\"mx-meta\">Independent of PI and Sprint &bull; Illustrative data</div><div class=\"mx-kpis\"><div>Actual progress<strong>62%</strong></div><div>Planned progress<strong>70%</strong></div><div>Deviation<strong class=\"mx-warn\">−8 pp</strong></div><div>Target date<strong>Jun 2027</strong></div><div>Forecast completion<strong>Jul 2027</strong></div></div><div class=\"mx-layout\"><section class=\"mx-panel\"><h3>Modernization trajectory</h3><div class=\"mx-meta\">● Actual &nbsp; <span style=\"color:#8294b4\">┄ Planned</span></div><svg viewBox=\"0 0 480 190\" role=\"img\" aria-label=\"Actual 62 percent versus planned 70 percent in December 2026\"><line x1=\"42\" x2=\"460\" y1=\"155.0\" y2=\"155.0\" stroke=\"currentColor\" opacity=\".10\"/><text x=\"34\" y=\"159.0\" text-anchor=\"end\" fill=\"currentColor\" font-size=\"10\">0%</text><line x1=\"42\" x2=\"460\" y1=\"121.25\" y2=\"121.25\" stroke=\"currentColor\" opacity=\".10\"/><text x=\"34\" y=\"125.25\" text-anchor=\"end\" fill=\"currentColor\" font-size=\"10\">25%</text><line x1=\"42\" x2=\"460\" y1=\"87.5\" y2=\"87.5\" stroke=\"currentColor\" opacity=\".10\"/><text x=\"34\" y=\"91.5\" text-anchor=\"end\" fill=\"currentColor\" font-size=\"10\">50%</text><line x1=\"42\" x2=\"460\" y1=\"53.75\" y2=\"53.75\" stroke=\"currentColor\" opacity=\".10\"/><text x=\"34\" y=\"57.75\" text-anchor=\"end\" fill=\"currentColor\" font-size=\"10\">75%</text><line x1=\"42\" x2=\"460\" y1=\"20.0\" y2=\"20.0\" stroke=\"currentColor\" opacity=\".10\"/><text x=\"34\" y=\"24.0\" text-anchor=\"end\" fill=\"currentColor\" font-size=\"10\">100%</text><path d=\"M42 155 L126 135 L210 101 L294 60.5 L378 40 L460 20\" stroke=\"#8294b4\" stroke-width=\"2\" stroke-dasharray=\"6 5\" fill=\"none\"/><path d=\"M42 155 L126 139 L210 112 L294 71.3 L294 155 Z\" fill=\"#c69a49\" opacity=\".12\"/><path d=\"M42 155 L126 139 L210 112 L294 71.3\" stroke=\"#c69a49\" stroke-width=\"3\" fill=\"none\"/><line x1=\"294\" x2=\"294\" y1=\"20\" y2=\"155\" stroke=\"currentColor\" opacity=\".25\" stroke-dasharray=\"3 4\"/><circle cx=\"294\" cy=\"71.3\" r=\"5\" fill=\"#c69a49\"/><text x=\"284\" y=\"87\" text-anchor=\"end\" fill=\"#b78a35\" font-size=\"12\" font-weight=\"bold\">62%</text><text x=\"305\" y=\"55\" fill=\"#8294b4\" font-size=\"12\">70%</text><text x=\"42\" y=\"176\" text-anchor=\"middle\" fill=\"currentColor\" font-size=\"10\">Jan 26</text><text x=\"126\" y=\"176\" text-anchor=\"middle\" fill=\"currentColor\" font-size=\"10\">Apr 26</text><text x=\"210\" y=\"176\" text-anchor=\"middle\" fill=\"currentColor\" font-size=\"10\">Aug 26</text><text x=\"294\" y=\"176\" text-anchor=\"middle\" fill=\"currentColor\" font-size=\"10\">Dec 26</text><text x=\"378\" y=\"176\" text-anchor=\"middle\" fill=\"currentColor\" font-size=\"10\">Mar 27</text><text x=\"460\" y=\"176\" text-anchor=\"middle\" fill=\"currentColor\" font-size=\"10\">Jun 27</text></svg></section><section class=\"mx-panel\"><h3>Modernization workstreams</h3><div class=\"mx-meta\">Actual / planned</div><div class=\"mx-work\"><div><b>Shift Planning</b><span>80% / 85%</span></div><div class=\"mx-track\"><i style=\"width:80%;background:#c69a49\"></i><em style=\"left:85%\"></em></div></div><div class=\"mx-work\"><div><b>FEPLAS KPI Dashboard</b><span>65% / 70%</span></div><div class=\"mx-track\"><i style=\"width:65%;background:#c69a49\"></i><em style=\"left:70%\"></em></div></div><div class=\"mx-work\"><div><b>Validation Portal</b><span>41% / 55%</span></div><div class=\"mx-track\"><i style=\"width:41%;background:#d65b65\"></i><em style=\"left:55%\"></em></div></div></section><section class=\"mx-panel\"><h3>Key milestones</h3><div class=\"mx-milestone\"><i class=\"done\">✓</i><span>Foundation &amp; architecture readiness</span><small>Completed</small></div><div class=\"mx-milestone\"><i class=\"done\">✓</i><span>Core modernization implementation</span><small>Completed</small></div><div class=\"mx-milestone\"><i>●</i><span>Integration &amp; migration</span><small>In progress</small></div><div class=\"mx-milestone\"><i>○</i><span>Production rollout</span><small>Jun 2027</small></div></section><section class=\"mx-panel\"><h3>Risks &amp; dependencies</h3><div class=\"mx-risk\"><b>Migration dependency</b><small>At risk &bull; Owner to confirm</small></div><div class=\"mx-risk\"><b>Validation readiness</b><small>Behind plan &bull; Owner to confirm</small></div><div class=\"mx-action\"><b>Management action</b><div>Review migration dependencies and agree recovery actions with workstream owners.</div></div></section></div><div class=\"mx-footer\">Measurement baseline and Jira traceability to be agreed. All values, dates and risks are illustrative.</div>";document.body.append(dialog);let closing=false;function dismiss(){if(closing||!dialog.open)return;closing=true;dialog.classList.add('closing');setTimeout(()=>{dialog.close();dialog.classList.remove('closing');closing=false;cap.focus({preventScroll:true})},180)}dialog.querySelector('button').onclick=dismiss;dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()});dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss()}});cap.onclick=()=>{if(!dialog.open)dialog.showModal()};})();
