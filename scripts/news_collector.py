"""Daily, bounded official-source discovery. No paid APIs or generated summaries.

Reviewed summaries are edited in docs/news-seed.json. Discoveries are links only.
The news state lives inside reservoirs.json so the existing workflow saves it.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from hashlib import sha256
from html.parser import HTMLParser
import json
import re
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from urllib.parse import urljoin, urlsplit, urlunsplit, urlencode
from urllib.request import Request, urlopen

ALIASES = {'arlington': ['arlington'], 'ardingly': ['ardingly'], 'bewl': ['bewl'],
           'darwell': ['darwell'], 'powdermill': ['powdermill', 'powder mill'],
           'weirwood': ['weirwood', 'weir wood'],
           'farmoor':['farmoor'], 'whitehorse':['white horse reservoir','abingdon reservoir','south east strategic reservoir option','sesro'],
           'chewvalley':['chew valley'], 'blagdon':['blagdon lake','blagdon reservoir'],
           'cheddar':['cheddar reservoir'], 'barrow':['barrow reservoirs','barrow tanks','barrow gurney reservoirs']}
HOSTS = {'www.southeastwater.co.uk', 'www.southernwater.co.uk', 'waterresources.southernwater.co.uk',
         'www.dwi.gov.uk', 'www.gov.uk', 'news.google.com', 'www.bristolwater.co.uk','www.thames-sro.co.uk','thames-sro.co.uk','www.oxfordsailing.club'}
GOOGLE_NAMES={'farmoor':'Farmoor reservoir','whitehorse':'White Horse Reservoir','bewl':'Bewl Water','darwell':'Darwell reservoir','powdermill':'Powdermill reservoir','weirwood':'Weir Wood', 'chewvalley':'Chew Valley Lake','blagdon':'Blagdon Lake','cheddar':'Cheddar reservoir','barrow':'Barrow reservoirs'}
INDEXES = [
 ('Thames Water reservoir project','https://www.thames-sro.co.uk/projects/white-horse-reservoir-previously-known-as-south-east-strategic-reservoir-option-sesro/',['whitehorse']),
 ('Oxford Sailing Club news','https://www.oxfordsailing.club/news',['farmoor']),
 ('Bristol Water news','https://www.bristolwater.co.uk/news',['chewvalley','blagdon','cheddar','barrow']),
 ('Bristol Water updates','https://www.bristolwater.co.uk/our-blogs',['chewvalley','blagdon','cheddar','barrow']),
 ('South East Water news', 'https://www.southeastwater.co.uk/about/updates/news/', ['arlington','ardingly','bewl','weirwood']),
 ('South East Water works', 'https://www.southeastwater.co.uk/about/updates/improving-your-water-network/', ['arlington','ardingly','bewl','weirwood']),
 ('Southern Water news', 'https://www.southernwater.co.uk/latest-news/', ['bewl','darwell','powdermill','weirwood']),
 ('Drinking Water Inspectorate', 'https://www.dwi.gov.uk/water-companies/improvement-programmes/southern-water-improvement-programmes/', ['bewl','darwell','powdermill','weirwood'])]


def canonical(url):
    p = urlsplit(url)
    if p.scheme != 'https' or p.hostname not in HOSTS or p.username or p.port:
        return None
    return urlunsplit(('https', p.netloc, p.path if p.hostname=='news.google.com' else p.path.rstrip('/')+'/', '', ''))


def match_reservoirs(text):
    text = re.sub(r'[-_]+', ' ', text.lower())
    return [key for key, names in ALIASES.items() if any(re.search(r'\b'+re.escape(n)+r'\b',text) for n in names)]


def relevant_gov_title(title):
    # Reservoir names also occur in street addresses, company names and aircraft IDs.
    return bool(match_reservoirs(title) and re.search(r'\b(sesro|reservoir|drought|spillway|embankment|water treatment|water supply)\b', title, re.I))


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack=[];self.parts=[];self.main=[];self.links=[];self.anchor=None;self.title=[];self.published=None
    def handle_starttag(self, tag, attrs):
        attrs=dict(attrs)
        if tag not in {'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}:
            self.stack.append(tag)
        if tag=='meta' and attrs.get('property',attrs.get('name','')).lower() in {'article:published_time','datepublished','date'}:
            value=attrs.get('content','')[:10]
            try:
                datetime.strptime(value,'%Y-%m-%d');self.published=value
            except ValueError: pass
        if tag=='a': self.anchor={'url':attrs.get('href',''),'text':[]}
    def handle_endtag(self, tag):
        if tag=='a' and self.anchor:
            self.links.append((self.anchor['url'],' '.join(self.anchor['text'])));self.anchor=None
        if tag in self.stack:
            self.stack=self.stack[:len(self.stack)-1-self.stack[::-1].index(tag)]
    def handle_data(self, text):
        if any(t in self.stack for t in ('script','style','nav','footer','header','noscript')): return
        text=' '.join(text.split())
        if not text:return
        self.parts.append(text)
        if 'main' in self.stack or 'article' in self.stack:self.main.append(text)
        if 'title' in self.stack:self.title.append(text)
        if self.anchor:self.anchor['text'].append(text)
    def fingerprint(self):
        text=' '.join(self.main)
        # Some project sites put only their search dialog in <main>.
        if len(text)<100:text=' '.join(self.parts)
        if len(text)<100: raise ValueError('Source returned too little readable content')
        return sha256(text.encode()).hexdigest()


def fetch(url):
    if not canonical(url): raise ValueError('Unapproved source URL')
    req=Request(url,headers={'User-Agent':'SussexReservoirDashboard/1.0 (official-source news checks)'})
    with urlopen(req,timeout=15) as response:
        if not canonical(response.url):raise ValueError('Source redirected outside approved publishers')
        raw=response.read(4_000_001)
        if len(raw)>4_000_000:raise ValueError('Source exceeds size limit')
        return raw.decode('utf-8')


def check_page(url):
    try:
        page=Page();page.feed(fetch(url));fingerprint=page.fingerprint()
        return {'page':page,'hash':fingerprint,'error':None}
    except Exception as exc:
        return {'error':str(exc)[:200]}


def discover_index(source):
    publisher,url,coverage=source
    result=check_page(url);links=[]
    if not result['error']:
        for href,title in result['page'].links:
            target=canonical(urljoin(url,href));reservoirs=match_reservoirs(title)
            if not target or not reservoirs or len(title)<8:continue
            path=urlsplit(target).path
            if not any(segment in path for segment in ['/updates/news/','/improving-your-water-network/','/latest-news/','/improvement-programmes/','/news/','/our-blogs/']):continue
            if target==canonical(url):continue
            links.append({'url':target,'title':title[:240],'reservoirs':reservoirs,'publisher':publisher})
    return {'publisher':publisher,'url':url,'reservoirs':coverage,'error':result['error']},links


def discover_gov(key):
    query='"'+ALIASES[key][-1]+'"'
    url='https://www.gov.uk/api/search.json?'+urlencode({'q':query,'count':30,'order':'-public_timestamp','fields':'title,link,public_timestamp'})
    status={'publisher':'GOV.UK · '+key,'url':'https://www.gov.uk/search/all?'+urlencode({'keywords':query}), 'reservoirs':[key],'error':None}
    links=[]
    try:
        payload=json.loads(fetch(url))
        if not isinstance(payload.get('results'),list):raise ValueError('Unexpected GOV.UK search response')
        for result in payload['results']:
            title=result.get('title','');matched=match_reservoirs(title)
            target=canonical(urljoin('https://www.gov.uk',result.get('link','')))
            if key not in matched or not target or not relevant_gov_title(title):continue
            date=(result.get('public_timestamp') or '')[:10] or None
            links.append({'url':target,'title':title[:240],'reservoirs':matched,'publisher':'GOV.UK','published_at':date})
    except Exception as exc:status['error']=str(exc)[:200]
    return status,links


def parse_google_rss(raw, key):
    root=ET.fromstring(raw)
    if root.tag!='rss':raise ValueError('Unexpected Google News response')
    links=[]
    for item in root.findall('./channel/item')[:30]:
        title=item.findtext('title') or ''
        target=canonical(item.findtext('link') or '')
        source=item.find('source')
        publisher=source.text if source is not None and source.text else 'Publisher not supplied'
        if title.endswith(' - '+publisher):title=title[:-(len(publisher)+3)]
        matched=match_reservoirs(title)
        if key not in matched or not target:continue
        try:published=parsedate_to_datetime(item.findtext('pubDate')).astimezone(timezone.utc).date().isoformat()
        except (TypeError,ValueError,AttributeError):published=None
        links.append({'url':target,'title':title[:240],'reservoirs':matched,'publisher':publisher,
                      'published_at':published,'kind':'news_report','category':'News report'})
    return links


def discover_google(key):
    name=GOOGLE_NAMES[key]
    query=('("Weir Wood" OR Weirwood)' if key=='weirwood' else '("White Horse Reservoir" OR "Abingdon reservoir" OR SESRO)' if key=='whitehorse' else '"'+name+'"')+' when:7d'
    url='https://news.google.com/rss/search?'+urlencode({'q':query,'hl':'en-GB','gl':'GB','ceid':'GB:en'})
    status={'publisher':'Google News · '+name,'url':url.replace('/rss/search?','/search?'), 'reservoirs':[key],'error':None}
    try:return status,parse_google_rss(fetch(url),key)
    except Exception as exc:
        status['error']=str(exc)[:200];return status,[]


def review_state(seed, old, result, now):
    record={**old,**seed,'checked_at':now,'error':result['error']}
    if result['error']:return record
    baseline=old.get('reviewed_hash') if old.get('reviewed_at')==seed['reviewed_at'] else None
    # The first successful fetch establishes a comparison baseline; it does not re-review the prose.
    record['reviewed_hash']=baseline or result['hash']
    record['content_hash']=result['hash']
    record['review_needed']=record['reviewed_hash']!=result['hash']
    record['last_success_at']=now
    record['published_at']=seed.get('published_at') or result['page'].published
    return record


def collect_news(previous, seeds, now=None, force=False):
    now=now or datetime.now(timezone.utc)
    previous=previous or {}
    seed_digest=sha256(json.dumps({'seeds':seeds,'indexes':INDEXES,'aliases':ALIASES,'google':GOOGLE_NAMES},sort_keys=True).encode()).hexdigest()
    if not force and previous.get('checked_at') and previous.get('seed_digest')==seed_digest:
        if now-datetime.fromisoformat(previous['checked_at'])<timedelta(hours=24):return previous
    stamp=now.isoformat(timespec='seconds')
    old={canonical(x['url']):x for x in previous.get('items',[])}
    sources=[];discovered={}
    tasks=[('index',s) for s in INDEXES]+[('gov',key) for key in ALIASES]+[('google',key) for key in GOOGLE_NAMES]
    def discover(task):return {'index':discover_index,'gov':discover_gov,'google':discover_google}[task[0]](task[1])
    with ThreadPoolExecutor(max_workers=5) as pool:
        for status, links in pool.map(discover,tasks):
            status['checked_at']=stamp
            past=next((s for s in previous.get('sources',[]) if s['url']==status['url']),{})
            status['last_success_at']=past.get('last_success_at') if status['error'] else stamp
            sources.append(status)
            for link in links:discovered[canonical(link['url'])]=link
    records={url:dict(row) for url,row in old.items() if row.get('kind')!='reviewed' and (row.get('publisher')!='GOV.UK' or relevant_gov_title(row.get('title','')))}
    for row in discovered.values():
        url=canonical(row['url'])
        if old.get(url,{}).get('kind')=='reviewed':continue
        records[url]={**records.get(url,{}),**row,'id':sha256(url.encode()).hexdigest()[:16],
            'kind':row.get('kind','discovered'),'category':row.get('category','Official link'),'first_seen':old.get(url,{}).get('first_seen',stamp),
            'last_seen':stamp,'summary':None}
    with ThreadPoolExecutor(max_workers=5) as pool:
        results=list(pool.map(check_page,[s['url'] for s in seeds]))
    for seed,result in zip(seeds,results):
        url=canonical(seed['url']);records[url]=review_state(seed,old.get(url,{}),result,stamp)
    # Retain prior headlines; old items are shown under the archive filter, not labelled as new.
    deduplicated={}
    for row in records.values():
        key=(row.get('publisher','').casefold(),re.sub(r'\W+',' ',row['title'].casefold()).strip())
        previous_row=deduplicated.get(key)
        if not previous_row or row.get('kind')=='reviewed':deduplicated[key]=row
    rows=sorted(deduplicated.values(),key=lambda r:(r.get('reviewed_at') or r.get('published_at') or r.get('first_seen','')),reverse=True)
    return {'checked_at':stamp,'seed_digest':seed_digest,'items':rows,'sources':sources,
            'error_count':sum(bool(s['error']) for s in sources)+sum(bool(r.get('error')) for r in rows if r['kind']=='reviewed')}
