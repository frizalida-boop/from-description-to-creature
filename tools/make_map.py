# Generates the world prop library: assets/map.glb
# Run:  blender --background --factory-startup --python tools/make_map.py
# Each prop is an Empty "prop__<name>" at the origin, base on the ground (y = 0), meshes as children.
# Material names tell the game how to treat them: bark, needles, leaves, stone, moss, cap (glows, tinted
# per zone), stem, crystal (glows), ruin, gold, reed, berrybush.
import bpy, bmesh, math, os, random
import numpy as np
from mathutils import Vector, noise

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'map.glb')
bpy.ops.wm.read_factory_settings(use_empty=True)
coll = bpy.context.scene.collection
random.seed(11)

def G(x, y, z):
    return Vector((x, -z, y))

# ---------------------------------------------------------------- textures
N = 256
rng = np.random.default_rng(3)
def upsample(a, px):
    # bilinear, tileable
    n = a.shape[0]
    t = (np.arange(n * px) / px)
    i0 = np.floor(t).astype(int) % n; i1 = (i0 + 1) % n; f = t - np.floor(t)
    f = f * f * (3 - 2 * f)
    rows = a[i0] * (1 - f)[:, None] + a[i1] * f[:, None]
    return rows[:, i0] * (1 - f)[None, :] + rows[:, i1] * f[None, :]
def blur(a, k):
    for _ in range(k):
        a = (a + np.roll(a, 1, 0) + np.roll(a, -1, 0) + np.roll(a, 1, 1) + np.roll(a, -1, 1)) / 5
    return a
