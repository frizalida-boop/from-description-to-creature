# Generates whole, skinned creature models ("NPC models") for every species: assets/npcs.glb
# Run:  blender --background --factory-startup --python tools/make_npcs.py
#
# v2, sculpt-style anatomy: every body is a field of metaball masses (rib cage, belly, croup, haunches,
# shoulder blades, triceps, calves, cheeks, brow, jaw...) melted into one smooth surface, smoothed,
# decimated, then skinned with heat-diffusion weights. The game animates the bones procedurally
# (foot IK, gaits, jaw, ears, blink, spring tails), recolours materials and attaches horns/wings.
# Naming (unique across the file, because three.js renames duplicates):
#   npc__<id>             armature object, custom props: species, body, tags
#   <id>__<bone>          bones: spine_0.., neck, head, jaw, ear_l/r, eye_l/r, tail_0.., leg_fl_0..3, arm_l_0..2, wing_l_0..2
#   <id>__sock_<name>     empties parented to bones: horns, wings, halo
# Coordinates in the helpers are GAME coordinates: x right, y up, z forward.
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'npcs.glb')
ONLY = None
if '--' in sys.argv:
    a = sys.argv[sys.argv.index('--') + 1:]
    if a and a[0] not in ('all', '*'): ONLY = set(a[0].split(','))
    if len(a) > 1: OUT = a[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
coll = scene.collection

def G(x, y=None, z=None):
    if y is None: x, y, z = x
    return Vector((x, -z, y))
def V(*a): return Vector(a[0]) if len(a) == 1 else Vector(a)
M3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
def kf(s): return math.sqrt(1 - (0.6 / s) ** (1 / 3))   # surface radius / influence radius (threshold 0.6)

# ---------------------------------------------------------------- materials (tinted in game)
def make_mat(name, color, rough=0.7, metal=0.0, alpha=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha
        try: m.surface_render_method = 'BLENDED'
        except Exception: pass
    return m
MATS = [make_mat('primary', (0.82, 0.82, 0.82), 0.75), make_mat('secondary', (0.9, 0.9, 0.9), 0.7),
        make_mat('dark', (0.05, 0.045, 0.06), 0.6), make_mat('eye', (0.02, 0.02, 0.025), 0.06),
        make_mat('horn', (0.32, 0.28, 0.24), 0.45), make_mat('secondary_membrane', (0.75, 0.75, 0.78), 0.55, alpha=0.88)]
PRI, SEC, DARK, EYE, HORN, MEMB = range(6)

def box_uv(me, s=2.2):
    bm = bmesh.new(); bm.from_mesh(me)
    uv = bm.loops.layers.uv.new('UVMap') if not bm.loops.layers.uv else bm.loops.layers.uv[0]
    for f in bm.faces:
        n = f.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            c = l.vert.co
            u, v = (c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y)
            l[uv].uv = (u * s, v * s)
    bm.to_mesh(me); bm.free()

def new_obj(name, me):
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
    for m in MATS: me.materials.append(m)
    return ob

def eval_mesh(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    return bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)

# ---------------------------------------------------------------- creature builder
class C:
    def __init__(self, cid, species, body, tags='', target=9000):
        self.id, self.species, self.body, self.tags, self.target = cid, species, body, tags, target
        self.mb = bpy.data.metaballs.new('mb_' + cid); self.mb.threshold = 0.6
        self.mbo = bpy.data.objects.new('mb_' + cid, self.mb); coll.objects.link(self.mbo)
        self.minr = 1e9
        self.J = {}          # joint name -> Vector (game)
        self.bones = []      # (bone, head joint, tail joint, parent, deform)
        self.extras = []     # (bmesh, material, bone or list of bones for blended weights)
        self.socks = []
        self.paint = {}      # bone -> material for its whole region
        self.paint_fn = None
        self.paw_h = 0.0
    def j(self, name, p): self.J[name] = V(p); return self.J[name]
    def b(self, bone, a, t, parent=None, deform=True): self.bones.append((bone, a, t, parent, deform))
    def ball(self, p, r, s=3.0, neg=False):
        e = self.mb.elements.new(type='BALL'); e.co = G(V(p)); e.radius = r / kf(s); e.stiffness = s; e.use_negative = neg
        if not neg: self.minr = min(self.minr, r)
    def ell(self, p, sx, sy, sz, s=3.0, f=(0, 0, 1), up=(0, 1, 0), neg=False):
        # ellipsoid with half extents sx (side), sy (up), sz (along f); `up` orients the cross-section
        e = self.mb.elements.new(type='ELLIPSOID'); e.co = G(V(p)); e.stiffness = s; e.use_negative = neg
        e.radius = 1.0 / kf(s); e.size_x, e.size_y, e.size_z = sx, sz, sy
        fz = V(f).normalized(); fx = V(up).cross(fz)
        if fx.length < 1e-5: fx = Vector((1, 0, 0))
        fx.normalize(); fy = fz.cross(fx)
        Rg = Matrix((fx, fy, fz)).transposed()
        e.rotation = (M3 @ Rg @ M3.transposed()).to_quaternion()
        if not neg: self.minr = min(self.minr, sx, sy, sz)
    def limb(self, a, b, r0, r1, s=4.0, neg=False, k=0.5):
        a, b = V(a), V(b); L = (b - a).length
        n = max(2, min(20, int(math.ceil(L / (max(0.002, min(r0, r1)) * k))) + 1))
        for i in range(n):
            t = i / (n - 1); self.ball(a.lerp(b, t), (r0 + (r1 - r0) * t) * 0.93, s, neg)
    def extra(self, bm, mat, bone): self.extras.append((bm, mat, bone))
    def sock(self, name, bone, p): self.socks.append((name, bone, V(p)))

# extra geometry (bmesh in blender coords, built from game coords)
def bm_sphere(c, r, sx=1, sy=1, sz=1, seg=14):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=1)
    c = V(c)
    for v in bm.verts: v.co = G(c.x + v.co.x * r * sx, c.y + v.co.z * r * sy, c.z - v.co.y * r * sz)
    return bm
def bm_cone(base, tip, r, seg=12, r2=0.0, bend=None):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r2, depth=1)
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 0.5], cuts=4)
    bmesh.ops.translate(bm, vec=Vector((0, 0, 0.5)), verts=bm.verts)
    a, t = G(V(base)), G(V(tip)); d = t - a
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(a) @ rot @ Matrix.Diagonal((1, 1, d.length, 1)), verts=bm.verts)
    if bend is not None:   # curve the tip toward a game-space offset (horn-like claws, beaks)
        bd = G(V(bend)) - G(V(0, 0, 0))
        for v in bm.verts:
            k = max(0.0, min(1.0, (v.co - a).dot(d) / d.length_squared)); v.co += bd * k * k
    return bm
