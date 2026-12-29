# Generates whole, skinned creature models ("NPC models") for every species: assets/npcs.glb
# Run:  blender --background --factory-startup --python tools/make_npcs.py
#
# Each creature is one seamless mesh (skin modifier + subdivision) bound to an armature.
# The game animates the bones procedurally (walk, look, tail wag, wing flap), recolours the
# materials from the creature passport, scales bones for variety and attaches horns/wings.
# Naming (unique across the file, because three.js renames duplicates):
#   npc__<id>             armature object, custom props: species, body, tags
#   <id>__<bone>          bones: root, spine_0.., neck, head, tail_0.., leg_fl_0.., arm_l_0.., wing_l_0..
#   <id>__sock_<name>     empties parented to bones: horns, wings, halo
# Coordinates in the helpers are GAME coordinates: x right, y up, z forward.
import bpy, bmesh, math, os, random
import numpy as np
from mathutils import Vector, Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'npcs.glb')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
coll = scene.collection

def G(x, y, z): return Vector((x, -z, y))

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

# ---------------------------------------------------------------- creature builder
class C:
    def __init__(self, cid, species, body, tags=''):
        self.id, self.species, self.body, self.tags = cid, species, body, tags
        self.nodes = {}      # name -> (Vector game, radius)
        self.edges = []      # (a, b)
        self.bones = []      # (bone, head_node, tail_node, parent)
        self.extras = []     # (bmesh, material index, bone)
        self.socks = []      # (name, bone, game pos)
        self.paint = {}      # bone -> material for whole bone region
    def n(self, name, x, y, z, r):
        self.nodes[name] = (Vector((x, y, z)), r); return name
    def e(self, *chain):
        for a, b in zip(chain, chain[1:]): self.edges.append((a, b))
    def b(self, bone, a, t, parent=None):
        self.bones.append((bone, a, t, parent))
    def chain(self, prefix, names, parent):
        # bones along a node chain: prefix_0, prefix_1, ...
        self.e(*names)
        p = parent
        for i, (a, t) in enumerate(zip(names, names[1:])):
            bn = '%s_%d' % (prefix, i); self.b(bn, a, t, p); p = bn
        return p
    def extra(self, bm, mat, bone): self.extras.append((bm, mat, bone))
    def sock(self, name, bone, x, y, z): self.socks.append((name, bone, Vector((x, y, z))))

# geometry helpers producing bmesh in game coords
def bm_sphere(c, r, sx=1, sy=1, sz=1, seg=10):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(5, seg // 2), radius=1)
    for v in bm.verts:
        v.co = G(c[0] + v.co.x * r * sx, c[1] + v.co.z * r * sy, c[2] - v.co.y * r * sz)
    return bm
def bm_cone(base, tip, r, seg=8, r2=0.0):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r2, depth=1)
    bmesh.ops.translate(bm, vec=Vector((0, 0, 0.5)), verts=bm.verts)
    a, t = G(*base), G(*tip); d = t - a
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(a) @ rot @ Matrix.Diagonal((1, 1, d.length, 1)), verts=bm.verts)
    return bm
