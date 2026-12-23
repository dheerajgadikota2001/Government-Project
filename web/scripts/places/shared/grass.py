"""Eight clumps of real grass, put together from scanned tufts and photographed from the side: four tall and dry, four short."""
import bpy, sys, math, os, pathlib, random, mathutils
WORK = pathlib.Path(__file__).resolve().parents[3] / '.cache' / 'places' / 'shared'; (WORK / 'trees').mkdir(parents=True, exist_ok=True); os.chdir(WORK / 'trees')
OUT = os.path.abspath('b_grass'); os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
for n in ('grass_medium_02', 'grass_medium_01'): bpy.ops.import_scene.gltf(filepath=str(WORK / f'ph/models/{n}/{n}.gltf'))
src = {o.name: o for o in sc.objects if o.type == 'MESH'}
for o in src.values(): o.hide_render = True; o.location = (0, 0, -50)
def pick(*keys): return [o for k, o in src.items() if any(k.startswith(x) for x in keys)]
tall = pick('grass_medium_02_c', 'grass_medium_02_d', 'grass_medium_02_e'); short = pick('grass_medium_02_a', 'grass_medium_02_b', 'grass_medium_02_c', 'grass_medium_01_large', 'grass_medium_01_small')
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 48; sc.cycles.max_bounces = 4; sc.cycles.transparent_max_bounces = 32
sc.render.film_transparent = True; sc.render.resolution_x = 768; sc.render.resolution_y = 384; sc.render.threads_mode = 'FIXED'; sc.render.threads = 1
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']; bg.inputs[0].default_value = (1, 1, 1, 1)
geo = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); rp = nt.nodes.new('ShaderNodeMapRange'); rp.inputs[1].default_value = -.2; rp.inputs[2].default_value = .9; rp.inputs[3].default_value = .12; rp.inputs[4].default_value = 1.4
nt.links.new(geo.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], rp.inputs[0]); nt.links.new(rp.outputs[0], bg.inputs['Strength'])
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 2.4; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'
# eight clumps, each a handful of tufts leaning out from one middle, as grass grows
cam.ortho_scale = 1.3; sc.render.resolution_x = sc.render.resolution_y = 512
for k in range(8):
    rnd = random.Random(40 + k); new = []; high = k < 4; n = [7, 11, 5, 14][k % 4]; rad = [.13, .22, .10, .27][k % 4]
    for i in range(n if high else n * 3):
        o = rnd.choice(tall if high else short); c = bpy.data.objects.new(f't{k}_{i}', o.data); s = rnd.uniform(1.5, 2.6) if high else rnd.uniform(1.2, 2.0); r = rad * (1.25 if not high else 1) * math.sqrt(rnd.random()); a = rnd.uniform(0, 6.283)
        c.scale = (s, s, s * rnd.uniform(.85, 1.15) * (1.15 - .5 * r / max(rad, .01))); c.rotation_euler = (-math.sin(a) * r * .9, math.cos(a) * r * .9, rnd.uniform(0, 6.28)); c.location = (math.cos(a) * r, math.sin(a) * r, -.015); sc.collection.objects.link(c); new.append(c)
    e = math.radians(14); d = mathutils.Vector((0, -math.cos(e), math.sin(e))); co.location = mathutils.Vector((0, 0, .55)) + d * 6; co.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    sc.render.filepath = f'{OUT}/clump_{k:04d}.exr'; bpy.ops.render.render(write_still=True)
    for c in new: bpy.data.objects.remove(c)
    print('clump', k, flush=True)