def bm_flat(pts, thick=0.006):
    bm = bmesh.new(); vs = [bm.verts.new(G(V(p))) for p in pts]; f = bm.faces.new(vs)
    bm.normal_update(); n = f.normal.copy()
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=n * thick, verts=[e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm
def feather(base, tip, w, thick=0.004):
    base, tip = V(base), V(tip); d = tip - base; side = d.cross(V(0, 1, 0))
    if side.length < 1e-5: side = V(1, 0, 0)
    side.normalize()
    pts = [base - side * w * 0.5, base + side * w * 0.5, base.lerp(tip, 0.7) + side * w * 0.55, tip + side * w * 0.12, tip - side * w * 0.2, base.lerp(tip, 0.7) - side * w * 0.45]
    return bm_flat(pts, thick)

def eye_pair(c, x, y, z, r, bone='head'):
    for side, s in (('l', -1), ('r', 1)):
        p = V(s * x, y, z)
        c.ball(p, r * 1.08, 7, neg=True)                       # socket
        c.j('eye' + side, p); c.j('eyet' + side, p + V(0, 0, r))
        c.b('eye_' + side, 'eye' + side, 'eyet' + side, bone, deform=False)
        c.extra(bm_sphere(p + V(-s * r * 0.15, 0, -r * 0.1), r * 0.92, seg=14), EYE, 'eye_' + side)
        # brow lid over the eye
        c.ell(p + V(s * r * 0.1, r * 0.75, r * 0.15), r * 1.05, r * 0.32, r * 0.75, 5)

def ear_pair(c, base, tip, w, th, kind='pointed', bone='head', tilt=0.35):
    base, tip = V(base), V(tip)
    for side, s in (('l', -1), ('r', 1)):
        b0 = V(s * base.x, base.y, base.z); t0 = V(s * tip.x, tip.y, tip.z); d = t0 - b0; L = d.length
        c.j('ear' + side, b0); c.j('eart' + side, t0)
        c.b('ear_' + side, 'ear' + side, 'eart' + side, bone)
        f = V(s * tilt, 0, 1)
        if kind == 'round':
            c.ell(b0.lerp(t0, 0.5), w, L * 0.55, th, 5, f=f, up=d)
        else:
            c.ell(b0.lerp(t0, 0.36), w, L * 0.42, th, 5, f=f, up=d)
            c.ell(b0.lerp(t0, 0.72), w * 0.52, L * 0.3, th * 0.85, 5, f=f, up=d)
        c.ball(b0, w * 0.75, 4)

# ---------------------------------------------------------------- build: mesh, weights, materials
def seg_dist(co, segs):
    A = np.array([s[1][:] for s in segs]); B = np.array([s[2][:] for s in segs])
    AB = B - A; L2 = np.maximum((AB ** 2).sum(1), 1e-9)
    t = np.clip((((co[:, None, :] - A[None]) * AB[None]).sum(2)) / L2[None], 0, 1)
    P = A[None] + t[..., None] * AB[None]
    return np.sqrt(((co[:, None, :] - P) ** 2).sum(2)) + 1e-5

def blend_weights(ob, co, segs, groups):
    d = seg_dist(co, segs); order = np.argsort(d, 1)
    for i in range(len(co)):
        j0 = order[i, 0]; j1 = order[i, 1] if len(segs) > 1 else j0
        d0, d1 = d[i, j0], d[i, j1]
        w1 = 0.0 if (j1 == j0 or d1 > d0 * 1.8) else 0.5 * (1 - (d1 / d0 - 1) / 0.8)
        groups[segs[j0][0]].add([i], 1 - w1, 'REPLACE')
        if w1 > 0.01: groups[segs[j1][0]].add([i], w1, 'REPLACE')

def game(v): return Vector((v[0], v[2], -v[1]))

def build(c):
    ext = [p for p in c.J.values()]
    span = max(max(p[i] for p in ext) - min(p[i] for p in ext) for i in range(3))
    c.mb.resolution = max(0.0026, min(0.016 * span, c.minr * 0.62))
    me = eval_mesh(c.mbo)
    bpy.data.objects.remove(c.mbo); bpy.data.metaballs.remove(c.mb)
    ob = bpy.data.objects.new('npcmesh__' + c.id, me); coll.objects.link(ob)
    sm = ob.modifiers.new('sm', 'LAPLACIANSMOOTH'); sm.lambda_factor = 0.22; sm.iterations = 1
    me2 = eval_mesh(ob); ob.modifiers.clear(); ob.data = me2; bpy.data.meshes.remove(me)
    nf = len(me2.polygons) * (2 if len(me2.polygons) and len(me2.polygons[0].vertices) == 4 else 1)
    d = ob.modifiers.new('dec', 'DECIMATE'); d.ratio = min(1.0, c.target / max(1, nf))
    me3 = eval_mesh(ob); ob.modifiers.clear(); ob.data = me3; bpy.data.meshes.remove(me2)
    for m in MATS: me3.materials.append(m)
    me3.shade_smooth()
    body = ob
    # armature
    arm = bpy.data.armatures.new(c.id + '_arm')
    ao = bpy.data.objects.new('npc__' + c.id, arm); coll.objects.link(ao)
    ao['species'] = c.species; ao['body'] = c.body; ao['tags'] = c.tags
    bpy.ops.object.select_all(action='DESELECT'); ao.select_set(True)
    bpy.context.view_layer.objects.active = ao
    bpy.ops.object.mode_set(mode='EDIT')
    for bn, a, t, p, dfm in c.bones:
        eb = arm.edit_bones.new(c.id + '__' + bn)
        eb.head = G(c.J[a]); tv = G(c.J[t])
        if (tv - eb.head).length < 1e-3: tv = eb.head + Vector((0, 0, 0.03))
        eb.tail = tv; eb.use_deform = dfm
        if p: eb.parent = arm.edit_bones[c.id + '__' + p]
    bpy.ops.object.mode_set(mode='OBJECT')
    # heat weights for the body
    bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); ao.select_set(True)
    bpy.context.view_layer.objects.active = ao
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    for bn, a, t, p, dfm in c.bones: arm.bones[c.id + '__' + bn].use_deform = True
    groups = {}
    for bn, a, t, p, dfm in c.bones:
        nm = c.id + '__' + bn
        groups[bn] = body.vertex_groups.get(nm) or body.vertex_groups.new(name=nm)
    deform_segs = [(bn, G(c.J[a]), G(c.J[t])) for bn, a, t, p, dfm in c.bones if dfm]
    co = np.array([v.co[:] for v in body.data.vertices])
    lost = [v.index for v in body.data.vertices if not any(g.weight > 0.01 for g in v.groups)]
    if lost:
        dd = seg_dist(co[lost], deform_segs); nb = np.argmin(dd, 1)
        for i, j in zip(lost, nb): groups[deform_segs[j][0]].add([i], 1.0, 'REPLACE')
    bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); bpy.context.view_layer.objects.active = body
    bpy.ops.object.vertex_group_clean(group_select_mode='ALL', limit=0.03)
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    # materials from the dominant bone, orientation and height
    gname = {g.index: g.name.split('__', 1)[1] for g in body.vertex_groups}
    dom = np.zeros(len(co), int)
    for v in body.data.vertices:
        if v.groups: dom[v.index] = max(v.groups, key=lambda g: g.weight).group
    for f in body.data.polygons:
        bn = gname.get(int(np.bincount(dom[list(f.vertices)]).argmax()), 'spine_0')
        cg, ng = game(f.center), game(f.normal)
        m = c.paint.get(bn)
        if m is None and c.paint_fn: m = c.paint_fn(bn, cg, ng)
        if m is None:
            m = PRI
            if ng.y < -0.45 and bn.startswith(('spine', 'neck', 'jaw', 'head')): m = SEC
            if c.body in ('quadruped', 'biped') and cg.y < c.paw_h and bn.startswith(('leg', 'arm')): m = DARK
        f.material_index = m
    box_uv(body.data)
    # extras: rigid on one bone, or blended between several (membranes)
    objs = [body]
    for k, (ebm, mat, bone) in enumerate(c.extras):
        em = bpy.data.meshes.new('x'); ebm.to_mesh(em); ebm.free()
        for p in em.polygons: p.material_index = mat
        box_uv(em); em.shade_smooth()
        eo = new_obj('x_%s_%d' % (c.id, k), em)
        if isinstance(bone, (list, tuple)):
            segs = [(bn, G(c.J[a]), G(c.J[t])) for bn, a, t, p, dfm in c.bones if bn in bone]
            gs = {bn: eo.vertex_groups.new(name=c.id + '__' + bn) for bn, _, _ in segs}
            blend_weights(eo, np.array([v.co[:] for v in em.vertices]), segs, gs)
        else:
            vg = eo.vertex_groups.new(name=c.id + '__' + bone); vg.add(list(range(len(em.vertices))), 1.0, 'REPLACE')
        objs.append(eo)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = body
    if len(objs) > 1: bpy.ops.object.join()
    body.name = 'npcmesh__' + c.id
    if not any(m.type == 'ARMATURE' for m in body.modifiers):
        mod = body.modifiers.new('arm', 'ARMATURE'); mod.object = ao
    for name, bone, pos in c.socks:
        e = bpy.data.objects.new(c.id + '__sock_' + name, None); coll.objects.link(e)
        e.parent = ao; e.parent_type = 'BONE'; e.parent_bone = c.id + '__' + bone
        bpy.context.view_layer.update()
        e.matrix_world = Matrix.Translation(G(pos))
    print('BUILT', c.id, len(body.data.polygons), 'res', round(c.mb.resolution if False else 0, 4))
    return ao

