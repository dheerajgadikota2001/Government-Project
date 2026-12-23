"""Blender (pip install bpy): photographs one scanned tree from every side.  python bake.py <model> <size px> <samples> <az count> <elevations,deg> <out>
Colour under an even sky (so the sun can be put on later) and the direction each leaf faces, both with a clear background."""
import bpy, sys, math, os, pathlib, mathutils
HERE = pathlib.Path(__file__).resolve().parent; WORK = HERE.parents[2] / '.cache' / 'places' / 'shared'; (WORK / 'trees').mkdir(parents=True, exist_ok=True); os.chdir(WORK / 'trees')
name, px, spp, naz, els, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), [float(v) for v in sys.argv[5].split(',')], sys.argv[6]
pick = sys.argv[7] if len(sys.argv) > 7 else ''
bpy.ops.wm.read_factory_settings(use_empty=True)
if name == 'palm':
    sys.path.insert(0, str(HERE)); import palm; palm.palm()
else: bpy.ops.import_scene.gltf(filepath=str(WORK / f'ph/models/{name}/{name}.gltf'))
sc = bpy.context.scene
objs = [o for o in sc.objects if o.type == 'MESH']
print([(o.name, len(o.data.polygons), [round(v, 2) for v in o.dimensions]) for o in objs], flush=True)
if pick:
    for o in objs:
        if pick not in o.name: o.hide_render = True
    objs = [o for o in objs if pick in o.name]
lo = mathutils.Vector((1e9,)*3); hi = -lo
for o in objs:
    for c in o.bound_box:
        w = o.matrix_world @ mathutils.Vector(c)
        for i in range(3): lo[i] = min(lo[i], w[i]); hi[i] = max(hi[i], w[i])
print('bounds', lo, hi, flush=True)
size = hi - lo; mid = (lo + hi) / 2
R = max(math.hypot(size.x, size.y), size.z) * .5 * 1.02
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = spp; sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = .03
sc.cycles.max_bounces = 4; sc.cycles.transparent_max_bounces = 24; sc.cycles.use_denoising = False
sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = px; sc.render.threads_mode = 'FIXED'; sc.render.threads = int(os.environ.get('T', 2))
sc.render.use_persistent_data = True
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']; bg.inputs['Color'].default_value = (1, 1, 1, 1)
geo = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); ramp = nt.nodes.new('ShaderNodeMapRange')
ramp.inputs['From Min'].default_value = -.25; ramp.inputs['From Max'].default_value = .9; ramp.inputs['To Min'].default_value = .16; ramp.inputs['To Max'].default_value = 1.25
nt.links.new(geo.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], ramp.inputs['Value']); nt.links.new(ramp.outputs[0], bg.inputs['Strength'])
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 2 * R; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
cam.clip_end = 1000
vl = sc.view_layers[0]; vl.use_pass_normal = True
sc.use_nodes = True; ct = sc.node_tree; ct.nodes.clear(); rl = ct.nodes.new('CompositorNodeRLayers'); fo = ct.nodes.new('CompositorNodeOutputFile')
fo.base_path = out; fo.format.file_format = 'OPEN_EXR'; fo.format.color_depth = '16'; fo.format.color_mode = 'RGBA'; fo.file_slots.clear(); fo.file_slots.new('rgb_'); fo.file_slots.new('nor_')
ct.links.new(rl.outputs['Image'], fo.inputs[0]); ct.links.new(rl.outputs['Normal'], fo.inputs[1])
os.makedirs(out, exist_ok=True); k = 0
meta = open(f'{out}/meta.txt', 'w'); meta.write(f'{R} {size.x} {size.y} {size.z} {mid.z - lo.z}\n')
for el in els:
    for a in range(naz):
        az = 2 * math.pi * a / naz; e = math.radians(el)
        d = mathutils.Vector((math.sin(az) * math.cos(e), -math.cos(az) * math.cos(e), math.sin(e)))
        co.location = mid + d * (R * 4); co.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
        sc.frame_set(k); bpy.ops.render.render(write_still=False); meta.write(f'{k} {el} {math.degrees(az)} ' + ' '.join(f'{v:.5f}' for r in co.matrix_world.to_3x3() for v in r) + '\n'); meta.flush(); k += 1
print('done', name, flush=True)
