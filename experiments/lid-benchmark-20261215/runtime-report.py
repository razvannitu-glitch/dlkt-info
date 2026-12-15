import collections,json,sys
from pathlib import Path
from bench import read_json,TARGETS

def main(d):
 rows=read_json(d/'glot_samples.json');r=read_json(d/'runtime.json');assert set(r)=={x['key'] for x in rows}
 def accepts(row,t,engine):return r[row['key']][t][engine] is True
 def metrics(subset):
  result={}
  for engine in ('existing','candidate','union'):
   result[engine]={}
   for t in TARGETS:
    pos=[row for row in subset if row['expected']==t];neg=[row for row in subset if row['expected']!=t];bad=[row for row in neg if accepts(row,t,engine)]
    result[engine][t]={'correct':sum(accepts(row,t,engine) for row in pos),'positive':len(pos),'false_accepts':len(bad),'negative':len(neg),'false_accept_labels':dict(collections.Counter(row['expected'] for row in bad))}
  return result
 groups={'nearby':[row for row in rows if row['origin']=='flores' and not row['expected'].startswith('other:')],'broad':[row for row in rows if row['expected'].startswith('other:')],'controls':[row for row in rows if row['cohort']=='control'],'stress':[row for row in rows if row['origin']=='ambiguous']}
 disputed=[row for row in rows if row['cohort']=='disputed'];pairs={t:{engine:[i for i in range(4) if all(accepts(row,t,engine) for row in disputed if row['key'].startswith(f'pilot:{t}:{i}:'))] for engine in ('existing','candidate','union')} for t in TARGETS}
 for t in TARGETS:
  for i in range(4):assert sum(row['key'].startswith(f'pilot:{t}:{i}:') for row in disputed)==2
 result={'metrics':{name:metrics(group) for name,group in groups.items()},'pilot_pairs':pairs,'status':'exact_runtime_field_probe_not_publication_acceptance'}
 print('RUNTIME_COMPARISON',json.dumps(result,separators=(',',':')),flush=True)
 (d/'runtime-report.json').write_text(json.dumps(result),encoding='utf-8')
if __name__=='__main__':main(Path(sys.argv[1]))