# ================================================================ templates
def quadruped(cid, species, tags, H=0.7, L=1.2, g=0.17, chest=1.15, nl=0.42, hs=0.12, sl=0.2, sr=0.05,
              lt=0.05, tl=0.8, tr=0.06, tup=0.05, ears='pointed', ear_h=0.14, hooves=False, neck_up=1.0, belly_drop=0.0,
              tail_tip=False, mane=False, spikes=False, shell=False, bushy=1.0, musc=1.0, sprawl=0.0, hump=0.0,
              back_spikes=False, claws=True, wings=0.0, horns=False, belly_plates=False, neck_r=0.84):
    c = C(cid, species, 'quadruped', tags, 12000 if wings else 9500)
    c.paw_h = lt * (1.25 if not hooves else 1.5)
    zf, zb = L * 0.3, -L * 0.38
    zm = (zf + zb) / 2
    lt = lt * 1.25; nl = nl * 0.85; neck_up = neck_up * 0.8; sl = sl * 0.8
    hy, hz = H + nl * neck_up + 0.04, zf + nl * 0.55
    m = musc
    # ---- skeleton
    c.j('pelvis', (0, H, zb)); c.j('mid', (0, H - 0.01, zm)); c.j('chest', (0, H + 0.03, zf))
    c.j('head', (0, hy, hz)); nose = c.j('snout', (0, hy - hs * 0.28, hz + hs * 0.55 + sl))
    c.j('jaw0', (0, hy - hs * 0.42, hz - hs * 0.2)); c.j('chin', (0, hy - hs * 0.55 - sr * 0.15, hz + hs * 0.45 + sl * 0.86))
    c.b('spine_0', 'pelvis', 'mid'); c.b('spine_1', 'mid', 'chest', 'spine_0')
    c.b('neck', 'chest', 'head', 'spine_1'); c.b('head', 'head', 'snout', 'neck'); c.b('jaw', 'jaw0', 'chin', 'head')
    # ---- torso masses
    c.ell((0, H - g * 0.22, zf - L * 0.07), g * 1.0, min(g * 1.3 * chest, H * 0.55 + g * 0.2), L * 0.24, 2.6, f=(0, -0.18, 1))            # rib cage
    c.ell((0, H - min(g * 0.62, H * 0.45), zf + g * 0.2), g * 0.62, min(g * 0.78, H * 0.45), g * 0.56, 3)                        # brisket
    c.limb((0, H + g * 0.32, zf), (0, H + g * 0.24, zb + g * 0.1), g * 0.5, g * 0.5, 3)           # top line
    c.ell((0, H + g * 0.02 - belly_drop, zm - L * 0.06), g * 0.76, g * 0.7 + belly_drop * 0.8, L * 0.2, 3)  # loin / tucked belly
    c.ell((0, H + g * 0.0, zb + L * 0.06), g * 0.9, g * 0.88, L * 0.18, 2.5)                      # croup
    for sx in (-1, 1):
        c.ell((sx * g * 0.52, H - g * 0.38, zb + g * 0.22), g * 0.5 * m, g * 0.95, g * 0.8 * m, 3, f=(0, -0.35, 1))   # haunch
        c.ell((sx * g * 0.66, H - g * 0.05, zf + g * 0.02), g * 0.24, g * 0.82, g * 0.5 * m, 3.5, f=(0, 0.5, 0.86))  # shoulder blade
        c.ell((sx * g * 0.58, H - g * 0.8, zf - g * 0.2), g * 0.36 * m, g * 0.55, g * 0.42 * m, 3)                     # triceps
    if hump: c.ell((0, H + g * 0.6, zf - g * 0.15), g * 0.55, g * 0.42 * hump, g * 0.85, 3)
    # ---- neck
    N0, N1 = V(0, H + g * 0.1, zf + g * 0.25), V(0, hy - hs * 0.25, hz - hs * 0.62)
    c.limb(N0, N1, g * neck_r, hs * 0.74, 2.8)
    c.limb(V(0, H + g * 0.45, zf - g * 0.25), V(0, hy + hs * 0.12, hz - hs * 0.8), g * 0.42, hs * 0.42, 3.5)   # crest
    # ---- head
    c.ell((0, hy + hs * 0.08, hz - hs * 0.15), hs * 0.92, hs * 0.84, hs * 1.0, 3)                 # cranium
    c.ell((0, hy - hs * 0.12, hz + hs * 0.52), hs * 0.5, hs * 0.44, hs * 0.42, 4)                  # muzzle base
    for sx in (-1, 1): c.ball((sx * hs * 0.58, hy - hs * 0.14, hz + hs * 0.2), hs * 0.36, 4)      # cheeks
    c.ell((0, hy + hs * 0.34, hz + hs * 0.36), hs * 0.66, hs * 0.26, hs * 0.3, 4)                  # brow (stop)
    c.limb(V(0, hy - hs * 0.08, hz + hs * 0.38), nose, hs * 0.58, sr * 1.0, 4)                     # muzzle
    jaw_tip = V(0, hy - hs * 0.52 - sr * 0.2, hz + hs * 0.45 + sl * 0.85)
    c.limb(V(0, hy - hs * 0.42, hz - hs * 0.05), jaw_tip, hs * 0.38, sr * 0.62, 4)                 # lower jaw
    for sx in (-1, 1):                                                                             # mouth line
        c.limb(V(sx * hs * 0.36, hy - hs * 0.4, hz + hs * 0.25), V(sx * sr * 0.3, hy - hs * 0.36 - sr * 0.3, hz + hs * 0.5 + sl * 0.92), sr * 0.2, sr * 0.14, 7, neg=True)
        c.ball(nose + V(sx * sr * 0.38, sr * 0.2, sr * 0.82), sr * 0.17, 8, neg=True)             # nostrils
    c.extra(bm_sphere(nose + V(0, sr * 0.22, sr * 0.62), sr * 0.48, 1.15, 0.8, 0.7), DARK, 'head')
    eye_pair(c, hs * 0.56, hy + hs * 0.18, hz + hs * 0.46, max(0.012, hs * 0.16))
    # neck-to-shoulder muscle, chest muscles, elbow and knee definition
    for sx in (-1, 1):
        c.limb(V(sx * hs * 0.45, hy - hs * 0.45, hz - hs * 0.65), V(sx * g * 0.6, H - g * 0.38, zf + g * 0.3), hs * 0.36, g * 0.34, 4.5)
        c.ell((sx * g * 0.32, H - g * 0.7, zf + g * 0.32), g * 0.34, g * 0.42, g * 0.3, 4.5)
    th = max(0.007, hs * 0.1)
    if ears == 'pointed': ear_pair(c, (hs * 0.48, hy + hs * 0.55, hz - hs * 0.18), (hs * 0.72, hy + hs * 0.55 + ear_h * 1.3, hz - hs * 0.36), hs * 0.36, th)
    elif ears == 'long': ear_pair(c, (hs * 0.34, hy + hs * 0.6, hz - hs * 0.25), (hs * 0.62, hy + hs * 0.6 + ear_h, hz - hs * 0.62), hs * 0.27, th, tilt=0.5)
    elif ears == 'round': ear_pair(c, (hs * 0.62, hy + hs * 0.6, hz - hs * 0.15), (hs * 0.8, hy + hs * 0.6 + hs * 0.42, hz - hs * 0.2), hs * 0.3, th, 'round')
    elif ears == 'small': ear_pair(c, (hs * 0.55, hy + hs * 0.55, hz - hs * 0.15), (hs * 0.75, hy + hs * 0.55 + ear_h * 0.7, hz - hs * 0.25), hs * 0.24, th)
    # ---- tail
    if tl > 0:
        base = V(0, H + g * 0.16, zb - g * 0.55); pts = []
        for i in range(5):
            k = i / 4
            pts.append(c.j('t%d' % i, (0, base.y + tup * k * 4 * min(1.0, tl / 0.6) - (0.15 * k * k if tup < 0 else 0), base.z - tl * k)))
        for i in range(4): c.b('tail_%d' % i, 't%d' % i, 't%d' % (i + 1), 'spine_0' if i == 0 else 'tail_%d' % (i - 1))
        def trk(k): return max(0.007, tr * (1 - 0.72 * k) * (1 + (bushy - 1) * math.sin(math.pi * min(1.0, k * 0.95))))
        c.limb(V(0, H + g * 0.1, zb), pts[0], g * 0.42, trk(0), 3)
        for i in range(4): c.limb(pts[i], pts[i + 1], trk(i / 4), trk((i + 1) / 4), 3.5 if bushy > 1.2 else 4)
        if tail_tip: c.paint['tail_3'] = SEC
    # ---- legs
    xs = g * 0.55
    def paw(P, T, bone, sx):
        if hooves:
            c.ball(P, lt * 0.62, 5)
            c.ell((P.x, lt * 0.42, P.z + lt * 0.18), lt * 0.8, lt * 0.44, lt * 0.86, 6)
        else:
            c.ell((P.x, lt * 0.52, (P.z + T.z) / 2 - lt * 0.1), lt * 0.95, lt * 0.5, lt * 1.12, 4)
            for a in (-0.6, -0.2, 0.2, 0.6):
                tp = V(P.x + a * lt * 1.25, lt * 0.36, T.z - lt * 0.35 - abs(a) * lt * 0.5)
                c.ball(tp, lt * 0.35, 6)
                if claws: c.extra(bm_cone(tp + V(0, 0.0, lt * 0.22), tp + V(0, -lt * 0.32, lt * 0.62), lt * 0.11, 8), DARK, bone)
    for side, sx in (('l', -1), ('r', 1)):
        X = sx * xs; sp = sx * sprawl
        # front leg: shoulder - elbow - wrist - paw - toes
        S = c.j('fS' + side, (X, H - g * 0.3, zf + g * 0.1))
        E = c.j('fE' + side, (X * 1.02 + sp, H * 0.55, zf - g * 0.25))
        W = c.j('fW' + side, (X * 0.95 + sp, H * 0.16, zf - g * 0.08))
        if hooves: P = c.j('fP' + side, (X * 0.95 + sp, lt * 0.95, zf - g * 0.03)); T = c.j('fT' + side, (X * 0.95 + sp, 0.0, zf - g * 0.03 + lt * 0.55))
        else: P = c.j('fP' + side, (X * 0.95 + sp, lt * 0.8, zf + lt * 0.15)); T = c.j('fT' + side, (X * 0.95 + sp, lt * 0.35, zf + lt * 1.9))
        n = 'leg_f' + side
        c.b(n + '_0', 'fS' + side, 'fE' + side, 'spine_1'); c.b(n + '_1', 'fE' + side, 'fW' + side, n + '_0')
        c.b(n + '_2', 'fW' + side, 'fP' + side, n + '_1'); c.b(n + '_3', 'fP' + side, 'fT' + side, n + '_2')
        c.limb(S, E, lt * 1.65 * m, lt * 1.2, 3.5)
        c.ball(E + V(0, 0, -lt * 0.45), lt * 0.72, 5)
        c.limb(E, W, lt * 1.2 * (0.6 + 0.4 * m), lt * 0.6, 4)
        c.ball(W, lt * 0.74, 5)
        c.limb(W, P, lt * 0.64, lt * 0.6, 5)
        paw(P, T, n + '_3', sx)
        # hind leg: hip - stifle - hock - paw - toes
        Hp = c.j('bH' + side, (X, H - g * 0.12, zb + g * 0.12))
        K = c.j('bK' + side, (X * 1.05 + sp, H * 0.56, zb + g * 0.55))
        A = c.j('bA' + side, (X * 0.95 + sp, H * 0.27, zb - g * 0.42))
        if hooves: P = c.j('bP' + side, (X * 0.95 + sp, lt * 0.95, zb - g * 0.25)); T = c.j('bT' + side, (X * 0.95 + sp, 0.0, zb - g * 0.25 + lt * 0.55))
        else: P = c.j('bP' + side, (X * 0.95 + sp, lt * 0.8, zb - g * 0.2)); T = c.j('bT' + side, (X * 0.95 + sp, lt * 0.35, zb - g * 0.2 + lt * 1.9))
        n = 'leg_b' + side
        c.b(n + '_0', 'bH' + side, 'bK' + side, 'spine_0'); c.b(n + '_1', 'bK' + side, 'bA' + side, n + '_0')
        c.b(n + '_2', 'bA' + side, 'bP' + side, n + '_1'); c.b(n + '_3', 'bP' + side, 'bT' + side, n + '_2')
        c.limb(Hp, K, lt * 2.0 * m, lt * 1.4, 3.5)
        c.limb(K, A, lt * 1.35 * (0.6 + 0.4 * m), lt * 0.6, 4)
        c.ell(K.lerp(A, 0.35) + V(0, 0, -lt * 0.55), lt * 0.6 * m, lt * 1.25, lt * 0.68, 4, f=(0, 0, 1), up=A - K)   # calf
        c.ball(A + V(0, lt * 0.2, -lt * 0.45), lt * 0.45, 6)                                                       # heel
        c.limb(A, P, lt * 0.6, lt * 0.58, 5)
        paw(P, T, n + '_3', sx)
    # ---- species features
    if mane:
        for i in range(9):
            k = i / 8; p = N0.lerp(N1, k) + V(0, g * 0.62 * (1 - k) + hs * 0.55 * k, -0.02)
            c.ell(p, g * 0.09, g * 0.3, nl * 0.09, 4, f=N1 - N0)
        c.paint_fn = lambda bn, cg, ng: SEC if bn in ('neck', 'spine_1') and ng.y > 0.2 and abs(cg.x) < g * 0.2 and cg.y > H + g * 0.35 else None
    if spikes:
        random.seed(5)
        for i in range(70):
            a = random.uniform(-1.3, 1.3); z = random.uniform(zb - g * 0.2, zf + g * 0.1)
            base = V(math.sin(a) * g * 0.95, H + 0.0 + math.cos(a) * g * 0.95, z)
            out = V(math.sin(a), math.cos(a), -0.6).normalized()
            c.extra(bm_cone(base, base + out * g * 0.55, g * 0.06, 6), DARK, 'spine_0' if z < zm else 'spine_1')
    if shell:
        c.ell((0, H + g * 0.3, zm), g * 1.32, g * 0.88, L * 0.52, 5)
        c.ell((0, H - g * 0.42, zm), g * 1.15, g * 0.3, L * 0.46, 5)
        c.paint_fn = lambda bn, cg, ng: SEC if bn.startswith('spine') and cg.y > H - g * 0.15 else (DARK if bn.startswith('spine') and cg.y > H - g * 0.3 else None)
    if back_spikes:
        for i in range(16):
            k = i / 15; z = zf - (zf - zb) * k; y = H + g * 0.72 - 0.02 * k
            c.extra(bm_cone((0, y - g * 0.25, z), (0, y + g * (0.95 - 0.35 * k), z - g * 0.45), g * 0.15, 8), HORN, 'spine_1' if z > zm else 'spine_0')
        if tl > 0:
            for i in range(14):
                k = (i + 0.5) / 14; p = c.J['t0'].lerp(c.J['t4'], k); rr = tr * (1 - 0.72 * k)
                c.extra(bm_cone(p + V(0, rr * 0.4, 0), p + V(0, rr * 0.6 + g * 0.6 * (1 - k * 0.6), -g * 0.3), g * 0.12 * (1 - k * 0.5), 8), HORN, 'tail_%d' % min(3, int(k * 4)))
    if belly_plates:   # ridged plates under the neck and chest
        for i in range(10):
            k = i / 9; p = N0.lerp(N1, k) + V(0, -(g * 0.78 * (1 - k) + hs * 0.6 * k), 0.0)
            c.ell(p, (g * 0.55 * (1 - k) + hs * 0.45 * k), 0.012, nl * 0.07, 8, f=N1 - N0)
    if back_spikes and nl > 0.3:   # smaller spikes up the neck to the head
        for i in range(7):
            k = (i + 0.5) / 7; p = N0.lerp(N1, k) + V(0, g * 0.8 * (1 - k) + hs * 0.6 * k, 0); d = N1 - N0
            c.extra(bm_cone(p - V(0, g * 0.15, 0), p + V(0, g * 0.6 * (1 - k * 0.5), -g * 0.3), g * 0.11, 8), HORN, 'neck')
    if horns:          # swept-back curved horns and a crown of small spikes
        for sx in (-1, 1):
            b0 = V(sx * hs * 0.45, hy + hs * 0.6, hz - hs * 0.25)
            c.extra(bm_cone(b0, b0 + V(sx * hs * 0.35, hs * 0.7, -hs * 2.1), hs * 0.17, 10, bend=(sx * hs * 0.1, hs * 0.75, 0)), HORN, 'head')
            for j, (ax, ay) in enumerate(((0.75, 0.25), (0.85, -0.05), (0.8, -0.35), (0.6, -0.6))):
                p = V(sx * hs * ax, hy + hs * ay, hz - hs * 0.55)
                c.extra(bm_cone(p, p + V(sx * hs * 0.35, hs * 0.1, -hs * (0.9 - j * 0.12)), hs * 0.07, 8, bend=(0, hs * 0.15, 0)), HORN, 'head')
            c.ell((sx * hs * 0.62, hy + hs * 0.25, hz + hs * 0.1), hs * 0.18, hs * 0.14, hs * 0.55, 5)   # brow ridge
    if wings:          # bat wings: arm (shoulder - elbow - wrist), three long fingers, membrane to the flank
        sp = wings
        for side, sx in (('l', -1), ('r', 1)):
            wy = H + g * 0.6
            w0 = c.j('w0' + side, (sx * g * 0.45, wy, zf - g * 0.15))
            # spread flat like a gliding bat: elbow, wrist forward, leading finger to the tip
            w1 = c.j('w1' + side, (sx * sp * 0.28, wy + sp * 0.06, zf - g * 0.3))
            w2 = c.j('w2' + side, (sx * sp * 0.52, wy + sp * 0.08, zf + sp * 0.02))
            w3 = c.j('w3' + side, (sx * sp * 1.0, wy + sp * 0.02, zf - sp * 0.3))
            n = 'wing_' + side
            c.b(n + '_0', 'w0' + side, 'w1' + side, 'spine_1'); c.b(n + '_1', 'w1' + side, 'w2' + side, n + '_0'); c.b(n + '_2', 'w2' + side, 'w3' + side, n + '_1')
            c.limb(w0, w1, g * 0.3, g * 0.12, 4); c.ball(w1, g * 0.13, 5); c.limb(w1, w2, g * 0.11, g * 0.07, 5)
            f2 = w2 + V(sx * sp * 0.36, -sp * 0.05, -sp * 0.62); f3 = w2 + V(sx * sp * 0.12, -sp * 0.07, -sp * 0.8)
            for fp in (w3, f2, f3): c.extra(bm_cone(w2, fp, g * 0.045, 8, r2=g * 0.012), PRI, n + '_2')
            c.extra(bm_cone(w2, w2 + V(sx * sp * 0.02, sp * 0.1, sp * 0.06), g * 0.05, 8, bend=(0, 0, sp * 0.03)), HORN, n + '_2')   # thumb claw
            c.extra(bm_cone(w3, w3 + V(sx * sp * 0.04, 0, -sp * 0.05), g * 0.02, 6), HORN, n + '_2')
            tr_ = V(sx * g * 0.5, H + g * 0.35, zb + g * 0.1)
            # scalloped trailing edge: membrane sags in between the fingers
            pts = [w0 + V(0, -0.01, 0), w1, w2, w3, w3.lerp(f2, 0.5) + V(-sx * sp * 0.04, 0, sp * 0.12), f2, f2.lerp(f3, 0.5) + V(-sx * sp * 0.02, 0, sp * 0.12), f3, f3.lerp(tr_, 0.5) + V(0, 0, sp * 0.16), tr_]
            for a_, b_, c_ in ((0, 1, 9), (1, 2, 9), (2, 7, 8), (2, 8, 9), (2, 3, 4), (2, 4, 5), (2, 5, 6), (2, 6, 7)):
                c.extra(bm_flat([pts[a_], pts[b_], pts[c_]], 0.016), MEMB, [n + '_0', n + '_1', n + '_2', 'spine_1'])
    if not horns: c.sock('horns', 'head', (0, hy + hs * 0.8, hz + hs * 0.05))
    c.sock('wings', 'spine_1', (0, H + g * 0.9, zf * 0.6))
    c.sock('halo', 'spine_1', (0, H, zm))
    return build(c)

