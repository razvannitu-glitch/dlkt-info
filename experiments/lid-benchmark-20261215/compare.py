"""Compare frozen Lingua thresholds with the unchanged DLKT field verifier."""
from pathlib import Path
import collections
import json
import sys
from bench import read_json,write_json,TARGETS

def compare(directory):
    rows=read_json(directory/'samples.json')
    l=read_json(directory/'lingua.json'); b=read_json(directory/'baseline.json')
    assert set(l)==set(b)=={r['key'] for r in rows}
    engines=('existing','lingua','intersection')
    def accepts(row, target, engine):
        key=row['key']; existing=b[key][target]; values=l[key]
        assert type(existing) is bool
        lingua=len(values)>=2 and values[0]['lang']==target and values[0]['score']>=0.90 and values[0]['score']-values[1]['score']>=0.60
        return {'existing':existing,'lingua':lingua,'intersection':existing and lingua}[engine]
    def metrics(subset):
        result={}
        for engine in engines:
            result[engine]={}
            for target in TARGETS:
                positives=[r for r in subset if r['expected']==target]; negatives=[r for r in subset if r['expected']!=target]
                false=[r for r in negatives if accepts(r,target,engine)]
                result[engine][target]={'positive':len(positives),'correct':sum(accepts(r,target,engine) for r in positives),'negative':len(negatives),'false_accepts':len(false),'false_accept_language_counts':dict(collections.Counter(r['expected'] for r in false))}
        return result
    corpus=[r for r in rows if r['origin']=='flores']; controls=[r for r in rows if r['cohort']=='control']; disputed=[r for r in rows if r['cohort']=='disputed']; stress=[r for r in rows if r['origin']=='ambiguous']
    pairs={target:{engine:[i for i in range(4) if all(accepts(r,target,engine) for r in disputed if r['key'].startswith(f'pilot:{target}:{i}:'))] for engine in engines} for target in TARGETS}
    assert len(disputed)==24
    for target in TARGETS:
        for i in range(4): assert sum(r['key'].startswith(f'pilot:{target}:{i}:') for r in disputed)==2
    result={'corpus':metrics(corpus),'short_corpus':metrics([r for r in corpus if r['cohort']=='short']),'pilot_controls':metrics(controls),'ambiguity_stress':metrics(stress),'pilot_pairs':pairs,'status':'exploratory_field_benchmark_not_authoring_or_publication_acceptance'}
    write_json(directory/'comparison.json',result)
    print('DLKT_LID_BASELINE_COMPARISON',json.dumps(result,separators=(',',':')),flush=True)
if __name__=='__main__': compare(Path(sys.argv[1]))
