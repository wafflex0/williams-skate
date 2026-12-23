# Make the built site uploadable: unpack .gz data and point the script at the new names.
import glob,gzip,os,sys
d=sys.argv[1]; js=glob.glob(d+'/assets/*.js'); src={p:open(p,encoding='utf8').read() for p in js}
n=0
for p in glob.glob(d+'/assets/*.gz'):
    b=os.path.basename(p); new=b[:-3].replace('.','_')+('.json' if '.json' in b else '.bin')
    raw=gzip.open(p).read(); open(d+'/assets/'+new,'wb').write(raw); os.remove(p)
    hit=0
    for k in src: hit+=src[k].count(b); src[k]=src[k].replace(b,new)
    assert hit, b; n+=1
for k,v in src.items(): open(k,'w',encoding='utf8').write(v)
print('unpacked',n)