def biped(cid, species, tags, hip=0.8, torso=0.6, w=0.2, g=1.0, hunch=0.0, hs=0.13, arm_len=0.95, snout=0.04, tail=0.0,
          ears='pointed', nose=0.0, hat=False, stone=False, musc=1.0, face=False):
    c = C(cid, species, 'biped', tags, 9500); m = musc
    hy, hz = hip + torso + hs + 0.05, hunch * 1.3 + 0.04
    c.paw_h = hip * 0.07
    c.j('pelvis', (0, hip, 0)); c.j('belly', (0, hip + torso * 0.4, hunch * 0.4)); c.j('chest', (0, hip + torso * 0.78, hunch))
    c.j('head', (0, hy, hz)); c.j('face', (0, hy, hz + hs)); c.j('jaw0', (0, hy - hs * 0.3, hz)); c.j('chin', (0, hy - hs * 0.78, hz + hs * 0.68 + snout))
    c.b('spine_0', 'pelvis', 'belly'); c.b('spine_1', 'belly', 'chest', 'spine_0'); c.b('neck', 'chest', 'head', 'spine_1')
    c.b('head', 'head', 'face', 'neck'); c.b('jaw', 'jaw0', 'chin', 'head')
    # torso
    c.ell((0, hip + 0.03, -0.01), w * 0.82, 0.11 * g, 0.1 * g, 3)                                     # pelvis
    for sx in (-1, 1): c.ell((sx * w * 0.36, hip - 0.01, -0.06 * g), w * 0.4, 0.1 * g, 0.08 * g * m, 3.5)  # glutes
    c.ell((0, hip + torso * 0.38, hunch * 0.4 + 0.01), w * 0.7, torso * 0.27, 0.115 * g, 3)          # abdomen
    c.ell((0, hip + torso * 0.7, hunch), w * 0.9, torso * 0.3, 0.135 * g, 2.8)                        # rib cage
    for sx in (-1, 1): c.ell((sx * w * 0.4, hip + torso * 0.73, hunch + 0.085 * g), w * 0.42, 0.075 * g * m, 0.055 * g * m, 3.5)  # pecs
    c.ell((0, hip + torso * 0.93, hunch - 0.02), w * 0.78, 0.06 * g, 0.075 * g, 3.5)                 # trapezius
    c.limb(V(0, hip + torso * 0.9, hunch), V(0, hy - hs * 0.55, hz - hs * 0.15), 0.07 * g, 0.06 * g, 3.5)  # neck
    # head
    c.ell((0, hy + hs * 0.12, hz - hs * 0.06), hs * 0.88, hs * 0.92, hs * 0.94, 3)                    # cranium
    c.ell((0, hy - hs * 0.32, hz + hs * 0.45 + snout * 0.5), hs * 0.56, hs * 0.42, hs * 0.42 + snout, 3.5)   # face / muzzle
    c.ell((0, hy + hs * 0.3, hz + hs * 0.72), hs * 0.7, hs * 0.16, hs * 0.2, 4.5)                    # brow
    for sx in (-1, 1): c.ball((sx * hs * 0.5, hy - hs * 0.12, hz + hs * 0.52), hs * 0.3, 4.5)         # cheeks
    c.limb(V(0, hy - hs * 0.45, hz + hs * 0.05), V(0, hy - hs * 0.72, hz + hs * 0.6 + snout), hs * 0.4, hs * 0.26, 4)  # jaw
    c.limb(V(-hs * 0.32, hy - hs * 0.45, hz + hs * 0.62 + snout * 0.8), V(hs * 0.32, hy - hs * 0.45, hz + hs * 0.62 + snout * 0.8), hs * 0.06, hs * 0.06, 8, neg=True)  # mouth
    if nose: c.ball((0, hy - hs * 0.05, hz + hs * 0.95), nose * 0.5, 3.5)
    eye_pair(c, hs * 0.38, hy + hs * 0.12, hz + hs * 0.78, max(0.012, hs * 0.13))
    th = max(0.006, hs * 0.07)
    if ears == 'pointed': ear_pair(c, (hs * 0.8, hy + hs * 0.05, hz - hs * 0.1), (hs * 1.75, hy + hs * 0.45, hz - hs * 0.35), hs * 0.22, th, tilt=1.6)
    elif ears == 'round': ear_pair(c, (hs * 0.88, hy + hs * 0.05, hz), (hs * 1.12, hy + hs * 0.25, hz - hs * 0.02), hs * 0.3, th, 'round', tilt=2.5)
    if face: c.paint_fn = lambda bn, cg, ng: SEC if bn in ('head', 'jaw') and ng.z > 0.45 and cg.y < hy + hs * 0.45 else None
    # arms
    ay = hip + torso * 0.85; Lr = torso * arm_len
    for side, sx in (('l', -1), ('r', 1)):
        S = c.j('s' + side, (sx * (w + 0.04 * g), ay, hunch)); E = c.j('e' + side, (sx * (w + 0.075 * g), ay - Lr * 0.5, hunch - 0.02))
        Wr = c.j('w' + side, (sx * (w + 0.085 * g), ay - Lr, hunch + 0.04)); Hn = c.j('p' + side, (sx * (w + 0.085 * g), ay - Lr - 0.1 * g, hunch + 0.06))
        n = 'arm_' + side
        c.b(n + '_0', 's' + side, 'e' + side, 'spine_1'); c.b(n + '_1', 'e' + side, 'w' + side, n + '_0'); c.b(n + '_2', 'w' + side, 'p' + side, n + '_1')
        c.ball(S, 0.078 * g * m, 3.5)                                                     # deltoid
        c.limb(S, E, 0.062 * g * m, 0.046 * g, 4)
        c.ell(S.lerp(E, 0.5) + V(0, 0, 0.02 * g), 0.04 * g * m, Lr * 0.18, 0.04 * g * m, 4, f=(0, 0, 1), up=E - S)   # biceps
        c.limb(E, Wr, 0.052 * g * m, 0.033 * g, 4)
        c.ell(Wr.lerp(Hn, 0.45), 0.042 * g, 0.05 * g, 0.024 * g, 4.5, f=(0, 0, 1), up=Hn - Wr)                       # hand
        for k in (-1, 0, 1):
            f0 = Wr.lerp(Hn, 0.7) + V(0, 0, k * 0.02 * g); c.limb(f0, f0 + V(sx * 0.005, -0.06 * g, 0.01 + k * 0.004), 0.014 * g, 0.011 * g, 6)
        c.paint[n + '_2'] = SEC
    # legs
    fl = hip * 0.24
    for side, sx in (('l', -1), ('r', 1)):
        x = sx * w * 0.48
        Hj = c.j('h' + side, (sx * w * 0.45, hip - 0.04, 0)); K = c.j('k' + side, (x, hip * 0.5, 0.035))
        A = c.j('a' + side, (x, hip * 0.1, -0.01)); F = c.j('f' + side, (x, hip * 0.04, fl * 0.62)); T = c.j('t' + side, (x, hip * 0.02, fl * 1.05))
        n = 'leg_' + side
        c.b(n + '_0', 'h' + side, 'k' + side, 'spine_0'); c.b(n + '_1', 'k' + side, 'a' + side, n + '_0')
        c.b(n + '_2', 'a' + side, 'f' + side, n + '_1'); c.b(n + '_3', 'f' + side, 't' + side, n + '_2')
        c.limb(Hj, K, 0.095 * g * m, 0.064 * g, 3.5)
        c.limb(K, A, 0.058 * g, 0.036 * g, 4)
        c.ell(K.lerp(A, 0.3) + V(0, 0, -0.03 * g), 0.045 * g * m, hip * 0.16, 0.04 * g * m, 4, f=(0, 0, 1), up=A - K)  # calf
        c.ball(A, 0.04 * g, 5)
        c.ell((x, hip * 0.045, fl * 0.42), 0.045 * g, hip * 0.045, fl * 0.55, 4)               # foot
        for k in (-1, 0, 1): c.ball((x + k * 0.025 * g, hip * 0.035, fl * 0.95), 0.02 * g, 6)
    if hat: c.extra(bm_cone((0, hy + hs * 0.55, hz - 0.02), (0.0, hy + hs * 0.6 + 0.45, hz - 0.1), hs * 1.12, 20, bend=(0.06, -0.04, -0.06)), SEC, 'head')
    if tail > 0:
        tn = []
        for i in range(5):
            k = i / 4; tn.append(c.j('t%d' % i, (0, hip + 0.03 + 0.35 * k * k * tail, -0.09 - tail * 0.6 * k)))
        for i in range(4): c.b('tail_%d' % i, 't%d' % i, 't%d' % (i + 1), 'spine_0' if i == 0 else 'tail_%d' % (i - 1))
        for i in range(4): c.limb(tn[i], tn[i + 1], 0.035 * (1 - i * 0.18), 0.035 * (1 - (i + 1) * 0.18), 4)
    if stone:
        random.seed(3)
        for i in range(16):
            a = random.uniform(0, 6.28); y = hip + random.uniform(0.1, torso)
            c.extra(bm_sphere((math.cos(a) * 0.17 * g, y, math.sin(a) * 0.15 * g + hunch * 0.6), 0.05 * g, 1, 0.7, 1, seg=7), DARK, 'spine_1' if y > hip + torso * 0.5 else 'spine_0')
    c.sock('horns', 'head', (0, hy + hs * 0.9, hz))
    c.sock('wings', 'spine_1', (0, hip + torso * 0.8, hunch - 0.12))
    c.sock('halo', 'spine_1', (0, hip + torso * 0.5, 0))
    return build(c)

