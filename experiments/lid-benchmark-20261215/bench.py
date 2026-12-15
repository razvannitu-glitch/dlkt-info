"""Read-only LID experiment. No production verifier changes or network inference."""
import collections
import hashlib
import importlib.metadata
import json
from pathlib import Path
import resource
import sys
import tarfile
import time

TARGETS = ('id', 'ms', 'sw')
CORPUS = {'ind_Latn':'id','zsm_Latn':'ms','swh_Latn':'sw','eng_Latn':'en','tgl_Latn':'tl','jav_Latn':'jv','sun_Latn':'su','som_Latn':'so','ron_Latn':'ro','lug_Latn':'lg'}
MAX_BYTES = 4096

def digest(value):
    return hashlib.sha256(value).hexdigest()

def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'))

def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

def prepare(directory, archive):
    fixture = Path(__file__).with_name('pilot.json')
    source = read_json(fixture)
    rows = []
    def add(key, origin, expected, field, value, cohort):
        assert isinstance(value,str) and value.strip() and len(value.encode('utf-8')) <= MAX_BYTES, key
        rows.append(dict(key=key, origin=origin, expected=expected, field=field, text=value, cohort=cohort, sha256=digest(value.encode('utf-8')), bytes=len(value.encode('utf-8'))))
    for reading in source['readings']:
        locale=reading['locale']
        for index, pair in enumerate([reading, *reading.get('alternatives', [])]):
            for field in ('title','summary'):
                add(f'pilot:{locale}:{index}:{field}', 'pilot', locale, field, pair[field], 'disputed' if locale in TARGETS else 'control')
    assert len(rows)==78
    with tarfile.open(archive, 'r:gz') as tar:
        for label, expected in CORPUS.items():
            suffix=f'/devtest/{label}.devtest'
            members=[member for member in tar.getmembers() if member.name.endswith(suffix)]
            assert len(members)==1 and members[0].isfile() and 0 < members[0].size <= 1000000, label
            handle=tar.extractfile(members[0]); assert handle is not None
            lines=handle.read().decode('utf-8').splitlines()
            assert len(lines)==1012 and all(line.strip() for line in lines), label
            # Aligned evenly spaced cases, plus shortest full sentences per label. No truncation.
            aligned={i*len(lines)//60 for i in range(60)}
            shortest=set(sorted(range(len(lines)),key=lambda i:(len(lines[i]),i))[:40])
            for i in sorted(aligned|shortest):
                add(f'flores:{label}:{i+1}', 'flores', expected, 'sentence', lines[i], 'short' if i in shortest else 'aligned')
    # Ambiguity stress cases, never gold positives.
    for i, value in enumerate(['NASA Chandra MUSE', '570', '...', 'dan', 'yang', 'di', 'NASA: Chandra MUSE 570', 'The data are available. Hakuna taarifa zaidi.']):
        add(f'ambiguous:{i}', 'ambiguous', 'none', 'text', value, 'stress')
    assert len({row['key'] for row in rows})==len(rows)
    write_json(directory/'samples.json',rows)
    print('INPUTS',json.dumps({'pilot_sha256':digest(fixture.read_bytes()),'corpus_sha256':digest(archive.read_bytes()),'counts':dict(collections.Counter((row['origin'] for row in rows)))},sort_keys=True),flush=True)

def lingua(directory):
    from lingua import LanguageDetectorBuilder
    started=time.monotonic()
    detector=LanguageDetectorBuilder.from_all_languages().build()
    rows=read_json(directory/'samples.json')
    output={}
    for index,row in enumerate(rows):
        values=detector.compute_language_confidence_values(row['text'])
        top=[{'lang':item.language.iso_code_639_1.name.lower(),'score':item.value} for item in values[:2]]
        output[row['key']]=top
        if (index+1)%200==0: print('LINGUA_PROGRESS',index+1,flush=True)
    write_json(directory/'lingua.json',output)
    print('LINGUA_RESOURCE',json.dumps({'version':importlib.metadata.version('lingua-language-detector'),'seconds':round(time.monotonic()-started,2),'peak_rss_kib':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}),flush=True)

def report(directory):
    rows=read_json(directory/'samples.json')
    lingua_rows=read_json(directory/'lingua.json')
    cld_rows=read_json(directory/'cld3.json') if (directory/'cld3.json').exists() else None
    assert set(lingua_rows)=={row['key'] for row in rows}
    if cld_rows is not None: assert set(cld_rows)==set(lingua_rows)
    engines=('lingua','cld3','consensus') if cld_rows is not None else ('lingua',)
    def evaluate(row):
        lang=lingua_rows[row['key']]
        # Fixed exploratory thresholds, not calibrated acceptance policy.
        l=lang[0]['lang'] if len(lang)>=2 and lang[0]['score']>=0.90 and lang[0]['score']-lang[1]['score']>=0.60 else None
        if cld_rows is None: return {'lingua':l}
        cld=cld_rows[row['key']]
        c=cld['lang'] if cld['reliable'] is True and cld['score']>=0.90 else None
        return {'lingua':l,'cld3':c,'consensus':l if l==c else None}
    def metrics(subset):
        output={}
        for engine in engines:
            pairs=[(row['expected'],evaluate(row)[engine]) for row in subset]
            output[engine]={target:{'positive':sum(e==target for e,p in pairs),'correct':sum(e==target and p==target for e,p in pairs),'negative':sum(e!=target for e,p in pairs),'false_accepts':sum(e!=target and p==target for e,p in pairs), 'wrong_target':sum(e==target and p in TARGETS and p!=target for e,p in pairs)} for target in TARGETS}
        return output
    corpus=[row for row in rows if row['origin']=='flores']
    disputed=[row for row in rows if row['cohort']=='disputed']
    other=[row for row in rows if row['origin']=='pilot' and row['cohort']=='control']
    stress=[row for row in rows if row['origin']=='ambiguous']
    pairs={target:{engine:[] for engine in engines} for target in TARGETS}
    for target in TARGETS:
        for index in range(4):
            matching=[row for row in disputed if row['expected']==target and row['key'].startswith(f'pilot:{target}:{index}:')]
            assert len(matching)==2
            for engine in pairs[target]:
                if all(evaluate(row)[engine]==target for row in matching): pairs[target][engine].append(index)
    details=[{'key':row['key'],'sha256':row['sha256'],'bytes':row['bytes'],'lingua':lingua_rows[row['key']],'cld3':cld_rows[row['key']] if cld_rows is not None else None,'eligible':evaluate(row)} for row in disputed]
    result={'engines_executed':list(engines),'thresholds':{'lingua_top':0.90,'lingua_margin':0.60,'cld3_top':0.90,'cld3_reliable':True},'corpus_counts':dict(collections.Counter(row['expected'] for row in corpus)),'corpus':metrics(corpus),'short_corpus':metrics([row for row in corpus if row['cohort']=='short']),'pilot_controls':metrics(other),'ambiguity_stress':metrics(stress),'pilot_pairs':pairs,'pilot_fields':details,'status':'exploratory_only_no_production_change'}
    write_json(directory/'result.json',result)
    print('DLKT_LID_BENCHMARK_RESULT',json.dumps(result,ensure_ascii=False,separators=(',',':')),flush=True)

if __name__=='__main__':
    action=sys.argv[1]; directory=Path(sys.argv[2])
    if action=='prepare': prepare(directory,Path(sys.argv[3]))
    elif action=='lingua': lingua(directory)
    elif action=='report': report(directory)
    else: raise ValueError(action)
