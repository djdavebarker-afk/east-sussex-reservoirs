'use strict';
let data;
let reservoirMap, mapMarkers = {};
const COLORS={arlington:'#007f7b',darwell:'#9c4c0b',powdermill:'#7047ae',bewl:'#2064b3',ardingly:'#b32d60',weirwood:'#566b0c',chewvalley:'#087ea4',blagdon:'#ba4962',cheddar:'#7850a4',barrow:'#8a651a',farmoor:'#176b8f'};
const $=id=>document.getElementById(id);
const fmt=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/London'});
const stamp=value=>value?fmt.format(new Date(value)):'Not available';
const age=date=>(Date.now()-new Date(date+'T00:00:00Z').getTime())/86400000;
const fresh=r=>r.latest&&age(r.latest.date)<=r.stale_after_days;
const num=v=>Number(v).toLocaleString('en-GB',{maximumFractionDigits:2});
function element(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
function activeRegion(){return $('area').value;}
function visibleReservoirs(){return (data?.reservoirs||[]).filter(r=>activeRegion()==='all'||reservoirRegion(r)===activeRegion());}
function projectCard(r){
 const c=element('article',undefined,'card project-card');
 c.append(element('h3',r.name),element('p',r.area,'area'),element('span','Proposed · not operating','badge project-badge'));
 c.append(element('p',r.availability_note,'project-description'));
 const link=element('a','Official project website');link.href=r.source_url;link.target='_blank';link.rel='noopener';c.append(link);
 const button=element('button','Project news & planning');button.type='button';button.className='card-news';button.onclick=()=>showReservoirNews(r.id);c.append(button);
 return c;
}
function renderCards(){
 if(!data)return;
 $('cards').replaceChildren();
 for(const r of visibleReservoirs()){
  if(r.kind==='project'){$('cards').append(projectCard(r));continue;}
  const c=element('article',undefined,'card');
  c.append(element('h3',r.name),element('p',r.area,'area'));
  c.append(element('span',r.error?'Source check failed':!r.latest?(r.availability_note?'Level not published':'No reading'):fresh(r)?'Published reading':'Older reading','badge'+(!fresh(r)||r.error?' old':'')));
  const reading=element('div',r.latest?num(r.latest.percent):'—','reading');reading.append(element('small','% full'));c.append(reading);
  const meter=element('div',undefined,'meter');meter.setAttribute('aria-hidden','true');const bar=element('span');bar.style.width=(r.latest?Math.min(100,r.latest.percent):0)+'%';meter.append(bar);c.append(meter);
  c.append(element('p','Measured '+stamp(r.latest?.date),'date'));
  c.append(element('p',r.cadence,'date'));
  if(r.id==='farmoor')c.append(element('p','The Environment Agency reports one level for Farmoor 1 and 2. Their approximate capacities are 4,500 and 9,250 million litres respectively.','notice'));
  if(r.availability_note)c.append(element('p',r.availability_note,'notice'));
  const previous=r.history.at(-2);let change=r.availability_note&&!r.latest?'No published history available':'History builds as readings arrive';
  if(previous&&r.latest){const delta=r.latest.percent-previous.percent;change=(delta>0?'+':'')+num(delta)+' percentage points since '+stamp(previous.date);}
  c.append(element('p',change,'change'));
  const info=RESERVOIR_INFO[r.id],capacity=element('div',undefined,'capacity');
  capacity.append(element('span',info?.approximate?'Approximate combined capacity':'Published capacity'),element('strong',info?.capacity?num(info.capacity)+' million litres':'Not verified'));
  if(info?.source){const source=element('a','Capacity source');source.href=info.source;source.target='_blank';source.rel='noopener';capacity.append(source);}c.append(capacity);
  const bottom=element('div',undefined,'card-bottom');const link=element('a',r.operator);link.href=r.source_url;link.target='_blank';link.rel='noopener';
  const button=element('button','View history');button.type='button';button.setAttribute('aria-label','View '+r.name+' history');button.onclick=()=>{$('reservoir').value=r.id;renderChart();$('history-title').scrollIntoView({behavior:'smooth',block:'start'});};bottom.append(link,button);c.append(bottom);const newsButton=element('button','News & works');newsButton.type='button';newsButton.className='card-news';newsButton.setAttribute('aria-label',r.name+' news and works');newsButton.onclick=()=>showReservoirNews(r.id);c.append(newsButton);$('cards').append(c);
 }
}
function selected(){return data?.reservoirs.find(r=>r.id===$('reservoir').value);}
function points(r){const cutoff=Date.now()-Number($('period').value)*86400000;return r.history.filter(p=>new Date(p.date+'T00:00:00Z').getTime()>=cutoff);}
function chartSeries(){return (!data?[]:$('reservoir').value==='all'?visibleReservoirs():[selected()].filter(Boolean)).filter(r=>r.kind!=='project');}
function renderChart(){
 if(!data)return;
 const series=chartSeries().map(r=>({r,rows:points(r)}));
 const all=series.flatMap(({r,rows})=>rows.map(p=>({...p,r}))).sort((a,b)=>a.date.localeCompare(b.date)||a.r.name.localeCompare(b.r.name));
 $('history-title').textContent=($('reservoir').value==='all'?REGION_LABELS[activeRegion()]:selected()?.name||'Reservoir')+' · storage history';
 $('chart').replaceChildren();$('chart-legend').replaceChildren();
 for(const {r,rows} of series){const item=element('span',undefined,'legend-item');const line=element('span',undefined,'legend-line');line.style.setProperty('--series-color',COLORS[r.id]);item.append(line,element('span',r.name+(rows.length===1?' · single reading':!rows.length?' · no readings':'')));$('chart-legend').append(item);}
 $('chart-note').textContent='All series share the same dates and percentage scale. Points show published measurements; lines are visual guides. Gaps longer than the source freshness window are left unconnected. No values are projected to today. South East Water and Bristol Water history builds from first collection. Barrow and Farmoor represent reservoir groups; no individual basin readings are inferred. Farmoor uses monthly Environment Agency reports. Proposed projects are excluded.';
 if(!all.length){$('chart').append(element('div','No published readings in this period. Try a longer period.','empty-chart'));}
 else{
  const width=Math.max(280,Math.min(1100,$('chart').clientWidth)),right=width-12;
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 '+width+' 320');svg.setAttribute('role','img');svg.setAttribute('aria-label',$('history-title').textContent+'. Published percentage full; complete values available in the table below.');
  const last=Date.now(),first=last-Number($('period').value)*86400000,ceiling=all.some(p=>p.percent>100)?110:100;
  const x=p=>55+(new Date(p.date+'T00:00:00Z').getTime()-first)/(last-first)*(right-55),y=p=>260-p.percent/ceiling*220;
  const add=(tag,attrs,text)=>{const el=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))el.setAttribute(k,v);if(text)el.textContent=text;svg.append(el);return el;};
  for(const v of [0,25,50,75,100]){const yy=y({percent:v});add('line',{x1:55,x2:right,y1:yy,y2:yy,stroke:'#d7e3e3'});add('text',{x:4,y:yy+5,fill:'#527073','font-size':14},v+'%');}
  series.forEach(({r,rows},i)=>{
   let previous;const path=rows.map(p=>{const gap=previous?(new Date(p.date)-new Date(previous.date))/86400000:Infinity;previous=p;return(gap>r.stale_after_days?'M':'L')+x(p).toFixed(1)+','+y(p).toFixed(1);}).join(' ');
   if(rows.length>1)add('path',{d:path,fill:'none',stroke:COLORS[r.id],'stroke-width':2.5,'stroke-dasharray':i%2?'7 3':'none','data-series':r.id});
   rows.forEach((p,index)=>{const dot=add('circle',{cx:x(p),cy:y(p),r:rows.length===1?5:2,fill:COLORS[r.id],'data-reservoir':r.id});const title=document.createElementNS(ns,'title');title.textContent=r.name+' · '+stamp(p.date)+': '+num(p.percent)+'%';dot.append(title);});
  });
  add('text',{x:55,y:299,fill:'#527073','font-size':14},stamp(first));add('text',{x:right,y:299,fill:'#527073','font-size':14,'text-anchor':'end'},stamp(last));$('chart').append(svg);
 }
 $('table-caption').textContent=all.length+' published readings in selected period';$('history-table').replaceChildren();
 for(const p of [...all].reverse()){const row=element('tr');row.append(element('td',p.r.name),element('td',stamp(p.date)),element('td',num(p.percent)+'%'));$('history-table').append(row);}
 $('download').disabled=!all.length;
}
function renderMap(){
 if(!data)return;
 if(!window.L){$('map-status').textContent='The map could not load. Reservoir readings and source links remain available below.';return;}
 if(!reservoirMap){
  reservoirMap=L.map('reservoir-map',{scrollWheelZoom:false});
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).on('tileerror',()=>{$('map-status').textContent='Some map tiles could not load. Reservoir markers and the selection buttons still work.';}).addTo(reservoirMap);
  $('map-reset').onclick=()=>{const locations=visibleReservoirs().map(r=>RESERVOIR_INFO[r.id]).filter(Boolean).map(r=>[r.lat,r.lon]);if(locations.length)reservoirMap.fitBounds(locations,{padding:[35,35],maxZoom:11});};
  $('map-reset').onclick();
 }
 for(const marker of Object.values(mapMarkers))reservoirMap.removeLayer(marker);mapMarkers={};
 $('map-list').replaceChildren();
 for(const r of visibleReservoirs()){
  const info=RESERVOIR_INFO[r.id];if(!info)continue;
  const popup=element('div');
  if(r.kind==='project'){popup.append(element('h3',r.name),element('p','Proposed · not operating'),element('p','Approximate proposed site; not an approved boundary.'));}
  else {popup.append(element('h3',r.name),element('p',r.latest?num(r.latest.percent)+'% full · measured '+stamp(r.latest.date):'No published reading'));
  popup.append(element('p',r.error?'Latest source check failed; showing saved data.':!r.latest?'No published reading':fresh(r)?'Within source freshness window':'Older reading'));
  popup.append(element('p',info.capacity?(info.approximate?'Approximate combined capacity: ':'Published capacity: ')+num(info.capacity)+' million litres':'Capacity not yet verified'));
  if(r.availability_note)popup.append(element('p',r.availability_note));
  if(info.source){const source=element('a','Capacity source');source.href=info.source;source.target='_blank';source.rel='noopener';popup.append(source,element('br'));}
  const history=element('button','View '+r.name+' history');history.type='button';history.onclick=()=>{$('reservoir').value=r.id;renderChart();$('history-title').scrollIntoView({behavior:'smooth'});};popup.append(history);const newsButton=element('button','News & works');newsButton.type='button';newsButton.onclick=()=>showReservoirNews(r.id);popup.append(element('br'),newsButton);
  }
  if(r.kind==='project'){const button=element('button','Project news & planning');button.type='button';button.onclick=()=>showReservoirNews(r.id);popup.append(button);}
  if(!mapMarkers[r.id]){mapMarkers[r.id]=L.marker([info.lat,info.lon],{title:r.name,alt:r.name+' reservoir',icon:L.divIcon({className:'reservoir-pin'+(r.kind==='project'?' project-pin':''),html:'<span></span>',iconSize:[28,28],iconAnchor:[14,14]})}).addTo(reservoirMap);}
  mapMarkers[r.id].bindPopup(popup);
  const button=element('button',r.name);button.type='button';button.onclick=()=>{reservoirMap.setView([info.lat,info.lon],11);mapMarkers[r.id].openPopup();};$('map-list').append(button);
 }
 $('map-reset').onclick();
}
function refreshArea(reset=false){
 const rows=visibleReservoirs();
 for(const id of ['reservoir','news-filter']){
  const control=$(id), selection=reset?'all':control.value;control.replaceChildren();
  const all=element('option','All in selected area');all.value='all';control.append(all);
  for(const r of rows.filter(r=>id!=='reservoir'||r.kind!=='project')){const option=element('option',r.name);option.value=r.id;control.append(option);}
  control.value=Array.from(control.options).some(o=>o.value===selection)?selection:'all';
 }
 $('covered').textContent=String(rows.length).padStart(2,'0');
 $('available').textContent=String(rows.filter(r=>r.latest).length).padStart(2,'0');
 $('recent').textContent=String(rows.filter(fresh).length).padStart(2,'0');
 const projects=rows.filter(r=>r.kind==='project').length;
 const notes={sussex:'', 'north-somerset':'Includes nearby supply reservoirs; Barrow is shown as a group.', oxford:'Farmoor 1 and 2 use one combined reading. White Horse is a proposed project, not an operating reservoir.',all:'Barrow and Farmoor are groups. Proposed projects have no storage readings.'};
 $('area-status').textContent=REGION_LABELS[activeRegion()]+': '+(rows.length-projects)+' reservoir entries'+(projects?' and '+projects+' proposed project':'')+'. '+notes[activeRegion()]+(rows.length?'':' The new area will appear after the updated collector runs.');
 const search=document.querySelector('.news-search');search.replaceChildren(element('span','Search the past day on Google:'));
 for(const r of rows){const a=element('a',r.name);a.href='https://www.google.com/search?'+new URLSearchParams({q:r.id==='whitehorse'?'"White Horse Reservoir" OR "Abingdon reservoir" OR SESRO':'"'+r.name+'"',tbs:'qdr:d'});a.target='_blank';a.rel='noopener noreferrer';search.append(a);}
 renderCards();renderChart();renderMap();drawNews();
}
async function load(){
 try{const response=await fetch('data/reservoirs.json',{cache:'no-store'});if(!response.ok)throw Error('HTTP '+response.status);const incoming=await response.json();if(!Array.isArray(incoming.reservoirs)||!incoming.generated_at)throw Error('Invalid data');data=incoming;
 $('checked').textContent=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(new Date(data.generated_at))+' UK';
 const overdue=Date.now()-new Date(data.generated_at).getTime()>36*3600000;const failed=data.reservoirs.some(r=>r.error);
 $('health').textContent=overdue?'Collection overdue':failed?'Some source checks failed':'Last collection completed';
 $('notice').textContent=overdue?'Automatic collection is overdue. These are saved readings; check the update workflow.':failed?'Some sources could not be refreshed. Last valid readings remain visible.':'Latest available supplier data. Weekly and periodic sources have different measurement dates.';
 refreshArea();renderNews(data);
 }catch(e){$('notice').textContent='Could not load updated data. '+(data?'Previously loaded readings remain visible.':'Please reload or use the source links below.');$('health').textContent='Dashboard refresh failed';}
}
try{const saved=localStorage.getItem('reservoir-area');if(Object.hasOwn(REGION_LABELS,saved))$('area').value=saved;}catch{}
$('area').onchange=()=>{try{localStorage.setItem('reservoir-area',activeRegion());}catch{}refreshArea(true);};$('reservoir').onchange=renderChart;$('period').onchange=renderChart;
$('download').onclick=()=>{const series=chartSeries();if(!series.length)return;const csv='reservoir,date,percent_full,source\n'+series.flatMap(r=>points(r).map(p=>[r.name,p.date,p.percent,r.source_url].join(','))).join('\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=element('a');a.href=url;a.download=($('reservoir').value==='all'?activeRegion()+'-reservoirs':selected().id)+'-readings.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
window.addEventListener('resize',()=>{if(data)renderChart();if(reservoirMap){reservoirMap.invalidateSize();$('map-reset').onclick();}});
load();setInterval(load,300000);