def bird(cid, species, tags, hip=0.4, g=0.18, neck=0.3, span=0.9, hs=0.1, beak=0.12, tail=0.35, owl=False, bat=False):
    c = C(cid, species, 'bird', tags, 7500); c.paw_h = 0.0
    sc = g / 0.15
    hy, hz = hip + 0.3 + neck, 0.24 + neck * 0.2
    c.j('rump', (0, hip + 0.1, -0.24)); c.j('body', (0, hip + 0.13, -0.02)); c.j('breast', (0, hip + 0.2, 0.14))
    c.j('head', (0, hy, hz)); c.j('crown', (0, hy + hs * 0.2, hz + hs * 0.8))
    c.j('jaw0', (0, hy - hs * 0.3, hz + hs * 0.5)); c.j('chin', (0, hy - hs * 0.4, hz + hs * 0.7 + beak * 0.85))
    c.b('spine_0', 'rump', 'body'); c.b('spine_1', 'body', 'breast', 'spine_0'); c.b('neck', 'breast', 'head', 'spine_1')
    c.b('head', 'head', 'crown', 'neck'); c.b('jaw', 'jaw0', 'chin', 'head')
    c.j('t0', (0, hip + 0.1, -0.36)); c.b('tail_0', 'rump', 't0', 'spine_0')
    # body
    c.ell((0, hip + 0.14, -0.03), g * 0.9, g * 0.9, g * 1.42, 2.6, f=(0, 0.22, 1))
    c.ball((0, hip + 0.17, 0.1), g * 0.78, 2.6)
    c.limb((0, hip + 0.12, -0.18), (0, hip + 0.1, -0.34), g * 0.45, g * 0.2, 3)
    nm = V(0, hip + 0.26 + neck * 0.55, 0.19 + neck * 0.08)
    c.limb((0, hip + 0.22, 0.13), nm, g * 0.55, g * 0.42 + hs * 0.2, 3)
    c.limb(nm, V(0, hy - hs * 0.35, hz - hs * 0.3), g * 0.42 + hs * 0.2, hs * 0.68, 3)
    c.ell((0, hy, hz), hs * 0.84, hs * 0.82, hs, 3)
    eye_pair(c, hs * (0.62 if not owl else 0.42), hy + hs * 0.2, hz + hs * (0.5 if not owl else 0.78), max(0.011, hs * (0.13 if not owl else 0.17)))
    bk = HORN if not bat else DARK
    if not bat:
        c.extra(bm_cone((0, hy - hs * 0.05, hz + hs * 0.72), (0, hy - hs * 0.2, hz + hs * 0.72 + beak), hs * 0.3, 14, bend=(0, -beak * 0.25 if owl else -beak * 0.06, 0)), bk, 'head')
        c.extra(bm_cone((0, hy - hs * 0.3, hz + hs * 0.62), (0, hy - hs * 0.34, hz + hs * 0.62 + beak * 0.8), hs * 0.21, 12), bk, 'jaw')
    else:
        c.limb(V(0, hy - hs * 0.2, hz + hs * 0.6), V(0, hy - hs * 0.3, hz + hs * 1.15), hs * 0.42, hs * 0.22, 4)
        c.ball((0, hy - hs * 0.28, hz + hs * 1.18), hs * 0.16, 6)
    # legs (thigh hidden in the body)
    for side, sx in (('l', -1), ('r', 1)):
        Hj = c.j('h' + side, (sx * 0.06 * sc, hip + 0.08, -0.02)); K = c.j('k' + side, (sx * 0.075 * sc, hip * 0.72, 0.05))
        A = c.j('a' + side, (sx * 0.08 * sc, hip * 0.36, -0.03)); F = c.j('f' + side, (sx * 0.08 * sc, 0.022, 0.0)); T = c.j('ft' + side, (sx * 0.08 * sc, 0.008, 0.09 * sc))
        n = 'leg_' + side
        c.b(n + '_0', 'h' + side, 'k' + side, 'spine_0'); c.b(n + '_1', 'k' + side, 'a' + side, n + '_0')
        c.b(n + '_2', 'a' + side, 'f' + side, n + '_1'); c.b(n + '_3', 'f' + side, 'ft' + side, n + '_2')
        c.ell(Hj.lerp(K, 0.55), g * 0.32, g * 0.42, g * 0.32, 3)
        c.limb(K, A, 0.028 * sc, 0.014 * sc, 4.5)
        c.limb(A, F, 0.011 * sc, 0.01 * sc, 6)
        c.paint[n + '_2'] = HORN; c.paint[n + '_3'] = HORN
        for a in (-0.55, 0, 0.55):
            c.extra(bm_cone(F + V(0, -0.01, 0), F + V(math.sin(a) * 0.1 * sc, -0.016, math.cos(a) * 0.1 * sc), 0.009 * sc, 8), HORN, n + '_3')
        c.extra(bm_cone(F + V(0, -0.01, 0), F + V(0, -0.016, -0.06 * sc), 0.008 * sc, 8), HORN, n + '_3')
        # wing: shoulder - elbow - wrist - tip
        wy = hip + 0.24
        w0 = c.j('w0' + side, (sx * g * 0.7, wy, 0.07)); w1 = c.j('w1' + side, (sx * span * 0.32, wy + 0.03, 0.01))
        w2 = c.j('w2' + side, (sx * span * 0.6, wy + 0.04, -0.01)); w3 = c.j('w3' + side, (sx * span, wy, -0.1))
        n = 'wing_' + side
        c.b(n + '_0', 'w0' + side, 'w1' + side, 'spine_1'); c.b(n + '_1', 'w1' + side, 'w2' + side, n + '_0'); c.b(n + '_2', 'w2' + side, 'w3' + side, n + '_1')
        c.limb(w0, w1, g * 0.2, 0.022 * sc, 4.5); c.limb(w1, w2, 0.025 * sc, 0.016 * sc, 5)
        if bat:
            c.limb(w2, w3, 0.012 * sc, 0.007 * sc, 6)
            f2 = w2 + V(sx * span * 0.15, -0.02, -0.28 * sc); f3 = w2 + V(sx * span * 0.03, -0.01, -0.33 * sc)
            for fp in (f2, f3): c.extra(bm_cone(w2, fp, 0.007 * sc, 6), DARK, n + '_2')
            tr_ = V(sx * g * 0.5, wy - 0.03, -0.24)
            pts = [w0 + V(0, -0.01, 0), w1, w2, w3, w3.lerp(f2, 0.5) + V(0, 0, -0.06), f2, f2.lerp(f3, 0.5) + V(sx * 0.03, 0, 0.05), f3, f3.lerp(tr_, 0.5) + V(0, 0, 0.06), tr_]
            for a_, b_, c_ in ((0, 1, 9), (1, 2, 9), (2, 7, 8), (2, 8, 9), (2, 3, 4), (2, 4, 5), (2, 5, 6), (2, 6, 7)):
                c.extra(bm_flat([pts[a_], pts[b_], pts[c_]]), MEMB, [n + '_0', n + '_1', n + '_2', 'spine_1'])
        else:
            # coverts, secondaries (forearm), primaries (hand)
            for i in range(8):
                t = (i + 0.5) / 8; p = w0.lerp(w1, t) if t < 0.5 else w1.lerp(w2, (t - 0.5) * 2)
                c.extra(feather(p + V(0, 0.012, 0.02), p + V(sx * 0.02, 0.008, -0.11 * sc), 0.085 * sc, 0.005), SEC, n + '_0' if t < 0.5 else n + '_1')
            for i in range(9):
                t = (i + 0.5) / 9; p = w0.lerp(w2, 0.25 + 0.75 * t)
                c.extra(feather(p, p + V(sx * 0.03, -0.004, -(0.2 + 0.05 * t) * sc * (span / 0.9) ** 0.5), 0.085 * sc, 0.004), PRI, n + '_1' if t > 0.4 else n + '_0')
            for i in range(7):
                t = i / 6; p = w2.lerp(w3, t * 0.8)
                ang = 0.25 + t * 1.05; Lf = (0.24 + 0.12 * math.sin(t * math.pi * 0.85)) * sc * (span / 0.9) ** 0.5
                c.extra(feather(p, p + V(sx * math.sin(ang) * Lf, -0.004, -math.cos(ang) * Lf), 0.075 * sc, 0.004), PRI, n + '_2')
    if not bat:
        for i, a in enumerate((-0.45, -0.22, 0.0, 0.22, 0.45)):
            c.extra(feather((math.sin(a) * 0.02, hip + 0.1 + i * 0.002, -0.33), (math.sin(a) * tail * 0.8, hip + 0.1 + i * 0.002, -0.34 - math.cos(a) * tail), 0.06 * sc, 0.004), SEC, 'tail_0')
    if owl:
        c.ell((0, hy - hs * 0.02, hz + hs * 0.52), hs * 0.92, hs * 0.82, hs * 0.3, 4)
        for s in (-1, 1): c.ell((s * hs * 0.55, hy + hs * 0.85, hz - hs * 0.05), hs * 0.14, hs * 0.34, hs * 0.08, 5, f=(s * 0.3, 0, 1), up=(s * 0.35, 1, -0.2))
        c.paint_fn = lambda bn, cg, ng: SEC if bn in ('head', 'jaw') and ng.z > 0.5 else None
    if bat:
        ear_pair(c, (hs * 0.42, hy + hs * 0.6, hz - hs * 0.05), (hs * 0.8, hy + hs * 1.7, hz - hs * 0.4), hs * 0.4, max(0.005, hs * 0.07))
    c.sock('horns', 'head', (0, hy + hs * 0.9, hz))
    c.sock('wings', 'spine_1', (0, hip + 0.3, 0.05))
    c.sock('halo', 'spine_1', (0, hip + 0.15, 0))
    return build(c)

