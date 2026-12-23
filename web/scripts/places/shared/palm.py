"""A coconut palm, built leaf by leaf: bent trunk with ring marks, 30 fronds, about 7,000 leaflets, nuts. Used by bake.py as model `palm`."""
import bpy, math, random, mathutils
V = mathutils.Vector
def palm(seed=3):
    rnd = random.Random(seed); H = 11.5
    def mat(n, c, tr=0, c2=None, rough=.7):
        m = bpy.data.materials.new(n); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new('ShaderNodeOutputMaterial'); d = nt.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = (*c, 1)
        if c2:
            oi = nt.nodes.new('ShaderNodeAttribute'); oi.attribute_name = 'tone'; mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = (*c, 1); mx.inputs[7].default_value = (*c2, 1); nt.links.new(oi.outputs['Fac'], mx.inputs[0]); nt.links.new(mx.outputs[2], d.inputs[0])
        if tr:
            t = nt.nodes.new('ShaderNodeBsdfTranslucent'); s = nt.nodes.new('ShaderNodeMixShader'); s.inputs[0].default_value = tr
            if c2: nt.links.new(mx.outputs[2], t.inputs[0])
            else: t.inputs[0].default_value = (*c, 1)
            nt.links.new(d.outputs[0], s.inputs[1]); nt.links.new(t.outputs[0], s.inputs[2]); nt.links.new(s.outputs[0], o.inputs[0])
        else: nt.links.new(d.outputs[0], o.inputs[0])
        return m
    vs, fs, tone = [], [], []
    def quad(a, b, c, d, t):
        i = len(vs); vs.extend([a, b, c, d]); fs.append((i, i+1, i+2, i+3)); tone.append(t)
    path = lambda f: V((1.5 * f ** 1.8, .35 * math.sin(f * 2.1), H * f))
    # trunk
    tv, tf = [], []; N, M = 90, 14
    for i in range(N + 1):
        f = i / N; c = path(f); r = .17 - .05 * f + .16 * math.exp(-f * 22) + (.012 if i % 2 else 0)
        for j in range(M): a = 2 * math.pi * j / M; tv.append(c + V((math.cos(a) * r, math.sin(a) * r, 0)))
        if i:
            for j in range(M): k = (i - 1) * M; tf.append((k + j, k + (j + 1) % M, k + M + (j + 1) % M, k + M + j))
    top = path(1)
    for n in range(32):
        az = n * 2.39996 + rnd.uniform(-.2, .2); young = n / 32                                 # old leaves hang, young ones stand
        rise = math.radians(-38 + 112 * young + rnd.uniform(-7, 7)); L = rnd.uniform(4.2, 5.2) * (1 - .25 * max(0, young - .75) * 4 * .5); droop = rnd.uniform(1.0, 1.5) * (1.15 - .5 * young)
        d0 = V((math.cos(az), math.sin(az), 0)); side = V((-math.sin(az), math.cos(az), 0)); p = top + V((0, 0, .1)); ang = rise; S = 46; tn = rnd.random() * .5 + (.5 if young < .12 else 0)
        for i in range(S):
            f = i / S; st = L / S; dirn = d0 * math.cos(ang) + V((0, 0, 1)) * math.sin(ang); q = p + dirn * st; up = (dirn.cross(side)).normalized() * -1
            w = .035 * (1 - f) + .008; quad(p - side * w, p + side * w, q + side * w * .97, q - side * w * .97, .9)
            if f > .10:
                ll = (.95 * math.sin(min(1, (f - .06) * 1.35) * math.pi * .92 + .12) + .12) * L / 4.8
                for s in (-1, 1):
                    for h in (0, .5):
                        o = p.lerp(q, h); fall = rnd.uniform(.35, .95) + .5 * f; out = (side * s * .86 + dirn * (.45 + .5 * f)).normalized(); tw = rnd.uniform(-.25, .25)
                        prev = o; pw = .024; an = 0.0; wd = (dirn * .9 + up * (.35 + tw)).normalized()
                        for k in range(3):
                            an += fall * .42; dd = (out * math.cos(an) + V((0, 0, -1)) * math.sin(an)).normalized(); nx = prev + dd * (ll / 3) ; nw = [.027, .02, .003][k]
                            quad(prev - wd * pw, prev + wd * pw, nx + wd * nw, nx - wd * nw, min(1, tn + rnd.uniform(0, .25))); prev, pw = nx, nw
            p = q; ang -= droop / S * (.5 + 1.3 * f)
    me = bpy.data.meshes.new('leaves'); me.from_pydata(vs, [], fs); at = me.attributes.new('tone', 'FLOAT', 'FACE'); at.data.foreach_set('value', tone); me.materials.append(mat('leaf', (.055, .105, .022), .35, (.17, .20, .06))); lo = bpy.data.objects.new('palm_leaves', me); bpy.context.scene.collection.objects.link(lo)
    mt = bpy.data.meshes.new('trunk'); mt.from_pydata(tv, [], tf); mt.materials.append(mat('bark', (.24, .20, .155))); to = bpy.data.objects.new('palm_trunk', mt); bpy.context.scene.collection.objects.link(to)
    for i in range(11):
        a = i * 2.4; bpy.ops.mesh.primitive_uv_sphere_add(radius=.13, location=top + V((math.cos(a) * .3, math.sin(a) * .3, -.32 - .1 * (i % 3))), segments=12, ring_count=8); b = bpy.context.object; b.data.materials.append(mat('nut', (.16, .17, .05)))
