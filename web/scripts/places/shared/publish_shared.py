"""Copies the photographs all places share into the site under names that change with their contents, and lists them."""
import hashlib,json,pathlib
from PIL import Image
W=pathlib.Path(__file__).resolve().parents[3]; S=W/'.cache/places/shared/shared'; D=W/'public/3d/s'; D.mkdir(parents=True,exist_ok=True)
N=dict(sky='sky-l',skySmall='sky-s',skyClose='sky-x',skyCloseSmall='sky-m',ground='ground-l',groundSmall='ground-s',trees='trees-l',treesSmall='trees-s',leans='trees-l-n',leansSmall='trees-s-n',treesClose='trees-x',treesCloseSmall='trees-m',leansClose='trees-x-n',leansCloseSmall='trees-m-n',grass='grass-l',grassSmall='grass-s',
  land='land',landSmall='land-s',near='near-l',nearSmall='near-s',crowns='crowns.bin',crownLeaves='crowns-l',crownLeans='crowns-l-n',bark='bark-l',stones='stones-l',stoneLeans='stones-l-n',stoneFar='stones-r.png',
  crownLeavesSmall='crowns-s',crownLeansSmall='crowns-s-n',barkSmall='bark-s',stonesSmall='stones-s',stoneLeansSmall='stones-s-n')
# a phone gets the crowns, the bark and the stones at half the size
for l,q in (('crowns-l',58),('crowns-l-n',58),('bark-l',56),('stones-l',76),('stones-l-n',80)):
    im=Image.open(S/f'{l}.webp'); im.resize((im.width//2,im.height//2),Image.BOX).save(S/f"{l.replace('-l','-s')}.webp",'WEBP',quality=q,alpha_quality=50,method=6,exact=True)
got={}
# the light files are baked by scripts/places/light.py; they stay as they are
for k in ('Sky','Room'):
    f=sorted(D.glob(f'light-{k.lower()}-*.bin'))
    if f: got[f'light{k}']=f[-1].name
for k,f in N.items():
    f,_,x=f.partition('.'); x=x or 'webp'; b=(S/f'{f}.{x}').read_bytes(); n=f"{f}-{hashlib.sha256(b).hexdigest()[:8]}.{x}"; (D/n).write_bytes(b); got[k]=n; print(k,len(b)//1024,'KB')
for f in D.iterdir():
    if f.name not in got.values(): f.unlink()
kinds=json.load(open(S/'trees.json'))
(W/'src/three/scenes/places/shared.gen.ts').write_text("// Made by the scripts in scripts/places/shared. Do not edit by hand.\n// The photographs every real place shares (public/3d/s): sky, grain of the ground, trees. A name changes with its contents.\nexport const SHARED = "+json.dumps(got,indent=2).replace('"',"'")+"\n\n/** Each kind of tree: how broad it is for its height, and for each of the three heights it was photographed from, half its\n *  width, half its height, and where the middle of the photograph lies from the foot. All for a tree one unit tall. */\nexport const TREES: { kinds: { name: string; wide: number; rects: number[][] }[] } = "+json.dumps({'kinds':kinds}).replace('"',"'")+"\n",encoding='utf-8')
