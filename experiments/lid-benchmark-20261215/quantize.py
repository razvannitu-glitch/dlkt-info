"""Bounded post-training compression; no retraining, no label filtering."""
import hashlib,json,resource,sys,time
from pathlib import Path
import fasttext

source=Path(sys.argv[1]); target=Path(sys.argv[2])
with source.open('rb') as f: digest=hashlib.file_digest(f,'sha256').hexdigest()
assert digest=='c964997a5e23b495f19412fa3236dcd35840a1f72184e7fe19eda9445adfec32'
start=time.monotonic(); model=fasttext.load_model(str(source)); labels=set(model.get_labels());assert len(labels)==2580
# Eight coordinates per subquantizer; retain the entire dictionary and every label.
model.quantize(qout=False,cutoff=0,retrain=False,dsub=8,qnorm=True,thread=2,verbose=0)
assert model.is_quantized() and set(model.get_labels())==labels
model.save_model(str(target)); size=target.stat().st_size
with target.open('rb') as f: digest=hashlib.file_digest(f,'sha256').hexdigest()
assert 0<size<=65_000_000, size
print('GLOT_QUANTIZED',json.dumps({'sha256':digest,'bytes':size,'labels':len(labels),'seconds':round(time.monotonic()-start,2),'peak_rss_kib':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,'dsub':8,'qnorm':True,'cutoff':0,'retrain':False}),flush=True)
