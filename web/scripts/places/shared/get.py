"""Downloads the open (CC0) models, photographs and sky from Poly Haven, and six open drone photographs of land from OpenAerialMap (CC BY 4.0):
python get.py model jacaranda_tree | tex dirt_aerial_03 | sky kloofendal_48d_partly_cloudy_puresky | drone"""
import os, pathlib
WORK = pathlib.Path(__file__).resolve().parents[3] / '.cache' / 'places' / 'shared'; WORK.mkdir(parents=True, exist_ok=True); (WORK / 'ph').mkdir(exist_ok=True); os.chdir(WORK / 'ph')      # everything below is kept there
import json, subprocess, sys
UA='apfactcheck-site-research/1.0'
def curl(u,o):
    if os.path.exists(o) and os.path.getsize(o)>0: return
    pathlib.Path(o).parent.mkdir(parents=True,exist_ok=True); subprocess.run(['curl','-s','--retry','3','-A',UA,'-o',o,u],check=True)
def files(a):
    f=f'files/{a}.json'; curl(f'https://api.polyhaven.com/files/{a}',f); return json.load(open(f))
def model(a,res='1k'):
    g=files(a)['gltf'][res]['gltf']; base=f'models/{a}'; curl(g['url'],f'{base}/{a}.gltf')
    for k,v in g['include'].items(): curl(v['url'],f'{base}/{k}')
    print(a, round(sum(os.path.getsize(os.path.join(d,x)) for d,_,fs in os.walk(base) for x in fs)/1e6),'MB',flush=True)
def tex(a,res='1k',maps=('Diffuse','nor_gl','Displacement','AO')):
    d=files(a)
    for m in maps:
        if m in d and res in d[m]:
            e=d[m][res]; k='jpg' if 'jpg' in e else 'png'; curl(e[k]['url'],f'tex/{a}_{m}.{k}')
    print(a,[m for m in maps if m in d],flush=True)
# land as it lies in and near Andhra Pradesh, photographed from some hundred metres up; who took each is said in the README
DRONE={'kadiri':'us-east-1.amazonaws.com/66a221f2908b0f0001cd94c6/0/66a221f2908b0f0001cd94c7','sada':'us-east-1.amazonaws.com/685624e7e319ef725277456f/0/685624e7e319ef7252774570','parigi':'us-east-1.amazonaws.com/683d35b4cc247a2d8791e95d/0/683d35b4cc247a2d8791e95e',
 'solar':'amazonaws.com/604217f65d60ec00051bba5b/0/604217f65d60ec00051bba5c','raichur24':'us-east-1.amazonaws.com/690b09acf30af1193ef08cde/0/690b09acf30af1193ef08cdf','raichur25':'us-east-1.amazonaws.com/69493c8084a859b011c94266/0/69493c8084a859b011c94267'}
if sys.argv[1]=='drone': [curl(f'https://oin-hotosm-temp.s3.{u}.tif',f'../drone/{n}.tif') for n,u in DRONE.items()]
elif sys.argv[1]=='model': [model(a) for a in sys.argv[2:]]
elif sys.argv[1]=='sky': curl(files(sys.argv[2])['tonemapped']['url'],'sky/tm.jpg')
else: [tex(a) for a in sys.argv[2:]]
