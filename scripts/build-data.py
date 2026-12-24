"""Builds public/data. Run from a folder holding hyg/, geo/, lines/ and moon/ downloads (sources in CREDITS.md)."""
import csv,json,re,unicodedata,sys,os,math
import numpy as np
from PIL import Image
O=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','public','data'); os.makedirs(O,exist_ok=True)
# --- stars to mag 6.5
rows=[]
for r in csv.DictReader(open('hyg/hyg.csv')):
    if r['id']=='0' or not r['mag']: continue
    m=float(r['mag'])
    if m>6.5: continue
    rows.append((m,float(r['ra'])*15,float(r['dec']),float(r['pmra'] or 0),float(r['pmdec'] or 0),float(r['ci'] or .6),r['proper'],r['hip'],r['comp'],r['con'],r['bayer']))
rows.sort()
n=len(rows); print('stars',n)
# binary: ra u32, dec i32 (of 1e-7 deg*..), pm i16 x2 (mas/yr), mag u8, ci u8
ra=np.array([x[1] for x in rows]);de=np.array([x[2] for x in rows])
buf=(np.round(ra/360*(2**32-1)).astype('<u4').tobytes()+np.round(de/90*(2**31-1)).astype('<i4').tobytes()
 +np.clip(np.round([x[3] for x in rows]),-32767,32767).astype('<i2').tobytes()+np.clip(np.round([x[4] for x in rows]),-32767,32767).astype('<i2').tobytes()
 +np.round((np.array([x[0] for x in rows])+1.5)*30).astype('u1').tobytes()+np.clip(np.round((np.array([x[5] for x in rows])+.5)*100),0,255).astype('u1').tobytes())
open(O+'/stars.bin','wb').write(buf); print(len(buf))
names=[[i,x[6]] for i,x in enumerate(rows) if x[6] and x[0]<4.2]
L=json.load(open('lines/constellations.lines.json'));C=json.load(open('lines/constellations.json'))
lines={f['id']:[[[round(p[0],3),round(p[1],3)] for p in s] for s in f['geometry']['coordinates']] for f in L['features']}
seen=set();cons=[]
for f in C['features']:
    if f['id'] in lines and f['id'] not in seen:
        seen.add(f['id']); cons.append([f['properties']['name'],int(f['properties']['rank']),f['geometry']['coordinates'],lines[f['id']]])
print('cons',len(cons),len(names), set(lines)-seen)
json.dump({'names':names,'cons':cons},open(O+'/sky.json','w'),ensure_ascii=False,separators=(',',':'))
# --- moon
im=Image.open('moon/moon.jpg').convert('L');print(im.size); im.resize((1024,512),Image.LANCZOS).save(O+'/moon.jpg',quality=88)
# --- cities
def fold(s):
    s=unicodedata.normalize('NFD',s.lower()); s=''.join(c for c in s if not unicodedata.combining(c))
    s=s.translate(str.maketrans({'ı':'i','ł':'l','ø':'o','đ':'d','ß':'ss','æ':'ae','œ':'oe','ð':'d','þ':'th'}))
    return re.sub(r"[^\w]+",' ',re.sub(r"['’‘ʻʼ`´]",'',s)).strip()
adm={}
for l in open('geo/admin1CodesASCII.txt',encoding='utf8'):
    a=l.rstrip('\n').split('\t'); adm[a[0]]=a[1]
ctry={}
for l in open('geo/countryInfo.txt',encoding='utf8'):
    if l[0]!='#': a=l.split('\t'); ctry[a[0]]=a[4]
cs=[]
okscript=re.compile(r'^[a-z0-9 ]+$'); cyr=re.compile(r'^[\u0400-\u04ff0-9 ]+$')
for l in open('geo/cities1000.txt',encoding='utf8'):
    a=l.rstrip('\n').split('\t')
    if a[7] in('PPLX','PPLQ','PPLW','PPLH','PPLCH'): continue
    pop=int(a[14]); f=fold(a[1]); alts=[]
    lim=60 if pop>=500000 or a[8]=='UZ' else 24 if pop>=100000 else (6 if pop>=15000 else 0)
    if lim:
        s={f}
        for x in [a[2]]+a[3].split(','):
            g=fold(x)
            if len(x)<3 or g in s or x.isupper() or re.search(r'\d',x): continue
            if a[8]=='UZ' or okscript.match(g) or cyr.match(g):
                if okscript.match(g) and any(abs(len(g)-len(t))<=0 and sum(p!=q for p,q in zip(g,t))<=1 for t in s): continue
                s.add(g); alts.append(g)
        # keep a mix of scripts
        c=[x for x in alts if cyr.match(x)][:5]; o=[x for x in alts if not cyr.match(x)][:lim]
        alts=o+c
    cs.append((pop,a[1],a[8],adm.get(a[8]+'.'+a[10],''),float(a[4]),float(a[5]),a[17],alts))
cs.sort(key=lambda x:-x[0]); print('cities',len(cs))
tz=[];ti={};ad=[];ai={}
def ix(l,d,v):
    if v not in d: d[v]=len(l); l.append(v)
    return d[v]
def line(c):
    return '\t'.join([c[1],c[2],str(ix(ad,ai,c[3])),'%.3f'%c[4],'%.3f'%c[5],str(ix(tz,ti,c[6])),'|'.join(c[7])])
big=[c for c in cs if c[0]>=15000]; small=[c for c in cs if c[0]<15000]
b='\n'.join(map(line,big)); s='\n'.join(map(line,small))
open(O+'/cities-big.txt','w').write(b); open(O+'/cities-small.txt','w').write(s)
json.dump({'tz':tz,'adm':ad,'ctry':ctry},open(O+'/places.json','w'),ensure_ascii=False,separators=(',',':'))
home={}
for c in cs:
    home.setdefault(c[6],[c[1],c[2],round(c[4],3),round(c[5],3)])
json.dump(home,open(O+'/home.json','w'),ensure_ascii=False,separators=(',',':'))
print(len(tz),len(ad),len(big),len(home))
