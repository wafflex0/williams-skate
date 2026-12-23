# Site folder -> page folder: world data in two bundles, stable names, small loader in index.html.
import glob,json,os,re,sys
d=sys.argv[1]; a=d+'/assets/'
names=sorted(n for n in os.listdir(a) if re.search(r'_(bin|json)-.{8}\.(bin|json)$',n)); idx={}; packs=[b'',b'']
for n in sorted(names,key=lambda n:-os.path.getsize(a+n)):
    k=min((0,1),key=lambda i:len(packs[i])); b=open(a+n,'rb').read(); idx[n]=[k,len(packs[k]),len(b)]; packs[k]+=b; os.remove(a+n)
for k,b in enumerate(packs): open(f'{a}campus-data-{k}.bin','wb').write(b); print('pack',k,len(b)/1e6)
h=open(d+'/index.html').read()
for ext,new in(('js','game.js'),('css','game.css')):
    p=glob.glob(a+'index-*.'+ext)[0]; os.rename(p,a+new); h=h.replace(os.path.basename(p),new)
s='''<script>{ // campus data files are bundled in two parts; hand each one out as if it were its own file
const parts=%s, whole={}, real=window.fetch.bind(window);
const load=(k)=>whole[k]??=real('./assets/campus-data-'+k+'.bin').then((r)=>{if(!r.ok)throw new Error('Could not load the campus ('+r.status+')');return r.arrayBuffer();});
window.fetch=(url,o)=>{const p=parts[String(url.url??url).split('/').pop()];return p?load(p[0]).then((b)=>new Response(b.slice(p[1],p[1]+p[2]))):real(url,o);};
}</script>
'''%json.dumps(idx,separators=(',',':'))
i=h.index('<script type="module"'); open(d+'/index.html','w').write(h[:i]+s+h[i:])
fs=[os.path.relpath(os.path.join(r,n),d) for r,_,ns in os.walk(d) for n in ns]; print(len(fs),'files'); print(' '.join(sorted(fs)))
