"""Downloads the open (CC0) models, photographs and sky from Poly Haven:  python get.py model jacaranda_tree | tex dirt_aerial_03 | sky kloofendal_48d_partly_cloudy_puresky"""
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
if sys.argv[1]=='model': [model(a) for a in sys.argv[2:]]
elif sys.argv[1]=='sky': curl(files(sys.argv[2])['tonemapped']['url'],'sky/tm.jpg')
else: [tex(a) for a in sys.argv[2:]]