def nz(px, k=None):
    return blur(upsample(rng.random((N // px, N // px)), px), k if k is not None else 2)
def n01(a): return (a - a.min()) / (a.max() - a.min() + 1e-9)

def t_bark():
    a = rng.random((N, N))
    for _ in range(20): a = (a + np.roll(a, 1, 0) + np.roll(a, 2, 0)) / 3
    a = n01(a)
    grooves = n01(np.sin(np.arange(N)[None, :] / N * np.pi * 18 + n01(nz(32)) * 5))
    return n01(a * 0.5 + grooves * 0.5)
def t_stone():
    a = n01(nz(64)) * 0.5 + n01(nz(16)) * 0.3 + n01(nz(4, 1)) * 0.2
    return n01(a - (np.abs(n01(nz(32)) - 0.5) < 0.015) * 0.4)
def t_leaf():
    return n01(n01(nz(8, 2)) * 0.6 + n01(nz(32)) * 0.4)
def t_brick():
    a = n01(nz(16)) * 0.5 + 0.5
    y, x = np.mgrid[0:N, 0:N]
    row = (y // 32)
    mortar = ((y % 32) < 3) | (((x + (row % 2) * 32) % 64) < 3)
    return n01(a - mortar * 0.5)
def t_smooth():
    return n01(nz(64)) * 0.4 + 0.6
def t_spots():
    # белые крапины на шляпке
    a = n01(nz(64)) * 0.15 + 0.85
    y, x = np.mgrid[0:N, 0:N]
    r2 = np.random.default_rng(9)
    for _ in range(40):
        cx, cy, rr = r2.integers(0, N), r2.integers(0, N), r2.integers(5, 12)
        d = ((x - cx + N // 2) % N - N // 2) ** 2 + ((y - cy + N // 2) % N - N // 2) ** 2
        a = np.where(d < rr * rr, 3.2, a)
    return a / 3.2
def t_rings():
    # годичные кольца на срезе
    y, x = np.mgrid[0:N, 0:N]
    d = np.sqrt(((x % 128) - 64.0) ** 2 + ((y % 128) - 64.0) ** 2)
    return n01(0.6 + 0.4 * np.sin(d * 0.9 + n01(nz(16)) * 3) + n01(nz(32)) * 0.3)

def img(name, arr, normal=False):
    im = bpy.data.images.new(name, N, N, alpha=False)
    if normal:
        dx = np.roll(arr, -1, 1) - np.roll(arr, 1, 1); dy = np.roll(arr, -1, 0) - np.roll(arr, 1, 0)
        n = np.dstack([-dx * 3, -dy * 3, np.ones_like(arr)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
        rgb = n * 0.5 + 0.5; im.colorspace_settings.name = 'Non-Color'
    else:
        v = 0.5 + 0.5 * arr; rgb = np.dstack([v, v, v])
    im.pixels.foreach_set(np.dstack([rgb, np.ones((N, N))]).astype(np.float32).ravel())
    im.file_format = 'PNG'; im.pack()
    return im

def mat(name, color, rough=0.8, tex=None, metal=0.0, emit=None, alpha=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if tex is not None:
        arr = tex()
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img('tex_' + name, arr)
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        mix.inputs[6].default_value = (*color, 1)
        nt.links.new(t.outputs['Color'], mix.inputs[7])
        nt.links.new(mix.outputs[2], b.inputs['Base Color'])
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img('nrm_' + name, arr, True)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = 1.0
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha
        try: m.surface_render_method = 'BLENDED'
        except Exception: pass
    return m

M = {
    'bark': mat('bark', (0.16, 0.11, 0.09), 0.95, t_bark),
    'needles': mat('needles', (0.05, 0.13, 0.12), 0.9, t_leaf),
    'leaves': mat('leaves', (0.07, 0.15, 0.1), 0.85, t_leaf),
    'deadwood': mat('deadwood', (0.2, 0.18, 0.17), 0.95, t_bark),
    'stone': mat('stone', (0.22, 0.23, 0.27), 0.95, t_stone),
    'moss': mat('moss', (0.08, 0.17, 0.09), 1.0, t_leaf),
    'cap': mat('cap', (0.9, 0.9, 0.9), 0.5, t_smooth),
    'stem': mat('stem', (0.34, 0.34, 0.36), 0.7, t_smooth),
    'crystal': mat('crystal', (0.45, 0.7, 0.95), 0.08, None, 0.1, emit=(0.25, 0.5, 1.0), alpha=0.85),
    'ruin': mat('ruin', (0.3, 0.29, 0.31), 0.9, t_brick),
    'gold': mat('gold', (0.55, 0.42, 0.2), 0.35, None, 0.9),
    'reed': mat('reed', (0.12, 0.16, 0.08), 0.8),
    'berrybush': mat('berrybush', (0.06, 0.16, 0.08), 0.85, t_leaf),
    'snow': mat('snow', (0.55, 0.6, 0.7), 0.7, t_smooth),
    'clay': mat('clay', (0.33, 0.22, 0.14), 0.95, t_stone),
    'grass': mat('grass', (0.1, 0.22, 0.08), 0.85),
    'kelp': mat('kelp', (0.06, 0.2, 0.12), 0.7),
    'fruitleaves': mat('fruitleaves', (0.09, 0.2, 0.08), 0.85, t_leaf),
    'twig': mat('twig', (0.25, 0.18, 0.11), 0.95, t_bark),
    # карточки листвы: прозрачность и рисунок листьев добавляет игра (по имени материала)
    'leafcard': mat('leafcard', (0.12, 0.25, 0.1), 0.9),
    'needlecard': mat('needlecard', (0.07, 0.17, 0.13), 0.9),
    'vine': mat('vine', (0.1, 0.17, 0.07), 0.9),
    'vineleaf': mat('vineleaf', (0.1, 0.24, 0.08), 0.9),
    'shroomcap': mat('shroomcap', (0.62, 0.1, 0.06), 0.55, t_spots),
    'shroomtan': mat('shroomtan', (0.45, 0.3, 0.17), 0.7, t_smooth),
    'shroomstem': mat('shroomstem', (0.75, 0.72, 0.64), 0.8, t_smooth),
    'bracket': mat('bracket', (0.42, 0.3, 0.16), 0.85, t_rings),
    'cutwood': mat('cutwood', (0.42, 0.3, 0.18), 0.9, t_rings),
}

# ---------------------------------------------------------------- helpers
UID = [0]
def un(b):
    UID[0] += 1; return '%s__u%d' % (b, UID[0])

def box_uv(me, s=0.6):
    bm = bmesh.new(); bm.from_mesh(me)
    uv = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        n = f.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            c = l.vert.co
            l[uv].uv = ((c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y))
            l[uv].uv = (l[uv].uv[0] * s, l[uv].uv[1] * s)
    bm.to_mesh(me); bm.free()

def to_obj(name, bm, m, parent, smooth=True, uvs=0.6):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    box_uv(me, uvs)
    if smooth: me.shade_smooth()
    else: me.shade_flat()
    ob = bpy.data.objects.new(un(name), me); coll.objects.link(ob)
    me.materials.append(M[m]); ob.parent = parent
    return ob

def displace(bm, amp, freq, seed=0, squash=1.0, up_only=False):
    off = Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    for v in bm.verts:
        d = noise.noise(v.co * freq + off)
        n = v.normal if v.normal.length > 0 else v.co.normalized()
        v.co += n * d * amp
        v.co.z *= squash

def blob(name, m, parent, loc, radius, sub=2, amp=0.25, freq=1.5, seed=0, scale=(1, 1, 1), flat_bottom=False, smooth=True):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=radius)
    bm.normal_update()
    displace(bm, amp * radius, freq / radius, seed)
    for v in bm.verts:
        v.co.x *= scale[0]; v.co.y *= scale[2]; v.co.z *= scale[1]
        if flat_bottom and v.co.z < -radius * 0.25 * scale[1]: v.co.z = -radius * 0.25 * scale[1]
    bmesh.ops.translate(bm, vec=G(*loc), verts=bm.verts)
    return to_obj(name, bm, m, parent, smooth)

def cone(name, m, parent, loc, r1, r2, h, seg=8, jitter=0.0, seed=0, tilt=(0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=h)
    bmesh.ops.translate(bm, vec=Vector((0, 0, h / 2)), verts=bm.verts)
    if jitter:
        random.seed(seed)
        for v in bm.verts:
            if v.co.z > 0.01 and v.co.z < h - 0.01 or (r2 > 0 and v.co.z >= h - 0.01):
                v.co.x += random.uniform(-jitter, jitter); v.co.y += random.uniform(-jitter, jitter); v.co.z += random.uniform(-jitter, jitter) * 0.5
            elif v.co.z <= 0.01:
                f = 1 + random.uniform(-jitter, jitter) / max(r1, 0.01)
                v.co.x *= f; v.co.y *= f
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(tilt[0], 3, 'X') @ __import__('mathutils').Matrix.Rotation(tilt[1], 3, 'Y'))
    bmesh.ops.translate(bm, vec=G(*loc), verts=bm.verts)
    return to_obj(name, bm, m, parent, smooth=False)

def skin_tree(name, m, parent, nodes, edges, levels=0):
    me = bpy.data.meshes.new(name); me.from_pydata([G(*n[0]) for n in nodes], edges, []); me.update()
    ob = bpy.data.objects.new(un(name), me); coll.objects.link(ob)
    ob.modifiers.new('skin', 'SKIN')
    sv = me.skin_vertices[0].data
    for i, n in enumerate(nodes): sv[i].radius = (n[1], n[1])
    sv[0].use_root = True
    if levels:
        s = ob.modifiers.new('sub', 'SUBSURF'); s.levels = levels; s.render_levels = levels
    dg = bpy.context.evaluated_depsgraph_get()
    nm = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    ob.modifiers.clear(); ob.data = nm
    box_uv(nm); nm.shade_smooth()
    nm.materials.append(M[m]); ob.parent = parent
    return ob

def prop(name, **extras):
    e = bpy.data.objects.new('prop__' + name, None); coll.objects.link(e)
    for k, v in extras.items(): e[k] = v
    return e

def card(name, m, parent, base, d, side, length, width, droop=0.15, segs=3):
    """Карточка листвы/хвои: полоса с UV от основания (v=0) к кончику (v=1), слегка провисает."""
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap')
    d = Vector(d).normalized(); s = Vector(side).normalized(); b = Vector(base)
    rows, uvs = [], {}
    for i in range(segs + 1):
        tt = i / segs
        c = b + d * (length * tt) + Vector((0, -droop * length * tt * tt, 0))
        row = []
        for k, sg in enumerate((-0.5, 0.5)):
            q = c + s * (width * sg * (1 - 0.35 * tt * tt))
            v = bm.verts.new(G(q.x, q.y, q.z)); uvs[v] = (k, tt); row.append(v)
        rows.append(row)
    for i in range(segs):
        f = bm.faces.new((rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]))
        for l in f.loops: l[uvl].uv = uvs[l.vert]
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.shade_smooth()
    ob = bpy.data.objects.new(un(name), me); coll.objects.link(ob)
    me.materials.append(M[m]); ob.parent = parent
    return ob

def branch_tree(seed, height, spread, levels=3, base_r=0.35):
    random.seed(seed)
    nodes, edges = [((0, 0, 0), base_r)], []
    def grow(i, pos, d, length, r, lvl):
        segs = 3
        cur = i
        for s in range(segs):
            d = (d + Vector((random.uniform(-0.25, 0.25), random.uniform(-0.05, 0.15), random.uniform(-0.25, 0.25)))).normalized()
            pos = pos + d * (length / segs)
            r *= 0.8
            nodes.append(((pos.x, pos.y, pos.z), max(0.03, r))); edges.append((cur, len(nodes) - 1)); cur = len(nodes) - 1
            if lvl > 0 and s >= 1:
                for _ in range(2 if s == segs - 1 else 1):
                    a = random.uniform(0, math.pi * 2)
                    nd = Vector((math.cos(a) * spread, random.uniform(0.3, 0.9), math.sin(a) * spread)).normalized()
                    grow(cur, pos, nd, length * 0.55, r * 0.7, lvl - 1)
        return pos
    grow(0, Vector((0, 0, 0)), Vector((0, 1, 0)), height, base_r, levels)
    return nodes, edges

# ================================================================ TREES
def pine(p, h, w, seed, snow=False):
    # ель: ствол, плотная тёмная сердцевина и мутовки поникших веток-карточек с хвоей
    random.seed(seed)
    cone('trunk', 'bark', p, (0, 0, 0), 0.3, 0.05, h * 0.95, seg=7)
    for k in range(3):
        cone('crown', 'needles', p, (0, h * (0.26 + k * 0.22), 0), w * (0.34 - k * 0.08), 0.04, h * 0.32, seg=7, jitter=0.08, seed=seed + k)
    whorls = max(6, int(h * 0.85))
    for k in range(whorls):
        t = k / whorls; y = h * (0.2 + t * 0.74); L = w * (1.08 - t * 0.86) * random.uniform(0.85, 1.1)
        nb = 6 if t < 0.55 else 5
        a0 = random.uniform(0, 6.283)
        for b in range(nb):
            a = a0 + b / nb * 6.283 + random.uniform(-0.25, 0.25)
            d = Vector((math.cos(a), -0.1 - 0.3 * (1 - t), math.sin(a))).normalized()
            sd = Vector((-math.sin(a), 0.0, math.cos(a)))
            up = sd.cross(d).normalized()
            card('needle', 'needlecard', p, (0, y, 0), d, sd, L, L * 0.62, droop=0.28)
            if t < 0.65:
                card('needle', 'needlecard', p, (0, y + 0.05, 0), d, (sd * 0.35 + up).normalized(), L * 0.8, L * 0.38, droop=0.22, segs=2)
    cone('crown', 'needles', p, (0, h * 0.86, 0), 0.32, 0.02, h * 0.17, seg=6)
    if snow:
        for k in range(4):
            tt = k / 4; rr = w * (0.95 - tt * 0.7)
            cone('snow', 'snow', p, (0, h * (0.3 + tt * 0.55), 0), rr * 0.75, 0.04, rr * 0.5, seg=9, jitter=rr * 0.1, seed=80 + k)

for i, (h, w) in enumerate([(9, 2.5), (12, 2.8), (7, 2.1)]):
    pine(prop('pine_%d' % i, zone='forest,mountains', collide=0.45), h, w, 10 + i * 7)
pine(prop('pine_snow', zone='mountains', collide=0.45), 8, 2.3, 70, snow=True)

def vine(p, top, length, seed):
    # лиана: тонкий стебель вниз с покачиванием и листья по очереди с двух сторон
    random.seed(seed)
    n = max(3, int(length / 0.5)); pts = []
    for k in range(n + 1):
        tt = k / n
        pts.append(((top[0] + math.sin(tt * 5 + seed) * 0.12, top[1] - length * tt, top[2] + math.cos(tt * 4 + seed) * 0.12), 0.03 * (1 - 0.5 * tt)))
    for k in range(n):
        (x0, y0, z0), _ = pts[k]; (x1, y1, z1), _ = pts[k + 1]
        dv = Vector((x1 - x0, y1 - y0, z1 - z0))
        for sd in (Vector((1, 0, 0)), Vector((0, 0, 1))):
            card('vine', 'vine', p, (x0, y0, z0), dv, sd, dv.length, 0.05, droop=0, segs=1)
    for k in range(1, n + 1):
        x, y, z = pts[k][0]; a = k * 2.4 + seed
        d = Vector((math.cos(a), -0.35, math.sin(a))).normalized()
        card('vleaf', 'vineleaf', p, (x, y, z), d, Vector((-math.sin(a), 0.2, math.cos(a))), 0.42, 0.34, droop=0.1, segs=1)

def oak(p, seed, height, vines=0):
    nodes, edges = branch_tree(seed, height, 0.95, 2, 0.5)
    skin_tree('trunk', 'bark', p, nodes, edges)
    random.seed(seed + 5)
    # корни расходятся от ствола
    for k in range(5):
        a = k / 5 * 6.283 + random.uniform(-0.3, 0.3)
        skin_tree('root', 'bark', p, [((0, 0.5, 0), 0.32), ((math.cos(a) * 0.8, 0.12, math.sin(a) * 0.8), 0.18), ((math.cos(a) * 1.5, -0.1, math.sin(a) * 1.5), 0.06)], [(0, 1), (1, 2)])
    tips = [n[0] for n in nodes[len(nodes) // 3:] if n[0][1] > height * 0.45]
    centers = random.sample(tips, min(14, len(tips)))
    for k, tp in enumerate(centers):
        r = random.uniform(1.45, 2.05)
        c = (tp[0], tp[1] + 0.35, tp[2])
        blob('crown', 'leaves', p, c, r * 0.8, sub=1, amp=0.4, freq=1.9, seed=k + seed * 3, scale=(1, 0.75, 1))
        # кружевной край кроны: веточки с листьями лежат по кроне, как черепица, и свисают по краям
        for q in range(14):
            th = random.uniform(0, 6.283); ph = random.uniform(-0.6, 1.25)
            o = Vector((math.cos(th) * math.cos(ph), math.sin(ph) * 0.75, math.sin(th) * math.cos(ph)))
            b = Vector(c) + o * r * 0.62
            d = (o * 0.7 + Vector((random.uniform(-0.25, 0.25), -0.35, random.uniform(-0.25, 0.25)))).normalized()
            sd = d.cross(Vector((0, 1, 0)))
            if sd.length < 0.1: sd = Vector((1, 0, 0))
            card('leaf', 'leafcard', p, (b.x, b.y, b.z), d, sd, r * 0.85, r * 0.9, droop=0.1, segs=1)
    for k in range(vines):
        c = centers[k % len(centers)]
        vine(p, (c[0] + random.uniform(-0.6, 0.6), c[1] - 0.6, c[2] + random.uniform(-0.6, 0.6)), random.uniform(2.2, 4.2), seed * 10 + k)

for i in range(2):
    oak(prop('oak_%d' % i, zone='forest,lake,ruins', collide=0.55), 20 + i, 6.5)
oak(prop('oak_2', zone='forest,lake,swamp', collide=0.55), 23, 7.2, vines=7)

# упавшие замшелые брёвна с грибами и трутовиками
def mossy_log(name, seed, L):
    p = prop(name, zone='forest,lake,swamp,mushroom', collide=0.5)
    random.seed(seed)
    R = random.uniform(0.34, 0.46)
    pts = [((-L / 2 + L * k / 6, R * 0.92 + random.uniform(-0.03, 0.03), random.uniform(-0.07, 0.07)), R * (1 - 0.14 * k / 6) * random.uniform(0.94, 1.05)) for k in range(7)]
    skin_tree('trunk', 'bark', p, pts, [(k, k + 1) for k in range(6)], 1)
    for e, sg in ((0, -1), (6, 1)):
        bm = bmesh.new(); bmesh.ops.create_circle(bm, cap_ends=True, segments=10, radius=pts[e][1] * 0.92)
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(math.pi / 2 * sg, 3, 'Y'))
        x, y, z = pts[e][0]; bmesh.ops.translate(bm, vec=G(x + sg * 0.02, y, z), verts=bm.verts)
        to_obj('cut', bm, 'cutwood', p, smooth=False, uvs=1.2)
    blob('moss', 'moss', p, (0, R * 1.72, 0), 1.0, sub=3, amp=0.25, freq=2.5, seed=seed, scale=(L * 0.44, 0.17, R * 0.9))
    for k in range(3):
        blob('moss', 'moss', p, (random.uniform(-L * 0.4, L * 0.4), R * random.uniform(0.6, 1.1), (R + 0.02) * random.choice((-1, 1))), random.uniform(0.18, 0.3), sub=2, amp=0.3, freq=3, seed=seed + k, scale=(1.4, 0.8, 0.35))
    for k in range(random.randint(4, 7)):
        th = random.uniform(-1.1, 1.1); x = random.uniform(-L * 0.42, L * 0.42)
        bx, by, bz = x, R * 0.92 + math.cos(th) * R, math.sin(th) * R
        hh = random.uniform(0.1, 0.22); cr = hh * random.uniform(0.7, 1.0)
        skin_tree('stem', 'shroomstem', p, [((bx, by, bz), cr * 0.22), ((bx, by + hh, bz + math.sin(th) * hh * 0.4), cr * 0.18)], [(0, 1)])
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=5, radius=cr)
        for v in bm.verts:
            if v.co.z < 0: v.co.z *= 0.12
            v.co.z *= 0.6
        bmesh.ops.translate(bm, vec=G(bx, by + hh, bz + math.sin(th) * hh * 0.4), verts=bm.verts)
        to_obj('shroom', bm, 'shroomcap' if k % 3 else 'shroomtan', p, uvs=2.5)
    for k in range(random.randint(2, 4)):
        sgn = random.choice((-1, 1)); x = random.uniform(-L * 0.4, L * 0.4)
        blob('bracket', 'bracket', p, (x, R * random.uniform(0.7, 1.2), sgn * (R + 0.04)), 0.16, sub=1, amp=0.1, scale=(1.2, 0.22, 0.75), flat_bottom=True)
    for k in range(3):
        x = random.uniform(-L * 0.35, L * 0.35); a = random.uniform(0, 6.283)
        card('sprout', 'leafcard', p, (x, R * 1.85, 0), Vector((math.cos(a) * 0.3, 1, math.sin(a) * 0.3)), Vector((-math.sin(a), 0, math.cos(a))), 0.45, 0.35, droop=-0.05, segs=2)
    return p
mossy_log('mossy_log_0', 300, 3.6)
mossy_log('mossy_log_1', 301, 2.6)

for i in range(2):
    p = prop('deadtree_%d' % i, zone='ruins,mushroom,mountains', collide=0.4)
    nodes, edges = branch_tree(60 + i, 6, 1.2, 1, 0.35)
    skin_tree('trunk', 'deadwood', p, nodes, edges)

p = prop('ancient_oak', zone='landmark', collide=2.4)
nodes, edges = branch_tree(99, 13, 1.0, 3, 1.6)
skin_tree('trunk', 'bark', p, nodes, edges, 1)
random.seed(98)
tips = [n[0] for n in nodes[len(nodes) // 4:]]
for k, tp in enumerate(random.sample(tips, min(16, len(tips)))):
    blob('crown', 'leaves', p, (tp[0], tp[1] + 0.6, tp[2]), random.uniform(2.6, 3.8), sub=2, amp=0.3, freq=1.2, seed=k + 200, scale=(1, 0.7, 1))
for k in range(6):
    a = k / 6 * math.pi * 2
    skin_tree('root', 'bark', p, [((0, 0.6, 0), 0.9), ((math.cos(a) * 2.2, 0.2, math.sin(a) * 2.2), 0.5), ((math.cos(a) * 3.6, -0.2, math.sin(a) * 3.6), 0.2)], [(0, 1), (1, 2)])

# ================================================================ ROCKS, CRYSTALS, PLANTS
for i in range(4):
    p = prop('rock_%d' % i, zone='all', collide=0.85)
    blob('rock', 'stone', p, (0, 0.2, 0), 1.0, sub=3, amp=0.35, freq=1.3, seed=i, scale=(1.2, 0.7, 1.0), flat_bottom=True, smooth=False)
    if i % 2 == 0:
        blob('moss', 'moss', p, (0.1, 0.62, 0), 0.75, sub=2, amp=0.2, freq=2, seed=i + 9, scale=(1.3, 0.25, 1.1), smooth=True)
for i in range(2):
    p = prop('cliff_%d' % i, zone='mountains', collide=3.2)
    blob('cliff', 'stone', p, (0, 1.5, 0), 3.0, sub=3, amp=0.4, freq=1.0, seed=30 + i, scale=(1.0, 1.4, 0.8), flat_bottom=True, smooth=False)
    blob('cap', 'snow', p, (0, 5.2, 0), 2.2, sub=2, amp=0.25, freq=1.5, seed=40 + i, scale=(1.1, 0.3, 0.8))

def crystal_cluster(name, n, size, seed, zone='mountains', collide=0.8):
    p = prop(name, zone=zone, collide=collide)
    random.seed(seed)
    for k in range(n):
        a = random.uniform(0, math.pi * 2); d = 0 if k == 0 else random.uniform(0.2, 0.7) * size
        h = size * (2.6 if k == 0 else random.uniform(0.8, 1.8))
        r = size * (0.32 if k == 0 else random.uniform(0.14, 0.24))
        tilt = (0, 0) if k == 0 else (math.sin(a) * 0.5, -math.cos(a) * 0.5)
        cone('shard', 'crystal', p, (math.cos(a) * d, -0.1, math.sin(a) * d), r, r * 0.3, h * 0.8, seg=6, tilt=tilt)
        cone('tip', 'crystal', p, (0, 0, 0), 0, 0, 0.001, seg=3) if False else None
    blob('base', 'stone', p, (0, 0, 0), size * 0.6, sub=2, amp=0.3, freq=1.5, seed=seed, scale=(1.3, 0.4, 1.3), flat_bottom=True, smooth=False)
    return p
crystal_cluster('crystal_0', 5, 0.8, 1)
crystal_cluster('crystal_1', 7, 1.1, 2)
crystal_cluster('moon_crystal', 9, 2.6, 3, zone='landmark', collide=2.4)

for i in range(3):
    p = prop('mushroom_%d' % i, zone='mushroom,forest', glow=1)
    random.seed(120 + i)
    for k in range(3 if i < 2 else 1):
        h = random.uniform(0.35, 0.9) * (1 if i < 2 else 1.4); r = h * random.uniform(0.55, 0.8)
        x, z = random.uniform(-0.5, 0.5) * (k > 0), random.uniform(-0.5, 0.5) * (k > 0)
        skin_tree('stem', 'stem', p, [((x, 0, z), r * 0.28), ((x + 0.05, h * 0.6, z), r * 0.22), ((x, h, z), r * 0.2)], [(0, 1), (1, 2)])
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=9, v_segments=4, radius=r)
        for v in bm.verts:
            if v.co.z < 0: v.co.z *= 0.15
            v.co.z *= 0.65
        bm.normal_update(); displace(bm, r * 0.08, 3 / r, k + i * 5)
        bmesh.ops.translate(bm, vec=G(x, h, z), verts=bm.verts)
        to_obj('cap', bm, 'cap', p)
for i in range(2):
    p = prop('giant_mushroom_%d' % i, zone='mushroom', glow=1, collide=0.9)
    h = 5 + i * 2.5; r = 2.6 + i * 1.2
    skin_tree('stem', 'stem', p, [((0, 0, 0), 0.9), ((0.4, h * 0.45, 0.1), 0.6), ((-0.1, h, 0), 0.55)], [(0, 1), (1, 2)])
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=10, radius=r)
    for v in bm.verts:
        if v.co.z < 0: v.co.z *= 0.15
        v.co.z *= 0.6
    bm.normal_update(); displace(bm, r * 0.06, 2 / r, 50 + i)
    bmesh.ops.translate(bm, vec=G(-0.1, h, 0), verts=bm.verts)
    to_obj('cap', bm, 'cap', p)
    for k in range(10):
        a = k / 10 * math.pi * 2
        blob('spot', 'stem', p, (math.cos(a) * r * 0.6 - 0.1, h + r * 0.35, math.sin(a) * r * 0.6), r * 0.09, sub=1, amp=0.1, scale=(1, 0.4, 1))
p = prop('mushroom_king', zone='landmark', glow=1, collide=1.6)
skin_tree('stem', 'stem', p, [((0, 0, 0), 1.6), ((0.5, 4, 0.2), 1.1), ((-0.2, 9, 0), 1.0)], [(0, 1), (1, 2)])
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=6)
for v in bm.verts:
    if v.co.z < 0: v.co.z *= 0.12
    v.co.z *= 0.55
bm.normal_update(); displace(bm, 0.35, 0.4, 77)
bmesh.ops.translate(bm, vec=G(-0.2, 9, 0), verts=bm.verts)
to_obj('cap', bm, 'cap', p)

p = prop('bush', zone='all', berries=1, collide=0.5)
for k in range(4):
    a = k * 1.7
    blob('bush', 'berrybush', p, (math.cos(a) * 0.3, 0.45, math.sin(a) * 0.3), 0.5, sub=2, amp=0.35, freq=2, seed=k, scale=(1, 0.8, 1))
p = prop('fern', zone='forest,mushroom,lake')
for k in range(7):
    a = k / 7 * math.pi * 2
    bm = bmesh.new()
    pts = [(0, 0, 0), (math.cos(a + 0.15) * 0.25, 0.35, math.sin(a + 0.15) * 0.25), (math.cos(a) * 0.9, 0.5, math.sin(a) * 0.9), (math.cos(a - 0.15) * 0.25, 0.35, math.sin(a - 0.15) * 0.25)]
    vs = [bm.verts.new(G(*q)) for q in pts]; bm.faces.new(vs)
    to_obj('frond', bm, 'leaves', p, smooth=False)
p = prop('reeds', zone='lake')
random.seed(5)
for k in range(9):
    x, z = random.uniform(-0.5, 0.5), random.uniform(-0.5, 0.5)
    cone('reed', 'reed', p, (x, 0, z), 0.03, 0.005, random.uniform(1.0, 1.9), seg=4, tilt=(random.uniform(-0.15, 0.15), random.uniform(-0.15, 0.15)))
    if k % 3 == 0:
        skin_tree('cattail', 'bark', p, [((x, 1.2, z), 0.05), ((x, 1.45, z), 0.05)], [(0, 1)], 0)
p = prop('lily', zone='lake')
bm = bmesh.new(); bmesh.ops.create_circle(bm, cap_ends=True, segments=10, radius=0.5)
to_obj('pad', bm, 'leaves', p, smooth=False)

# ================================================================ RUINS
def block(name, m, parent, loc, size, rot=0.0, bevel=0.04, chip=0.0, seed=0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co.x *= size[0]; v.co.y *= size[2]; v.co.z *= size[1]
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES')
    if chip:
        random.seed(seed)
        for v in bm.verts: v.co += Vector((random.uniform(-chip, chip), random.uniform(-chip, chip), random.uniform(-chip, chip)))
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(rot, 3, 'Z'))
    bmesh.ops.translate(bm, vec=G(*loc), verts=bm.verts)
    return to_obj(name, bm, m, parent, smooth=False, uvs=0.5)

def column(p, x, z, h, broken=False, seed=0):
    block('base', 'ruin', p, (x, 0.2, z), (1.0, 0.4, 1.0), chip=0.03, seed=seed)
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.38, radius2=0.33, depth=h)
    for v in bm.verts:
        a = math.atan2(v.co.y, v.co.x)
        k = 1 + 0.05 * math.cos(a * 12)
        v.co.x *= k; v.co.y *= k
        if broken and v.co.z > h / 2 - 0.01:
            v.co.z -= (math.sin(a * 3 + seed) * 0.5 + 0.5) * 0.6
    bmesh.ops.translate(bm, vec=G(x, 0.4 + h / 2, z), verts=bm.verts)
    to_obj('shaft', bm, 'ruin', p, uvs=0.5)
    if not broken:
        block('capital', 'ruin', p, (x, 0.4 + h + 0.15, z), (0.95, 0.3, 0.95), chip=0.02, seed=seed + 1)

p = prop('column', zone='ruins', collide=0.55); column(p, 0, 0, 4.2)
p = prop('column_broken', zone='ruins', collide=0.55); column(p, 0, 0, 2.2, broken=True, seed=3)
p = prop('column_fallen', zone='ruins', collide=0.8)
block('drum', 'ruin', p, (0, 0.35, 0), (0.7, 0.7, 1.4), rot=0.3, chip=0.04, seed=4)
block('drum', 'ruin', p, (0.9, 0.33, 1.3), (0.68, 0.66, 1.1), rot=0.5, chip=0.05, seed=5)
p = prop('wall', zone='ruins', collide=1.6)
random.seed(9)
for row in range(4):
    for k in range(5 - row):
        if random.random() < 0.15 * row: continue
        block('brick', 'ruin', p, (-1.6 + k * 0.8 + (row % 2) * 0.4, 0.25 + row * 0.5, 0), (0.78, 0.48, 0.6), chip=0.03, seed=row * 10 + k)
p = prop('arch', zone='ruins', collide=0.6)
column(p, -1.6, 0, 3.6, seed=7); column(p, 1.6, 0, 3.6, seed=8)
for k in range(7):
    a = math.pi * k / 6
    block('voussoir', 'ruin', p, (-math.cos(a) * 1.6, 4.6 + math.sin(a) * 1.4, 0), (0.6, 0.45, 0.8), rot=a - math.pi / 2, chip=0.02, seed=20 + k)
p = prop('statue', zone='landmark', collide=1.2)
block('plinth', 'ruin', p, (0, 0.6, 0), (2.0, 1.2, 2.0), chip=0.03, seed=40)
skin_tree('figure', 'stone', p, [((0, 1.2, 0), 0.5), ((0, 2.6, 0), 0.45), ((0, 3.4, 0.05), 0.32), ((0.6, 3.0, 0.3), 0.15), ((-0.6, 3.0, 0.3), 0.15)], [(0, 1), (1, 2), (1, 3), (1, 4)])
blob('head', 'stone', p, (0, 3.9, 0.05), 0.32, sub=2, amp=0.05)
crown_r = 0.35
for k in range(6):
    a = k / 6 * math.pi * 2
    cone('crown', 'gold', p, (math.cos(a) * crown_r * 0.8, 4.12, math.sin(a) * crown_r * 0.8), 0.06, 0.0, 0.3, seg=4)
cone('orb', 'crystal', p, (0, 1.2, 0.95), 0.25, 0.25, 0.5, seg=8)
p = prop('stone_ring_stone', zone='forest,ruins', collide=0.6)
block('menhir', 'stone', p, (0, 1.5, 0), (0.9, 3.0, 0.6), chip=0.12, seed=60)

# ================================================================ DIET AREAS, CAVES, SKY NESTS
# fruit trees: rounder, lighter crowns; the game hangs glowing fruit on them
for i in range(2):
    p = prop('fruit_tree_%d' % i, zone='forest,lake,meadow', collide=0.5, fruit=1)
    nodes, edges = branch_tree(140 + i, 4.5, 1.1, 1, 0.38)
    skin_tree('trunk', 'bark', p, nodes, edges)
    tips = [n[0] for n in nodes[len(nodes) // 3:]]
    random.seed(150 + i)
    for k, tp in enumerate(random.sample(tips, min(5, len(tips)))):
        blob('crown', 'fruitleaves', p, (tp[0], tp[1] + 0.5, tp[2]), random.uniform(1.5, 2.1), sub=2, amp=0.25, freq=1.3, seed=k + i * 30 + 300, scale=(1, 0.8, 1))

# termite / ant mound: clay spires
p = prop('insect_mound', zone='meadow,ruins,forest', collide=0.9, insects=1)
random.seed(170)
blob('mound', 'clay', p, (0, 0.3, 0), 1.2, sub=3, amp=0.3, freq=1.6, seed=171, scale=(1.1, 0.7, 1.1), flat_bottom=True, smooth=False)
for k in range(6):
    a = random.uniform(0, math.pi * 2); d = random.uniform(0, 0.7); h = random.uniform(1.2, 3.2)
    cone('spire', 'clay', p, (math.cos(a) * d, 0.2, math.sin(a) * d), random.uniform(0.25, 0.45), 0.06, h, seg=7, jitter=0.07, seed=172 + k)

# nectar flower: tall stem with a glowing cup of petals (material cap = glows, tinted per instance)
p = prop('nectar_flower', zone='meadow,mushroom', glow=1, nectar=1)
skin_tree('stem', 'grass', p, [((0, 0, 0), 0.07), ((0.1, 0.8, 0), 0.05), ((0, 1.5, 0.05), 0.04)], [(0, 1), (1, 2)])
for k in range(6):
    a = k / 6 * math.pi * 2
    bm = bmesh.new()
    pts = [(0, 1.5, 0), (math.cos(a - 0.35) * 0.35, 1.62, math.sin(a - 0.35) * 0.35), (math.cos(a) * 0.62, 1.85, math.sin(a) * 0.62), (math.cos(a + 0.35) * 0.35, 1.62, math.sin(a + 0.35) * 0.35)]
    vs = [bm.verts.new(G(*q)) for q in pts]; bm.faces.new(vs)
    to_obj('petal', bm, 'cap', p, smooth=False)
for k in range(3):
    a = k * 2.1
    bm = bmesh.new()
    pts = [(0, 0.3, 0), (math.cos(a) * 0.5, 0.5, math.sin(a) * 0.5), (math.cos(a + 0.4) * 0.2, 0.55, math.sin(a + 0.4) * 0.2)]
    vs = [bm.verts.new(G(*q)) for q in pts]; bm.faces.new(vs)
    to_obj('leaf', bm, 'grass', p, smooth=False)

# tall grass tuft (meadow)
for i in range(2):
    p = prop('grass_%d' % i, zone='meadow')
    random.seed(190 + i)
    for k in range(7):
        x, z = random.uniform(-0.35, 0.35), random.uniform(-0.35, 0.35)
        h = random.uniform(0.3, 0.6) * (1 + i * 0.3)
        a = random.uniform(0, math.pi * 2)
        bm = bmesh.new()
        pts = [(x - math.cos(a) * 0.06, 0, z - math.sin(a) * 0.06), (x + math.cos(a) * 0.06, 0, z + math.sin(a) * 0.06), (x + random.uniform(-0.2, 0.2), h, z + random.uniform(-0.2, 0.2))]
        vs = [bm.verts.new(G(*q)) for q in pts]; bm.faces.new(vs)
        to_obj('blade', bm, 'grass', p, smooth=False)

# kelp for deep water
p = prop('kelp', zone='lake')
random.seed(200)
for k in range(4):
    x, z = random.uniform(-0.6, 0.6), random.uniform(-0.6, 0.6)
    pts = [((x, 0, z), 0.12)]
    for s in range(1, 6):
        pts.append(((x + math.sin(s * 1.3 + k) * 0.35, s * 1.1, z + math.cos(s * 0.9 + k) * 0.3), 0.1 - s * 0.012))
    skin_tree('kelp', 'kelp', p, pts, [(s, s + 1) for s in range(5)])

# cave: rock shell open to +z (game), the inside is dark and dry
for i in range(2):
    p = prop('cave_%d' % i, zone='mountains,forest', collide=0, cave=1)
    R = 4.5 + i * 1.2
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=R)
    kill = [v for v in bm.verts if v.co.z < -R * 0.08 or (-v.co.y > R * 0.32 and v.co.z < R * 0.75)]
    bmesh.ops.delete(bm, geom=kill, context='VERTS')
    bm.normal_update(); displace(bm, R * 0.12, 1.4 / R, 210 + i)
    for v in bm.verts:
        v.co.z *= 0.75; v.co.y *= 1.1
    me = bpy.data.meshes.new('cave'); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(un('shell'), me); coll.objects.link(ob)
    sol = ob.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = 0.9; sol.offset = 1.0
    dg = bpy.context.evaluated_depsgraph_get()
    nm = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    ob.modifiers.clear(); ob.data = nm; box_uv(nm); nm.shade_flat(); nm.materials.append(M['stone']); ob.parent = p
    blob('moss', 'moss', p, (0, R * 0.72, -0.6), R * 0.55, sub=2, amp=0.3, freq=1.4, seed=220 + i, scale=(1.4, 0.35, 1.3))
    random.seed(230 + i)
    for k in range(5):
        a = [0.02, 0.98, 1.25, 1.5, 1.75][k] * math.pi
        blob('boulder', 'stone', p, (math.cos(a) * (R + 0.6), 0.3, math.sin(a) * (R + 0.6) * 0.9 + 0.8), random.uniform(0.6, 1.2), sub=2, amp=0.35, freq=1.3, seed=240 + k + i * 9, flat_bottom=True, smooth=False)

# ================================================================ GIANT TREES
# Дерево-великан: ствол в обхват 6 м, корни-подпорки, толстые ветви-площадки на разной высоте,
# огромные шляпки трутовиков-полок на стволе, лианы и мох. Площадки (куда можно сесть) — в extras «perches».
def giant_tree(name, seed, H):
    import json
    random.seed(seed)
    perches = []
    def trunk_r(y): return 3.0 * max(0.0, 1 - y / (H + 6)) ** 1.1 + 0.45
    pts = []
    for k in range(11):
        y = H * k / 10
        pts.append(((math.sin(k * 0.9 + seed) * 0.35 * k / 10, y, math.cos(k * 0.7 + seed) * 0.35 * k / 10), trunk_r(y)))
    skin_tree('trunk', 'bark', p_cur[0], pts, [(k, k + 1) for k in range(10)], 1)
    # корни-подпорки
    for k in range(8):
        a = k / 8 * 6.283 + random.uniform(-0.2, 0.2); L = random.uniform(6, 8.5)
        ca, sa = math.cos(a), math.sin(a)
        skin_tree('root', 'bark', p_cur[0], [((ca * 1.6, 3.2, sa * 1.6), 1.25), ((ca * L * 0.45, 1.0, sa * L * 0.45), 0.75), ((ca * L * 0.8, 0.0, sa * L * 0.8), 0.4), ((ca * L, -0.4, sa * L), 0.12)], [(0, 1), (1, 2), (2, 3)])
    # ветви-площадки
    hs = [H * f for f in (0.3, 0.41, 0.52, 0.62, 0.72, 0.81)]
    a0 = random.uniform(0, 6.283)
    tips = []
    for i, h in enumerate(hs):
        a = a0 + i * 2.39996; ca, sa = math.cos(a), math.sin(a)
        L = random.uniform(9.5, 12.5) * (1.0 - i * 0.05)
        rr = [1.05, 0.95, 0.8, 0.62, 0.42, 0.25]
        ds = [0, L * 0.25, L * 0.5, L * 0.72, L * 0.9, L]
        nodes = []
        for d, r in zip(ds, rr):
            nodes.append(((ca * d, h + d * 0.07 + (d / L) ** 2 * 1.2, sa * d), r))
        skin_tree('limb', 'bark', p_cur[0], nodes, [(k, k + 1) for k in range(len(nodes) - 1)], 1)
        tips.append(nodes[-1][0])
        # площадки вдоль ветви
        for d in (trunk_r(h) + 0.9, L * 0.45, L * 0.7):
            t = d / L; idx = min(4, int(t * 5))
            r_l = rr[0] + (rr[-1] - rr[0]) * t
            y = h + d * 0.07 + t * t * 1.2 + r_l * 0.92
            px, pz = ca * d, sa * d
            perches.append([round(px, 2), round(y, 2), round(pz, 2), round(r_l + 0.45, 2)])
            blob('moss', 'moss', p_cur[0], (px, y - 0.12, pz), 1.0, sub=2, amp=0.2, freq=2, seed=seed + i * 7 + int(d), scale=((r_l + 0.6) * 1.2, 0.16, r_l + 0.5), flat_bottom=True)
        # тонкие ветки вверх с кронами на конце и середине ветви
        for d in (L * 0.6, L):
            t = d / L
            bx, by, bz = ca * d, h + d * 0.07 + t * t * 1.2, sa * d
            for q in range(2):
                b2 = a + random.uniform(-1.2, 1.2)
                tp = (bx + math.cos(b2) * 2.2, by + random.uniform(2.0, 3.2), bz + math.sin(b2) * 2.2)
                skin_tree('twig', 'bark', p_cur[0], [((bx, by, bz), 0.28), (tp, 0.08)], [(0, 1)])
                tips.append(tp)
        # лианы с ветви
        for q in range(2):
            d = L * random.uniform(0.35, 0.95); t = d / L
            vine(p_cur[0], (ca * d, h + d * 0.07 + t * t * 1.2 - 0.5, sa * d), random.uniform(4, 9), seed * 31 + i * 3 + q)
    # вершина
    for q in range(5):
        a = q / 5 * 6.283 + 0.4
        tp = (math.cos(a) * 3.5, H + random.uniform(1.5, 3.5), math.sin(a) * 3.5)
        skin_tree('twig', 'bark', p_cur[0], [((0, H - 2, 0), 0.5), (tp, 0.12)], [(0, 1)])
        tips.append(tp)
    tips.append((0, H + 2.5, 0))
    # кроны: большие пятна листвы и кружево листьев по краю
    for k, tp in enumerate(tips):
        r = random.uniform(2.6, 3.6)
        c = (tp[0], tp[1] + 0.6, tp[2])
        blob('crown', 'leaves', p_cur[0], c, r * 0.8, sub=1, amp=0.4, freq=1.6, seed=k + seed * 3, scale=(1, 0.62, 1))
        for q in range(12):
            th = random.uniform(0, 6.283); ph = random.uniform(-0.5, 1.2)
            o = Vector((math.cos(th) * math.cos(ph), math.sin(ph) * 0.62, math.sin(th) * math.cos(ph)))
            b = Vector(c) + o * r * 0.62
            d = (o * 0.7 + Vector((random.uniform(-0.25, 0.25), -0.35, random.uniform(-0.25, 0.25)))).normalized()
            sd = d.cross(Vector((0, 1, 0)))
            if sd.length < 0.1: sd = Vector((1, 0, 0))
            card('leaf', 'leafcard', p_cur[0], (b.x, b.y, b.z), d, sd, r * 0.8, r * 0.85, droop=0.1, segs=1)
    # трутовики-полки на стволе: широкие ступени, по ним можно забраться
    for k, y in enumerate((5.5, 9.0, 12.5)):
        a = a0 + 1.2 + k * 2.1; ca, sa = math.cos(a), math.sin(a)
        rt = trunk_r(y); w = 1.5 - k * 0.15
        cx, cz = ca * (rt + w * 0.55), sa * (rt + w * 0.55)
        blob('bracket', 'bracket', p_cur[0], (cx, y, cz), w, sub=2, amp=0.08, freq=1.5, seed=seed + 50 + k, scale=(1.1, 0.18, 1.0), flat_bottom=True)
        perches.append([round(cx, 2), round(y + w * 0.17, 2), round(cz, 2), round(w * 0.85, 2)])
    # мох у корней и грибы
    for k in range(6):
        a = k * 1.05 + 0.3
        blob('moss', 'moss', p_cur[0], (math.cos(a) * 3.4, 0.25, math.sin(a) * 3.4), random.uniform(0.9, 1.4), sub=2, amp=0.3, freq=2, seed=seed + 70 + k, scale=(1.4, 0.4, 1.1), flat_bottom=True)
    for k in range(9):
        a = random.uniform(0, 6.283); d = random.uniform(3.3, 6.5)
        bx, bz = math.cos(a) * d, math.sin(a) * d; hh = random.uniform(0.18, 0.4); cr = hh * random.uniform(0.7, 1.0)
        skin_tree('stem', 'shroomstem', p_cur[0], [((bx, 0, bz), cr * 0.22), ((bx, hh, bz), cr * 0.18)], [(0, 1)])
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=5, radius=cr)
        for v in bm.verts:
            if v.co.z < 0: v.co.z *= 0.12
            v.co.z *= 0.6
        bmesh.ops.translate(bm, vec=G(bx, hh, bz), verts=bm.verts)
        to_obj('shroom', bm, 'shroomcap' if k % 3 else 'shroomtan', p_cur[0], uvs=2.5)
    p_cur[0]['perches'] = json.dumps(perches)
    p_cur[0]['trunk'] = json.dumps([3.45, H])

p_cur = [None]
for i, H in enumerate((44, 52)):
    p_cur[0] = prop('giant_tree_%d' % i, zone='canopy', collide=3.4)
    giant_tree('giant_tree_%d' % i, 400 + i * 17, H)

# nest for sky pillars
p = prop('nest', zone='mountains')
random.seed(260)
for k in range(14):
    a = k / 14 * math.pi * 2
    skin_tree('twig', 'twig', p, [((math.cos(a) * 1.1, 0.25, math.sin(a) * 1.1), 0.12), ((math.cos(a + 0.9) * 1.2, 0.45, math.sin(a + 0.9) * 1.2), 0.09)], [(0, 1)])
blob('bed', 'twig', p, (0, 0.15, 0), 1.0, sub=2, amp=0.2, scale=(1, 0.25, 1), flat_bottom=True)
# eggs are spawned by the game (they can be taken and eaten)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_extras=True, export_apply=True, export_yup=True)
props = [o.name for o in bpy.data.objects if o.name.startswith('prop__')]
faces = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
print('MAP_OK', len(props), 'faces', faces, os.path.getsize(OUT))
print('PROPS', ','.join(props))
