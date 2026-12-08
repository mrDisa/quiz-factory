"""Refresh the checked-in, explicitly dated Wikimedia fixtures (TLS verified by curl)."""
import json, subprocess, pathlib, concurrent.futures
ROOT=pathlib.Path(__file__).resolve().parents[1]/'data'
def get(url):
 return json.loads(subprocess.check_output(['curl','--fail','-sSL','--max-time','30','-A','QuizFoundry/0.1 educational-prototype',url]))
def fetch(name):
 s=get('https://en.wikipedia.org/api/rest_v1/page/summary/'+name)
 e=get('https://www.wikidata.org/wiki/Special:EntityData/'+s['wikibase_item']+'.json')
 (ROOT/(s['wikibase_item']+'.json')).write_text(json.dumps(e,ensure_ascii=False,indent=2))
 return s
if __name__=='__main__':
 top=get('https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/2026/12/06')
 (ROOT/'top.json').write_text(json.dumps(top,ensure_ascii=False,indent=2))
 ss=list(concurrent.futures.ThreadPoolExecutor(max_workers=3).map(fetch,['Amanda_Seyfried','Michael_Caine','Ansel_Adams']))
 (ROOT/'summaries.json').write_text(json.dumps(ss,ensure_ascii=False,indent=2))
 for summary in ss:
  ext='.png' if summary['wikibase_item']=='Q123351' else '.jpg'
  dest=ROOT.parent/'web'/('portrait-'+summary['wikibase_item']+ext)
  subprocess.run(['curl','--fail','-sSL','--max-time','30',summary['thumbnail']['source'],'-o',str(dest)],check=True)
 props=['P31','P27','P19','P106','P57','P136','P364','P495','P50','P175','P86','P69','P166']
 ids=set()
 for s in ss:
  e=json.loads((ROOT/(s['wikibase_item']+'.json')).read_text())['entities'][s['wikibase_item']]
  for p in props:
   for c in e.get('claims',{}).get(p,[]):
    v=c.get('mainsnak',{}).get('datavalue',{}).get('value',{})
    if isinstance(v,dict) and 'id' in v and c.get('rank')!='deprecated':
     ids.add(v['id']); break
 def label(q):
  e=get('https://www.wikidata.org/wiki/Special:EntityData/'+q+'.json')['entities'][q]
  return q,e.get('labels',{}).get('ru',e.get('labels',{}).get('en',{'value':q}))['value']
 labels=dict(concurrent.futures.ThreadPoolExecutor(max_workers=4).map(label,ids))
 (ROOT/'labels.json').write_text(json.dumps(labels,ensure_ascii=False,indent=2))
 print('Saved',len(ss),'summaries and',len(labels),'labels')
