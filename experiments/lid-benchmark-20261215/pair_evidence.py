"""Independent lexical evidence for Indonesian/Malay. Exploratory, not serving authorization.
Train only on aligned FLORES dev; held-out devtest and disputed pilot never set weights.
"""
from collections import Counter
import json, math, re, sys, tarfile, unicodedata
from pathlib import Path
from bench import read_json

LANG={'id':'ind_Latn','ms':'zsm_Latn'}
MIN_DOCS=4; WEIGHT=math.log(4); MIN_WORDS=3; MIN_TOTAL=math.log(100)

def tokens(value):
    return set(w for w in re.findall(r'[^\W\d_]+',unicodedata.normalize('NFC',value).lower(),re.UNICODE) if len(w)>=3)

def features(word):
    return ['w:'+word]+[f'p:{word[:n]}' for n in (3,4,5) if len(word)>n]+[f's:{word[-n:]}' for n in (3,4,5) if len(word)>n]

def train(archive,holdout):
    counts={}; sizes={};dedup_removed={}
    with tarfile.open(archive,'r:gz') as tar:
        for lang,label in LANG.items():
            members=[m for m in tar.getmembers() if m.name.endswith(f'/dev/{label}.dev')]
            assert len(members)==1 and members[0].isfile() and 0<members[0].size<=1_000_000
            f=tar.extractfile(members[0]);assert f is not None
            lines=f.read().decode('utf-8').splitlines();assert len(lines)==997
            valid=sorted(set(s for s in lines if s not in holdout));sizes[lang]=len(valid);dedup_removed[lang]=len(lines)-len(valid)
            assert len(valid)>=900
            c=Counter()
            for line in valid:c.update({f for w in tokens(line) for f in features(w)})
            counts[lang]=c
    weights={}
    # Laplace-style document-frequency ratio. No target-conditioned inference, no pilot training.
    for feature in set(counts['id'])|set(counts['ms']):
        a,b=counts['id'][feature],counts['ms'][feature]
        if max(a,b)<MIN_DOCS:continue
        weight=math.log(((a+0.5)/(sizes['id']+1))/((b+0.5)/(sizes['ms']+1)))
        if abs(weight)>=WEIGHT:weights[feature]=max(-4,min(4,weight))
    print('PAIR_TRAIN',json.dumps({'dev_rows':sizes,'dedup_removed':dedup_removed,'retained_features':len(weights),'thresholds':{'feature_min_docs':MIN_DOCS,'min_log_ratio':WEIGHT,'distinct_words':MIN_WORDS,'min_total':MIN_TOTAL,'no_opposing_words':True,'glot_min_score':0.80,'glot_ratio':3}},separators=(',',':')),flush=True)
    return weights

def word_weight(word,weights):
    exact=weights.get('w:'+word)
    if exact is not None:return exact
    affixes=[weights[f] for f in features(word)[1:] if f in weights]
    if not affixes or (min(affixes)<0<max(affixes)):return 0.0
    return max(affixes,key=abs)

def evidence(row,weights,target):
    sign=1 if target=='id' else -1
    signed=[sign*word_weight(w,weights) for w in tokens(row['text'])]
    supports=[v for v in signed if v>=WEIGHT]
    contradicts=sum(v<=-WEIGHT for v in signed)
    return {'support_words':len(supports),'opposing_words':contradicts,'sum':round(sum(supports),4),'accept':len(supports)>=MIN_WORDS and contradicts==0 and sum(supports)>=MIN_TOTAL}

def run(directory,archive):
    rows=read_json(directory/'glot_samples.json'); glot=read_json(directory/'full.json');assert set(glot)=={r['key'] for r in rows}
    holdout={r['text'] for r in rows};weights=train(archive,holdout)
    def accepts(r,target):
        scores=glot[r['key']]
        return len(scores)>=2 and scores[0]['label']==LANG[target] and scores[0]['score']>=0.80 and scores[0]['score']>=3*scores[1]['score'] and evidence(r,weights,target)['accept']
    def metrics(subset):
        o={}
        for target in LANG:
            pos=[r for r in subset if r['expected']==target]; neg=[r for r in subset if r['expected']!=target]; bad=[r for r in neg if accepts(r,target)]
            o[target]={'positive':len(pos),'correct':sum(accepts(r,target) for r in pos),'negative':len(neg),'false_accepts':len(bad),'false_accept_labels':dict(Counter(r['expected'] for r in bad))}
        return o
    groups={'full_nearby':[r for r in rows if r['origin']=='flores' and not r['expected'].startswith('other:')],'broad':[r for r in rows if r['expected'].startswith('other:')],'controls':[r for r in rows if r['cohort']=='control'],'stress':[r for r in rows if r['origin']=='ambiguous']}
    disputed=[r for r in rows if r['cohort']=='disputed' and r['expected'] in LANG]
    pairs={target:[i for i in range(4) if all(accepts(r,target) for r in disputed if r['key'].startswith(f'pilot:{target}:{i}:'))] for target in LANG}
    for target in LANG:
        for i in range(4):assert sum(r['key'].startswith(f'pilot:{target}:{i}:') for r in disputed)==2
    result={'metrics':{name:metrics(group) for name,group in groups.items()},'pilot_pairs':pairs,'pilot_fields':[{'key':r['key'],'evidence':evidence(r,weights,r['expected']),'glot_top':glot[r['key']][0] if glot[r['key']] else None,'combined_accept':accepts(r,r['expected'])} for r in disputed],'status':'exploratory_lexical_corroboration_not_production'}
    print('PAIR_CORROBORATION',json.dumps(result,separators=(',',':')),flush=True)
if __name__=='__main__':run(Path(sys.argv[1]),Path(sys.argv[2]))
