"""Packs avatar textures: colour atlas, normal atlas, and a mask of what may be recoloured (r top, g bottom, b skin, none = hair on the head)."""
import json,sys,os
import numpy as np
from PIL import Image, ImageFilter
D,UV,OUT=sys.argv[1:4]
W,H=768,1152
def load(n,s,m='RGB'): return Image.open(n).convert(m).resize(s,Image.LANCZOS)
sheet=[]
for av in json.load(open(UV)):
    n=av['name']; b=W; h=W//2; o=int(W*.4)
    col=Image.new('RGBA',(W,H),(128,128,128,255)); nor=Image.new('RGB',(W,H),(128,128,255))
    B=load(f'{D}/av/{n}_body_color.png',(b,b)); HD=load(f'{D}/av/{n}_head_color.png',(h,h)); p=f'{D}/av/{n}_opacity_color.png'; OP=load(p,(o,h),'RGBA') if os.path.exists(p) else Image.new('RGBA',(o,h))
    # grow hair colour under the transparent parts so edges do not go white
    a=np.asarray(OP).astype(float); w=a[...,3:]/255+1e-4
    g=lambda x:np.asarray(Image.fromarray(x.astype(np.uint8)).filter(ImageFilter.GaussianBlur(8))).astype(float)
    fill=np.stack([g(a[...,c]*w[...,0]) for c in range(3)],-1)/np.maximum(g(255*w[...,0]),1)[...,None]*255
    a[...,:3]=a[...,:3]*np.minimum(1,w*2)+np.clip(fill,0,255)*(1-np.minimum(1,w*2)); OP2=Image.fromarray(np.clip(a,0,255).astype(np.uint8),'RGBA')
    col.paste(B,(0,0)); col.paste(HD,(0,b)); col.paste(OP2,(W//2,b)); 
    for x in range(int(W*.93),W):
        for y in range(b,H): col.putpixel((x,y),(150,150,150,255))
    nor.paste(load(f'{D}/av/{n}_body_normal.png',(b,b)),(0,0)); nor.paste(load(f'{D}/av/{n}_head_normal.png',(h,h)),(0,b))
    # ---- rasterise bone and height into the atlas
    uv=np.array(av['uv']); T=np.array(av['tris']).reshape(-1,3); y=np.array(av['y']); bone=np.array(av['bone']); part=np.array(av['part']); X=np.abs(np.array(av['x']))
    px=uv*[W,H]; px[:,1]=H-px[:,1]
    M=np.full((H,W),-1); Y=np.zeros((H,W)); XX=np.zeros((H,W)); PT=np.full((H,W),-1)
    for t in T:
        p=px[t]; lo=np.floor(p.min(0)-1).astype(int).clip(0); hi=np.ceil(p.max(0)+1).astype(int); hi=np.minimum(hi,[W-1,H-1])
        if (hi-lo).max()>400 or (hi<=lo).any(): continue
        gx,gy=np.meshgrid(np.arange(lo[0],hi[0]+1)+.5,np.arange(lo[1],hi[1]+1)+.5)
        d=(p[1,1]-p[2,1])*(p[0,0]-p[2,0])+(p[2,0]-p[1,0])*(p[0,1]-p[2,1])
        if abs(d)<1e-9: continue
        l0=((p[1,1]-p[2,1])*(gx-p[2,0])+(p[2,0]-p[1,0])*(gy-p[2,1]))/d; l1=((p[2,1]-p[0,1])*(gx-p[2,0])+(p[0,0]-p[2,0])*(gy-p[2,1]))/d; l2=1-l0-l1
        m=(l0>-.3)&(l1>-.3)&(l2>-.3); r=gy[m].astype(int); c=gx[m].astype(int)
        L=np.stack([l0[m],l1[m],l2[m]],-1); M[r,c]=bone[t][L.argmax(1)]; Y[r,c]=L@y[t]; XX[r,c]=L@X[t]; PT[r,c]=part[t[0]]
    C=np.asarray(col.convert('RGB')).astype(float)/255; hsv=np.asarray(col.convert('RGB').convert('HSV')).astype(float)/255
    Hh,S,V=hsv[...,0],hsv[...,1],hsv[...,2]; body=PT==0; head=PT==1
    mx=X.max(); legs=np.isin(M,[0,14,15,16,17,18,19,20,21]); feet=np.isin(M,[16,17,20,21]); hands=np.isin(M,[9,13])
    ref=C[body&hands&(XX>.9*mx)]; tone=np.median(ref,0); print(n,'skin',tone.round(2),end=' ')
    nr=lambda c:c/(c.sum(-1,keepdims=True)+1e-3)
    lum=C.mean(-1); near=lambda k:(np.abs(nr(C)-nr(tone)).sum(-1)<k)&(lum>tone.mean()*.3)&(lum<tone.mean()*1.9)
    med=lambda m,k:np.asarray(Image.fromarray((m*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(k)))>127
    like=med(near(.2),7)
    # charts: triangles that share vertices belong together
    root=list(range(len(uv)))
    def find(i):
        while root[i]!=i: root[i]=root[root[i]]; i=root[i]
        return i
    for t in T:
        if part[t[0]]==0: i=find(t[0]); root[find(t[1])]=i; root[find(t[2])]=i
    comp=np.array([find(i) for i in range(len(uv))]); low={c:np.median(y[comp==c]) for c in set(comp)}; leg={c:np.isin(bone[comp==c],[14,15,18,19]).mean() for c in set(comp)}
    # merge charts that touch in the picture but not in the index: by where most of the chart sits
    CH=np.full((H,W),0.)
    for t in T:
        if part[t[0]]!=0: continue
        p=px[t]; lo=np.floor(p.min(0)).astype(int).clip(0); hi=np.minimum(np.ceil(p.max(0)).astype(int),[W-1,H-1])
        CH[lo[1]:hi[1]+1,lo[0]:hi[0]+1]=1 if leg[comp[t[0]]]>.35 else 0
    shorts=n=='Female_Adult_12'
    arms=np.isin(M,[7,8,9,11,12,13]); sleeve={'Female_Adult_17':.30,'Female_Adult_08':.30,'Male_Adult_16':.36,'Male_Adult_06':.44}.get(n,9)
    skin=body&(hands&(XX>.88*mx) | arms&like&(XX>sleeve) | ~arms&~legs&med(near(.11),7)&(Y>1.36) | (legs&~feet&like&(Y<.60) if shorts else False) | (feet&like if n=='Female_Adult_17' else False))
    skin=med(skin,5)
    shoe=body&~skin&(feet&(Y<.12)|(Y<.05)) | (body&~skin&(Y<.45) if shorts else False)
    bottom=med(body&~skin&~shoe&~arms&(CH>.5),3)
    top=body&~skin&~shoe&~bottom&(Y>.7)
    gy,gx=np.mgrid[0:H,0:W]; gx=gx/h; gy=(gy-b)/h
    face=((gx-.5)/.27)**2+((gy-.42)/.31)**2<1; neck=(gy>.60)&(gy<.82)
    hskin=head&like&(face|neck)&~((gx<.27)&(gy>.62)&(gy>1.02-gx))
    if n=='Male_Adult_12': hskin=head&(face|neck)&(lum>.13)&~((gx<.2)&(gy>.6))
    hskin=med(hskin,9)
    hairm=((PT==2)|head&~hskin&((gy<.62)|(gx>.27)&(PT==1)&(gy>.75)))&(gx<1.85)&(gy>=0)
    # eyes, brows and mouth sit inside the face and keep their own colour
    inner=((gx-.5)/.17)**2+((gy-.44)/.17)**2<1
    hairm&=~inner
    sm=lambda m,r:np.asarray(Image.fromarray((m*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)))
    mask=np.stack([np.maximum(sm(top,1),sm(hairm,3)*(gy>=0)),sm(bottom,1),np.maximum(sm(skin,1),sm(hskin,4))],-1).astype(np.uint8)
    avg=lambda m:(C[m].mean(0) if m.any() else np.array([.5]*3)).round(3).tolist()
    lm=lambda m:float((np.clip(C[m],0,1)**2.2@[.2126,.7152,.0722]).mean()) if m.any() else .2
    hair=hairm&(np.asarray(col)[...,3]>128)
    info=dict(top=lm(top),bottom=lm(bottom),skin=lm(body&hands&(XX>.9*mx)),hair=lm(hair)); print(info)
    k=n.lower().replace('_adult','')
    col.save(f'{OUT}/{k}.webp',quality=80,alpha_quality=60,method=6); nor.resize((W*2//3,H*2//3),Image.LANCZOS).save(f'{OUT}/{k}_n.webp',quality=75,method=6)
    Image.fromarray(mask).resize((W//2,H//2),Image.LANCZOS).save(f'{OUT}/{k}_m.webp',quality=70,method=6)
    json.dump(info,open(f'{OUT}/{k}.json','w'))
    s=Image.new('RGB',(W*2,H)); s.paste(col.convert('RGB'),(0,0)); s.paste(Image.fromarray(mask),(W,0)); sheet.append(s.resize((W//2,H//4)) if 0 else s.resize((W*2//3,H//3)))
q=Image.new('RGB',(sheet[0].width*4,sheet[0].height*2))
for i,s in enumerate(sheet): q.paste(s,(i%4*s.width,i//4*s.height))
q.save('mask.png')