def serpent(cid, species, tags, n=12, r0=0.15, step=0.22, hs=0.13, hood=False):
    c = C(cid, species, 'serpent', tags, 6000); c.paw_h = 0
    pts = []
    for i in range(n):
        k = i / (n - 1); r = r0 * (1.0 - 0.8 * k * k)
        pts.append((c.j('s%d' % i, (0, max(r * 0.85, 0.03), -i * step)), max(0.02, r)))
    hy, hz = r0 * 1.0, step * 0.9
    c.j('head', (0, hy, hz)); c.j('snout', (0, r0 * 0.85, hz + hs * 1.6))
    c.j('jaw0', (0, hy - hs * 0.3, hz - hs * 0.2)); c.j('chin', (0, hy - hs * 0.45, hz + hs * 1.35))
    for i in range(n - 1): c.b('spine_%d' % i, 's%d' % i, 's%d' % (i + 1), None if i == 0 else 'spine_%d' % (i - 1))
    c.b('neck', 's0', 'head', 'spine_0'); c.b('head', 'head', 'snout', 'neck'); c.b('jaw', 'jaw0', 'chin', 'head')
    for i in range(n - 1): c.limb(pts[i][0], pts[i + 1][0], pts[i][1], pts[i + 1][1], 3.5)
    c.limb(pts[0][0], V(0, hy, hz - hs * 0.3), r0, hs * 0.75, 3.5)
    c.ell((0, hy + hs * 0.08, hz + hs * 0.35), hs * 0.82, hs * 0.55, hs * 0.95, 4)
    c.limb(V(0, hy, hz + hs * 0.6), V(0, r0 * 0.88, hz + hs * 1.45), hs * 0.58, hs * 0.3, 4.5)
    c.limb(V(0, hy - hs * 0.32, hz), V(0, hy - hs * 0.42, hz + hs * 1.3), hs * 0.45, hs * 0.2, 4.5)
    c.limb(V(-hs * 0.5, hy - hs * 0.25, hz + hs * 0.4), V(0, hy - hs * 0.3, hz + hs * 1.45), hs * 0.06, hs * 0.05, 8, neg=True)
    c.limb(V(hs * 0.5, hy - hs * 0.25, hz + hs * 0.4), V(0, hy - hs * 0.3, hz + hs * 1.45), hs * 0.06, hs * 0.05, 8, neg=True)
    eye_pair(c, hs * 0.58, hy + hs * 0.32, hz + hs * 0.7, max(0.012, hs * 0.13))
    if hood:
        for s in (-1, 1): c.ell((s * r0 * 0.75, r0 * 1.15, -step * 0.1), r0 * 0.7, r0 * 0.95, r0 * 0.12, 5, f=(s * 1.0, 0, 0.35), up=(0, 1, 0))
    c.paint_fn = lambda bn, cg, ng: SEC if ng.y < -0.3 else None
    c.sock('horns', 'head', (0, hy + hs * 0.6, hz + hs * 0.2))
    c.sock('wings', 'spine_1', (0, r0 * 1.6, -step))
    c.sock('halo', 'spine_2', (0, r0, -step * 2))
    return build(c)

def fish(cid, species, tags, y=0.7, L=0.95, g=0.27):
    c = C(cid, species, 'fish', tags, 5000); c.paw_h = 0
    c.j('nose', (0, y, L * 0.5)); c.j('head', (0, y + 0.02, L * 0.25)); c.j('mid', (0, y, -L * 0.05))
    c.j('tail', (0, y, -L * 0.35)); c.j('fin', (0, y, -L * 0.52))
    c.b('spine_0', 'mid', 'head'); c.b('head', 'head', 'nose', 'spine_0'); c.b('spine_1', 'mid', 'tail', 'spine_0'); c.b('tail_0', 'tail', 'fin', 'spine_1')
    c.ell((0, y + 0.01, L * 0.06), g * 0.62, g, L * 0.36, 2.6)
    c.ell((0, y + 0.02, L * 0.3), g * 0.66, g * 0.8, L * 0.2, 3)
    c.limb(V(0, y, -L * 0.15), V(0, y, -L * 0.5), g * 0.5, g * 0.12, 3.5)
    c.limb(V(-g * 0.25, y - g * 0.25, L * 0.46), V(g * 0.25, y - g * 0.25, L * 0.46), g * 0.06, g * 0.06, 8, neg=True)
    eye_pair(c, g * 0.58, y + g * 0.25, L * 0.36, max(0.016, g * 0.12))
    fins = ['spine_0', 'spine_1', 'tail_0']
    c.extra(bm_flat([(0, y, -L * 0.48), (0, y + g * 1.1, -L * 0.82), (0, y + g * 0.2, -L * 0.68), (0, y - g * 0.2, -L * 0.68), (0, y - g * 1.1, -L * 0.82)]), MEMB, ['spine_1', 'tail_0'])
    c.extra(bm_flat([(0, y + g * 0.85, L * 0.18), (0, y + g * 0.8, -L * 0.25), (0, y + g * 1.65, -L * 0.2), (0, y + g * 1.5, L * 0.05)]), MEMB, fins)
    for s in (-1, 1): c.extra(bm_flat([(s * g * 0.55, y - g * 0.3, L * 0.18), (s * (g * 0.55 + 0.22), y - g * 0.45, L * 0.04), (s * (g * 0.55 + 0.16), y - g * 0.5, -L * 0.08)]), MEMB, 'spine_0')
    c.sock('horns', 'head', (0, y + g, L * 0.3)); c.sock('wings', 'spine_0', (0, y + g, 0)); c.sock('halo', 'spine_0', (0, y, 0))
    return build(c)

def octopus(cid, species, tags, y=0.55, g=0.3):
    c = C(cid, species, 'fish', tags, 8000); c.paw_h = 0
    c.j('base', (0, y, 0)); c.j('mantle', (0, y + 0.3, -0.06)); c.j('top', (0, y + 0.58, -0.2))
    c.b('spine_0', 'base', 'mantle'); c.b('head', 'mantle', 'top', 'spine_0')
    c.ell((0, y + 0.34, -0.1), g * 0.92, g * 1.05, g * 1.0, 2.6, f=(0, 0.5, 0.86))
    c.ell((0, y + 0.06, 0.02), g * 0.85, g * 0.55, g * 0.8, 3)
    eye_pair(c, g * 0.62, y + 0.17, g * 0.48, 0.03, 'spine_0')
    for i in range(8):
        a = (i + 0.5) / 8 * math.pi * 2; ns = []
        for k in range(5):
            d = g * 0.45 + k * 0.15
            ns.append(c.j('o%d_%d' % (i, k), (math.cos(a) * d, y - 0.08 - k * 0.11 + (0.1 if k == 4 else 0), math.sin(a) * d)))
        for k in range(4): c.b('leg_%d_%d' % (i, k), 'o%d_%d' % (i, k), 'o%d_%d' % (i, k + 1), 'spine_0' if k == 0 else 'leg_%d_%d' % (i, k - 1))
        for k in range(4): c.limb(ns[k], ns[k + 1], 0.075 * (1 - k * 0.22), 0.075 * (1 - (k + 1) * 0.22) + 0.006, 3.5)
    c.paint_fn = lambda bn, cg, ng: SEC if bn.startswith('leg') and ng.y < -0.3 else None
    c.sock('horns', 'head', (0, y + 0.6, -0.1)); c.sock('wings', 'head', (0, y + 0.4, -0.1)); c.sock('halo', 'spine_0', (0, y, 0))
    return build(c)

def insect(cid, species, tags, hip=0.3, pairs=3, abd=0.45, spider=False, moth=False):
    c = C(cid, species, 'insect', tags, 7000); c.paw_h = 0
    c.j('thx', (0, hip, 0.05)); c.j('thx2', (0, hip + 0.01, 0.16))
    c.j('ab0', (0, hip + 0.04, -0.1)); c.j('ab1', (0, hip + 0.07, -0.12 - abd * 0.45)); c.j('ab2', (0, hip + 0.05, -0.12 - abd))
    c.j('head', (0, hip + 0.02, 0.26)); c.j('mouth', (0, hip - 0.01, 0.37))
    c.b('spine_0', 'thx', 'thx2'); c.b('neck', 'thx2', 'head', 'spine_0'); c.b('head', 'head', 'mouth', 'neck')
    c.b('tail_0', 'ab0', 'ab1', 'spine_0'); c.b('tail_1', 'ab1', 'ab2', 'tail_0')
    c.ell((0, hip + 0.01, 0.1), 0.095, 0.08, 0.12, 5)
    c.ball((0, hip + 0.02, 0.27), 0.08, 5)
    c.ball((0, hip + 0.03, -0.05), 0.045, 6)
    c.ell((0, hip + 0.07, -0.12 - abd * 0.45), abd * 0.38, abd * 0.33 if not moth else abd * 0.2, abd * 0.5, 4)
    c.paint['tail_0'] = SEC; c.paint['tail_1'] = SEC
    for i in range(pairs):
        z = 0.15 - i * (0.26 / max(1, pairs - 1))
        dz = 0.05 if i == 0 else -0.04 if i == pairs - 1 else 0
        for side, sx in (('l', -1), ('r', 1)):
            p0 = c.j('l%d%s0' % (i, side), (sx * 0.07, hip, z)); p1 = c.j('l%d%s1' % (i, side), (sx * 0.27, hip + 0.17, z + dz))
            p2 = c.j('l%d%s2' % (i, side), (sx * 0.42, hip * 0.35, z + dz * 2)); p3 = c.j('l%d%s3' % (i, side), (sx * 0.5, 0.0, z + dz * 2.6))
            n = 'leg_%d%s' % (i, side)
            c.b(n + '_0', 'l%d%s0' % (i, side), 'l%d%s1' % (i, side), 'spine_0'); c.b(n + '_1', 'l%d%s1' % (i, side), 'l%d%s2' % (i, side), n + '_0')
            c.b(n + '_2', 'l%d%s2' % (i, side), 'l%d%s3' % (i, side), n + '_1')
            c.limb(p0, p1, 0.026, 0.02, 6); c.ball(p1, 0.022, 7); c.limb(p1, p2, 0.019, 0.013, 6); c.limb(p2, p3, 0.012, 0.007, 7)
            for k in range(3): c.paint['%s_%d' % (n, k)] = DARK
    if spider:
        eye_pair(c, 0.035, hip + 0.07, 0.33, 0.016)
        for s in (-1, 1):
            c.extra(bm_sphere((s * 0.06, hip + 0.06, 0.3), 0.012), EYE, 'head'); c.extra(bm_sphere((s * 0.02, hip + 0.09, 0.32), 0.011), EYE, 'head')
            c.extra(bm_cone((s * 0.03, hip - 0.02, 0.33), (s * 0.02, hip - 0.1, 0.38), 0.02, 8, bend=(0, 0, -0.03)), DARK, 'head')
    else:
        eye_pair(c, 0.058, hip + 0.05, 0.3, 0.028)
        for s in (-1, 1):
            c.extra(bm_cone((s * 0.03, hip + 0.08, 0.31), (s * 0.12, hip + 0.3, 0.46), 0.007, 6, bend=(s * 0.03, -0.03, 0.02)), DARK, 'head')
            c.extra(bm_sphere((s * 0.15, hip + 0.27, 0.48), 0.014), DARK, 'head')
    if moth:
        for side, s in (('l', -1), ('r', 1)):
            c.j('mw' + side, (s * 0.06, hip + 0.1, 0.06)); c.j('mwt' + side, (s * 0.55, hip + 0.18, 0.1))
            c.b('wing_%s_0' % side, 'mw' + side, 'mwt' + side, 'spine_0')
            c.extra(bm_flat([(s * 0.05, hip + 0.1, 0.12), (s * 0.45, hip + 0.22, 0.34), (s * 0.64, hip + 0.18, 0.06), (s * 0.36, hip + 0.12, -0.1)]), MEMB, 'wing_%s_0' % side)
            c.extra(bm_flat([(s * 0.05, hip + 0.1, 0.0), (s * 0.36, hip + 0.12, -0.1), (s * 0.44, hip + 0.1, -0.36), (s * 0.14, hip + 0.1, -0.32)]), MEMB, 'wing_%s_0' % side)
    c.sock('horns', 'head', (0, hip + 0.1, 0.28)); c.sock('wings', 'spine_0', (0, hip + 0.12, 0.05)); c.sock('halo', 'spine_0', (0, hip, 0))
    return build(c)

