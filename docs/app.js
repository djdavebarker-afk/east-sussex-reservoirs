'use strict';
let data;
const $=id=>document.getElementById(id);
const fmt=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/London'});
const stamp=value=>value?fmt.format(new Date(value)):'Not available';
const age=date=>(Date.now()-new Date(date+'T00:00:00Z').getTime())/86400000;
const fresh=r=>r.latest&&age(r.latest.date)<=r.stale_after_days;
const num=v=>Number(v).toLocaleString('en-GB',{maximumFractionDigits:2});
function element(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
function renderCards(){
 if(!data)return;
 const filter=$('filter').value;
 $('cards').replaceChildren();
 for(const r of data.reservoirs){
  const nearby=r.area.startsWith('Nearby');
  if(filter==='local'&&nearby||filter==='nearby'&&!nearby)continue;
  const c=element('article',undefined,'card');
  c.append(element('h3',r.name),element('p',r.area,'area'));
  c.append(element('span',r.error?'Source check failed':!r.latest?'No reading':fresh(r)?'Published reading':'Older reading','badge'+(!fresh(r)||r.error?' old':'')));
  const reading=element('div',r.latest?num(r.latest.percent):'—','reading');reading.append(element('small','% full'));c.append(reading);
  const meter=element('div',undefined,'meter');meter.setAttribute('aria-hidden','true');const bar=element('span');bar.style.width=(r.latest?Math.min(100,r.latest.percent):0)+'%';meter.append(bar);c.append(meter);
  c.append(element('p','Measured '+stamp(r.latest?.date),'date'));
  const previous=r.history.at(-2);let change='History builds as readings arrive';
  if(previous&&r.latest){const delta=r.latest.percent-previous.percent;change=(delta>0?'+':'')+num(delta)+' percentage points since '+stamp(previous.date);}
  c.append(element('p',change,'change'));
  const bottom=element('div',undefined,'card-bottom');const link=element('a',r.operator);link.href=r.source_url;link.target='_blank';link.rel='noopener';
  const button=element('button','View history');button.type='button';button.setAttribute('aria-label','View '+r.name+' history');button.onclick=()=>{$('reservoir').value=r.id;renderChart();$('history-title').scrollIntoView({behavior:'smooth',block:'start'});};bottom.append(link,button);c.append(bottom);$('cards').append(c);
 }
}
function selected(){return data?.reservoirs.find(r=>r.id===$('reservoir').value);}
function points(r){const cutoff=Date.now()-Number($('period').value)*86400000;return r.history.filter(p=>new Date(p.date+'T00:00:00Z').getTime()>=cutoff);}
function renderChart(){
 const r=selected();if(!r)return;
 const rows=points(r);$('history-title').textContent=r.name+' · storage history';$('chart').replaceChildren();
 $('chart-note').textContent=r.cadence+'. Points are published measurements; connecting lines are a visual guide, not intervening readings.';
 if(rows.length<2){$('chart').append(element('div',rows.length?'One published reading in this period. A trend will appear when another measurement arrives.':'No published readings in this period. Try a longer period.','empty-chart'));}
 else{
 const width=Math.max(280,Math.min(1000,$('chart').clientWidth)),right=width-12;
 const ns='http://www.w3.org/2000/svg';const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 '+width+' 300');svg.setAttribute('role','img');svg.setAttribute('aria-label',r.name+' percentage full from '+stamp(rows[0].date)+' to '+stamp(rows.at(-1).date)+'. Data available in the table below.');
 const first=new Date(rows[0].date).getTime(),last=new Date(rows.at(-1).date).getTime();const ceiling=rows.some(p=>p.percent>100)?110:100;
 const x=p=>55+(new Date(p.date).getTime()-first)/(last-first)*(right-55);const y=p=>250-p.percent/ceiling*220;
 const add=(tag,attrs,text)=>{const el=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))el.setAttribute(k,v);if(text)el.textContent=text;svg.append(el);return el;};
 for(const v of [0,25,50,75,100]){const yy=250-v/ceiling*220;add('line',{x1:55,x2:right,y1:yy,y2:yy,stroke:'#d7e3e3'});add('text',{x:4,y:yy+5,fill:'#527073','font-size':14},v+'%');}
 const path=rows.map((p,i)=>(i?'L':'M')+x(p).toFixed(1)+','+y(p).toFixed(1)).join(' ');
 add('path',{d:path+' L'+right+',250 L55,250 Z',fill:'#e6f3ef'});add('path',{d:path,fill:'none',stroke:'#007f7b','stroke-width':3});
 for(const p of rows){const dot=add('circle',{cx:x(p),cy:y(p),r:2.5,fill:'#007f7b'});const title=document.createElementNS(ns,'title');title.textContent=stamp(p.date)+': '+num(p.percent)+'%';dot.append(title);}
 add('text',{x:55,y:283,fill:'#527073','font-size':14},stamp(rows[0].date));add('text',{x:right,y:283,fill:'#527073','font-size':14,'text-anchor':'end'},stamp(rows.at(-1).date));$('chart').append(svg);
 }
 $('table-caption').textContent=r.name+' · '+rows.length+' published readings in selected period';$('history-table').replaceChildren();
 for(const p of [...rows].reverse()){const row=element('tr');row.append(element('td',stamp(p.date)),element('td',num(p.percent)+'%'));$('history-table').append(row);}
 $('download').disabled=!rows.length;
}
async function load(){
 try{const response=await fetch('data/reservoirs.json',{cache:'no-store'});if(!response.ok)throw Error('HTTP '+response.status);const incoming=await response.json();if(!Array.isArray(incoming.reservoirs)||!incoming.generated_at)throw Error('Invalid data');data=incoming;
 const selection=$('reservoir').value;$('reservoir').replaceChildren();for(const r of data.reservoirs){const option=element('option',r.name);option.value=r.id;$('reservoir').append(option);}if(data.reservoirs.some(r=>r.id===selection))$('reservoir').value=selection;
 $('available').textContent=String(data.reservoirs.filter(r=>r.latest).length).padStart(2,'0');$('recent').textContent=String(data.reservoirs.filter(fresh).length).padStart(2,'0');
 $('checked').textContent=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(new Date(data.generated_at))+' UK';
 const overdue=Date.now()-new Date(data.generated_at).getTime()>36*3600000;const failed=data.reservoirs.some(r=>r.error);
 $('health').textContent=overdue?'Collection overdue':failed?'Some source checks failed':'Last collection completed';
 $('notice').textContent=overdue?'Automatic collection is overdue. These are saved readings; check the update workflow.':failed?'Some sources could not be refreshed. Last valid readings remain visible.':'Latest available supplier data. Weekly and periodic sources have different measurement dates.';
 renderCards();renderChart();
 }catch(e){$('notice').textContent='Could not load updated data. '+(data?'Previously loaded readings remain visible.':'Please reload or use the source links below.');$('health').textContent='Dashboard refresh failed';}
}
$('filter').onchange=renderCards;$('reservoir').onchange=renderChart;$('period').onchange=renderChart;
$('download').onclick=()=>{const r=selected();if(!r)return;const csv='reservoir,date,percent_full,source\n'+points(r).map(p=>[r.name,p.date,p.percent,r.source_url].join(',')).join('\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=element('a');a.href=url;a.download=r.id+'-readings.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
window.addEventListener('resize',()=>{if(data)renderChart();});
load();setInterval(load,300000);
