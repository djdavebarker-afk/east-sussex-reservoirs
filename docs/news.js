'use strict';
let newsData=null;
function newsNode(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function newsDate(value){return value?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/London'}).format(new Date(value)):'Not supplied';}
function safeNewsURL(value){try{const u=new URL(value);return u.protocol==='https:'?u.href:null;}catch{return null;}}
function newsOld(row){const value=row.published_at||row.reviewed_at||row.first_seen;return value&&(Date.now()-new Date(value).getTime())>180*86400000;}
function newsNeedsReview(row){return row.kind==='reviewed'&&(row.review_needed||Date.now()-new Date(row.reviewed_at).getTime()>90*86400000);}
function showReservoirNews(id){document.getElementById('news-filter').value=id;document.getElementById('news-period').value='recent';drawNews();document.getElementById('news-title').scrollIntoView({behavior:'smooth',block:'start'});}
async function renderNews(payload){
 if(payload.news?.items){newsData=payload.news;drawNews();return;}
 try{const response=await fetch('news-seed.json',{cache:'no-store'});if(!response.ok)throw Error();newsData={...await response.json(),sources:[],checked_at:null};drawNews();}
 catch{document.getElementById('news-status').textContent='News could not be loaded. Reservoir readings remain available.';}
}
function drawNews(){
 if(!newsData)return;
 const filter=document.getElementById('news-filter').value,period=document.getElementById('news-period').value;
 const names=Object.fromEntries((data?.reservoirs||[]).map(r=>[r.id,r.name]));
 const ids=new Set(visibleReservoirs().map(r=>r.id));
 const withinArea=r=>(r.reservoirs||[]).some(id=>ids.has(id));
 const items=(newsData.items||[]).filter(r=>withinArea(r)&&(filter==='all'||r.reservoirs.includes(filter))&&(period==='all'||!newsOld(r))).sort((a,b)=>(b.reviewed_at||b.published_at||b.first_seen||'').localeCompare(a.reviewed_at||a.published_at||a.first_seen||''));
 const sources=(newsData.sources||[]).filter(s=>withinArea(s)&&(filter==='all'||s.reservoirs.includes(filter)));
 const failed=sources.filter(s=>s.error).length;
 let status=newsData.checked_at?'Sources last checked '+newsDate(newsData.checked_at)+'.':'Daily source checks will begin after the updated collector runs.';
 if(newsData.error)status+=' Last news collection failed; saved updates are shown.';
 else if(failed)status+=' '+failed+' source check'+(failed===1?'':'s')+' failed; coverage is incomplete.';
 if(newsData.checked_at&&Date.now()-new Date(newsData.checked_at).getTime()>48*3600000)status+=' News checks are overdue.';
 document.getElementById('news-status').textContent=status;
 const grid=document.getElementById('news-items');grid.replaceChildren();
 const reviewed=items.filter(r=>r.kind==='reviewed'&&!newsNeedsReview(r));
 if(!reviewed.length){grid.append(newsNode('p',filter==='all'?'No recent verified update in this view.':'No recent verified update for '+names[filter]+'. This does not mean there are no works or restrictions.','news-empty'));}
 for(const r of items){
  const card=newsNode('article',undefined,'news-card');
  const label=r.kind==='reviewed'?(newsNeedsReview(r)?'Summary needs review':'Reviewed summary'):r.kind==='news_report'?'News report · not reviewed':'Official link · not reviewed';
  card.append(newsNode('span',label,'badge'+(newsNeedsReview(r)?' old':'')),newsNode('p',r.reservoirs.map(id=>names[id]||id).join(' · ')+' / '+r.category,'news-meta'));
  card.append(newsNode('h3',r.title));
  if(r.summary)card.append(newsNode('p',r.summary));
  if(newsNeedsReview(r))card.append(newsNode('p','The source changed or this summary is over 90 days old. Check the original for the current position.','news-warning'));
  if(r.error)card.append(newsNode('p','Could not recheck this source; the summary has not been reverified.','news-warning'));
  const dates=newsNode('div',undefined,'news-dates');dates.append(newsNode('span','Published: '+newsDate(r.published_at)));
  if(r.reviewed_at)dates.append(newsNode('span','Summary reviewed: '+newsDate(r.reviewed_at)));
  else dates.append(newsNode('span','First found here: '+newsDate(r.first_seen)));
  if(r.checked_at)dates.append(newsNode('span','Source check attempted: '+newsDate(r.checked_at)));
  card.append(dates);
  const url=safeNewsURL(r.url);if(url){const link=newsNode('a',(r.kind==='news_report'?'Read report via Google News':'Read source')+' · '+r.publisher);link.href=url;link.target='_blank';link.rel='noopener noreferrer';card.append(link);}
  grid.append(card);
 }
 const list=document.getElementById('news-sources');list.replaceChildren();
 for(const s of sources){const li=newsNode('li');const url=safeNewsURL(s.url);if(url){const link=newsNode('a',s.publisher);link.href=url;link.target='_blank';link.rel='noopener noreferrer';li.append(link);}else li.append(document.createTextNode(s.publisher));li.append(document.createTextNode(s.error?' — check failed; open source directly':' — checked '+newsDate(s.checked_at)));list.append(li);}
 if(!sources.length)list.append(newsNode('li','Automatic source checks have not run yet.'));
}
document.getElementById('news-filter').addEventListener('change',drawNews);
document.getElementById('news-period').addEventListener('change',drawNews);