# ---- small animals that do not fit the mammal template
def _legs4(c, spec, rf, rb, paw):
    # spec: {'f': [S,E,W,P,T], 'b': [...]} for the right side (x > 0); mirrored for the left
    for fb, pts in spec.items():
        for side, sx in (('l', -1), ('r', 1)):
            P = [V(sx * p[0], p[1], p[2]) for p in pts]
            n = 'leg_%s%s' % (fb, side); names = ['%s%s%d' % (fb, side, i) for i in range(5)]
            for nm, p in zip(names, P): c.j(nm, p)
            par = 'spine_1' if fb == 'f' else 'spine_0'
            for i in range(4): c.b('%s_%d' % (n, i), names[i], names[i + 1], par if i == 0 else '%s_%d' % (n, i - 1))
            r = rf if fb == 'f' else rb
            for i in range(3): c.limb(P[i], P[i + 1], r[i], r[i + 1], 4.5)
            paw(c, P, n + '_3', sx, fb)

def frog(cid, species, tags):
    c = C(cid, species, 'quadruped', tags, 8000); c.paw_h = -1
    c.j('pelvis', (0, 0.12, -0.12)); c.j('mid', (0, 0.14, -0.02)); c.j('chest', (0, 0.16, 0.07))
    c.j('head', (0, 0.17, 0.14)); c.j('snout', (0, 0.15, 0.25)); c.j('jaw0', (0, 0.13, 0.09)); c.j('chin', (0, 0.115, 0.24))
    c.b('spine_0', 'pelvis', 'mid'); c.b('spine_1', 'mid', 'chest', 'spine_0')
    c.b('neck', 'chest', 'head', 'spine_1'); c.b('head', 'head', 'snout', 'neck'); c.b('jaw', 'jaw0', 'chin', 'head')
    c.ell((0, 0.13, -0.03), 0.125, 0.08, 0.15, 3, f=(0, 0.35, 1))          # body, sloping up to the head
    c.ell((0, 0.105, -0.01), 0.11, 0.05, 0.13, 3.5)                         # belly
    c.ell((0, 0.165, 0.15), 0.115, 0.055, 0.1, 3.5)                         # flat wide head
    c.ell((0, 0.13, 0.155), 0.11, 0.035, 0.095, 4)                          # lower jaw
    for sx in (-1, 1):
        c.ball((sx * 0.062, 0.205, 0.15), 0.036, 5)                            # eye mounds
        c.ell((sx * 0.07, 0.16, 0.085), 0.012, 0.022, 0.022, 6)               # eardrum ridge
        c.ell((sx * 0.1, 0.155, -0.04), 0.012, 0.012, 0.09, 6)                # dorsolateral fold
    eye_pair(c, 0.062, 0.207, 0.162, 0.027)
    for sx in (-1, 1): c.ball((sx * 0.013, 0.176, 0.238), 0.0045, 8, neg=True)  # nostrils
    def paw(c, P, bone, sx, fb):
        tip = P[4]
        if fb == 'f':
            for a in (-0.5, -0.15, 0.2, 0.55): c.limb(P[3], tip + V(sx * a * 0.04, 0, -abs(a) * 0.02), 0.009, 0.007, 7)
        else:
            toes = [tip + V(sx * a * 0.07, 0, -abs(a) * 0.03) for a in (-0.6, -0.25, 0.1, 0.45, 0.8)]
            for tp in toes: c.limb(P[3], tp, 0.009, 0.006, 7)
            c.extra(bm_flat([P[3] + V(0, -0.004, 0)] + [t + V(0, -0.004, 0) for t in toes], 0.003), PRI, bone)
    _legs4(c, {'f': [(0.08, 0.1, 0.06), (0.105, 0.065, 0.035), (0.1, 0.03, 0.075), (0.1, 0.012, 0.09), (0.11, 0.006, 0.14)],
               'b': [(0.085, 0.11, -0.1), (0.17, 0.075, -0.02), (0.12, 0.04, -0.15), (0.135, 0.013, -0.07), (0.155, 0.006, 0.05)]},
           (0.022, 0.018, 0.012, 0.01), (0.045, 0.034, 0.02, 0.013), paw)
    c.paint_fn = lambda bn, cg, ng: SEC if ng.y < -0.3 and not bn.startswith('leg') else None
    c.sock('horns', 'head', (0, 0.215, 0.13)); c.sock('wings', 'spine_1', (0, 0.2, -0.02)); c.sock('halo', 'spine_1', (0, 0.12, 0))
    return build(c)

def turtle(cid, species, tags):
    c = C(cid, species, 'quadruped', tags, 9000); c.paw_h = -1
    c.j('pelvis', (0, 0.14, -0.2)); c.j('mid', (0, 0.15, 0)); c.j('chest', (0, 0.15, 0.18))
    c.j('head', (0, 0.16, 0.43)); c.j('snout', (0, 0.15, 0.52)); c.j('jaw0', (0, 0.135, 0.4)); c.j('chin', (0, 0.125, 0.5))
    c.j('t0', (0, 0.12, -0.3)); c.j('t1', (0, 0.08, -0.42))
    c.b('spine_0', 'pelvis', 'mid'); c.b('spine_1', 'mid', 'chest', 'spine_0')
    c.b('neck', 'chest', 'head', 'spine_1'); c.b('head', 'head', 'snout', 'neck'); c.b('jaw', 'jaw0', 'chin', 'head')
    c.b('tail_0', 't0', 't1', 'spine_0')
    c.ell((0, 0.22, -0.02), 0.25, 0.17, 0.31, 7)                      # carapace dome
    c.ell((0, 0.135, -0.02), 0.285, 0.03, 0.345, 7)                   # shell rim
    c.ell((0, 0.11, -0.02), 0.24, 0.035, 0.3, 6)                      # plastron
    def dome(x, z): return 0.22 + 0.17 * math.sqrt(max(0.0, 1 - ((z + 0.02) / 0.31) ** 2 - (x / 0.25) ** 2))
    for z in (0.15, 0.04, -0.07, -0.18):                               # vertebral scutes (raised plates)
        c.ell((0, dome(0, z) + 0.002, z), 0.06, 0.014, 0.045, 9, f=(0, -(z + 0.02) * 1.2, 1))
    for sx in (-1, 1):                                                 # costal scutes
        for z in (0.11, -0.02, -0.15):
            x = sx * 0.13; d = dome(x, z)
            c.ell((x, d - 0.004, z), 0.05, 0.013, 0.05, 9, f=(0, 0, 1), up=(sx * 0.9, 1, 0))
    c.ell((0, 0.13, 0.0), 0.19, 0.06, 0.25, 3)                         # soft body under the shell
    c.limb(V(0, 0.13, 0.2), V(0, 0.155, 0.4), 0.05, 0.04, 3.5)         # neck
    c.ell((0, 0.16, 0.44), 0.05, 0.042, 0.068, 4)                      # head
    c.limb(V(0, 0.15, 0.47), V(0, 0.14, 0.515), 0.032, 0.018, 5)       # beak
    c.limb(V(-0.045, 0.138, 0.43), V(0, 0.135, 0.52), 0.005, 0.004, 9, neg=True)
    c.limb(V(0.045, 0.138, 0.43), V(0, 0.135, 0.52), 0.005, 0.004, 9, neg=True)
    eye_pair(c, 0.036, 0.172, 0.47, 0.011)
    c.limb(V(0, 0.12, -0.28), V(0, 0.08, -0.42), 0.028, 0.008, 5)       # tail
    def paw(c, P, bone, sx, fb):
        c.ell((P[3].x, 0.02, P[3].z + (0.025 if fb == 'f' else 0.015)), 0.045, 0.02, 0.05, 5)
        for a in (-0.5, 0, 0.5):
            tp = V(P[3].x + a * 0.04, 0.015, P[3].z + 0.055)
            c.extra(bm_cone(tp, tp + V(a * 0.01, -0.012, 0.025), 0.007, 6), DARK, bone)
    _legs4(c, {'f': [(0.17, 0.13, 0.16), (0.27, 0.11, 0.2), (0.29, 0.05, 0.21), (0.29, 0.025, 0.23), (0.3, 0.01, 0.28)],
               'b': [(0.16, 0.13, -0.2), (0.25, 0.11, -0.22), (0.27, 0.05, -0.25), (0.27, 0.025, -0.24), (0.28, 0.01, -0.19)]},
           (0.05, 0.046, 0.04, 0.035), (0.052, 0.046, 0.04, 0.035), paw)
    c.paint_fn = lambda bn, cg, ng: (SEC if cg.y > 0.15 else DARK if cg.y > 0.12 else None) if bn.startswith('spine') and abs(cg.x) < 0.3 and abs(cg.z + 0.02) < 0.36 else None
    c.sock('horns', 'head', (0, 0.2, 0.43)); c.sock('wings', 'spine_1', (0, 0.34, 0.0)); c.sock('halo', 'spine_1', (0, 0.2, 0))
    return build(c)

