"""Independent reference positions: JPL Horizons (Moon, Sun, planets) and astropy/ERFA (stars)."""
import json,csv,re,sys,urllib.parse,urllib.request,warnings
from concurrent.futures import ThreadPoolExecutor
warnings.filterwarnings('ignore')
cases=json.load(open('cases.json')); B={'Moon':301,'Sun':10,'Mercury':199,'Venus':299,'Mars':499,'Jupiter':599,'Saturn':699}
def q(a):
    (n,lat,lon,t),b=a
    p=dict(format='text',COMMAND=f"'{B[b]}'",OBJ_DATA="'NO'",MAKE_EPHEM="'YES'",EPHEM_TYPE="'OBSERVER'",CENTER="'coord@399'",COORD_TYPE="'GEODETIC'",SITE_COORD=f"'{lon},{lat},0'",TLIST=f"'{t[:19].replace('T',' ')}'",QUANTITIES="'4,10'",CSV_FORMAT="'YES'",APPARENT="'AIRLESS'",ANG_FORMAT="'DEG'")
    r=urllib.request.urlopen('https://ssd.jpl.nasa.gov/api/horizons.api?'+urllib.parse.urlencode(p),timeout=60).read().decode()
    m=re.search(r'\$\$SOE\n(.*?)\n',r)
    if not m: print(r[:800]); raise SystemExit
    f=[x.strip() for x in m.group(1).split(',')]
    return [n,b,float(f[3]),float(f[4]),float(f[5])]
with ThreadPoolExecutor(4) as ex: bodies=list(ex.map(q,[(c,b) for c in cases for b in B]))
from astropy.utils import iers; iers.conf.auto_download=False; iers.conf.iers_degraded_accuracy='warn'
from astropy.coordinates import SkyCoord,EarthLocation,AltAz; from astropy.time import Time; import astropy.units as u, numpy as np
rows=[r for r in csv.DictReader(open(sys.argv[1])) if r['id']!='0' and float(r['mag'])<=6.5]
rows.sort(key=lambda r:(float(r['mag']),float(r['ra']))); pick=rows[:200]
stars=[]
c=SkyCoord([float(r['ra'])*15 for r in pick]*u.deg,[float(r['dec']) for r in pick]*u.deg,pm_ra_cosdec=[float(r['pmra']) for r in pick]*u.mas/u.yr,pm_dec=[float(r['pmdec']) for r in pick]*u.mas/u.yr,distance=[max(.1,float(r['dist'])) for r in pick]*u.pc,obstime=Time('J2000'))
for n,lat,lon,t in cases:
    T=Time(t[:19]); a=c.apply_space_motion(T).transform_to(AltAz(obstime=T,location=EarthLocation(lon=lon*u.deg,lat=lat*u.deg,height=0*u.m),pressure=0*u.bar))
    stars.append([n,[[round(x,5),round(y,5)] for x,y in zip(a.az.deg,a.alt.deg)]])
json.dump({'bodies':bodies,'stars':stars,'names':[r['proper'] for r in pick]},open('reference.json','w'))