def bm_flat(pts, thick=0.01):
    bm = bmesh.new(); vs = [bm.verts.new(G(*p)) for p in pts]; f = bm.faces.new(vs)
    bm.normal_update(); n = f.normal.copy()
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=n * thick, verts=[e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def eyes(c, bone, x, y, z, r=0.018):
    for s in (-1, 1): c.extra(bm_sphere((s * x, y, z), r, seg=8), EYE, bone)
def ear(c, bone, base, tip, r, inner=True):
    for s in (-1, 1):
        bx, by, bz = base; tx, ty, tz = tip
        c.extra(bm_cone((s * bx, by, bz), (s * tx, ty, tz), r, seg=6), PRI, bone)
        if inner: c.extra(bm_cone((s * bx, by + 0.005, bz + r * 0.35), (s * (bx + (tx - bx) * 0.75), by + (ty - by) * 0.75, bz + (tz - bz) * 0.75 + r * 0.3), r * 0.6, seg=5), SEC, bone)

def build(c):
    names = list(c.nodes.keys()); idx = {k: i for i, k in enumerate(names)}
    me = bpy.data.meshes.new(c.id + '_skin')
    me.from_pydata([G(*c.nodes[k][0]) for k in names], [(idx[a], idx[b]) for a, b in c.edges], []); me.update()
    ob = bpy.data.objects.new(c.id + '_skin', me); coll.objects.link(ob)
    ob.modifiers.new('skin', 'SKIN')
    sv = me.skin_vertices[0].data
    for k in names: r = c.nodes[k][1]; sv[idx[k]].radius = (r, r)
    sv[idx[c.bones[0][1]]].use_root = True
    s = ob.modifiers.new('sub', 'SUBSURF'); s.levels = 2
    dg = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    # bones as segments (blender coords)
    segs = [(bn, G(*c.nodes[a][0]), G(*c.nodes[t][0])) for bn, a, t, p in c.bones]
    bm = bmesh.new(); bm.from_mesh(mesh)
    co = np.array([v.co[:] for v in bm.verts])
    A = np.array([s[1][:] for s in segs]); B = np.array([s[2][:] for s in segs])
    AB = B - A; L2 = np.maximum((AB ** 2).sum(1), 1e-9)
    t = np.clip((((co[:, None, :] - A[None]) * AB[None]).sum(2)) / L2[None], 0, 1)
    P = A[None] + t[..., None] * AB[None]
    d = np.sqrt(((co[:, None, :] - P) ** 2).sum(2)) + 1e-4
    order = np.argsort(d, 1)
    # material per face from dominant bone and orientation
    dom = order[:, 0]
    boneNames = [s[0] for s in segs]
    for f in bm.faces:
        vi = [v.index for v in f.verts]
        bn = boneNames[np.bincount(dom[vi]).argmax()]
        mat = c.paint.get(bn, PRI)
        zc = sum(co[i][2] for i in vi) / len(vi)
        if mat == PRI and f.normal.z < -0.45 and (bn.startswith('spine') or bn.startswith('neck') or bn == 'head'): mat = SEC
        if mat == PRI and c.body in ('quadruped', 'biped') and zc < c.paw_h and bn.startswith(('leg', 'arm')): mat = DARK
        f.material_index = mat
    bm.to_mesh(mesh); bm.free()
    box_uv(mesh); mesh.shade_smooth()
    body = new_obj('npcmesh__' + c.id, mesh)
    for bn in boneNames: body.vertex_groups.new(name=c.id + '__' + bn)
    # 2-bone blend, sharper falloff
    for i in range(len(co)):
        j0, j1 = order[i, 0], order[i, 1]
        d0, d1 = d[i, j0], d[i, j1]
        w1 = 0.0 if d1 > d0 * 1.6 else 0.5 * (1 - (d1 / d0 - 1) / 0.6)
        body.vertex_groups[j0].add([i], 1 - w1, 'REPLACE')
        if w1 > 0.01: body.vertex_groups[j1].add([i], w1, 'REPLACE')
    # extras (eyes, ears, horns, wings...) rigidly on a bone
    objs = [body]
    for k, (ebm, mat, bone) in enumerate(c.extras):
        em = bpy.data.meshes.new('x'); ebm.to_mesh(em); ebm.free()
        for p in em.polygons: p.material_index = mat
        box_uv(em); em.shade_smooth()
        eo = new_obj('x_%s_%d' % (c.id, k), em)
        vg = eo.vertex_groups.new(name=c.id + '__' + bone); vg.add(list(range(len(em.vertices))), 1.0, 'REPLACE')
        objs.append(eo)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = body
    if len(objs) > 1: bpy.ops.object.join()
    body.name = 'npcmesh__' + c.id
    # armature
    arm = bpy.data.armatures.new(c.id + '_arm')
    ao = bpy.data.objects.new('npc__' + c.id, arm); coll.objects.link(ao)
    ao['species'] = c.species; ao['body'] = c.body; ao['tags'] = c.tags
    bpy.ops.object.select_all(action='DESELECT'); ao.select_set(True)
    bpy.context.view_layer.objects.active = ao
    bpy.ops.object.mode_set(mode='EDIT')
    for bn, a, t, p in c.bones:
        eb = arm.edit_bones.new(c.id + '__' + bn)
        eb.head = G(*c.nodes[a][0]); tv = G(*c.nodes[t][0])
        if (tv - eb.head).length < 1e-3: tv = eb.head + Vector((0, 0, 0.05))
        eb.tail = tv
        if p: eb.parent = arm.edit_bones[c.id + '__' + p]
    bpy.ops.object.mode_set(mode='OBJECT')
    body.parent = ao
    mod = body.modifiers.new('arm', 'ARMATURE'); mod.object = ao
    for name, bone, pos in c.socks:
        e = bpy.data.objects.new(c.id + '__sock_' + name, None); coll.objects.link(e)
        e.parent = ao; e.parent_type = 'BONE'; e.parent_bone = c.id + '__' + bone
        bpy.context.view_layer.update()
        e.matrix_world = Matrix.Translation(G(*pos))
    return ao

# ================================================================ templates
def quadruped(cid, species, tags, H=0.7, L=1.2, g=0.17, chest=1.15, nl=0.42, hs=0.12, sl=0.2, sr=0.05,
              lt=0.05, tl=0.8, tr=0.06, tup=0.05, ears='pointed', ear_h=0.14, hooves=False, neck_up=1.0, belly_drop=0.0,
              tail_tip=False, low=False, mane=False, spikes=False, shell=False):
    c = C(cid, species, 'quadruped', tags); c.paw_h = 0.06
    zf, zb = L * 0.32, -L * 0.42
    hy, hz = H + nl * neck_up + 0.04, zf + nl * 0.55
    c.n('pelvis', 0, H + 0.02, zb, g * 0.92)
    c.n('mid', 0, H + 0.01 - belly_drop, (zb + zf) / 2, g * 0.88)
    c.n('chest', 0, H + 0.05, zf, g * chest * 1.05)
    c.n('neck', 0, H + nl * neck_up * 0.55, zf + nl * 0.3, g * 0.62)
    c.n('head', 0, hy, hz, hs)
    c.n('snout', 0, hy - hs * 0.3, hz + hs * 0.6 + sl, sr * 1.1)
    c.e('pelvis', 'mid', 'chest', 'neck', 'head', 'snout')
    c.b('spine_0', 'pelvis', 'mid'); c.b('spine_1', 'mid', 'chest', 'spine_0')
    c.b('neck', 'chest', 'head', 'spine_1'); c.b('head', 'head', 'snout', 'neck')
    # tail
    if tl > 0:
        prev = 'pelvis'; tn = []
        for i in range(4):
            k = (i + 1) / 4
            c.n('t%d' % i, 0, H + 0.02 + tup * k * 4 - (0.15 * k * k if tup < 0 else 0), zb - tl * k, max(0.012, tr * (1.0 - k * 0.75)))
            tn.append('t%d' % i)
        c.chain('tail', ['pelvis'] + tn, 'spine_0')
        if tail_tip: c.paint['tail_3'] = SEC
    # legs
    for side, sx in (('l', -1), ('r', 1)):
        for fb, z0, kneeDir in (('f', zf, 1), ('b', zb + 0.04, -1)):
            x = sx * g * 0.62
            top = c.n('%s%s0' % (fb, side), x, H - g * 0.25, z0, lt * 1.9)
            c.n('%s%s1' % (fb, side), x, H * 0.52, z0 + 0.04 * kneeDir * (-1 if fb == 'b' else 1) + (0.06 if fb == 'b' else 0), lt)
            c.n('%s%s2' % (fb, side), x, H * 0.16, z0 - (0.07 if fb == 'b' else 0.0), lt * 0.8)
            c.n('%s%s3' % (fb, side), x, 0.03, z0 + (0.05 if not hooves else 0.0) - (0.04 if fb == 'b' else 0), lt * (0.95 if not hooves else 0.75))
            c.e('chest' if fb == 'f' else 'pelvis', top)
            c.chain('leg_%s%s' % (fb, side), [top, '%s%s1' % (fb, side), '%s%s2' % (fb, side), '%s%s3' % (fb, side)], 'spine_1' if fb == 'f' else 'spine_0')
            if hooves: c.paint['leg_%s%s_2' % (fb, side)] = DARK
    eyes(c, 'head', hs * 0.6, hy + hs * 0.3, hz + hs * 0.55, max(0.014, hs * 0.13))
    c.extra(bm_sphere((0, hy - hs * 0.3 + sr * 0.3, hz + hs * 0.6 + sl + sr * 0.4), sr * 0.55, seg=8), DARK, 'head')
    if ears == 'pointed': ear(c, 'head', (hs * 0.55, hy + hs * 0.7, hz - hs * 0.1), (hs * 0.8, hy + hs * 0.7 + ear_h * 1.4, hz - hs * 0.3), hs * 0.42)
    elif ears == 'round':
        for s in (-1, 1): c.extra(bm_sphere((s * hs * 0.75, hy + hs * 0.8, hz - hs * 0.1), hs * 0.32, 1, 1, 0.45), PRI, 'head')
    elif ears == 'long': ear(c, 'head', (hs * 0.35, hy + hs * 0.7, hz - hs * 0.2), (hs * 0.6, hy + hs * 0.7 + ear_h, hz - hs * 0.6), hs * 0.3)
    elif ears == 'small': ear(c, 'head', (hs * 0.6, hy + hs * 0.65, hz - hs * 0.1), (hs * 0.8, hy + hs * 0.65 + ear_h * 0.6, hz - hs * 0.2), hs * 0.28, False)
    if mane:
        for i in range(7):
            k = i / 6
            p = (0, H + nl * neck_up * (0.2 + 0.85 * k) + g * 0.35, zf + nl * 0.7 * k - 0.05)
            c.extra(bm_cone(p, (0, p[1] + 0.1, p[2] - 0.12), 0.05, 5), SEC, 'neck')
    if spikes:
        random.seed(5)
        for i in range(40):
            a = random.uniform(-1.2, 1.2); z = random.uniform(zb, zf + 0.05)
            base = (math.sin(a) * g * 0.9, H + 0.02 + math.cos(a) * g * 0.9, z)
            c.extra(bm_cone(base, (base[0] * 1.6, base[1] + 0.12, base[2] - 0.08), 0.02, 4), DARK, 'spine_0' if z < (zb + zf) / 2 else 'spine_1')
    if shell:
        c.extra(bm_sphere((0, H + 0.05, (zb + zf) / 2), 1, g * 2.4, g * 1.8, L * 0.55, seg=16), SEC, 'spine_0')
    c.sock('horns', 'head', 0, hy + hs * 0.85, hz + hs * 0.1)
    c.sock('wings', 'spine_1', 0, H + g * 0.9, zf * 0.6)
    c.sock('halo', 'spine_1', 0, H, (zb + zf) / 2)
    return build(c)

def biped(cid, species, tags, hip=0.8, torso=0.6, w=0.2, g=1.0, hunch=0.0, hs=0.13, arm_len=0.95, snout=0.04, tail=0.0, ears='pointed', nose=0.0, hat=False, stone=False):
    c = C(cid, species, 'biped', tags); c.paw_h = 0.05
    c.n('pelvis', 0, hip, 0, 0.14 * g)
    c.n('belly', 0, hip + torso * 0.4, hunch * 0.4, 0.15 * g)
    c.n('chest', 0, hip + torso * 0.78, hunch, 0.17 * g)
    c.n('neck', 0, hip + torso + 0.03, hunch * 1.2 + 0.02, 0.07 * g)
    c.n('head', 0, hip + torso + hs + 0.05, hunch * 1.3 + 0.04, hs)
    c.n('chin', 0, hip + torso + hs * 0.6, hunch * 1.3 + 0.04 + hs * 0.55 + snout, hs * 0.55)
    c.e('pelvis', 'belly', 'chest', 'neck', 'head', 'chin')
    c.b('spine_0', 'pelvis', 'belly'); c.b('spine_1', 'belly', 'chest', 'spine_0'); c.b('neck', 'chest', 'head', 'spine_1'); c.b('head', 'head', 'chin', 'neck')
    for side, sx in (('l', -1), ('r', 1)):
        c.n('h%s' % side, sx * w * 0.5, hip - 0.03, 0, 0.09 * g)
        c.n('k%s' % side, sx * w * 0.55, hip * 0.5, 0.03, 0.065 * g)
        c.n('a%s' % side, sx * w * 0.55, 0.07, -0.01, 0.05 * g)
        c.n('f%s' % side, sx * w * 0.55, 0.035, 0.12, 0.045 * g)
        c.e('pelvis', 'h%s' % side)
        c.chain('leg_%s' % side, ['h%s' % side, 'k%s' % side, 'a%s' % side, 'f%s' % side], 'spine_0')
        c.paint['leg_%s_2' % side] = DARK
        ay = hip + torso * 0.82; L = torso * arm_len
        c.n('s%s' % side, sx * (w + 0.06 * g), ay, hunch, 0.075 * g)
        c.n('e%s' % side, sx * (w + 0.1 * g), ay - L * 0.5, hunch + 0.03, 0.055 * g)
        c.n('w%s' % side, sx * (w + 0.11 * g), ay - L, hunch + 0.07, 0.045 * g)
        c.n('p%s' % side, sx * (w + 0.11 * g), ay - L - 0.07 * g, hunch + 0.09, 0.05 * g)
        c.e('chest', 's%s' % side)
        c.chain('arm_%s' % side, ['s%s' % side, 'e%s' % side, 'w%s' % side, 'p%s' % side], 'spine_1')
        c.paint['arm_%s_2' % side] = SEC
    hy, hz = hip + torso + hs + 0.05, hunch * 1.3 + 0.04
    eyes(c, 'head', hs * 0.42, hy + hs * 0.15, hz + hs * 0.82, max(0.015, hs * 0.12))
    if nose: c.extra(bm_cone((0, hy, hz + hs * 0.85), (0, hy - nose * 0.4, hz + hs * 0.85 + nose), hs * 0.18, 8), PRI, 'head')
    if ears == 'pointed': ear(c, 'head', (hs * 0.85, hy + hs * 0.1, hz - hs * 0.1), (hs * 1.8, hy + hs * 0.45, hz - hs * 0.35), hs * 0.22)
    elif ears == 'round':
        for s in (-1, 1): c.extra(bm_sphere((s * hs * 1.0, hy + hs * 0.1, hz), hs * 0.32, 0.45, 1, 1), SEC, 'head')
    if hat:
        c.extra(bm_cone((0, hy + hs * 0.6, hz - 0.02), (0.05, hy + hs * 0.6 + 0.45, hz - 0.12), hs * 1.15, 12), SEC, 'head')
    if tail > 0:
        tn = []
        for i in range(4):
            k = (i + 1) / 4; c.n('t%d' % i, 0, hip + 0.05 + 0.35 * k * k * tail, -0.1 - tail * 0.6 * k, max(0.015, 0.04 * (1.2 - k * 0.8))); tn.append('t%d' % i)
        c.chain('tail', ['pelvis'] + tn, 'spine_0')
    if stone:
        random.seed(3)
        for i in range(12):
            a = random.uniform(0, 6.28); y = hip + random.uniform(0.1, torso)
            c.extra(bm_sphere((math.cos(a) * 0.16 * g, y, math.sin(a) * 0.16 * g + hunch * 0.6), 0.06 * g, 1, 0.7, 1, seg=6), DARK, 'spine_1' if y > hip + torso * 0.5 else 'spine_0')
    c.sock('horns', 'head', 0, hy + hs * 0.9, hz)
    c.sock('wings', 'spine_1', 0, hip + torso * 0.8, hunch - 0.12)
    c.sock('halo', 'spine_1', 0, hip + torso * 0.5, 0)
    return build(c)

def bird(cid, species, tags, hip=0.4, g=0.18, neck=0.3, span=0.9, hs=0.1, beak=0.12, tail=0.35, owl=False, bat=False):
    c = C(cid, species, 'bird', tags); c.paw_h = 0.0
    c.n('rump', 0, hip + 0.08, -0.25, g * 0.7)
    c.n('body', 0, hip + 0.12, -0.02, g)
    c.n('breast', 0, hip + 0.2, 0.15, g * 0.95)
    c.n('neck', 0, hip + 0.25 + neck * 0.6, 0.2 + neck * 0.15, g * 0.5)
    c.n('head', 0, hip + 0.3 + neck, 0.24 + neck * 0.2, hs)
    c.n('crown', 0, hip + 0.3 + neck + hs * 0.2, 0.24 + neck * 0.2 + hs * 0.6, hs * 0.6)
    c.e('rump', 'body', 'breast', 'neck', 'head', 'crown')
    c.b('spine_0', 'rump', 'body'); c.b('spine_1', 'body', 'breast', 'spine_0'); c.b('neck', 'breast', 'head', 'spine_1'); c.b('head', 'head', 'crown', 'neck')
    c.n('t0', 0, hip + 0.1, -0.4, 0.04)
    c.chain('tail', ['rump', 't0'], 'spine_0')
    hy, hz = hip + 0.3 + neck, 0.24 + neck * 0.2
    for side, sx in (('l', -1), ('r', 1)):
        c.n('h%s' % side, sx * 0.07, hip + 0.05, 0.0, 0.05)
        c.n('k%s' % side, sx * 0.08, hip * 0.45, -0.03, 0.022)
        c.n('f%s' % side, sx * 0.08, 0.02, 0.02, 0.018)
        c.e('body', 'h%s' % side)
        c.chain('leg_%s' % side, ['h%s' % side, 'k%s' % side, 'f%s' % side], 'spine_0')
        c.paint['leg_%s_1' % side] = HORN
        for a in (-0.6, 0, 0.6): c.extra(bm_cone((sx * 0.08, 0.02, 0.02), (sx * 0.08 + math.sin(a) * 0.09, 0.005, 0.02 + math.cos(a) * 0.09), 0.012, 4), HORN, 'leg_%s_1' % side)
        # wing bones (arm) and feathers / membrane
        wy = hip + 0.24
        c.n('w0%s' % side, sx * g * 0.8, wy, 0.08, 0.05)
        c.n('w1%s' % side, sx * span * 0.45, wy + 0.04, 0.02, 0.03)
        c.n('w2%s' % side, sx * span, wy, -0.08, 0.015)
        c.e('breast', 'w0%s' % side)
        c.chain('wing_%s' % side, ['w0%s' % side, 'w1%s' % side, 'w2%s' % side], 'spine_1')
        if bat:
            pts = [(sx * g * 0.8, wy, 0.06), (sx * span * 0.45, wy + 0.04, 0.02), (sx * span, wy, -0.08), (sx * span * 0.75, wy - 0.02, -0.3), (sx * span * 0.45, wy, -0.2), (sx * span * 0.3, wy, -0.35), (sx * g * 0.6, wy, -0.22)]
            c.extra(bm_flat(pts[:4] + [pts[4]]), MEMB, 'wing_%s_1' % side)
            c.extra(bm_flat([pts[0], pts[1], pts[4], pts[5], pts[6]]), MEMB, 'wing_%s_0' % side)
        else:
            for i in range(9):
                t = i / 8; x = g * 0.8 + t * (span - g * 0.8); Lf = 0.18 + 0.25 * math.sin(t * math.pi * 0.9)
                bone = 'wing_%s_%d' % (side, 0 if t < 0.45 else 1)
                c.extra(bm_flat([(sx * (x - 0.06), wy + 0.01, 0.02), (sx * (x + 0.06), wy + 0.01, 0.02), (sx * (x + 0.08 + t * 0.06), wy - 0.01, -Lf), (sx * (x + t * 0.06), wy - 0.01, -Lf - 0.06)]), SEC, bone)
    if not bat:
        for i, a in enumerate((-0.35, -0.12, 0.12, 0.35)):
            c.extra(bm_flat([(0, hip + 0.1, -0.38), (math.sin(a) * 0.06 - 0.02, hip + 0.1 + i * 0.004, -0.4), (math.sin(a) * tail, hip + 0.1 + i * 0.004, -0.4 - math.cos(a) * tail), (math.sin(a) * 0.06 + 0.02, hip + 0.1 + i * 0.004, -0.4)]), SEC, 'tail_0')
    eyes(c, 'head', hs * 0.62 if not owl else hs * 0.45, hy + hs * 0.25, hz + hs * (0.55 if not owl else 0.8), max(0.013, hs * (0.12 if not owl else 0.16)))
    if owl:
        c.extra(bm_sphere((0, hy + 0.01, hz + hs * 0.55), hs * 0.9, 1, 0.85, 0.4), SEC, 'head')
        for s in (-1, 1): c.extra(bm_cone((s * hs * 0.5, hy + hs * 0.7, hz), (s * hs * 0.8, hy + hs * 1.3, hz - 0.03), hs * 0.18, 5), PRI, 'head')
    if bat:
        ear(c, 'head', (hs * 0.45, hy + hs * 0.7, hz), (hs * 0.8, hy + hs * 1.6, hz - 0.04), hs * 0.3)
    c.extra(bm_cone((0, hy - hs * 0.1, hz + hs * 0.8), (0, hy - hs * 0.3, hz + hs * 0.8 + beak), hs * 0.25, 8), HORN if not bat else DARK, 'head')
    c.sock('horns', 'head', 0, hy + hs * 0.9, hz)
    c.sock('wings', 'spine_1', 0, hip + 0.3, 0.05)
    c.sock('halo', 'spine_1', 0, hip + 0.15, 0)
    return build(c)

def serpent(cid, species, tags, n=12, r0=0.15, step=0.22, hs=0.13, fangs=True, hood=False):
    c = C(cid, species, 'serpent', tags); c.paw_h = 0
    names = []
    for i in range(n):
        k = i / (n - 1)
        r = r0 * (1.0 - 0.8 * k * k)
        names.append(c.n('s%d' % i, 0, max(r * 0.85, 0.03), -i * step, max(0.02, r)))
    c.n('head', 0, r0 * 1.0, step * 0.9, hs)
    c.n('snout', 0, r0 * 0.85, step * 0.9 + hs * 1.6, hs * 0.55)
    c.e('snout', 'head', names[0]); c.e(*names)
    for i in range(n - 1): c.b('spine_%d' % i, names[i], names[i + 1], None if i == 0 else 'spine_%d' % (i - 1))
    c.b('neck', names[0], 'head', 'spine_0'); c.b('head', 'head', 'snout', 'neck')
    hy, hz = r0 * 1.0, step * 0.9
    eyes(c, 'head', hs * 0.6, hy + hs * 0.45, hz + hs * 0.55, max(0.013, hs * 0.11))
    if hood:
        for s in (-1, 1): c.extra(bm_flat([(s * 0.03, hy, hz - 0.05), (s * 0.28, hy + 0.12, hz - 0.22), (s * 0.05, hy + 0.02, hz - 0.4)]), SEC, 'neck')
    c.sock('horns', 'head', 0, hy + hs * 0.8, hz)
    c.sock('wings', 'spine_1', 0, r0 * 1.6, -step)
    c.sock('halo', 'spine_2', 0, r0, -step * 2)
    return build(c)

def fish(cid, species, tags, y=0.7, L=0.95, g=0.27):
    c = C(cid, species, 'fish', tags); c.paw_h = 0
    c.n('nose', 0, y, L * 0.5, g * 0.35); c.n('head', 0, y + 0.02, L * 0.25, g); c.n('mid', 0, y, -L * 0.05, g * 0.85)
    c.n('tail', 0, y, -L * 0.35, g * 0.35); c.n('fin', 0, y, -L * 0.52, g * 0.12)
    c.e('nose', 'head', 'mid', 'tail', 'fin')
    c.b('spine_0', 'mid', 'head'); c.b('head', 'head', 'nose', 'spine_0'); c.b('spine_1', 'mid', 'tail', 'spine_0'); c.b('tail_0', 'tail', 'fin', 'spine_1')
    c.extra(bm_flat([(0, y, -L * 0.48), (0, y + g * 1.1, -L * 0.8), (0, y, -L * 0.66), (0, y - g * 1.1, -L * 0.8)]), MEMB, 'tail_0')
    c.extra(bm_flat([(0, y + g * 0.85, L * 0.15), (0, y + g * 0.75, -L * 0.25), (0, y + g * 1.7, -L * 0.18)]), MEMB, 'spine_0')
    for s in (-1, 1): c.extra(bm_flat([(s * g * 0.8, y - g * 0.3, L * 0.15), (s * (g * 0.8 + 0.22), y - g * 0.45, L * 0.05), (s * (g * 0.8 + 0.16), y - g * 0.45, -L * 0.08)]), MEMB, 'spine_0')
    eyes(c, 'head', g * 0.7, y + g * 0.3, L * 0.32, max(0.015, g * 0.1))
    c.sock('horns', 'head', 0, y + g, L * 0.3); c.sock('wings', 'spine_0', 0, y + g, 0); c.sock('halo', 'spine_0', 0, y, 0)
    return build(c)

def octopus(cid, species, tags, y=0.55, g=0.3):
    c = C(cid, species, 'fish', tags); c.paw_h = 0
    c.n('base', 0, y, 0, g * 0.75); c.n('mantle', 0, y + 0.3, -0.06, g); c.n('top', 0, y + 0.58, -0.2, g * 0.65)
    c.e('base', 'mantle', 'top')
    c.b('spine_0', 'base', 'mantle'); c.b('head', 'mantle', 'top', 'spine_0')
    for i in range(6):
        a = i / 6 * math.pi * 2
        ns = []
        for k in range(4):
            d = g * 0.5 + k * 0.17
            ns.append(c.n('o%d_%d' % (i, k), math.cos(a) * d, y - 0.1 - k * 0.13 + (0.08 if k == 3 else 0), math.sin(a) * d, max(0.015, 0.07 * (1 - k * 0.27))))
        c.e('base', ns[0]); c.chain('leg_%d' % i, ns, 'spine_0')
    eyes(c, 'spine_0', g * 0.5, y + 0.22, g * 0.75, 0.025)
    c.sock('horns', 'head', 0, y + 0.6, -0.1); c.sock('wings', 'head', 0, y + 0.4, -0.1); c.sock('halo', 'spine_0', 0, y, 0)
    return build(c)

def insect(cid, species, tags, hip=0.3, pairs=3, abd=0.45, spider=False, moth=False):
    c = C(cid, species, 'insect', tags); c.paw_h = 0
    c.n('thx', 0, hip, 0.05, 0.11); c.n('thx2', 0, hip + 0.01, 0.15, 0.1)
    c.n('ab0', 0, hip + 0.04, -0.12, 0.1); c.n('ab1', 0, hip + 0.07, -0.12 - abd * 0.45, abd * 0.42); c.n('ab2', 0, hip + 0.05, -0.12 - abd, 0.05)
    c.n('head', 0, hip + 0.02, 0.26, 0.09); c.n('mouth', 0, hip - 0.01, 0.36, 0.05)
    c.e('ab2', 'ab1', 'ab0', 'thx', 'thx2', 'head', 'mouth')
    c.b('spine_0', 'thx', 'thx2'); c.b('neck', 'thx2', 'head', 'spine_0'); c.b('head', 'head', 'mouth', 'neck')
    c.b('tail_0', 'ab0', 'ab1', 'spine_0'); c.b('tail_1', 'ab1', 'ab2', 'tail_0')
    c.e('thx', 'ab0')
    c.paint['tail_0'] = SEC; c.paint['tail_1'] = SEC
    for i in range(pairs):
        z = 0.15 - i * (0.26 / max(1, pairs - 1))
        for side, sx in (('l', -1), ('r', 1)):
            ns = [c.n('l%d%s0' % (i, side), sx * 0.08, hip, z, 0.03), c.n('l%d%s1' % (i, side), sx * 0.28, hip + 0.18, z + (0.05 if i == 0 else -0.03 if i == pairs - 1 else 0), 0.022),
                  c.n('l%d%s2' % (i, side), sx * 0.45, 0.02, z + (0.1 if i == 0 else -0.08 if i == pairs - 1 else 0), 0.012)]
            c.e('thx', ns[0]); c.chain('leg_%d%s' % (i, side), ns, 'spine_0')
            for k in range(2): c.paint['leg_%d%s_%d' % (i, side, k)] = DARK
    eyes(c, 'head', 0.06, hip + 0.06, 0.32, 0.025 if not spider else 0.018)
    if spider:
        for s in (-1, 1): c.extra(bm_sphere((s * 0.03, hip + 0.08, 0.34), 0.014, seg=6), EYE, 'head')
        for s in (-1, 1): c.extra(bm_cone((s * 0.03, hip - 0.02, 0.36), (s * 0.02, hip - 0.1, 0.4), 0.018, 5), DARK, 'head')
    else:
        for s in (-1, 1):
            c.extra(bm_cone((s * 0.03, hip + 0.08, 0.3), (s * 0.12, hip + 0.3, 0.46), 0.007, 4), DARK, 'head')
            c.extra(bm_sphere((s * 0.12, hip + 0.3, 0.46), 0.014, seg=6), DARK, 'head')
    if moth:
        for s in (-1, 1):
            c.extra(bm_flat([(s * 0.06, hip + 0.1, 0.12), (s * 0.45, hip + 0.22, 0.32), (s * 0.62, hip + 0.18, 0.05), (s * 0.35, hip + 0.12, -0.12)]), MEMB, 'spine_0')
            c.extra(bm_flat([(s * 0.06, hip + 0.1, 0.0), (s * 0.35, hip + 0.12, -0.12), (s * 0.42, hip + 0.1, -0.35), (s * 0.14, hip + 0.1, -0.32)]), MEMB, 'spine_0')
    c.sock('horns', 'head', 0, hip + 0.1, 0.28); c.sock('wings', 'spine_0', 0, hip + 0.12, 0.05); c.sock('halo', 'spine_0', 0, hip, 0)
    return build(c)

# ================================================================ species library
quadruped('wolf', 'wolf,dog', 'forest,predator', H=0.72, L=1.25, g=0.16, chest=1.2, nl=0.4, hs=0.12, sl=0.2, sr=0.055, tl=0.75, tr=0.08, tup=-0.03, ears='pointed', ear_h=0.13)
quadruped('fox', 'fox', 'forest,agile,stealth', H=0.48, L=0.95, g=0.12, chest=1.1, nl=0.3, hs=0.1, sl=0.18, sr=0.04, lt=0.035, tl=0.75, tr=0.11, tup=0.02, ears='pointed', ear_h=0.15, tail_tip=True)
quadruped('dog', 'dog', 'forest,loyal', H=0.62, L=1.0, g=0.16, chest=1.15, nl=0.35, hs=0.13, sl=0.13, sr=0.06, lt=0.05, tl=0.5, tr=0.05, tup=0.1, ears='round', ear_h=0.1)
quadruped('cat', 'cat', 'agile,stealth', H=0.42, L=0.9, g=0.11, chest=1.05, nl=0.24, hs=0.1, sl=0.05, sr=0.05, lt=0.032, tl=0.8, tr=0.035, tup=0.12, ears='pointed', ear_h=0.09)
quadruped('lynx', 'lynx', 'agile,stealth,predator', H=0.6, L=1.05, g=0.15, chest=1.1, nl=0.28, hs=0.13, sl=0.06, sr=0.065, lt=0.05, tl=0.18, tr=0.05, tup=0.05, ears='pointed', ear_h=0.15, tail_tip=True)
quadruped('bear', 'bear', 'strong,tough,forest', H=0.75, L=1.4, g=0.32, chest=1.15, nl=0.28, hs=0.19, sl=0.14, sr=0.085, lt=0.11, tl=0.12, tr=0.07, ears='round', belly_drop=0.03)
quadruped('deer', 'deer', 'forest,prey', H=1.0, L=1.2, g=0.16, chest=1.1, nl=0.65, hs=0.1, sl=0.2, sr=0.05, lt=0.035, tl=0.15, tr=0.05, tup=0.1, ears='long', ear_h=0.14, hooves=True, neck_up=1.1)
quadruped('unicorn', 'unicorn', 'magic,prey', H=1.05, L=1.3, g=0.18, chest=1.1, nl=0.7, hs=0.11, sl=0.22, sr=0.055, lt=0.04, tl=0.6, tr=0.07, tup=-0.05, ears='pointed', ear_h=0.12, hooves=True, mane=True, tail_tip=True)
quadruped('rabbit', 'rabbit', 'prey,agile', H=0.32, L=0.55, g=0.13, chest=1.0, nl=0.12, hs=0.1, sl=0.04, sr=0.05, lt=0.04, tl=0.08, tr=0.06, ears='long', ear_h=0.28)
quadruped('mouse', 'mouse', 'prey,stealth', H=0.16, L=0.36, g=0.08, chest=1.0, nl=0.06, hs=0.065, sl=0.06, sr=0.025, lt=0.02, tl=0.4, tr=0.012, tup=0.0, ears='round')
quadruped('hedgehog', 'hedgehog', 'prey,tough', H=0.2, L=0.45, g=0.14, chest=1.0, nl=0.05, hs=0.08, sl=0.08, sr=0.03, lt=0.025, tl=0.0, ears='small', ear_h=0.04, spikes=True)
quadruped('dragon', 'dragon', 'fire,magic,predator', H=0.62, L=1.7, g=0.22, chest=1.2, nl=0.6, hs=0.13, sl=0.25, sr=0.07, lt=0.07, tl=1.3, tr=0.15, tup=-0.08, ears='small', ear_h=0.12, mane=True)
quadruped('lizard', 'lizard', 'stealth,fire', H=0.28, L=0.9, g=0.12, chest=1.05, nl=0.18, hs=0.09, sl=0.12, sr=0.045, lt=0.035, tl=0.9, tr=0.09, tup=-0.04, ears='none')
quadruped('turtle', 'turtle', 'tough,water', H=0.32, L=0.9, g=0.2, chest=1.0, nl=0.25, hs=0.09, sl=0.06, sr=0.05, lt=0.06, tl=0.12, tr=0.04, ears='none', shell=True)
quadruped('frog', 'frog', 'water,agile', H=0.2, L=0.45, g=0.16, chest=1.05, nl=0.04, hs=0.13, sl=0.03, sr=0.08, lt=0.04, tl=0.0, ears='none')
bird('bird', 'bird', 'sky,agile', hip=0.32, g=0.15, neck=0.18, span=0.75, hs=0.085, beak=0.1)
bird('phoenix', 'phoenix', 'sky,fire,magic', hip=0.45, g=0.18, neck=0.32, span=1.05, hs=0.1, beak=0.12, tail=0.7)
bird('owl', 'owl', 'night,stealth,sky', hip=0.2, g=0.22, neck=0.04, span=0.8, hs=0.15, beak=0.05, owl=True, tail=0.25)
bird('bat', 'bat', 'night,stealth,sky', hip=0.25, g=0.12, neck=0.05, span=0.7, hs=0.09, beak=0.04, bat=True)
serpent('snake', 'snake', 'stealth,poison', n=12, r0=0.15, step=0.22, hs=0.12, hood=True)
serpent('worm', 'worm', 'prey', n=9, r0=0.12, step=0.18, hs=0.11)
fish('fish', 'fish', 'water')
octopus('octopus', 'octopus', 'water,stealth')
insect('beetle', 'beetle', 'tough', hip=0.28, pairs=3, abd=0.55)
insect('spider', 'spider', 'poison,predator', hip=0.32, pairs=4, abd=0.45, spider=True)
insect('butterfly', 'butterfly', 'sky,magic', hip=0.3, pairs=3, abd=0.35, moth=True)
biped('monkey', 'monkey', 'agile,playful', hip=0.45, torso=0.5, w=0.16, g=1.1, hunch=0.1, hs=0.13, arm_len=1.3, snout=0.03, tail=0.9, ears='round')
biped('gnome', 'gnome', 'magic', hip=0.38, torso=0.45, w=0.15, g=1.05, hs=0.15, arm_len=0.9, nose=0.1, ears='pointed', hat=True)
biped('golem', 'golem', 'strong,tough,stone', hip=0.8, torso=0.85, w=0.34, g=2.0, hunch=0.12, hs=0.15, arm_len=1.15, ears='none', stone=True)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_extras=True, export_skins=True, export_animations=False, export_yup=True, export_apply=False)
npcs = [o.name for o in bpy.data.objects if o.name.startswith('npc__')]
tri = {o.name: len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'}
print('NPCS_OK', len(npcs), 'faces', sum(tri.values()), 'max', max(tri.values()), os.path.getsize(OUT))