def hedgehog(cid, species, tags):
    c = C(cid, species, 'quadruped', tags, 9000); c.paw_h = -1
    c.j('pelvis', (0, 0.1, -0.1)); c.j('mid', (0, 0.11, 0.0)); c.j('chest', (0, 0.1, 0.08))
    c.j('head', (0, 0.095, 0.14)); c.j('snout', (0, 0.07, 0.26)); c.j('jaw0', (0, 0.075, 0.13)); c.j('chin', (0, 0.06, 0.23))
    c.b('spine_0', 'pelvis', 'mid'); c.b('spine_1', 'mid', 'chest', 'spine_0')
    c.b('neck', 'chest', 'head', 'spine_1'); c.b('head', 'head', 'snout', 'neck'); c.b('jaw', 'jaw0', 'chin', 'head')
    c.ell((0, 0.1, -0.02), 0.115, 0.085, 0.15, 3, f=(0, 0.12, 1))             # body
    c.ell((0, 0.065, 0.0), 0.09, 0.04, 0.12, 3.5)                              # belly
    c.ell((0, 0.09, 0.14), 0.065, 0.055, 0.07, 3.5)                            # head
    c.limb(V(0, 0.085, 0.17), V(0, 0.068, 0.255), 0.042, 0.013, 4.5)           # long snout
    c.limb(V(0, 0.062, 0.14), V(0, 0.058, 0.235), 0.03, 0.01, 5)               # lower jaw
    c.extra(bm_sphere((0, 0.07, 0.262), 0.012, 1.1, 0.9, 0.8), DARK, 'head')
    eye_pair(c, 0.035, 0.1, 0.19, 0.011)
    ear_pair(c, (0.04, 0.125, 0.12), (0.052, 0.15, 0.115), 0.016, 0.006, 'round')
    def paw(c, P, bone, sx, fb):
        c.ell((P[3].x, 0.008, P[3].z + 0.012), 0.016, 0.008, 0.02, 5)
        for a in (-0.5, 0, 0.5):
            tp = V(P[3].x + a * 0.016, 0.006, P[3].z + 0.03)
            c.extra(bm_cone(tp, tp + V(0, -0.004, 0.012), 0.003, 5), DARK, bone)
    _legs4(c, {'f': [(0.07, 0.07, 0.08), (0.078, 0.045, 0.065), (0.078, 0.02, 0.08), (0.078, 0.01, 0.09), (0.082, 0.005, 0.115)],
               'b': [(0.07, 0.07, -0.09), (0.08, 0.045, -0.07), (0.08, 0.022, -0.1), (0.08, 0.01, -0.095), (0.084, 0.005, -0.07)]},
           (0.022, 0.017, 0.012, 0.01), (0.025, 0.018, 0.012, 0.01), paw)
    random.seed(11)
    for i in range(260):
        u = random.uniform(-1.25, 1.25); z = random.uniform(-0.16, 0.11)
        if z > 0.06 and abs(u) > 0.9: continue
        k = max(0.0, 1 - ((z + 0.02) / 0.16) ** 2) ** 0.5
        base = V(math.sin(u) * 0.11 * k, 0.1 + math.cos(u) * 0.08 * k, z)
        out = V(math.sin(u) * 0.8, math.cos(u), -0.9 - (z + 0.02) * 2).normalized()
        L = random.uniform(0.06, 0.085)
        c.extra(bm_cone(base, base + out * L, 0.0045, 4), DARK if i % 3 else SEC, 'spine_0' if z < 0 else 'spine_1')
    c.paint_fn = lambda bn, cg, ng: SEC if bn in ('head', 'jaw', 'neck') or ng.y < -0.3 else None
    c.sock('horns', 'head', (0, 0.15, 0.13)); c.sock('wings', 'spine_1', (0, 0.2, -0.02)); c.sock('halo', 'spine_1', (0, 0.1, 0))
    return build(c)


# ================================================================ species library
LIB = [
 (quadruped, 'wolf', 'wolf,dog', 'forest,predator', dict(H=0.72, L=1.25, g=0.16, chest=1.2, nl=0.4, hs=0.12, sl=0.2, sr=0.055, tl=0.75, tr=0.08, tup=-0.03, ears='pointed', ear_h=0.13, bushy=1.6)),
 (quadruped, 'fox', 'fox', 'forest,agile,stealth', dict(H=0.48, L=0.95, g=0.12, chest=1.1, nl=0.3, hs=0.1, sl=0.18, sr=0.04, lt=0.035, tl=0.75, tr=0.1, tup=0.02, ears='pointed', ear_h=0.15, tail_tip=True, bushy=1.7)),
 (quadruped, 'dog', 'dog', 'forest,loyal', dict(H=0.62, L=1.0, g=0.16, chest=1.15, nl=0.35, hs=0.13, sl=0.13, sr=0.06, lt=0.05, tl=0.5, tr=0.05, tup=0.1, ears='round', ear_h=0.1)),
 (quadruped, 'cat', 'cat', 'agile,stealth', dict(H=0.42, L=0.9, g=0.11, chest=1.05, nl=0.24, hs=0.1, sl=0.05, sr=0.05, lt=0.032, tl=0.8, tr=0.035, tup=-0.02, ears='pointed', ear_h=0.09)),
 (quadruped, 'lynx', 'lynx', 'agile,stealth,predator', dict(H=0.6, L=1.05, g=0.15, chest=1.1, nl=0.28, hs=0.13, sl=0.06, sr=0.065, lt=0.05, tl=0.18, tr=0.05, tup=0.05, ears='pointed', ear_h=0.15, tail_tip=True, musc=1.15)),
 (quadruped, 'bear', 'bear', 'strong,tough,forest', dict(H=0.78, L=1.35, g=0.24, chest=1.0, nl=0.3, hs=0.2, sl=0.13, sr=0.09, lt=0.1, tl=0.12, tr=0.07, ears='round', belly_drop=0.03, musc=1.35, hump=1.0)),
 (quadruped, 'deer', 'deer', 'forest,prey', dict(H=0.95, L=1.2, g=0.17, chest=1.1, nl=0.55, hs=0.11, sl=0.18, sr=0.05, lt=0.04, tl=0.15, tr=0.05, tup=0.1, ears='long', ear_h=0.14, hooves=True, neck_up=1.1)),
 (quadruped, 'unicorn', 'unicorn', 'magic,prey', dict(H=1.05, L=1.3, g=0.18, chest=1.1, nl=0.7, hs=0.11, sl=0.22, sr=0.055, lt=0.04, tl=0.6, tr=0.07, tup=-0.05, ears='pointed', ear_h=0.12, hooves=True, mane=True, tail_tip=True, bushy=1.4)),
 (quadruped, 'rabbit', 'rabbit', 'prey,agile', dict(H=0.32, L=0.55, g=0.13, chest=1.0, nl=0.12, hs=0.1, sl=0.04, sr=0.05, lt=0.04, tl=0.08, tr=0.06, ears='long', ear_h=0.28, claws=False)),
 (quadruped, 'mouse', 'mouse', 'prey,stealth', dict(H=0.14, L=0.32, g=0.08, chest=1.0, nl=0.04, hs=0.06, sl=0.075, sr=0.025, lt=0.02, tl=0.4, tr=0.012, tup=0.0, ears='round', claws=False)),
 (hedgehog, 'hedgehog', 'hedgehog', 'prey,tough', dict()),
 (quadruped, 'dragon', 'dragon', 'fire,magic,predator', dict(H=0.72, L=1.4, g=0.17, chest=0.85, nl=0.7, neck_up=1.05, hs=0.14, sl=0.27, sr=0.065, lt=0.065, tl=1.35, tr=0.13, tup=-0.03, ears='none', musc=1.2, back_spikes=True, sprawl=0.04, wings=1.65, horns=True, belly_plates=True, neck_r=0.6)),
 (quadruped, 'lizard', 'lizard', 'stealth,fire', dict(H=0.28, L=0.9, g=0.12, chest=1.05, nl=0.18, hs=0.09, sl=0.12, sr=0.045, lt=0.035, tl=0.9, tr=0.09, tup=-0.04, ears='none', sprawl=0.08)),
 (turtle, 'turtle', 'turtle', 'tough,water', dict()),
 (frog, 'frog', 'frog', 'water,agile', dict()),
 (bird, 'bird', 'bird', 'sky,agile', dict(hip=0.32, g=0.15, neck=0.18, span=0.75, hs=0.085, beak=0.1)),
 (bird, 'phoenix', 'phoenix', 'sky,fire,magic', dict(hip=0.45, g=0.18, neck=0.32, span=1.05, hs=0.1, beak=0.12, tail=0.7)),
 (bird, 'owl', 'owl', 'night,stealth,sky', dict(hip=0.2, g=0.22, neck=0.04, span=0.8, hs=0.15, beak=0.05, owl=True, tail=0.25)),
 (bird, 'bat', 'bat', 'night,stealth,sky', dict(hip=0.25, g=0.12, neck=0.05, span=0.7, hs=0.09, beak=0.04, bat=True)),
 (serpent, 'snake', 'snake', 'stealth,poison', dict(n=12, r0=0.15, step=0.22, hs=0.12, hood=True)),
 (serpent, 'worm', 'worm', 'prey', dict(n=9, r0=0.12, step=0.18, hs=0.11)),
 (fish, 'fish', 'fish', 'water', dict()),
 (octopus, 'octopus', 'octopus', 'water,stealth', dict()),
 (insect, 'beetle', 'beetle', 'tough', dict(hip=0.28, pairs=3, abd=0.55)),
 (insect, 'spider', 'spider', 'poison,predator', dict(hip=0.32, pairs=4, abd=0.45, spider=True)),
 (insect, 'butterfly', 'butterfly', 'sky,magic', dict(hip=0.3, pairs=3, abd=0.35, moth=True)),
 (biped, 'monkey', 'monkey', 'agile,playful', dict(hip=0.45, torso=0.5, w=0.16, g=1.1, hunch=0.1, hs=0.13, arm_len=1.3, snout=0.03, tail=0.9, ears='round', face=True)),
 (biped, 'gnome', 'gnome', 'magic', dict(hip=0.38, torso=0.45, w=0.15, g=1.05, hs=0.15, arm_len=0.9, nose=0.1, ears='pointed', hat=True)),
 (biped, 'golem', 'golem', 'strong,tough,stone', dict(hip=0.8, torso=0.85, w=0.34, g=2.0, hunch=0.12, hs=0.15, arm_len=1.15, ears='none', stone=True, musc=1.3)),
]
for fn, cid, sp, tags, kw in LIB:
    if ONLY and cid not in ONLY: continue
    fn(cid, sp, tags, **kw)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_extras=True, export_skins=True, export_animations=False, export_yup=True, export_apply=False)
npcs = [o.name for o in bpy.data.objects if o.name.startswith('npc__')]
tri = {o.name: len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'}
print('NPCS_OK', len(npcs), 'faces', sum(tri.values()), 'max', max(tri.values()), os.path.getsize(OUT))
