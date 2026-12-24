"""Copies the photographs all places share into the site under names that change with their contents, and lists them."""
import hashlib,json,pathlib
W=pathlib.Path(__file__).resolve().parents[3]; S=W/'.cache/places/shared/shared'; D=W/'public/3d/s'; D.mkdir(parents=True,exist_ok=True)
N=dict(sky='sky-l',skySmall='sky-s',skyClose='sky-x',skyCloseSmall='sky-m',ground='ground-l',groundSmall='ground-s',trees='trees-l',treesSmall='trees-s',leans='trees-l-n',leansSmall='trees-s-n',treesClose='trees-x',treesCloseSmall='trees-m',leansClose='trees-x-n',leansCloseSmall='trees-m-n',grass='grass-l',grassSmall='grass-s')
got={}
# the light files are baked by scripts/places/light.py; they stay as they are
for k in ('Sky','Room'):
    f=sorted(D.glob(f'light-{k.lower()}-*.bin'))
    if f: got[f'light{k}']=f[-1].name
for k,f in N.items():
    b=(S/f'{f}.webp').read_bytes(); n=f"{f}-{hashlib.sha256(b).hexdigest()[:8]}.webp"; (D/n).write_bytes(b); got[k]=n; print(k,len(b)//1024,'KB')
for f in D.iterdir():
    if f.name not in got.values(): f.unlink()
kinds=json.load(open(S/'trees.json'))
(W/'src/three/scenes/places/shared.gen.ts').write_text("// Made by the scripts in scripts/places/shared. Do not edit by hand.\n// The photographs every real place shares (public/3d/s): sky, grain of the ground, trees. A name changes with its contents.\nexport const SHARED = "+json.dumps(got,indent=2).replace('"',"'")+"\n\n/** Each kind of tree: how broad it is for its height, and for each of the three heights it was photographed from, half its\n *  width, half its height, and where the middle of the photograph lies from the foot. All for a tree one unit tall. */\nexport const TREES: { kinds: { name: string; wide: number; rects: number[][] }[] } = "+json.dumps({'kinds':kinds}).replace('"',"'")+"\n",encoding='utf-8')
