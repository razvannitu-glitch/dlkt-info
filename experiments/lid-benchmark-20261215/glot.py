"""Offline comparison, frozen corpus and thresholds. No publishing or production change."""
import collections
import hashlib
import json
import math
from pathlib import Path
import resource
import sys
import tarfile
import time
import unicodedata
from bench import CORPUS, TARGETS, read_json, write_json

LABELS = {'id':'ind_Latn','ms':'zsm_Latn','sw':'swh_Latn'}
THRESHOLDS = {'strict':(0.90,6.0),'very_strict':(0.95,10.0)}
EXPECTED_MODEL_SHA = {'small':'06d94ea931b765b3da0d569c4bdde83684378817cbc6c4f5aceafe85f12cc948','full':'c964997a5e23b495f19412fa3236dcd35840a1f72184e7fe19eda9445adfec32'}
MAX_BYTES=4096

def sha256_file(p):
    with p.open('rb') as src: return hashlib.file_digest(src,'sha256').hexdigest()

def sample(directory,archive):
    rows=read_json(directory/'samples.json')
    assert len(rows)==1043 and len(set(r['key'] for r in rows))==1043
    frozen={r['key'] for r in rows if r['origin']=='flores'}
    assert len(frozen)==957
    full=[]; broad=[]
    with tarfile.open(archive,'r:gz') as tar:
        members=sorted((m for m in tar.getmembers() if m.isfile() and '/devtest/' in m.name and m.name.endswith('.devtest')),key=lambda m:m.name)
        assert len(members)>=200
        seen=set()
        for member in members:
            label=Path(member.name).name.removesuffix('.devtest')
            assert label not in seen and 0<member.size<=1000000;seen.add(label)
            if label not in CORPUS and label in LABELS.values(): raise AssertionError(label)
            f=tar.extractfile(member);assert f is not None
            lines=f.read().decode('utf-8').splitlines();assert len(lines)==1012 and all(line.strip() for line in lines),label
            indices=range(len(lines)) if label in CORPUS else [i*len(lines)//5 for i in range(5)]
            shortest=set(sorted(range(len(lines)),key=lambda i:(len(lines[i]),i))[:40]) if label in CORPUS else set()
            for i in indices:
                value=lines[i]; key=f'flores:{label}:{i+1}'
                assert value.strip() and len(value.encode('utf-8'))<=MAX_BYTES,key
                row={'key':key,'expected':CORPUS.get(label,'other:'+label),'origin':'flores','field':'sentence','cohort':'short' if i in shortest else 'aligned', 'text':value,'bytes':len(value.encode('utf-8')),'sha256':hashlib.sha256(value.encode('utf-8')).hexdigest()}
                (full if label in CORPUS else broad).append(row)
    assert len(full)==10120 and set(CORPUS)<=seen
    assert frozen<={r['key'] for r in full}
    # Verify the exact prior sample really matches the full-corpus fields.
    full_by_key={r['key']:r for r in full}
    for r in rows:
        if r['origin']=='flores':assert r['sha256']==full_by_key[r['key']]['sha256'] and r['expected']==full_by_key[r['key']]['expected']
    all_rows=full+broad+[r for r in rows if r['origin']!='flores']
    assert len({r['key'] for r in all_rows})==len(all_rows)
    write_json(directory/'glot_samples.json',all_rows)
    write_json(directory/'prior_keys.json',sorted(frozen))
    print('GLOT_INPUTS',json.dumps({'prior_corpus':len(frozen),'full_nearby_corpus':len(full),'broad_controls':len(broad),'other_language_labels':len(seen)-len(CORPUS),'pilot_and_stress':len(rows)-len(frozen),'archive_sha256':sha256_file(archive)}),flush=True)

def classify(directory,version,model_path):
    import fasttext
    model_digest=sha256_file(model_path)
    if version != 'quantized': assert model_digest==EXPECTED_MODEL_SHA[version]
    else: assert 0<model_path.stat().st_size<=130_000_000
    started=time.monotonic(); model=fasttext.load_model(str(model_path))
    all_labels=set(model.get_labels());assert len(all_labels)>=2500
    assert all('__label__'+v in all_labels for v in LABELS.values()),sorted(all_labels.intersection({'__label__'+v for v in LABELS.values()}))
    rows=read_json(directory/'glot_samples.json'); out={}; invalid=collections.Counter(); examples=[]
    for r in rows:
        text=unicodedata.normalize('NFC',r['text']).replace('\r',' ').replace('\n',' ').strip()
        labels,values=model.predict(text,k=3)
        scores=[{'label':str(label).removeprefix('__label__'),'score':float(score)} for label,score in zip(labels,values)]
        reason = 'missing_runner_up' if len(scores)<2 else 'invalid_score' if not all(math.isfinite(x['score']) and 0<=x['score']<=1.001 for x in scores) else None
        if reason is not None:
            invalid[reason]+=1
            if len(examples)<10: examples.append({'key':r['key'],'reason':reason,'labels_returned':len(scores)})
            out[r['key']]=[]  # preserve denominator, explicit abstention; never authorize malformed output
        else: out[r['key']]=scores
    write_json(directory/(version+'.json'),out)
    print('GLOT_RESOURCE',json.dumps({'version':version,'labels':len(all_labels),'model_sha256':model_digest,'fields':len(rows),'invalid_outputs':dict(invalid),'invalid_examples':examples,'seconds':round(time.monotonic()-started,3),'peak_rss_kib':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}),flush=True)

def report(directory,versions):
    rows=read_json(directory/'glot_samples.json'); prior=set(read_json(directory/'prior_keys.json'))
    results={v:read_json(directory/(v+'.json')) for v in versions};keys={r['key'] for r in rows}
    assert all(set(m)==keys for m in results.values())
    def accept(r,engine,threshold,target):
        scores=results[engine][r['key']]; minimum,ratio=THRESHOLDS[threshold]
        return len(scores)>=2 and scores[0]['label']==LABELS[target] and scores[0]['score']>=minimum and scores[0]['score']>=ratio*scores[1]['score']
    def metrics(subset,engine,threshold):
        output={}
        for target in TARGETS:
            positives=[r for r in subset if r['expected']==target]; negatives=[r for r in subset if r['expected']!=target]
            false=[r for r in negatives if accept(r,engine,threshold,target)]
            output[target]={'positive':len(positives),'correct':sum(accept(r,engine,threshold,target) for r in positives),'negative':len(negatives),'false_accepts':len(false),'false_accept_labels':dict(collections.Counter(r['expected'] for r in false))}
        return output
    nearby=[r for r in rows if r['origin']=='flores' and not r['expected'].startswith('other:')]; broad=[r for r in rows if r['expected'].startswith('other:')]; disputed=[r for r in rows if r['cohort']=='disputed']; controls=[r for r in rows if r['cohort']=='control'];stress=[r for r in rows if r['origin']=='ambiguous']
    groups={'prior': [r for r in nearby if r['key'] in prior], 'full_nearby':nearby,'short_nearby':[r for r in nearby if r['cohort']=='short'],'broad':broad,'pilot_controls':controls,'stress':stress}
    output={}
    for engine in versions:
        for threshold in THRESHOLDS:
            pair_results={}
            for target in TARGETS:
                pair_results[target]=[]
                for i in range(4):
                    fields=[r for r in disputed if r['key'].startswith(f'pilot:{target}:{i}:')];assert len(fields)==2
                    if all(accept(r,engine,threshold,target) for r in fields):pair_results[target].append(i)
            output[f'{engine}:{threshold}']={**{name:metrics(group,engine,threshold) for name,group in groups.items()},'pilot_pairs':pair_results}
    report={'invalid_outputs':{engine:sum(len(scores)<2 for scores in results[engine].values()) for engine in versions},'thresholds':THRESHOLDS,'models':versions,'metrics':output,'pilot_fields':[{'key':r['key'],'sha256':r['sha256'],'scores':{engine:results[engine][r['key']] for engine in versions}} for r in disputed],'status':'exploratory_not_publication_acceptance'}
    write_json(directory/'glot_result.json',report)
    print('GLOT_BENCHMARK_RESULT',json.dumps(report,separators=(',',':'),ensure_ascii=False),flush=True)

if __name__=='__main__':
    action=sys.argv[1]; directory=Path(sys.argv[2])
    if action=='sample':sample(directory,Path(sys.argv[3]))
    elif action=='classify':classify(directory,sys.argv[3],Path(sys.argv[4]))
    elif action=='report':report(directory,sys.argv[3:])
    else:raise ValueError(action)
