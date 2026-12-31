import random
# Generates the creature part library for the game: assets/creature_parts.glb
# Run:  blender --background --factory-startup --python tools/make_parts.py
#
# Style: semi-realistic, elongated fantasy proportions, small simple eyes, dark palette.
# Coordinates below are GAME coordinates: x = right, y = up, z = forward (converted to Blender Z-up).
# Naming (three.js strips dots from node names, so double underscores are used):
#   part__<slot>__<id>   part root (Empty) with mesh children and sockets
#   sock__<name>         socket Empty (head, tail, wings, ears, horns, leg_0.., arm_0/1, fin_0/1)
#   seg__<n>             serpent body segments
#   Custom properties on part roots: tags, species, bodies  (exported as glTF extras)
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Vector, Euler

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'creature_parts.glb')
os.makedirs(os.path.dirname(OUT), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
coll = scene.collection

def G(x, y, z):
    return Vector((x, -z, y))

# ---------------------------------------------------------------- materials
def make_mat(name, color, rough=0.7, metal=0.0, emit=None, alpha=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = 1.0
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            pass
    return m

M = {
    'primary': make_mat('primary', (0.82, 0.82, 0.82), 0.75),
    'secondary': make_mat('secondary', (0.9, 0.9, 0.9), 0.7),
    'eye': make_mat('eye', (0.02, 0.02, 0.025), 0.08),
    'horn': make_mat('horn', (0.32, 0.28, 0.24), 0.45),
    'dark': make_mat('dark', (0.05, 0.045, 0.06), 0.6),
    'horn_ivory': make_mat('horn_ivory', (0.86, 0.82, 0.72), 0.35),
    'secondary_membrane': make_mat('secondary_membrane', (0.75, 0.75, 0.78), 0.55, alpha=0.85),
    'secondary_membrane_ghost': make_mat('secondary_membrane_ghost', (0.85, 0.88, 0.95), 0.4, alpha=0.5),
    'secondary_membrane_crystal': make_mat('secondary_membrane_crystal', (0.8, 0.9, 1.0), 0.1, metal=0.3, alpha=0.7),
    'secondary_flame': make_mat('secondary_flame', (1.0, 0.55, 0.15), 0.5, emit=(1.0, 0.4, 0.05)),
}

# ---------------------------------------------------------------- mesh helpers
def box_uv(me, s=2.2):
    bm = bmesh.new(); bm.from_mesh(me)
    uv = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            c = l.vert.co
            if ax == 0: u, v = c.y, c.z
            elif ax == 1: u, v = c.x, c.z
            else: u, v = c.x, c.y
            l[uv].uv = (u * s, v * s)
    bm.to_mesh(me); bm.free()

def bake(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    ob.modifiers.clear()
    ob.data = me
    box_uv(me)
    me.shade_smooth()
    return ob

def finish(ob, mat, parent):
    ob.data.materials.clear()
    ob.data.materials.append(M[mat])
    ob.parent = parent
    return ob

def skin(name, nodes, edges, mat, parent, levels=2):
    """nodes: list of ((x,y,z), r) or ((x,y,z), (rx, ry)) in game coords."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([G(*n[0]) for n in nodes], edges, [])
    me.update()
    ob = bpy.data.objects.new(uname(name), me)
    coll.objects.link(ob)
    mod = ob.modifiers.new('skin', 'SKIN')
    mod.use_smooth_shade = True
    sv = me.skin_vertices[0].data
    for i, n in enumerate(nodes):
        r = n[1]
        sv[i].radius = (r, r) if isinstance(r, (int, float)) else r
    sv[0].use_root = True
    sub = ob.modifiers.new('sub', 'SUBSURF'); sub.levels = levels; sub.render_levels = levels
    bake(ob)
    return finish(ob, mat, parent)

def chain(name, pts, mat, parent, levels=2):
    nodes = [(p[:3], p[3]) for p in pts]
    edges = [(i, i + 1) for i in range(len(pts) - 1)]
    return skin(name, nodes, edges, mat, parent, levels)

def prim(name, kind, loc, scale, mat, parent, rot=(0, 0, 0), seg=16):
    bm = bmesh.new()
    if kind == 'sphere':
        bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=1)
    elif kind == 'cone':
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=1, radius2=0, depth=2)
    elif kind == 'cyl':
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=1, radius2=1, depth=2)
    elif kind == 'dome':
        bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=1)
        for v in [v for v in bm.verts if v.co.z < -0.01]:
            v.co.z = 0
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
    # cone/cyl axis: Blender Z == game Y
    ob.location = G(*loc)
    ob.scale = (scale[0], scale[2], scale[1])
    ob.rotation_euler = Euler((rot[0], -rot[2], rot[1]))
    box_uv(me); me.shade_smooth()
    return finish(ob, mat, parent)

def flat(name, verts2d, mat, parent, thick=0.012, axis='xz', y=0.0, z=0.0):
    """Flat polygon (wing membrane, fin, feather) given 2D outline; extruded slightly."""
    bm = bmesh.new()
    vs = []
    for (a, b) in verts2d:
        if axis == 'xz': vs.append(bm.verts.new(G(a, y, b)))
        else: vs.append(bm.verts.new(G(z, a, b) if axis == 'yz' else G(a, b, z)))
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    off = G(0, thick, 0) if axis == 'xz' else (G(thick, 0, 0) if axis == 'yz' else G(0, 0, thick))
    bmesh.ops.translate(bm, vec=off, verts=[e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
    box_uv(me)
    return finish(ob, mat, parent)

def part(slot, pid, tags='', species='', bodies=''):
    e = bpy.data.objects.new('part__%s__%s' % (slot, pid), None)
    coll.objects.link(e)
    e['tags'] = tags; e['species'] = species; e['bodies'] = bodies
    return e

UID = [0]
def uname(base):
    UID[0] += 1
    return '%s__u%d' % (base, UID[0])

def sock(parent, name, loc, rot_y=0.0, scale=(1, 1, 1)):
    e = bpy.data.objects.new(uname('sock__' + name), None)
    coll.objects.link(e)
    e.parent = parent
    e.location = G(*loc)
    e.rotation_euler = Euler((0, 0, rot_y))
    e.scale = (scale[0], scale[2], scale[1])
    e.empty_display_size = 0.05
    return e

def eyes(parent, x, y, z, r=0.02):
    for s in (-1, 1):
        prim('eye', 'sphere', (s * x, y, z), (r, r * 0.8, r), 'eye', parent, seg=10)

# ================================================================ BODIES
def quad_body(pid, species, tags, hip, length, girth, neck, chest_up=0.05, belly=True, shell=False, low=False):
    p = part('body_quadruped', pid, tags, species, 'quadruped')
    L = length
    pts = [
        (0, hip + 0.04, -L * 0.5, girth * 0.75),
        (0, hip + 0.06, -L * 0.36, girth * 0.95),
        (0, hip + 0.04, -L * 0.05, girth * 0.88),
        (0, hip + 0.08 + chest_up, L * 0.28, girth * 1.08),
        (0, hip + 0.16 + chest_up, L * 0.42, girth * 0.8),
    ]
    nx, ny, nz = 0, hip + 0.16 + chest_up + neck * 0.75, L * 0.42 + neck * 0.42
    pts.append((nx, ny, nz, girth * 0.5))
    chain('torso', pts, 'primary', p)
    if belly:
        chain('belly', [(0, hip - girth * 0.35, -L * 0.3, girth * 0.55), (0, hip - girth * 0.32, L * 0.05, girth * 0.6), (0, hip - girth * 0.22, L * 0.3, girth * 0.62)], 'secondary', p)
    if shell:
        prim('shell', 'dome', (0, hip + 0.02, -L * 0.02), (girth * 1.9, girth * 1.5, L * 0.62), 'secondary', p, seg=20)
    sock(p, 'head', (0, ny + 0.02, nz + 0.04))
    sock(p, 'tail', (0, hip + 0.06, -L * 0.52))
    sock(p, 'wings', (0, hip + girth * 0.9, L * 0.18))
    sock(p, 'neck', (0, hip + 0.12 + chest_up + neck * 0.35, L * 0.42 + neck * 0.18), scale=(girth / 0.17, girth / 0.17, girth / 0.17))
    sock(p, 'back', (0, hip + girth * 0.95 + 0.03, 0.0), scale=(girth / 0.17, girth / 0.17, L))
    hy = hip
    w = girth * 0.62
    for i, (x, z) in enumerate([(-w, L * 0.3), (w, L * 0.3), (-w, -L * 0.36), (w, -L * 0.36)]):
        sock(p, 'leg_%d' % i, (x, hy, z), scale=(1, hy, 1))
    return p

quad_body('lean', 'wolf,fox,dog,cat', 'forest,agile,predator', hip=0.72, length=1.25, girth=0.17, neck=0.42)
quad_body('feline', 'cat,lynx', 'agile,stealth,predator', hip=0.62, length=1.35, girth=0.16, neck=0.3, chest_up=0.0)
quad_body('heavy', 'bear', 'strong,tough,forest', hip=0.62, length=1.35, girth=0.3, neck=0.22, chest_up=0.1)
quad_body('stag', 'deer,unicorn', 'forest,prey,magic', hip=0.98, length=1.2, girth=0.17, neck=0.62, chest_up=0.06)
quad_body('drake', 'dragon,lizard', 'fire,magic,predator', hip=0.5, length=1.6, girth=0.2, neck=0.55, chest_up=0.08)
quad_body('crawler', 'lizard,frog,mouse,hedgehog', 'stealth,prey', hip=0.3, length=0.95, girth=0.15, neck=0.12, chest_up=0.0)
quad_body('shelled', 'turtle', 'tough,water', hip=0.32, length=1.0, girth=0.24, neck=0.22, shell=True, belly=False)
quad_body('hare', 'rabbit,mouse', 'prey,agile', hip=0.45, length=0.8, girth=0.17, neck=0.14, chest_up=0.04)

def biped_body(pid, species, tags, hip, torso, width, hunch=0.0, girth=1.0):
    p = part('body_biped', pid, tags, species, 'biped')
    w = width
    chain('torso', [(0, hip, -0.02, 0.15 * girth), (0, hip + torso * 0.35, 0.0 + hunch * 0.3, 0.14 * girth), (0, hip + torso * 0.75, 0.03 + hunch, 0.19 * girth), (0, hip + torso, 0.04 + hunch * 1.2, 0.1 * girth)], 'primary', p)
    chain('chest', [(0, hip + torso * 0.45, 0.07 + hunch * 0.4, 0.11 * girth), (0, hip + torso * 0.72, 0.1 + hunch, 0.13 * girth)], 'secondary', p)
    sock(p, 'head', (0, hip + torso + 0.05, 0.06 + hunch * 1.3))
    sock(p, 'tail', (0, hip + 0.02, -0.12))
    sock(p, 'wings', (0, hip + torso * 0.8, -0.08 + hunch))
    sock(p, 'neck', (0, hip + torso - 0.02, 0.03 + hunch * 1.2), scale=(girth, girth, girth))
    sock(p, 'leg_0', (-w * 0.45, hip, 0), scale=(1, hip, 1))
    sock(p, 'leg_1', (w * 0.45, hip, 0), scale=(1, hip, 1))
    sock(p, 'arm_0', (-w, hip + torso * 0.82, 0.02 + hunch), scale=(1, torso * 0.95, 1))
    sock(p, 'arm_1', (w, hip + torso * 0.82, 0.02 + hunch), scale=(1, torso * 0.95, 1))
    return p

biped_body('slender', 'gnome', 'magic,agile', hip=0.82, torso=0.62, width=0.2)
biped_body('ape', 'monkey', 'agile,playful,strong', hip=0.55, torso=0.62, width=0.24, hunch=0.12, girth=1.25)
biped_body('colossus', 'golem', 'strong,tough,stone', hip=0.75, torso=0.85, width=0.38, hunch=0.06, girth=1.9)

def bird_body(pid, species, tags, hip, girth, neck):
    p = part('body_bird', pid, tags, species, 'bird')
    chain('torso', [(0, hip + 0.08, -0.32, girth * 0.55), (0, hip + 0.1, -0.12, girth * 0.95), (0, hip + 0.18, 0.12, girth), (0, hip + 0.3 + neck * 0.5, 0.2 + neck * 0.2, girth * 0.55), (0, hip + 0.3 + neck, 0.24 + neck * 0.3, girth * 0.42)], 'primary', p)
    chain('breast', [(0, hip + 0.04, -0.02, girth * 0.6), (0, hip + 0.14, 0.18, girth * 0.72)], 'secondary', p)
    sock(p, 'head', (0, hip + 0.32 + neck, 0.27 + neck * 0.3))
    sock(p, 'tail', (0, hip + 0.1, -0.36))
    sock(p, 'wings', (0, hip + 0.24, 0.06))
    sock(p, 'neck', (0, hip + 0.28 + neck * 0.6, 0.22 + neck * 0.25), scale=(girth / 0.2, girth / 0.2, girth / 0.2))
    sock(p, 'back', (0, hip + 0.2 + girth * 0.8, -0.08), scale=(girth / 0.2, girth / 0.2, 0.55))
    sock(p, 'leg_0', (-0.08, hip, 0.0), scale=(1, hip, 1))
    sock(p, 'leg_1', (0.08, hip, 0.0), scale=(1, hip, 1))
    return p

bird_body('heron', 'bird,phoenix', 'sky,agile', hip=0.42, girth=0.17, neck=0.38)
bird_body('owlish', 'owl,bat', 'night,stealth,sky', hip=0.24, girth=0.24, neck=0.06)
bird_body('raptor', 'bird,phoenix', 'sky,predator,fire', hip=0.32, girth=0.21, neck=0.2)

def serpent_body(pid, species, tags, n, r0, step):
    p = part('body_serpent', pid, tags, species, 'serpent')
    for i in range(n):
        k = i / (n - 1)
        r = r0 * (1.0 - 0.75 * k) if i > 1 else r0 * (0.85 + 0.15 * i)
        seg = chain('seg__%d' % i, [(0, r * 0.9, -i * step + step * 0.75, r * 1.15), (0, r * 0.9, -i * step - step * 0.75, r * 1.15)], 'primary' if i % 3 else 'secondary', p, levels=1)
        seg.name = uname('seg__%d' % i)
    sock(p, 'head', (0, r0 * 0.95, step * 0.55))
    sock(p, 'wings', (0, r0 * 1.6, -step * 1.5))
    sock(p, 'back', (0, r0 * 1.85, -step * 4), scale=(r0 / 0.17, r0 / 0.17, step * 7))
    return p

serpent_body('python', 'snake', 'stealth,poison', 12, 0.16, 0.22)
serpent_body('wyrm', 'worm,snake', 'prey', 10, 0.13, 0.2)

def insect_body(pid, species, tags, hip, abdomen, pairs, fuzzy=False):
    p = part('body_insect', pid, tags, species, 'insect')
    chain('thorax', [(0, hip, -0.05, 0.11), (0, hip + 0.02, 0.12, 0.12)], 'primary', p)
    ab = chain('abdomen', [(0, hip + 0.02, -0.08, 0.1), (0, hip + 0.06, -0.08 - abdomen * 0.4, abdomen * 0.42), (0, hip + 0.04, -0.08 - abdomen, 0.05)], 'secondary', p)
    sock(p, 'head', (0, hip + 0.03, 0.22))
    sock(p, 'wings', (0, hip + 0.12, 0.05))
    for i in range(pairs):
        z = 0.14 - i * (0.24 / max(1, pairs - 1))
        sock(p, 'leg_%d' % (i * 2), (-0.09, hip, z), rot_y=math.pi, scale=(1, hip, 1))
        sock(p, 'leg_%d' % (i * 2 + 1), (0.09, hip, z), scale=(1, hip, 1))
    return p

insect_body('beetle', 'beetle', 'tough', 0.28, 0.5, 3)
insect_body('spider', 'spider', 'poison,predator', 0.32, 0.45, 4)
insect_body('moth', 'butterfly', 'sky,magic', 0.3, 0.42, 3)

def fish_body(pid, species, tags, y, length, girth, octo=False):
    p = part('body_fish', pid, tags, species, 'fish')
    if octo:
        chain('mantle', [(0, y + 0.1, 0.0, girth * 0.9), (0, y + 0.35, -0.08, girth), (0, y + 0.55, -0.2, girth * 0.6)], 'primary', p)
        for i in range(6):
            a = i / 6 * math.pi * 2
            sock(p, 'leg_%d' % i, (math.cos(a) * girth * 0.6, y, math.sin(a) * girth * 0.6), scale=(1, y, 1))
        sock(p, 'head', (0, y + 0.18, girth * 0.7))
    else:
        chain('body', [(0, y, length * 0.5, girth * 0.4), (0, y + 0.02, length * 0.2, girth), (0, y, -length * 0.2, girth * 0.7), (0, y, -length * 0.45, girth * 0.22)], 'primary', p)
        chain('belly', [(0, y - girth * 0.4, length * 0.2, girth * 0.5), (0, y - girth * 0.35, -length * 0.15, girth * 0.4)], 'secondary', p)
        flat('dorsal', [(y + girth * 0.85, length * 0.15), (y + girth * 0.75, -length * 0.25), (y + girth * 1.7, -length * 0.18)], 'secondary_membrane', p, axis='yz', z=0)
        sock(p, 'head', (0, y + 0.02, length * 0.42))
        sock(p, 'tail', (0, y, -length * 0.46))
        sock(p, 'fin_0', (-girth * 0.8, y - 0.05, length * 0.15))
        sock(p, 'fin_1', (girth * 0.8, y - 0.05, length * 0.15))
    return p

fish_body('eel', 'fish', 'water', 0.75, 1.3, 0.2)
fish_body('carp', 'fish', 'water', 0.7, 0.95, 0.28)
fish_body('octo', 'octopus', 'water,stealth', 0.55, 0.0, 0.3, octo=True)

# ================================================================ HEADS
# ---- sculpted heads (2026-12-30): one smooth skin from metaballs: cranium, brow ridges, cheekbones, eye sockets,
# muzzle, lower jaw with a real mouth line, nose pad with nostrils; anatomy per animal in ANAT below
MB_K = 0.564          # surface radius of a metaball ellipsoid = MB_K * radius * size (threshold 0.6, stiffness 2)

def meta_mesh(name, elems, mat, parent, res=0.0065, faces=None, split=None, smooth=2):
    """elems: (sign, (x,y,z), (rx,ry,rz)) in game coords; rx,ry,rz are the wanted surface radii."""
    nm = uname(name).replace('.', '_')
    mb = bpy.data.metaballs.new(nm); mb.resolution = res; mb.render_resolution = res; mb.threshold = 0.6
    ob = bpy.data.objects.new(nm, mb); coll.objects.link(ob)
    for (sg, c, r) in elems:
        e = mb.elements.new(type='ELLIPSOID')
        e.co = G(*c); e.radius = 1.0; e.stiffness = 2.0
        e.size_x = max(1e-3, r[0]) / MB_K; e.size_y = max(1e-3, r[2]) / MB_K; e.size_z = max(1e-3, r[1]) / MB_K
        e.use_negative = sg < 0
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    bpy.data.objects.remove(ob); bpy.data.metaballs.remove(mb)
    mo = bpy.data.objects.new(nm, me); coll.objects.link(mo)
    if smooth:
        sm = mo.modifiers.new('sm', 'SMOOTH'); sm.factor = 0.5; sm.iterations = smooth
    if faces and len(me.polygons) > faces:
        d = mo.modifiers.new('dec', 'DECIMATE'); d.ratio = faces / len(me.polygons)
    bake(mo)
    if split:
        return split_mat(mo, mat, split, parent)
    return finish(mo, mat, parent)

def split_mat(ob, mat, test, parent):
    """Faces whose centre passes test(x,y,z) (game coords) get 'secondary'; normals stay smooth across the seam."""
    from mathutils.kdtree import KDTree
    me = ob.data
    kd = KDTree(len(me.vertices))
    for v in me.vertices: kd.insert(v.co, v.index)
    kd.balance()
    vn = [v.normal.copy() for v in me.vertices]
    sec = [test(f.center.x, f.center.z, -f.center.y) for f in me.polygons]
    if not any(sec) or all(sec):
        return finish(ob, mat, parent)
    two = ob.copy(); two.data = me.copy(); coll.objects.link(two)
    for o, keep in ((ob, False), (two, True)):
        bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f, fl in zip(bm.faces, sec) if fl != keep], context='FACES')
        bm.to_mesh(o.data); bm.free()
        try:
            o.data.normals_split_custom_set_from_vertices([vn[kd.find(v.co)[1]] for v in o.data.vertices])
        except Exception:
            pass
    finish(ob, mat, parent); finish(two, 'secondary', parent)
    return ob

def lerp(a, b, t): return a + (b - a) * t

def sections(secs, n=2):
    """(y, z, w, h) sections -> ellipsoids with n in-betweens so the shape is a smooth tapering tube."""
    out = []
    for i in range(len(secs)):
        a = secs[i]
        if i == len(secs) - 1:
            dz = (secs[i][1] - secs[i - 1][1]) if i else a[2]
            out.append((a[0], a[1], a[2], a[3], max(a[2], abs(dz) * 0.75)))
            break
        b = secs[i + 1]
        for k in range(n + 1):
            t = k / (n + 1)
            y, z, w, h = (lerp(a[j], b[j], t) for j in range(4))
            out.append((y, z, w, h, max(min(w, h), abs(b[1] - a[1]) / (n + 1) * 1.2)))
    return out

def mirror(x, y, z, r, sg=1):
    return [(sg, (s * x, y, z), r) for s in (-1, 1)]

def anat_head(p, A, eye):
    ex, ey, ez, er = eye
    E = []
    cy, cz, rx, ry, rz = A['cran']
    E.append((1, (0, cy, cz), (rx, ry, rz)))                                     # cranium
    E.append((1, (0, cy - ry * 0.2, cz - rz * 0.4), (rx * 0.78, ry * 0.75, rz * 0.55)))   # back of the skull
    E.append((1, (0, A.get('neck_y', cy - ry * 0.75), cz - rz * 0.45), (rx * 0.7, ry * 0.6, rz * 0.5)))  # where the neck joins
    if A.get('sagittal'):                                                         # crest along the top of the skull
        E.append((1, (0, cy + ry * 0.75, cz - rz * 0.15), (rx * 0.25, ry * 0.3, rz * 0.8)))
    for (y, z, w, h, d) in sections(A.get('muz') or []):
        E.append((1, (0, y, z), (w, h, d)))
    for (y, z, w, h, d) in sections(A.get('jaw') or []):
        E.append((1, (0, y, z), (w, h, d)))
    b = A.get('brow', 1.0)
    if b:      # brow ridge over each eye, running into the forehead
        bx, by, bz = A.get('brow_at', (0.72, 1.25, -0.7))
        E += mirror(ex * bx, ey + er * by, ez + er * bz, (er * 2.4 * b, er * 0.9 * b, er * 2.0 * b))
    ld = A.get('lid', 1.0)
    if ld:     # upper lid covers the top of the eyeball: almond shaped eyes instead of marbles
        E += mirror(ex * 1.0, ey + er * 0.62, ez + er * 0.05, (er * 1.2 * ld, er * 0.6 * ld, er * 1.25 * ld))
    c = A.get('cheek', 1.0)
    if c:
        E += mirror(ex * A.get('cheek_x', 1.02), ey - er * 1.9, ez - er * 2.2, (er * 1.7 * c, er * 1.7 * c, er * 2.6 * c))
    for f in A.get('add', []):
        if f[0] == 'm': E += mirror(*f[1], f[2])
        else: E.append((1, f[1], f[2]))
    # carved: eye sockets, nostrils, the mouth line
    so = A.get('socket', 1.25)
    E += mirror(ex, ey, ez, (er * so, er * so, er * so), -1)
    for f in A.get('cut', []):
        if f[0] == 'm': E += mirror(*f[1], f[2], -1)
        else: E.append((-1, f[1], f[2]))
    m = A.get('mouth')
    if m:      # (y at the corner, z corner, z front, half width[, y at the front]): thin slot between the jaws
        y0, z0, z1, w = m[:4]; y1 = m[4] if len(m) > 4 else y0
        n = max(2, int((z1 - z0) / 0.025))
        for i in range(n + 1):
            t = i / n
            E.append((-1, (0, lerp(y0, y1, t), lerp(z0, z1, t)), (w, 0.0035, (z1 - z0) / n * 0.9)))
    pale = A.get('pale')
    split = None
    if pale:
        py, pz = pale
        split = lambda x, y, z: y < py and z > pz
    meta_mesh('skull', E, A.get('mat', 'primary'), p, faces=A.get('faces', 2600), split=split)
    nz = A.get('nose')
    if nz:   # nose pad with two nostrils
        kind, ny, nzz, nw, nh = nz
        if kind == 'pad':
            NE = [(1, (0, ny, nzz), (nw, nh, nh * 0.8)), (1, (0, ny - nh * 0.5, nzz - nh * 0.3), (nw * 0.35, nh * 0.6, nh * 0.6))]
            NE += mirror(nw * 0.45, ny - nh * 0.05, nzz + nh * 0.6, (nw * 0.22, nh * 0.28, nh * 0.5), -1)
            meta_mesh('nose', NE, 'dark', p, res=0.003, faces=900, smooth=1)
        elif kind == 'disc':   # pig
            NE = [(1, (0, ny, nzz), (nw, nh, nh * 0.45))]
            NE += mirror(nw * 0.38, ny, nzz + nh * 0.4, (nw * 0.18, nh * 0.32, nh * 0.35), -1)
            meta_mesh('snout', NE, 'secondary', p, res=0.003, faces=900, smooth=1)
    bk = A.get('beak')
    if bk:   # upper bill (with hook) and lower bill, horn coloured
        up, lo = bk
        meta_mesh('beak', [(1, (0, y, z), (w, h, d)) for (y, z, w, h, d) in sections(up, 2)], 'horn', p, res=0.003, faces=1600, smooth=1)
        if lo: meta_mesh('lowbeak', [(1, (0, y, z), (w, h, d)) for (y, z, w, h, d) in sections(lo, 2)], 'horn', p, res=0.003, faces=900, smooth=1)
    for (x, y, z, ln, wd, tilt) in A.get('teeth', []):
        for s in ((-1, 1) if x else (1,)):
            prim('tooth', 'cone', (s * x, y - ln * 0.5 * math.cos(tilt), z + ln * 0.5 * math.sin(tilt)), (wd, ln * 0.5, wd), 'horn_ivory', p, rot=(math.pi - tilt, 0, 0), seg=6)

def mane_locks(p, rings, mat='secondary', seed=1):
    """Hair locks: each ring (radius, n, length, thickness, y_off, z_off, flow_back, droop). Locks start on the ring,
    go outwards and back, curve and taper; every lock a little different, so it reads as hair, not spikes."""
    import random
    rnd = random.Random(seed)
    for (R, n, ln, th, yo, zo, fb, dr, lo, hi) in rings:
        for i in range(n):
            a = lo + (hi - lo) * (i + rnd.random() * 0.6) / n
            ca, sa = math.cos(a), math.sin(a)
            l = ln * (0.8 + rnd.random() * 0.4); t = th * (0.8 + rnd.random() * 0.4)
            pts = []
            wv = (rnd.random() - 0.5) * 0.5          # each lock waves a little to its own side
            for k in range(5):
                u = k / 4.0
                r = R + l * u * 0.75
                side = wv * math.sin(u * math.pi) * l * 0.3
                pts.append((ca * r - sa * side, yo + sa * r + ca * side - dr * l * u * u, zo - fb * l * u - 0.03 * u * u,
                            (t * (1 - 0.55 * u) + 0.003, t * 0.6 * (1 - 0.55 * u) + 0.002)))
            chain('lock', pts, mat, p, levels=1)

def hair_volume(p, R, yo, zo, n, rr, lo, hi, mat='secondary', seed=1):
    """Lumpy mass of hair clumps under the locks, so the mane is full and not see-through."""
    import random
    rnd = random.Random(seed)
    E = []
    for i in range(n):
        a = lo + (hi - lo) * rnd.random()
        r = R * (0.85 + rnd.random() * 0.35)
        E.append((1, (math.cos(a) * r, yo + math.sin(a) * r, zo - rnd.random() * 0.08), (rr * (0.7 + rnd.random() * 0.5), rr * (0.7 + rnd.random() * 0.5), rr * (0.8 + rnd.random() * 0.6))))
    meta_mesh('volume', E, mat, p, res=0.008, faces=2200)

def head(pid, species, tags, bodies, skull, snout, eye, ears_at, horns_at, jaw=None, extra=None):
    p = part('head', pid, tags, species, bodies)
    (sz, sr) = skull
    A = auto_anat(skull, snout, jaw, eye, tags)
    A.update(ANAT.get(pid, {}))
    anat_head(p, A, A.get('eye', eye))
    eyes(p, *A.get('eye', eye))
    sock(p, 'ears', A.get('ears_at', ears_at))
    sock(p, 'horns', A.get('horns_at', horns_at))
    if jaw: m = jaw[-1]; mouth = (0, m[1] + m[3] * 0.2, m[2] - m[3] * 0.8)
    elif snout: m = snout[-1]; mouth = (0, m[1] - m[3] * 0.7, m[2] - m[3] * 0.5)
    else: mouth = (0, sz[1] - sr * 0.55, sz[2] + sr * 0.7)
    sock(p, 'mouth', A.get('mouth_at', mouth))
    if 'extra' in A: extra = A['extra']
    if extra and not (getattr(extra, '_nose', False) and A.get('nose')): extra(p)
    return p

def auto_anat(skull, snout, jaw, eye, tags):
    """Turns the old chain description into anatomy: used as is for fantasy heads, overridden per animal in ANAT."""
    (sz, sr) = skull
    A = {'cran': (sz[1], sz[2], sr * 0.95, sr * 0.88, sr * 1.05)}
    if snout:
        A['muz'] = [(q[1], q[2], q[3] * 0.95, q[3] * 0.82) for q in snout]
        t = snout[-1]
        A['cut'] = [('m', (t[3] * 0.35, t[1] + t[3] * 0.1, t[2] + t[3] * 0.75), (t[3] * 0.16, t[3] * 0.2, t[3] * 0.3))]
    if jaw:
        A['jaw'] = [(q[1], q[2], q[3] * 0.92, q[3] * 0.68) for q in jaw]
        A['mouth'] = (lerp(jaw[0][1], snout[0][1], 0.5) if snout else jaw[0][1] + jaw[0][3] * 0.6, jaw[0][2], jaw[-1][2] + jaw[-1][3] + 0.02, max(q[3] for q in jaw) * 1.2)
        if 'predator' in tags and snout:
            t = snout[-1]
            A['teeth'] = [(t[3] * 0.55, t[1] - t[3] * 0.55, t[2] - t[3] * 0.2, t[3] * 0.55, t[3] * 0.11, 0.15)]
    return A

def nose(at, r=0.025):
    f = lambda p: prim('nose', 'sphere', (at[0], at[1], at[2] - 0.035), (r, r * 0.8, r), 'dark', p, seg=10)  # sunk into the snout tip
    f._nose = True
    return f

# anatomy per animal: cran (y, z, rx, ry, rz); muz / jaw sections (y, z, half width, half height) from the back to the tip;
# mouth (y corner, z corner, z front, half width, y front); nose ('pad'|'disc', y, z, w, h); pale (y, z): chin and throat lighter
ANAT = {
    'canine': dict(cran=(0.07, 0.08, 0.105, 0.095, 0.115), brow=0.75, cheek=1.15, cheek_x=1.12,
                   muz=[(0.065, 0.19, 0.078, 0.07), (0.05, 0.27, 0.062, 0.057), (0.044, 0.34, 0.05, 0.047), (0.042, 0.405, 0.042, 0.04)],
                   jaw=[(-0.02, 0.13, 0.062, 0.05), (-0.026, 0.24, 0.046, 0.032), (-0.024, 0.35, 0.034, 0.024), (-0.02, 0.4, 0.028, 0.02)],
                   mouth=(-0.012, 0.17, 0.43, 0.09, 0.006), nose=('pad', 0.058, 0.43, 0.03, 0.022), cut=[], pale=(-0.02, 0.08),
                   teeth=[(0.028, 0.0, 0.385, 0.028, 0.0065, 0.1), (0.022, -0.004, 0.37, 0.018, 0.005, -3.0)]),
    'vulpine': dict(cran=(0.06, 0.07, 0.09, 0.08, 0.09), brow=0.6, cheek=1.3, cheek_x=1.2,
                    muz=[(0.05, 0.17, 0.062, 0.056), (0.036, 0.24, 0.047, 0.043), (0.026, 0.31, 0.034, 0.031), (0.021, 0.37, 0.025, 0.023)],
                    jaw=[(-0.02, 0.12, 0.05, 0.04), (-0.022, 0.22, 0.034, 0.024), (-0.018, 0.33, 0.022, 0.016), (-0.012, 0.375, 0.016, 0.012)],
                    mouth=(-0.01, 0.15, 0.4, 0.07, 0.0), nose=('pad', 0.032, 0.4, 0.02, 0.016), cut=[], pale=(-0.02, 0.06),
                    teeth=[(0.018, -0.004, 0.37, 0.02, 0.005, 0.1)]),
    'feline': dict(cran=(0.075, 0.07, 0.1, 0.1, 0.09), brow=0.55, cheek=1.3, cheek_x=1.15, lid=0.8,
                   muz=[(0.045, 0.14, 0.065, 0.055), (0.035, 0.19, 0.05, 0.045)],
                   jaw=[(-0.02, 0.1, 0.055, 0.045), (-0.03, 0.17, 0.035, 0.028), (-0.03, 0.2, 0.025, 0.02)],
                   add=[('m', (0.028, 0.025, 0.2), (0.03, 0.026, 0.026))],          # whisker pads
                   mouth=(-0.008, 0.13, 0.22, 0.07, -0.004), nose=('pad', 0.06, 0.222, 0.018, 0.014), cut=[], pale=(-0.008, 0.11),
                   teeth=[(0.022, 0.0, 0.2, 0.022, 0.005, 0.05)]),
    'leonine': dict(cran=(0.085, 0.07, 0.12, 0.11, 0.115), brow=0.8, cheek=1.3, cheek_x=1.2, lid=0.85,
                    muz=[(0.06, 0.18, 0.08, 0.07), (0.048, 0.25, 0.066, 0.058), (0.044, 0.3, 0.055, 0.05)],
                    jaw=[(-0.025, 0.12, 0.07, 0.055), (-0.035, 0.22, 0.05, 0.04), (-0.035, 0.29, 0.038, 0.03)],
                    add=[('m', (0.035, 0.03, 0.3), (0.036, 0.032, 0.032))],
                    mouth=(-0.01, 0.16, 0.32, 0.09, -0.004), nose=('pad', 0.085, 0.33, 0.026, 0.02), cut=[], pale=(-0.008, 0.15),
                    teeth=[(0.03, 0.0, 0.3, 0.03, 0.007, 0.05)],
                    extra=lambda p: (hair_volume(p, 0.14, 0.06, -0.04, 34, 0.055, -0.75, 3.89, seed=6),
                                     mane_locks(p, [(0.13, 32, 0.1, 0.045, 0.06, -0.03, 0.6, 0.25, -0.8, 3.94), (0.16, 34, 0.13, 0.048, 0.05, -0.07, 0.85, 0.4, -0.9, 4.04)], seed=7))),
    'ursine': dict(cran=(0.075, 0.08, 0.15, 0.13, 0.14), brow=0.7, cheek=1.4, cheek_x=1.25, lid=0.7, sagittal=True,
                   muz=[(0.05, 0.21, 0.09, 0.075), (0.04, 0.29, 0.072, 0.06), (0.04, 0.36, 0.06, 0.052)],
                   jaw=[(-0.04, 0.16, 0.08, 0.06), (-0.04, 0.27, 0.06, 0.042), (-0.032, 0.35, 0.045, 0.032)],
                   mouth=(-0.018, 0.2, 0.39, 0.1, -0.002), nose=('pad', 0.06, 0.4, 0.038, 0.028), cut=[], pale=(-0.024, 0.2),
                   teeth=[(0.035, -0.002, 0.36, 0.028, 0.008, 0.1)]),
    'cervine': dict(cran=(0.075, 0.05, 0.09, 0.085, 0.1), brow=0.5, cheek=1.1, lid=1.1,
                    muz=[(0.055, 0.16, 0.07, 0.07), (0.03, 0.25, 0.055, 0.055), (0.0, 0.34, 0.042, 0.045), (-0.012, 0.41, 0.036, 0.04)],
                    jaw=[(-0.035, 0.12, 0.05, 0.05), (-0.05, 0.24, 0.035, 0.032), (-0.055, 0.36, 0.028, 0.024), (-0.05, 0.41, 0.024, 0.02)],
                    mouth=(-0.045, 0.3, 0.44, 0.05, -0.03),
                    cut=[('m', (0.018, -0.004, 0.445), (0.008, 0.012, 0.012))],
                    add=[('m', (0.02, 0.0, 0.43), (0.016, 0.02, 0.016))], pale=(-0.055, 0.2)),
    'equine': dict(cran=(0.085, 0.04, 0.085, 0.075, 0.085), brow=0.55, cheek=0.0, lid=1.1,
                   muz=[(0.07, 0.15, 0.075, 0.075), (0.035, 0.26, 0.06, 0.06), (0.0, 0.36, 0.05, 0.052), (-0.035, 0.45, 0.05, 0.05), (-0.055, 0.5, 0.048, 0.048)],
                   jaw=[(-0.035, 0.07, 0.085, 0.085), (-0.065, 0.18, 0.06, 0.045), (-0.085, 0.32, 0.035, 0.03), (-0.095, 0.46, 0.035, 0.03)],
                   add=[('m', (0.05, -0.04, 0.07), (0.04, 0.085, 0.085))],              # big flat cheek (jowl)
                   mouth=(-0.09, 0.42, 0.53, 0.05, -0.088),
                   cut=[('m', (0.028, -0.045, 0.535), (0.01, 0.016, 0.014))],
                   add_nost=True, pale=(-0.095, 0.43)),
    'porcine': dict(cran=(0.07, 0.07, 0.13, 0.115, 0.12), brow=0.6, cheek=1.4, cheek_x=1.2, lid=1.1,
                    muz=[(0.04, 0.2, 0.085, 0.075), (0.02, 0.29, 0.068, 0.06), (0.005, 0.35, 0.06, 0.055)],
                    jaw=[(-0.045, 0.15, 0.08, 0.07), (-0.05, 0.27, 0.05, 0.04), (-0.045, 0.33, 0.04, 0.03)],
                    mouth=(-0.03, 0.17, 0.35, 0.09, -0.022), nose=('disc', 0.005, 0.405, 0.055, 0.045), cut=[],
                    extra=lambda p: [prim('tusk', 'cone', (s * 0.055, -0.02, 0.3), (0.01, 0.04, 0.01), 'horn_ivory', p, rot=(-0.5, 0, -s * 0.3), seg=6) for s in (-1, 1)]),
    'rodent': dict(cran=(0.06, 0.05, 0.09, 0.085, 0.095), brow=0.4, cheek=1.5, cheek_x=1.1, lid=1.0,
                   muz=[(0.035, 0.14, 0.06, 0.055), (0.02, 0.21, 0.045, 0.042), (0.012, 0.26, 0.03, 0.028)],
                   jaw=[(-0.02, 0.1, 0.05, 0.04), (-0.025, 0.2, 0.025, 0.02)],
                   add=[('m', (0.022, 0.0, 0.25), (0.026, 0.024, 0.024))],
                   mouth=(-0.012, 0.19, 0.27, 0.03, -0.012), nose=('pad', 0.026, 0.275, 0.014, 0.011), cut=[], pale=(-0.025, 0.1),
                   teeth=[(0.0055, -0.016, 0.262, 0.018, 0.006, 0.0)]),
    'anuran': dict(cran=(0.03, 0.07, 0.14, 0.07, 0.12), brow=0.0, cheek=0.0, lid=1.2, socket=0.9,
                   muz=[(0.02, 0.16, 0.11, 0.055), (0.01, 0.22, 0.07, 0.04)],
                   jaw=[(-0.03, 0.06, 0.13, 0.05), (-0.03, 0.18, 0.08, 0.035)],
                   add=[('m', (0.09, 0.105, 0.12), (0.035, 0.035, 0.035))],             # eye bumps
                   mouth=(-0.008, -0.02, 0.27, 0.15, -0.006), cut=[('m', (0.02, 0.035, 0.255), (0.006, 0.006, 0.008))],
                   eye=(0.09, 0.12, 0.12, 0.026), pale=(-0.03, -0.1)),
    'crocodilian': dict(cran=(0.035, 0.06, 0.1, 0.065, 0.1), brow=1.1, cheek=1.0, cheek_x=1.1, lid=1.0,
                        muz=[(0.025, 0.2, 0.075, 0.04), (0.018, 0.34, 0.055, 0.03), (0.016, 0.5, 0.045, 0.026), (0.02, 0.6, 0.05, 0.03)],
                        jaw=[(-0.035, 0.12, 0.085, 0.035), (-0.03, 0.3, 0.06, 0.025), (-0.028, 0.5, 0.045, 0.02), (-0.025, 0.6, 0.045, 0.02)],
                        add=[('m', (0.018, 0.05, 0.62), (0.012, 0.012, 0.012)), ('m', (0.05, 0.075, 0.05), (0.018, 0.012, 0.03))],
                        mouth=(-0.008, 0.04, 0.66, 0.1, -0.004), eye=(0.06, 0.1, 0.14, 0.017), cut=[('m', (0.014, 0.058, 0.625), (0.004, 0.005, 0.005))],
                        pale=(-0.04, 0.0),
                        extra=lambda p: [prim('tooth', 'cone', (s * (0.05 - i * 0.002), -0.008, 0.2 + i * 0.065), (0.0065, 0.016, 0.0065), 'horn_ivory', p, rot=(math.pi, 0, 0), seg=5) for s in (-1, 1) for i in range(7)]),
    'saurian': dict(cran=(0.05, 0.09, 0.11, 0.085, 0.12), brow=1.3, cheek=1.2, cheek_x=1.15, lid=1.0, sagittal=True,
                    muz=[(0.04, 0.22, 0.075, 0.06), (0.025, 0.33, 0.06, 0.045), (0.015, 0.44, 0.05, 0.038)],
                    jaw=[(-0.035, 0.14, 0.075, 0.05), (-0.04, 0.3, 0.05, 0.03), (-0.04, 0.43, 0.035, 0.022)],
                    add=[('m', (0.03, 0.052, 0.45), (0.016, 0.014, 0.018))],
                    mouth=(-0.018, 0.12, 0.48, 0.1, -0.01), cut=[('m', (0.028, 0.058, 0.462), (0.005, 0.006, 0.006))],
                    teeth=[(0.035, -0.006, 0.42, 0.025, 0.006, 0.0), (0.042, -0.008, 0.36, 0.02, 0.005, 0.0)], pale=(-0.04, 0.05),
                    extra=lambda p: [prim('brow', 'cone', (s * 0.07, 0.13, 0.14), (0.02, 0.055, 0.02), 'horn', p, rot=(-1.25, 0, s * 0.3), seg=6) for s in (-1, 1)]),
    'serpent': dict(cran=(0.03, 0.1, 0.11, 0.055, 0.1), brow=1.0, cheek=1.0, cheek_x=1.2, lid=0.9,
                    muz=[(0.025, 0.2, 0.08, 0.04), (0.015, 0.28, 0.05, 0.03)],
                    jaw=[(-0.025, 0.1, 0.1, 0.035), (-0.025, 0.24, 0.05, 0.022)],
                    add=[('m', (0.09, 0.0, 0.03), (0.05, 0.04, 0.07))],        # wide venom-gland cheeks
                    mouth=(-0.006, 0.04, 0.31, 0.12, -0.004), eye=(0.075, 0.06, 0.2, 0.016),
                    cut=[('m', (0.022, 0.03, 0.3), (0.005, 0.005, 0.006))], pale=(-0.032, -0.1)),
    'avian': dict(cran=(0.055, 0.05, 0.095, 0.095, 0.1), brow=0.5, cheek=0.0, lid=0.6, socket=1.1,
                  beak=([(0.05, 0.12, 0.035, 0.033), (0.04, 0.18, 0.022, 0.022), (0.03, 0.23, 0.01, 0.01)], [(0.02, 0.12, 0.028, 0.016), (0.02, 0.2, 0.009, 0.008)]), extra=None),
    'crested': dict(cran=(0.055, 0.05, 0.095, 0.095, 0.1), brow=0.5, cheek=0.0, lid=0.6, socket=1.1,
                    beak=([(0.05, 0.12, 0.035, 0.033), (0.04, 0.18, 0.022, 0.022), (0.03, 0.23, 0.01, 0.01)], [(0.02, 0.12, 0.028, 0.016), (0.02, 0.2, 0.009, 0.008)]),
                    extra=lambda p: panel('crest', [(0, 0.08, 0.08), (0, 0.28, 0.02), (0, 0.3, -0.08), (0, 0.22, -0.16), (0, 0.08, -0.04)], 'secondary', p, thick=0.01, side=True)),
    'raptor': dict(cran=(0.065, 0.05, 0.11, 0.1, 0.11), brow=1.0, brow_at=(0.85, 0.9, 0.6), cheek=0.6, lid=0.3, socket=1.1,
                   beak=([(0.075, 0.14, 0.045, 0.045), (0.065, 0.21, 0.032, 0.034), (0.045, 0.27, 0.02, 0.022), (0.01, 0.3, 0.011, 0.014), (-0.03, 0.295, 0.005, 0.008)],
                         [(0.02, 0.14, 0.035, 0.018), (0.02, 0.23, 0.016, 0.01)]),
                   add=[(0, (0, 0.09, 0.13), (0.04, 0.028, 0.03))], extra=None),   # cere
    'griffin': dict(cran=(0.075, 0.05, 0.13, 0.12, 0.13), brow=1.0, brow_at=(0.85, 0.9, 0.6), cheek=0.7, lid=0.3, socket=1.1,
                    beak=([(0.09, 0.17, 0.055, 0.055), (0.075, 0.25, 0.04, 0.042), (0.05, 0.32, 0.025, 0.028), (0.005, 0.355, 0.013, 0.016), (-0.045, 0.345, 0.006, 0.009)],
                          [(0.02, 0.17, 0.042, 0.022), (0.02, 0.27, 0.02, 0.012)]),
                    add=[(0, (0, 0.11, 0.155), (0.05, 0.032, 0.035))],
                    extra=lambda p: ([prim('tuft', 'cone', (s * 0.07, 0.17, -0.03), (0.025, 0.08, 0.015), 'secondary', p, rot=(-0.9, 0, s * 0.35), seg=6) for s in (-1, 1)],
                                     [prim('crest', 'cone', (0, 0.15 - 0.02 * i, -0.04 - 0.05 * i), (0.02, 0.07, 0.012), 'secondary', p, rot=(-1.1, 0, 0), seg=6) for i in range(3)])),
    'strigine': dict(cran=(0.06, 0.02, 0.14, 0.13, 0.12), brow=0.9, cheek=0.0, lid=0.5, socket=1.15,
                     add=[('m', (0.065, 0.075, 0.09), (0.07, 0.075, 0.035))],     # facial disc
                     cut=[('m', (0.07, 0.08, 0.145), (0.05, 0.055, 0.02))],
                     eye=(0.065, 0.085, 0.12, 0.024),
                     beak=([(0.06, 0.13, 0.02, 0.022), (0.04, 0.16, 0.012, 0.016), (0.015, 0.17, 0.006, 0.008)], None), extra=None),
    'duck': dict(cran=(0.06, 0.04, 0.09, 0.095, 0.1), brow=0.4, cheek=0.6, lid=0.6, socket=1.1,
                 beak=([(0.04, 0.12, 0.035, 0.022), (0.03, 0.18, 0.042, 0.014), (0.024, 0.24, 0.042, 0.012), (0.022, 0.265, 0.03, 0.01)],
                       [(0.012, 0.12, 0.03, 0.012), (0.01, 0.24, 0.036, 0.008)]), extra=None),
    'shark': dict(cran=(0.0, 0.08, 0.1, 0.085, 0.13), brow=0.0, cheek=0.0, lid=0.0, socket=1.0,
                  muz=[(0.0, 0.2, 0.085, 0.07), (0.0, 0.29, 0.055, 0.045), (0.0, 0.34, 0.03, 0.028)],
                  mouth=(-0.05, 0.12, 0.27, 0.08, -0.04), eye=(0.075, 0.03, 0.19, 0.012), pale=(-0.05, -0.2)),
    'simian': dict(cran=(0.13, 0.0, 0.12, 0.12, 0.12), brow=1.4, cheek=1.0, lid=0.9,
                   muz=[(0.07, 0.08, 0.07, 0.05), (0.06, 0.12, 0.06, 0.045)],
                   jaw=[(0.03, 0.06, 0.065, 0.04), (0.025, 0.1, 0.05, 0.03)],
                   mouth=(0.045, 0.06, 0.15, 0.07, 0.045), nose=('pad', 0.1, 0.14, 0.02, 0.012), cut=[], pale=(0.08, 0.07)),
    'goblin': dict(cran=(0.14, 0.0, 0.12, 0.12, 0.12), brow=1.3, cheek=1.2, lid=1.0,
                   muz=[(0.08, 0.1, 0.05, 0.05), (0.06, 0.15, 0.035, 0.035), (0.045, 0.19, 0.025, 0.025)],
                   jaw=[(0.03, 0.06, 0.08, 0.06), (0.01, 0.11, 0.05, 0.04)],
                   mouth=(0.035, 0.04, 0.14, 0.08, 0.035), cut=[('m', (0.012, 0.04, 0.205), (0.006, 0.006, 0.008))]),
}


head('canine', 'wolf,fox,dog', 'forest,predator', 'quadruped', ((0, 0.06, 0.1), 0.12), [(0, 0.03, 0.27, 0.07), (0, 0.02, 0.4, 0.04)], (0.07, 0.09, 0.2, 0.018), (0, 0.15, 0.07), (0, 0.16, 0.13),
     jaw=[(0, -0.03, 0.16, 0.06), (0, -0.03, 0.34, 0.032)], extra=nose((0, 0.035, 0.43)))
head('vulpine', 'fox', 'forest,agile,stealth', 'quadruped', ((0, 0.05, 0.08), 0.1), [(0, 0.02, 0.24, 0.055), (0, 0.01, 0.38, 0.025)], (0.06, 0.08, 0.17, 0.016), (0, 0.13, 0.05), (0, 0.13, 0.1),
     jaw=[(0, -0.025, 0.14, 0.05), (0, -0.02, 0.3, 0.022)], extra=nose((0, 0.02, 0.4), 0.018))
head('feline', 'cat,lynx', 'agile,stealth,predator', 'quadruped', ((0, 0.06, 0.08), 0.12), [(0, 0.02, 0.2, 0.065)], (0.06, 0.09, 0.17, 0.018), (0, 0.15, 0.04), (0, 0.16, 0.1),
     jaw=[(0, -0.03, 0.12, 0.06), (0, -0.03, 0.21, 0.04)], extra=nose((0, 0.04, 0.25), 0.018))
head('ursine', 'bear', 'strong,forest', 'quadruped', ((0, 0.06, 0.1), 0.17), [(0, 0.02, 0.28, 0.09), (0, 0.02, 0.36, 0.06)], (0.09, 0.11, 0.22, 0.016), (0, 0.19, 0.06), (0, 0.2, 0.12),
     jaw=[(0, -0.05, 0.18, 0.08), (0, -0.04, 0.33, 0.05)], extra=nose((0, 0.04, 0.41), 0.03))
head('cervine', 'deer,unicorn', 'forest,prey,magic', 'quadruped', ((0, 0.07, 0.06), 0.1), [(0, 0.03, 0.2, 0.07), (0, -0.02, 0.36, 0.045), (0, -0.03, 0.42, 0.035)], (0.07, 0.09, 0.11, 0.016), (0, 0.14, 0.02), (0, 0.15, 0.07),
     extra=nose((0, -0.01, 0.45), 0.022))
head('saurian', 'dragon,lizard,turtle', 'fire,magic,predator,stealth', 'quadruped,serpent', ((0, 0.04, 0.1), 0.12), [(0, 0.02, 0.28, 0.08), (0, 0.0, 0.45, 0.05)], (0.08, 0.1, 0.19, 0.015), (0, 0.12, 0.05), (0, 0.13, 0.08),
     jaw=[(0, -0.05, 0.16, 0.07), (0, -0.05, 0.42, 0.035)],
     extra=lambda p: [prim('brow', 'cone', (s * 0.07, 0.13, 0.16), (0.025, 0.06, 0.025), 'horn', p, rot=(-1.2, 0, s * 0.3), seg=6) for s in (-1, 1)])
head('serpent', 'snake,worm', 'stealth,poison', 'serpent', ((0, 0.03, 0.12), 0.12), [(0, 0.01, 0.28, 0.07)], (0.08, 0.07, 0.2, 0.014), (0, 0.11, 0.05), (0, 0.11, 0.1),
     jaw=[(0, -0.04, 0.14, 0.07), (0, -0.04, 0.27, 0.04)])
head('rodent', 'mouse,rabbit,hedgehog', 'prey,agile', 'quadruped', ((0, 0.05, 0.06), 0.1), [(0, 0.02, 0.17, 0.06), (0, 0.0, 0.25, 0.03)], (0.06, 0.08, 0.13, 0.017), (0, 0.13, 0.02), (0, 0.13, 0.06),
     extra=nose((0, 0.0, 0.28), 0.018))
head('anuran', 'frog', 'water', 'quadruped', ((0, 0.04, 0.08), 0.13), [(0, 0.01, 0.18, 0.1)], (0.09, 0.12, 0.12, 0.022), (0, 0.12, 0.04), (0, 0.12, 0.06),
     jaw=[(0, -0.04, 0.06, 0.11), (0, -0.04, 0.2, 0.08)])
head('avian', 'bird,phoenix', 'sky', 'bird', ((0, 0.05, 0.05), 0.1), None, (0.065, 0.08, 0.1, 0.015), (0, 0.13, 0.02), (0, 0.14, 0.04),
     extra=lambda p: prim('beak', 'cone', (0, 0.04, 0.2), (0.035, 0.1, 0.03), 'horn', p, rot=(math.pi / 2, 0, 0), seg=8))
head('strigine', 'owl,bat', 'night,stealth', 'bird', ((0, 0.06, 0.02), 0.15), None, (0.07, 0.08, 0.13, 0.02), (0, 0.17, 0.0), (0, 0.18, 0.03),
     extra=lambda p: (prim('disk', 'sphere', (0, 0.06, 0.1), (0.13, 0.11, 0.05), 'secondary', p), prim('beak', 'cone', (0, 0.02, 0.17), (0.02, 0.05, 0.02), 'horn', p, rot=(math.pi / 2 + 0.4, 0, 0), seg=6)))
head('mantid', 'beetle,spider,butterfly', 'tough,poison', 'insect', ((0, 0.03, 0.06), 0.09), None, (0.06, 0.05, 0.11, 0.025), (0, 0.1, 0.06), (0, 0.11, 0.06),
     extra=lambda p: ([prim('mandible', 'cone', (s * 0.04, -0.03, 0.15), (0.015, 0.05, 0.015), 'dark', p, rot=(math.pi / 2, 0, -s * 0.5), seg=6) for s in (-1, 1)],
                      [chain('antenna', [(s * 0.03, 0.08, 0.1, 0.008), (s * 0.08, 0.25, 0.2, 0.006), (s * 0.13, 0.32, 0.28, 0.012)], 'dark', p, levels=1) for s in (-1, 1)]))
head('sylvan', 'gnome', 'magic', 'biped', ((0, 0.14, 0.03), 0.13), [(0, 0.08, 0.13, 0.05)], (0.05, 0.15, 0.13, 0.014), (0, 0.17, 0.0), (0, 0.27, 0.02))
head('simian', 'monkey', 'playful,agile', 'biped', ((0, 0.12, 0.03), 0.14), [(0, 0.06, 0.13, 0.08)], (0.06, 0.15, 0.12, 0.016), (0, 0.15, 0.0), (0, 0.25, 0.02))
head('monolith', 'golem', 'stone,strong,tough', 'biped', ((0, 0.14, 0.03), 0.17), [(0, 0.12, 0.12, 0.12)], (0.08, 0.17, 0.16, 0.022), (0, 0.24, 0.0), (0, 0.28, 0.03))
head('piscine', 'fish,octopus', 'water', 'fish', ((0, 0.0, 0.05), 0.1), [(0, -0.01, 0.13, 0.06)], (0.08, 0.04, 0.08, 0.02), (0, 0.1, 0.0), (0, 0.1, 0.03))

# ================================================================ EARS / HORNS
def ears(pid, tags, species, build):
    p = part('ears', pid, tags, species)
    for s in (-1, 1): build(p, s)
    return p

# ---- real ear shells (2026-12-30): cupped leaf with a thick rim, lighter inner skin, hair inside
def ear_shell(p, s, x0, L, W, a=0.3, e=0.8, cup=0.35, splay=0.35, back=0.2, yaw=0.35, droop=0.0, curl=0.0, hair=6, tuft=None, inner=True, th=0.006):
    """Ear on side s. L length, W half width at the widest; a/e shape the outline (a: base fraction, e<1 rounder);
    cup: how deep the bowl is; splay: lean outwards; back: lean back; yaw: opening turned outwards; droop: hangs down (dog)."""
    nu, nv = 9, 7
    def frame(u):
        # spine of the ear: goes up, bends down for droopy ears
        ang = droop * u * math.pi * 0.9
        y = L * (math.sin(ang) / max(1e-3, droop * math.pi * 0.9) if droop else u)
        z = -L * ((1 - math.cos(ang)) / max(1e-3, droop * math.pi * 0.9) if droop else 0) - curl * L * u * u
        return y, z
    def wid(u): return W * max(0.0, math.sin(math.pi * (a + (1 - a) * min(u, 0.999)))) ** e
    def place(x, y, z):
        # lean out (about z), back (about x), turn the opening out (about y), then move to the base
        cs, sn = math.cos(s * splay), math.sin(s * splay)
        x, y = x * cs + y * sn * s * s, -x * sn * s * s + y * cs
        cb, sb = math.cos(back), math.sin(back)
        y, z = y * cb + z * sb, -y * sb + z * cb
        cy, sy = math.cos(s * yaw), math.sin(s * yaw)
        x, z = x * cy + z * sy, -x * sy + z * cy
        return (s * x0 + x, y, z)
    def surf(name, mat, scale, off, thick):
        bm = bmesh.new(); vs = []
        for i in range(nu + 1):
            u = i / nu; y, z = frame(u); w = wid(u) * scale
            row = []
            for j in range(nv + 1):
                v = -1 + 2 * j / nv
                bowl = cup * W * (1 - v * v) * math.sin(math.pi * min(1, u * 1.1 + 0.05)) ** 0.6
                row.append(bm.verts.new(G(*place(v * w, y, z - bowl + off))))
            vs.append(row)
        for i in range(nu):
            for j in range(nv):
                bm.faces.new((vs[i][j], vs[i][j + 1], vs[i + 1][j + 1], vs[i + 1][j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new(uname(name), me); coll.objects.link(ob)
        so = ob.modifiers.new('so', 'SOLIDIFY'); so.thickness = thick; so.offset = 0
        sb = ob.modifiers.new('sub', 'SUBSURF'); sb.levels = 1; sb.render_levels = 1
        bake(ob)
        return finish(ob, mat, p)
    surf('ear', 'primary', 1.0, 0.0, th * 1.8)
    if inner:
        surf('inner', 'secondary', 0.72, th * 1.4, th * 0.6)
    # hair inside the ear: thin strands from the bowl, pointing up and out
    for k in range(hair):
        u = 0.15 + 0.5 * (k / max(1, hair - 1)); y, z = frame(u); v = ((k * 0.618) % 1) * 1.2 - 0.6
        b0 = place(v * wid(u) * 0.5, y, z + th * 2)
        b1 = place(v * wid(u) * 0.8 + s * 0.0, y + L * 0.22, z + th * 2 + W * 0.25)
        chain('hair', [(*b0, 0.0028), (*b1, 0.0008)], 'secondary', p, levels=1)
    if tuft:   # lynx tuft at the tip
        y, z = frame(1.0); t0 = place(0, y - L * 0.04, z); t1 = place(0, y + tuft, z - tuft * 0.15)
        chain('tuft', [(*t0, 0.007), (*t1, 0.0015)], 'dark', p, levels=1)

ears('tall', 'forest,predator', 'wolf,fox,lynx,deer,unicorn,bat', lambda p, s: ear_shell(p, s, 0.065, 0.2, 0.05, a=0.3, e=0.85, cup=0.45, splay=0.3, back=0.15, yaw=0.3, hair=7))
ears('small', 'agile', 'cat,dog,wolf,fox', lambda p, s: ear_shell(p, s, 0.07, 0.11, 0.045, a=0.25, e=0.75, cup=0.4, splay=0.4, back=0.1, yaw=0.4, hair=5))
ears('round', 'strong,prey', 'bear,mouse,hedgehog,monkey', lambda p, s: ear_shell(p, s, 0.095, 0.075, 0.048, a=0.12, e=0.45, cup=0.5, splay=0.55, back=0.2, yaw=0.3, hair=4, th=0.008))
ears('long', 'prey,agile', 'rabbit', lambda p, s: ear_shell(p, s, 0.045, 0.34, 0.05, a=0.1, e=0.55, cup=0.45, splay=0.18, back=0.3, yaw=0.25, curl=0.05, hair=8))
ears('tufted', 'stealth,predator,night', 'lynx,owl', lambda p, s: ear_shell(p, s, 0.07, 0.14, 0.045, a=0.25, e=0.85, cup=0.4, splay=0.3, back=0.1, yaw=0.35, hair=6, tuft=0.08))
ears('frills', 'fire,magic,water', 'dragon,lizard,fish,snake', lambda p, s: flat('frill', [(s * 0.05, 0.0), (s * 0.18, -0.1), (s * 0.12, -0.18), (s * 0.04, -0.08)], 'secondary_membrane', p, axis='xz', y=0.0))
ears('pointed', 'magic', 'gnome', lambda p, s: ear_shell(p, s, 0.1, 0.13, 0.03, a=0.3, e=0.9, cup=0.35, splay=1.15, back=0.35, yaw=0.5, hair=0, th=0.005))

def horns(pid, tags, species, build):
    p = part('horns', pid, tags, species); build(p); return p

def spiral(p):
    prim('horn', 'cone', (0, 0.16, 0.05), (0.035, 0.18, 0.035), 'horn', p, rot=(0.5, 0, 0), seg=10)
    for i in range(5):
        t = i / 5
        prim('ring', 'sphere', (0, 0.03 + t * 0.26 * math.cos(0.5), t * 0.26 * math.sin(0.5) + 0.0), (0.04 * (1 - t), 0.008, 0.04 * (1 - t)), 'horn', p, rot=(0.5, 0, 0), seg=10)
horns('spiral', 'magic', 'unicorn', spiral)
horns('ram', 'strong,tough', 'golem,bear', lambda p: [chain('horn', [(s * 0.06, 0, -0.02, 0.035), (s * 0.15, 0.06, -0.08, 0.03), (s * 0.2, -0.04, -0.06, 0.024), (s * 0.17, -0.12, 0.04, 0.016), (s * 0.12, -0.08, 0.1, 0.006)], 'horn', p, levels=1) for s in (-1, 1)])
horns('antlers', 'forest,prey', 'deer', lambda p: [skin('antler', [((s * 0.05, 0, 0), 0.018), ((s * 0.14, 0.18, -0.05), 0.014), ((s * 0.2, 0.36, -0.08), 0.009), ((s * 0.22, 0.5, -0.04), 0.005), ((s * 0.08, 0.3, 0.04), 0.006), ((s * 0.3, 0.32, -0.16), 0.006), ((s * 0.12, 0.44, -0.1), 0.005)],
                                                          [(0, 1), (1, 2), (2, 3), (1, 4), (2, 5), (2, 6)], 'horn', p, levels=1) for s in (-1, 1)])
horns('twin', 'fire,predator', 'dragon,lizard,wolf,fox,dog,cat,lynx', lambda p: [chain('horn', [(s * 0.06, 0, -0.02, 0.03), (s * 0.08, 0.08, -0.14, 0.02), (s * 0.09, 0.12, -0.28, 0.004)], 'horn', p, levels=1) for s in (-1, 1)])
horns('crown', 'magic,stone', 'golem,gnome', lambda p: [prim('spike', 'cone', (math.cos(a) * 0.09, 0.05, math.sin(a) * 0.09), (0.018, 0.06, 0.018), 'horn', p, seg=6) for a in [i / 7 * math.pi * 2 for i in range(7)]])

# ================================================================ TAILS
def tail(pid, tags, species, bodies, build):
    p = part('tail', pid, tags, species, bodies); build(p); return p

tail('plume', 'forest,agile', 'fox,wolf', 'quadruped', lambda p: (chain('tail', [(0, 0, 0, 0.05), (0, 0.05, -0.2, 0.11), (0, 0.06, -0.48, 0.12), (0, 0.04, -0.72, 0.07)], 'primary', p),
                                                                      chain('tip', [(0, 0.04, -0.66, 0.07), (0, 0.03, -0.82, 0.02)], 'secondary', p)))
tail('whip', 'agile,stealth', 'cat,lynx,mouse,unicorn,deer,monkey,dog', 'quadruped,biped', lambda p: chain('tail', [(0, 0, 0, 0.035), (0, 0.06, -0.25, 0.028), (0, 0.15, -0.5, 0.02), (0, 0.28, -0.66, 0.014), (0, 0.36, -0.7, 0.01)], 'primary', p, levels=1))
tail('reptile', 'fire,stealth,predator', 'dragon,lizard', 'quadruped', lambda p: chain('tail', [(0, 0, 0, 0.13), (0, -0.08, -0.35, 0.09), (0, -0.16, -0.75, 0.05), (0, -0.18, -1.1, 0.015)], 'primary', p))
tail('spade', 'fire,magic', 'dragon', 'quadruped', lambda p: (chain('tail', [(0, 0, 0, 0.12), (0, -0.05, -0.4, 0.07), (0, -0.08, -0.85, 0.03)], 'primary', p),
                                                                 flat('spade', [(0, -0.82), (0.09, -0.9), (0, -1.08), (-0.09, -0.9)], 'secondary_membrane', p, axis='xz', y=-0.08)))
tail('stub', 'strong,prey', 'bear,deer,rabbit,hedgehog,turtle,frog', 'quadruped', lambda p: chain('tail', [(0, 0, 0, 0.05), (0, 0.03, -0.1, 0.04)], 'primary', p, levels=1))
tail('puff', 'prey,playful', 'rabbit', 'quadruped', lambda p: prim('puff', 'sphere', (0, 0.03, -0.04), (0.08, 0.08, 0.08), 'secondary', p))
tail('fan', 'sky', 'bird,phoenix,owl', 'bird', lambda p: [flat('feather', [(0, 0), (math.sin(a) * 0.05 - 0.02, -0.02), (math.sin(a) * 0.42, -math.cos(a) * 0.42), (math.sin(a) * 0.05 + 0.02, -0.02)], 'secondary', p, axis='xz', y=0.01 * i) for i, a in enumerate([-0.35, -0.12, 0.12, 0.35])])
tail('fishtail', 'water', 'fish', 'fish', lambda p: flat('fin', [(0, 0), (0.0001, 0.0), (0, 0.22), (0, -0.26)], 'secondary_membrane', p, axis='yz') if False else
     flat('fin', [(0.0, 0.0), (0.24, -0.3), (0.0, -0.18), (-0.24, -0.3)], 'secondary_membrane', p, axis='yz'))

# ================================================================ WINGS (right side, extend +x)
def wings(pid, tags, species, build):
    p = part('wings', pid, tags, species); build(p); return p

def panel(name, pts, mat, parent, thick=0.01, side=False):
    """Non-planar membrane panel from 3D points, slightly thickened."""
    bm = bmesh.new()
    vs = [bm.verts.new(G(*q)) for q in pts]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=G(thick, 0, 0) if side else G(0, thick, 0), verts=[e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)])
    if side: bmesh.ops.translate(bm, vec=G(-thick / 2, 0, 0), verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
    box_uv(me); me.shade_smooth()
    return finish(ob, mat, parent)

def featmat(mat):
    # a copy of a material only for feathers, so the game can give them a feather card texture (name ends with __feather)
    k = mat + '__feather'
    if k not in M:
        M[k] = M[mat].copy(); M[k].name = k
    return k

def feather_uv(ob, base3, dir3, nrm3, L, w, prof, outer=0.6):
    # per-feather UVs: v runs base->tip (0..1), u across the vane (0 inner edge, 0.5 shaft, 1 outer edge)
    me = ob.data; uvl = me.uv_layers.active
    def width(t):
        t = min(1.0, max(0.0, t))
        for (t0, s0), (t1, s1) in zip(prof, prof[1:]):
            if t <= t1: return max(0.08, s0 + (s1 - s0) * (t - t0) / max(1e-6, t1 - t0))
        return prof[-1][1]
    for lp in me.loops:
        d = me.vertices[lp.vertex_index].co - base3
        v = d.dot(dir3) / L; a = d.dot(nrm3); s = width(v) * w * (outer if a > 0 else 1.0)
        uvl.data[lp.index].uv = (0.5 + 0.5 * max(-1.0, min(1.0, a / s)), v)

def feather(name, base, ang, L, w, mat, p, y, emarg=0.0):
    """One feather: ang 0 points backward (-z), positive swings outward (+x). Outer vane narrower, rounded tip."""
    dx, dz = math.sin(ang), -math.cos(ang)
    nx, nz = -dz, dx
    bx, bz = base
    prof = [(0.0, 0.35), (0.25, 1.0), (0.65, 1.0 - emarg), (0.85, 0.85 - emarg), (0.95, 0.55 - emarg * 0.5), (1.0, 0.15)]
    outer = [(bx + dx * L * t + nx * w * s * 0.6, bz + dz * L * t + nz * w * s * 0.6) for t, s in prof]
    inner = [(bx + dx * L * t - nx * w * s, bz + dz * L * t - nz * w * s) for t, s in reversed(prof[:-1])]
    ob = flat(name, outer + inner, featmat(mat), p, thick=0.007, axis='xz', y=y)
    feather_uv(ob, G(bx, y, bz), G(dx, 0, dz), G(nx, 0, nz), L, w, prof)

def feathered(p, span=0.9, sec=9, prim_n=8, plen=1.0, pwid=1.0, fan=0.15, emarg_from=4, emarg=0.25, slen=1.0, pmat='secondary'):
    """Bird wing: arched arm, secondaries along the forearm, fanned primaries at the hand, two rows of coverts and an alula."""
    wy = lambda x: 0.07 * math.sin(min(1.0, x / span) * math.pi * 0.85)
    sh, el, wr, tp = (0.06, 0.0, 0.0), (span * 0.3, wy(span * 0.3), 0.03), (span * 0.58, wy(span * 0.58), 0.06), (span * 0.98, wy(span * 0.98), -0.01)
    k = span / 0.9
    # muscled arm with a feathered leading edge (marginal coverts hide the bone)
    chain('arm', [sh + (0.055 * k,), ((sh[0] + el[0]) / 2, (sh[1] + el[1]) / 2 + 0.01, 0.025, 0.045 * k), el + (0.036 * k,), ((el[0] + wr[0]) / 2, (el[1] + wr[1]) / 2 + 0.006, 0.045, 0.03 * k), wr + (0.026 * k,), tp + (0.01,)], 'primary', p, levels=1)
    def along(t):  # point on the arm from shoulder (0) to tip (1)
        pts = [sh, el, wr, tp]; seg = min(2, int(t * 3)); u = t * 3 - seg
        a, b = pts[seg], pts[seg + 1]
        return tuple(a[i] + (b[i] - a[i]) * u for i in range(3))
    # dense plumage: twice the flight feathers, wider so they overlap, plus tertials, a third covert row and underwing coverts
    sec = sec * 2; prim_n = int(prim_n * 1.6); pwid = pwid * 1.35
    # tertials: long inner feathers by the body that close the gap between wing and back
    for i in range(6):
        u = i / 5; q = along(0.02 + u * 0.08)
        feather('tertial', (q[0] - 0.02, q[2] - 0.01), -0.12 + u * 0.12, 0.3 * k * slen, 0.06 * k * pwid, pmat, p, q[1] - 0.002 * i)
    # secondaries: forearm, pointing back
    for i in range(sec):
        t = i / (sec - 1) * 0.62; q = along(t)
        feather('secondary', (q[0], q[2] - 0.01), 0.04 + t * 0.3, 0.36 * k * slen * (1 - 0.1 * t), 0.062 * k * pwid, pmat, p, q[1] - 0.002 * i)
    # primaries: hand, fanning outward and getting longer, notched tips
    for i in range(prim_n):
        u = i / (prim_n - 1); t = 0.62 + u * 0.36; q = along(t)
        feather('primary', (q[0], q[2] - 0.01), 0.3 + u * 7 * fan, (0.36 + 0.2 * u) * k * plen, 0.05 * k * pwid, pmat, p, q[1] - 0.03 - 0.0025 * i, emarg=emarg if u >= emarg_from / 8 else 0.0)
    # marginal coverts along the leading edge
    for i in range(22):
        t = i / 21 * 0.9; q = along(t)
        feather('marginal', (q[0], q[2] + 0.03), 0.12 + t * 0.4, 0.12 * k, 0.04 * k, 'primary', p, q[1] + 0.03)
    # greater and lesser coverts on top (body colour)
    for row, (Lk, wk, dy) in enumerate([(0.55, 1.3, 0.01), (0.38, 1.25, 0.017), (0.22, 1.15, 0.024)]):
        for i in range(22):
            t = i / 21 * 0.95; q = along(t)
            feather('covert', (q[0], q[2] + 0.01), 0.1 + t * 0.5, 0.3 * k * Lk, 0.05 * k * wk, 'primary', p, q[1] + dy)
    # underwing coverts: seen from below the wing is feathered too, not bare shafts
    for i in range(18):
        t = i / 17 * 0.9; q = along(t)
        feather('undercovert', (q[0], q[2] + 0.01), 0.1 + t * 0.5, 0.3 * k * 0.5, 0.065 * k, pmat, p, q[1] - 0.045)
    feather('alula', (wr[0], wr[2] + 0.02), 1.2, 0.1 * k, 0.025 * k, 'primary', p, wr[1] + 0.02)
wings('feathered', 'sky', 'bird,owl,phoenix,unicorn,gnome', feathered)

def membrane(p, span=0.95, finger=4, mat='secondary_membrane', tatter=0.0, a0=1.75, spread=1.2, flen=0.62, off=(0, 0, 0), arm=1.0, bonemat='primary', panels=True):
    """Bat/dragon wing: arm to the wrist, long jointed fingers fanning out, scalloped membrane between them,
    attached to the flank behind; thumb claw at the wrist."""
    o = lambda q: (q[0] + off[0], q[1] + off[1], q[2] + off[2])
    sh, el, wr = o((0.05, 0.0, 0.0)), o((span * 0.3, 0.1, 0.05)), o((span * 0.5, 0.15, 0.07))
    # muscled arm: thick shoulder, tapering humerus, bony elbow, slim forearm, knobby wrist
    mixp = lambda A, B, u, dy=0.0: (A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u + dy, A[2] + (B[2] - A[2]) * u)
    chain('arm', [sh + (0.062 * arm,), mixp(sh, el, 0.35, 0.012) + (0.05 * arm,), mixp(sh, el, 0.75, 0.006) + (0.036 * arm,), el + (0.03 * arm,),
                  mixp(el, wr, 0.3, 0.008) + (0.026 * arm,), mixp(el, wr, 0.75, 0.004) + (0.021 * arm,), wr + (0.024 * arm,)], bonemat, p, levels=1)
    prim('elbow', 'sphere', el, (0.032 * arm, 0.03 * arm, 0.032 * arm), bonemat, p, seg=10)
    prim('knuckle', 'sphere', wr, (0.03 * arm, 0.03 * arm, 0.03 * arm), bonemat, p, seg=10)
    prim('thumb', 'cone', (wr[0] + 0.01, wr[1] + 0.02, wr[2] + 0.06), (0.012 * arm, 0.035 * arm, 0.012 * arm), 'horn', p, rot=(math.pi / 2 - 0.3, 0, 0), seg=6)
    tips = []; fpts = []
    for i in range(finger):
        a = a0 - i * (spread / max(1, finger - 1))          # from sideways-forward to backward
        L = span * (flen - 0.05 * i)
        d = (math.sin(a), -math.cos(a))
        # finger bows slightly back and down, with knuckles at 1/3 and 2/3
        bend = lambda u: (wr[0] + d[0] * L * u - d[1] * L * 0.06 * math.sin(u * math.pi), wr[1] + 0.03 * math.sin(u * math.pi) - (0.02 + 0.03 * i) * u * u, wr[2] + d[1] * L * u + d[0] * L * 0.06 * math.sin(u * math.pi))
        tip = bend(1.0)
        chain('finger', [wr + (0.018 * arm,), bend(0.33) + (0.014 * arm,), bend(0.36) + (0.012 * arm,), bend(0.66) + (0.01 * arm,), bend(0.69) + (0.008 * arm,), tip + (0.003,)], bonemat, p, levels=1)
        prim('claw', 'cone', tip, (0.006 * arm, 0.02 * arm, 0.006 * arm), 'horn', p, rot=(math.pi / 2, math.atan2(d[0], -d[1]), 0), seg=5) if i == 0 else None
        fpts.append([bend(u) for u in (0.33, 0.66)])
        tips.append(tip)
    body = o((0.08, 0.02, -0.4 * span))
    if not panels:
        return
    rnd = random.Random(int(span * 1000) + finger)
    def scallop(A, B, depth=0.2, u=0.5):
        m = [A[j] + (B[j] - A[j]) * u for j in range(3)]
        to = [wr[j] - m[j] for j in range(3)]; n = math.sqrt(sum(v * v for v in to)) or 1
        dd = math.dist(A, B) * (depth + tatter * rnd.uniform(0.1, 0.5)) * math.sin(u * math.pi) ** 0.7
        return tuple(m[j] + to[j] / n * dd - (0.015 if j == 1 else 0) for j in range(3))
    curve = lambda A, B, depth=0.2: [scallop(A, B, depth, u) for u in (0.2, 0.4, 0.6, 0.8)]
    for i in range(finger - 1):
        A, B = tips[i], tips[i + 1]
        if tatter:
            s1 = scallop(A, B, 0.15); s2 = scallop(A, B, 0.45)
            cut = tuple(A[j] * 0.55 + s1[j] * 0.45 for j in range(3))
            panel('membrane', [wr, A, cut, (cut[0] * 0.5 + s2[0] * 0.5, cut[1], cut[2] * 0.5 + s2[2] * 0.5), s2, B], mat, p)
        else:
            panel('membrane', [wr] + fpts[i] + [A] + curve(A, B) + [B] + fpts[i + 1][::-1], mat, p, thick=0.006)
    last = tips[-1]
    panel('membrane', [sh, el, wr] + fpts[-1] + [last] + curve(last, body, 0.22) + [body], mat, p, thick=0.006)
    panel('membrane', [sh, o((span * 0.16, 0.06, 0.085)), o((span * 0.32, 0.12, 0.11)), o((span * 0.46, 0.15, 0.1)), wr, el], mat, p, thick=0.006)  # leading-edge skin to the wrist
wings('leather', 'night,stealth', 'bat', lambda p: membrane(p, 0.75, 4))
wings('drake', 'fire,magic,predator', 'dragon,snake', lambda p: membrane(p, 1.15, 4))
wings('gossamer', 'magic,sky', 'butterfly,beetle', lambda p: (flat('fore', [(0.03, 0.03), (0.4, 0.2), (0.55, 0.05), (0.3, -0.12)], 'secondary_membrane', p, axis='xz'),
                                                                 flat('hind', [(0.03, -0.03), (0.3, -0.12), (0.38, -0.32), (0.12, -0.3)], 'secondary_membrane', p, axis='xz')))

# ================================================================ LEGS (pivot at top, length 1 down; socket scales Y)
def leg(pid, tags, bodies, build):
    p = part('leg', pid, tags, '', bodies); build(p)
    # every leg gets an ankle socket so a separate foot can replace its own
    if not any(c.name.startswith('sock__foot') for c in p.children) and any(b in bodies for b in ('quadruped', 'biped', 'bird')):
        sock(p, 'foot', (0, -0.98, 0.03))
    return p

leg('slender', 'agile,forest,predator', 'quadruped', lambda p: (chain('leg', [(0, 0.05, 0, 0.075), (0, -0.42, 0.05, 0.045), (0, -0.72, -0.06, 0.03), (0, -0.96, 0.02, 0.032)], 'primary', p),
                                                                   prim('paw', 'sphere', (0, -0.98, 0.05), (0.04, 0.025, 0.06), 'primary', p)))
leg('pillar', 'strong,tough', 'quadruped', lambda p: (chain('leg', [(0, 0.05, 0, 0.11), (0, -0.45, 0.02, 0.085), (0, -0.92, 0.0, 0.08)], 'primary', p),
                                                         prim('paw', 'sphere', (0, -0.97, 0.04), (0.08, 0.04, 0.1), 'dark', p)))
leg('hoof', 'prey,magic', 'quadruped', lambda p: (chain('leg', [(0, 0.05, 0, 0.07), (0, -0.4, 0.03, 0.04), (0, -0.72, -0.04, 0.025), (0, -0.93, 0.0, 0.025)], 'primary', p),
                                                     prim('hoof', 'cyl', (0, -0.97, 0.0), (0.03, 0.03, 0.035), 'dark', p, seg=10)))
leg('clawed', 'fire,stealth,predator', 'quadruped', lambda p: (chain('leg', [(0, 0.05, 0, 0.08), (0, -0.4, 0.08, 0.055), (0, -0.85, 0.0, 0.045), (0, -0.97, 0.08, 0.035)], 'primary', p),
                                                                 [prim('claw', 'cone', (dx, -0.99, 0.14), (0.012, 0.035, 0.012), 'horn', p, rot=(math.pi / 2, 0, 0), seg=6) for dx in (-0.03, 0, 0.03)]))
leg('avian', 'sky', 'bird', lambda p: (chain('leg', [(0, 0.05, 0, 0.045), (0, -0.45, -0.06, 0.02), (0, -0.98, 0.02, 0.015)], 'horn', p, levels=1),
                                         [chain('toe', [(0, -0.98, 0.0, 0.012), (math.sin(a) * 0.1, -1.0, math.cos(a) * 0.1, 0.006)], 'horn', p, levels=1) for a in (-0.6, 0, 0.6, math.pi)]))
leg('arthropod', 'tough,poison', 'insect', lambda p: chain('leg', [(0, 0, 0, 0.022), (0.2, 0.35, 0.0, 0.018), (0.38, -0.3, 0.02, 0.012), (0.45, -1.0, 0.0, 0.006)], 'dark', p, levels=1))
leg('humanoid', 'agile,magic', 'biped', lambda p: (chain('leg', [(0, 0.03, 0, 0.08), (0, -0.48, 0.03, 0.055), (0, -0.92, -0.02, 0.04)], 'primary', p),
                                                      prim('foot', 'sphere', (0, -0.97, 0.06), (0.05, 0.03, 0.1), 'dark', p)))
leg('tentacle', 'water', 'fish', lambda p: chain('leg', [(0, 0, 0, 0.06), (0.03, -0.4, 0.03, 0.04), (0.08, -0.75, 0.0, 0.025), (0.12, -1.0, 0.06, 0.008)], 'primary', p))

def arm(pid, tags, bodies, build):
    p = part('arm', pid, tags, '', bodies); build(p); return p
arm('slender', 'agile,magic', 'biped', lambda p: (chain('arm', [(0, 0, 0, 0.06), (0, -0.45, 0.02, 0.04), (0, -0.88, 0.05, 0.03)], 'primary', p),
                                                     prim('hand', 'sphere', (0, -0.95, 0.06), (0.04, 0.06, 0.03), 'secondary', p)))
arm('brute', 'strong,tough', 'biped', lambda p: (chain('arm', [(0, 0, 0, 0.1), (0, -0.45, 0.04, 0.08), (0, -0.88, 0.06, 0.07)], 'primary', p),
                                                    prim('fist', 'sphere', (0, -0.98, 0.07), (0.08, 0.08, 0.08), 'secondary', p)))

def fin(pid, build):
    p = part('fin', pid, 'water', '', 'fish'); build(p); return p
fin('pectoral', lambda p: flat('fin', [(0, 0), (0.22, -0.05), (0.18, -0.15)], 'secondary_membrane', p, axis='xz'))

# more heads for the builder (no species, so they never replace the automatic choice)
head('equine', '', 'strong,prey', 'quadruped', ((0, 0.08, 0.06), 0.11), [(0, 0.04, 0.2, 0.08), (0, -0.04, 0.38, 0.06), (0, -0.07, 0.48, 0.055)], (0.075, 0.1, 0.12, 0.016), (0, 0.17, 0.03), (0, 0.18, 0.08),
     extra=lambda p: [prim('nostril', 'sphere', (s * 0.025, -0.05, 0.53), (0.012, 0.01, 0.01), 'dark', p, seg=8) for s in (-1, 1)])
head('crocodilian', '', 'water,predator,tough', 'quadruped,serpent', ((0, 0.03, 0.08), 0.11), [(0, 0.02, 0.26, 0.07), (0, 0.0, 0.5, 0.05), (0, 0.0, 0.62, 0.045)], (0.07, 0.11, 0.14, 0.017), (0, 0.11, 0.03), (0, 0.12, 0.06),
     jaw=[(0, -0.04, 0.2, 0.06), (0, -0.04, 0.6, 0.035)],
     extra=lambda p: [prim('tooth', 'cone', (s * 0.04, -0.03, 0.25 + i * 0.06), (0.008, 0.02, 0.008), 'horn_ivory', p, rot=(math.pi, 0, 0), seg=5) for s in (-1, 1) for i in range(6)])
head('porcine', '', 'forest,strong', 'quadruped', ((0, 0.06, 0.08), 0.13), [(0, 0.02, 0.22, 0.08), (0, 0.0, 0.32, 0.07)], (0.08, 0.1, 0.17, 0.014), (0, 0.17, 0.04), (0, 0.17, 0.09),
     extra=lambda p: (prim('snout', 'cyl', (0, 0.0, 0.39), (0.06, 0.02, 0.05), 'secondary', p, rot=(math.pi / 2, 0, 0), seg=12), [prim('tusk', 'cone', (s * 0.06, -0.01, 0.3), (0.012, 0.05, 0.012), 'horn_ivory', p, rot=(-0.3, 0, -s * 0.3), seg=6) for s in (-1, 1)]))
head('raptor', '', 'sky,predator', 'bird', ((0, 0.06, 0.05), 0.12), [(0, 0.05, 0.12, 0.085)], (0.065, 0.1, 0.11, 0.017), (0, 0.16, 0.02), (0, 0.17, 0.04),
     extra=lambda p: (chain('beak', [(0, 0.07, 0.16, 0.045), (0, 0.05, 0.25, 0.03), (0, -0.01, 0.3, 0.013), (0, -0.05, 0.29, 0.004)], 'horn', p, levels=1),
                      [prim('brow', 'sphere', (s * 0.06, 0.12, 0.1), (0.04, 0.015, 0.03), 'primary', p) for s in (-1, 1)]))
head('duck', '', 'water,playful', 'bird', ((0, 0.06, 0.04), 0.1), None, (0.065, 0.09, 0.09, 0.015), (0, 0.14, 0.02), (0, 0.15, 0.04),
     extra=lambda p: prim('bill', 'sphere', (0, 0.03, 0.18), (0.05, 0.018, 0.1), 'horn', p))
head('trunk', '', 'strong,forest', 'quadruped', ((0, 0.08, 0.08), 0.16), [(0, 0.02, 0.22, 0.07), (0, -0.12, 0.3, 0.05), (0, -0.3, 0.33, 0.04), (0, -0.42, 0.38, 0.035)], (0.1, 0.12, 0.16, 0.016), (0, 0.18, 0.02), (0, 0.2, 0.08),
     extra=lambda p: [chain('tusk', [(s * 0.06, -0.02, 0.2, 0.02), (s * 0.08, -0.12, 0.32, 0.016), (s * 0.06, -0.12, 0.44, 0.005)], 'horn_ivory', p, levels=1) for s in (-1, 1)])
head('shark', '', 'water,predator', 'fish', ((0, 0.0, 0.08), 0.11), [(0, -0.01, 0.2, 0.08), (0, -0.01, 0.32, 0.04)], (0.08, 0.04, 0.16, 0.014), (0, 0.1, 0.0), (0, 0.1, 0.03),
     extra=lambda p: [prim('tooth', 'cone', (s * (0.02 + i * 0.012), -0.05, 0.26 - i * 0.025), (0.006, 0.018, 0.006), 'horn_ivory', p, rot=(math.pi, 0, 0), seg=5) for s in (-1, 1) for i in range(4)])
head('bug_eyed', '', 'sky,tough', 'insect', ((0, 0.03, 0.05), 0.08), None, (0.065, 0.06, 0.08, 0.045), (0, 0.1, 0.05), (0, 0.1, 0.05),
     extra=lambda p: chain('proboscis', [(0, -0.03, 0.1, 0.012), (0, -0.08, 0.16, 0.008), (0, -0.12, 0.15, 0.005)], 'dark', p, levels=1))
head('goblin', '', 'magic,playful', 'biped', ((0, 0.13, 0.03), 0.13), [(0, 0.06, 0.13, 0.04), (0, 0.04, 0.18, 0.025)], (0.055, 0.15, 0.12, 0.02), (0, 0.16, 0.0), (0, 0.27, 0.02),
     jaw=[(0, 0.02, 0.06, 0.08), (0, 0.0, 0.12, 0.05)])
head('pug', '', 'night,playful', 'quadruped,bird', ((0, 0.06, 0.06), 0.13), [(0, 0.03, 0.16, 0.07)], (0.07, 0.1, 0.15, 0.02), (0, 0.15, 0.03), (0, 0.16, 0.08),
     extra=nose((0, 0.04, 0.22), 0.03))
# ================================================================ MORE CHOICES (builder)
# extra ears, horns, tails, wings, legs
ears('floppy', 'playful,forest', 'dog', lambda p, s: ear_shell(p, s, 0.075, 0.18, 0.05, a=0.15, e=0.5, cup=0.15, splay=1.2, back=0.2, yaw=0.9, droop=0.75, hair=0, inner=False, th=0.008))
ears('bat', 'night', 'bat', lambda p, s: ear_shell(p, s, 0.07, 0.3, 0.075, a=0.2, e=0.7, cup=0.5, splay=0.45, back=0.1, yaw=0.3, hair=6))
horns('bull', 'strong', 'bear', lambda p: [chain('horn', [(s * 0.07, 0, 0, 0.035), (s * 0.18, 0.02, 0.02, 0.028), (s * 0.26, 0.1, 0.06, 0.018), (s * 0.27, 0.18, 0.1, 0.005)], 'horn', p, levels=1) for s in (-1, 1)])
horns('devil', 'fire,shadow', 'dragon', lambda p: [chain('horn', [(s * 0.06, 0, 0, 0.025), (s * 0.09, 0.08, -0.02, 0.016), (s * 0.08, 0.14, 0.02, 0.004)], 'horn', p, levels=1) for s in (-1, 1)])
horns('nubs', 'prey', 'deer', lambda p: [prim('nub', 'cone', (s * 0.06, 0.03, 0), (0.025, 0.035, 0.025), 'horn', p, seg=8) for s in (-1, 1)])
horns('thorns', 'poison,magic', 'lizard', lambda p: [prim('thorn', 'cone', (math.sin(a) * 0.07, 0.04 + 0.02 * math.cos(a * 3), -0.02 - i * 0.03), (0.012, 0.05, 0.012), 'horn', p, rot=(-0.5, 0, -math.sin(a) * 0.6), seg=6)
                                                       for i, a in enumerate([-1.2, -0.7, -0.25, 0.25, 0.7, 1.2])])
horns('unihorn', 'magic', 'unicorn', lambda p: prim('horn', 'cone', (0, 0.12, 0.08), (0.03, 0.16, 0.03), 'horn_ivory', p, rot=(0.6, 0, 0), seg=10))
tail('club', 'strong,tough', 'turtle,lizard', 'quadruped', lambda p: (chain('tail', [(0, 0, 0, 0.1), (0, -0.04, -0.4, 0.06), (0, -0.06, -0.78, 0.04)], 'primary', p),
                                                                        prim('club', 'sphere', (0, -0.06, -0.86), (0.12, 0.08, 0.12), 'horn', p)))
tail('scorpion', 'poison,predator', 'spider,beetle', 'quadruped,insect', lambda p: (chain('tail', [(0, 0, 0, 0.06), (0, 0.15, -0.2, 0.05), (0, 0.4, -0.25, 0.04), (0, 0.55, -0.1, 0.03), (0, 0.55, 0.05, 0.02)], 'primary', p),
                                                                                       prim('sting', 'cone', (0, 0.5, 0.1), (0.018, 0.06, 0.018), 'dark', p, rot=(2.4, 0, 0), seg=6)))
tail('feather', 'sky,magic', 'phoenix,bird', 'quadruped,bird', lambda p: [flat('plume', [(0, 0), (math.sin(a) * 0.03 - 0.02, -0.02), (math.sin(a) * 0.3, -0.9 + abs(a) * 0.4), (math.sin(a) * 0.03 + 0.02, -0.02)], 'secondary', p, axis='xz', y=0.01 * i) for i, a in enumerate([-0.25, 0, 0.25])])
tail('double', 'magic,playful', 'fox', 'quadruped', lambda p: [chain('tail', [(0, 0, 0, 0.045), (s * 0.1, 0.06, -0.3, 0.06), (s * 0.18, 0.08, -0.6, 0.05), (s * 0.2, 0.06, -0.8, 0.015)], 'primary', p) for s in (-1, 1)])
wings('angel', 'sky,magic', 'bird,unicorn', lambda p: feathered(p, 1.35))
wings('tattered', 'shadow,night', 'bat,dragon', lambda p: membrane(p, 1.05, 5, tatter=1.0))
wings('dragonfly', 'sky,water', 'beetle', lambda p: [flat('wing', [(0.03, 0.0 + dz), (0.3, 0.06 + dz), (0.75, 0.02 + dz), (0.78, -0.04 + dz), (0.3, -0.07 + dz)], 'secondary_membrane', p, axis='xz', y=0.01 * i) for i, dz in enumerate([0.06, -0.08])])
wings('butterfly', 'magic,sky', 'butterfly', lambda p: (flat('fore', [(0.03, 0.03), (0.35, 0.3), (0.62, 0.28), (0.6, 0.05), (0.32, -0.1)], 'secondary_membrane', p, axis='xz'),
                                                           flat('hind', [(0.03, -0.03), (0.32, -0.1), (0.46, -0.3), (0.3, -0.45), (0.1, -0.32)], 'secondary_membrane', p, axis='xz')))
# ---- more wings (survey 2026-12-29): feathered
wings('eagle', 'sky,predator', '', lambda p: feathered(p, 1.25, prim_n=7, plen=1.15, pwid=1.25, fan=0.17, emarg_from=2, emarg=0.45, slen=1.1))
wings('hawk', 'sky,predator,agile', '', lambda p: feathered(p, 1.0, plen=1.0, fan=0.14, emarg_from=4, emarg=0.3))
wings('owl', 'night,stealth,sky', '', lambda p: feathered(p, 0.95, sec=10, plen=0.85, pwid=1.35, fan=0.13, emarg=0.0, slen=1.15))
wings('swallow', 'sky,agile', '', lambda p: feathered(p, 0.95, sec=7, prim_n=9, plen=1.45, pwid=0.7, fan=0.09, emarg=0.0, slen=0.6))
wings('hummingbird', 'sky,agile,magic', '', lambda p: feathered(p, 0.55, sec=6, prim_n=9, plen=1.6, pwid=0.8, fan=0.1, emarg=0.0, slen=0.5))
def peacock(p):
    feathered(p, 1.0, plen=0.95)
    for i, (x, a) in enumerate([(0.3, 0.1), (0.42, 0.22), (0.54, 0.35), (0.66, 0.5), (0.78, 0.66)]):
        feather('plume', (x, -0.25), a, 0.55, 0.05, 'secondary', p, -0.06 - 0.004 * i)
        bx, bz = x + math.sin(a) * 0.5, -0.25 - math.cos(a) * 0.5
        flat('ocellus', [(bx + math.cos(k / 8 * math.tau) * 0.045, bz + math.sin(k / 8 * math.tau) * 0.055) for k in range(8)], 'horn_ivory', p, thick=0.004, y=-0.05)
        flat('ocellus_c', [(bx + math.cos(k / 8 * math.tau) * 0.022, bz + math.sin(k / 8 * math.tau) * 0.028) for k in range(8)], 'dark', p, thick=0.004, y=-0.044)
wings('peacock', 'magic,proud', '', peacock)
wings('phoenix', 'fire,magic,sky', 'phoenix', lambda p: feathered(p, 1.15, plen=1.3, pwid=0.85, fan=0.16, emarg_from=3, emarg=0.35, pmat='secondary_flame'))
# membrane
wings('pterosaur', 'sky,water,predator', '', lambda p: membrane(p, 1.3, 1, a0=1.5, flen=0.95))
wings('flyingfox', 'night,forest', '', lambda p: membrane(p, 0.95, 5, a0=1.8, spread=1.35))
wings('wyvern', 'fire,predator,strong', '', lambda p: membrane(p, 1.3, 4, spread=1.1, flen=0.66, arm=1.6))
wings('glider', 'forest,agile', '', lambda p: panel('membrane', [(0.04, 0.0, 0.25), (0.3, -0.04, 0.24), (0.4, -0.06, 0.05), (0.38, -0.06, -0.25), (0.06, 0.0, -0.35)], 'primary', p, thick=0.02))
def fourwing(p):
    membrane(p, 1.1, 4)
    membrane(p, 0.75, 3, off=(0.0, -0.03, -0.38), spread=1.0)
wings('fourwing', 'magic,fire,sky', '', fourwing)
wings('bone', 'shadow,night,tough', '', lambda p: membrane(p, 1.1, 5, bonemat='horn_ivory', arm=1.3, panels=False))
wings('ghost', 'shadow,magic,night', '', lambda p: membrane(p, 1.1, 4, mat='secondary_membrane_ghost', tatter=0.6))
# insect
def veins(p, pts):
    chain('vein', [q + (0.004,) for q in pts], 'dark', p, levels=1)
wings('bee', 'sky,poison', '', lambda p: (flat('fore', [(0.03, 0.02), (0.22, 0.07), (0.4, 0.04), (0.42, -0.02), (0.25, -0.07), (0.06, -0.04)], 'secondary_membrane', p, y=0.01),
                                             flat('hind', [(0.03, -0.04), (0.2, -0.06), (0.28, -0.12), (0.12, -0.13)], 'secondary_membrane', p),
                                             veins(p, [(0.03, 0.01, 0.0), (0.2, 0.015, 0.03), (0.4, 0.015, 0.02)])))
wings('moth', 'night,magic', '', lambda p: (flat('fore', [(0.03, 0.03), (0.3, 0.2), (0.55, 0.16), (0.5, -0.04), (0.2, -0.1)], 'secondary', p, y=0.01),
                                               flat('hind', [(0.03, -0.04), (0.28, -0.08), (0.36, -0.26), (0.16, -0.3), (0.05, -0.18)], 'secondary', p),
                                               flat('spot', [(0.32 + math.cos(k / 8 * math.tau) * 0.04, 0.06 + math.sin(k / 8 * math.tau) * 0.04) for k in range(8)], 'dark', p, thick=0.004, y=0.024)))
def beetle(p):
    flat('hind', [(0.03, 0.0), (0.35, 0.03), (0.6, -0.02), (0.55, -0.1), (0.2, -0.12)], 'secondary_membrane', p)
    chain('elytron', [(0.04, 0.05, 0.08, (0.07, 0.03)), (0.07, 0.07, -0.08, (0.09, 0.035)), (0.06, 0.05, -0.3, (0.07, 0.03)), (0.04, 0.03, -0.42, (0.03, 0.02))], 'primary', p, levels=2)
wings('beetle', 'tough,forest', 'beetle', beetle)
wings('fly', 'sky,poison', '', lambda p: (flat('wing', [(0.03, 0.01), (0.25, 0.04), (0.48, 0.0), (0.45, -0.06), (0.2, -0.06)], 'secondary_membrane', p),
                                             veins(p, [(0.03, 0.013, 0.0), (0.25, 0.013, 0.02), (0.46, 0.013, -0.01)]), veins(p, [(0.1, 0.013, -0.02), (0.3, 0.013, -0.04), (0.44, 0.013, -0.05)])))
wings('lacewing', 'forest,magic', '', lambda p: [(flat('wing', [(0.03, dz), (0.3, dz + 0.04), (0.62, dz + 0.01), (0.64, dz - 0.04), (0.3, dz - 0.05)], 'secondary_membrane', p, y=0.01 * i),
                                                  [veins(p, [(0.03 + 0.1 * j, 0.012 + 0.01 * i, dz + 0.03), (0.05 + 0.1 * j, 0.012 + 0.01 * i, dz - 0.04)]) for j in range(6)])
                                                 for i, dz in enumerate([0.05, -0.08])])
wings('crystal', 'magic,stone', '', lambda p: [flat('facet', pts, 'secondary_membrane_crystal', p, y=0.008 * i) for i, pts in enumerate([
    [(0.03, 0.02), (0.35, 0.22), (0.6, 0.12), (0.3, -0.02)], [(0.05, -0.02), (0.3, -0.02), (0.52, -0.18), (0.25, -0.3)], [(0.3, -0.02), (0.6, 0.12), (0.52, -0.18)]])])

# ---- arm wings: they grow along the arm (or front leg), which hangs down -y from the shoulder; feathers/skin trail back (-z).
# When the arm is lifted sideways in flight the trailing surface becomes the wing; on the ground it tucks along the limb.
def vfeather(name, by, phi, L, w, mat, p, x=0.0, bz=0.0, uv=True):
    """Feather in the limb plane (y, z): phi 0 points back, pi/2 points down along the limb."""
    dy, dz = -math.sin(phi), -math.cos(phi)
    ny, nz = -dz, dy
    prof = [(0.0, 0.35), (0.25, 1.0), (0.7, 0.95), (0.9, 0.7), (1.0, 0.15)]
    side_a = [(by + dy * L * t + ny * w * s * 0.6, bz + dz * L * t + nz * w * s * 0.6) for t, s in prof]
    side_b = [(by + dy * L * t - ny * w * s, bz + dz * L * t - nz * w * s) for t, s in reversed(prof[:-1])]
    ob = flat(name, side_a + side_b, featmat(mat), p, thick=0.007, axis='yz', z=x)
    feather_uv(ob, G(x, by, bz), G(0, dy, dz), G(0, ny, nz), L, w, prof)
def vfeather2(name, by, phi, L, w, p, x=0.0, bz=0.0, tip=0.34):
    """Two-tone feather: body colour at the base, the second colour on the tip (like a banded flight feather)."""
    vfeather(name, by, phi, L, w, 'primary', p, x=x, bz=bz)
    dy, dz = -math.sin(phi), -math.cos(phi)
    k = 1.0 - tip
    vfeather(name.replace('remex', 'rtip') + ('' if 'remex' in name else '_tip'), by + dy * L * k, phi, L * tip, w * 0.92, 'secondary', p, x=x - 0.004, bz=bz + dz * L * k)
def armfeather(p):
    # long layered flight feathers that trail far back: short at the shoulder, longest at the hand; dark with pale tips
    for i in range(26):
        u = i / 25
        hand = max(0.0, (u - 0.6) / 0.4)
        L = 0.55 + 0.55 * u + 0.25 * hand
        vfeather2('remex', -0.04 - u * 0.88, 0.06 + u * 0.42 + 0.12 * hand, L, 0.08 - 0.02 * hand, p, x=-0.012 - 0.0012 * i)
    # three rows of coverts over the bases, each row tipped too so the wing reads in bands
    for row, (Lk, xo) in enumerate([(1.0, 0.004), (0.62, 0.01), (0.36, 0.016)]):
        for i in range(18):
            u = i / 17
            vfeather2('covert', -0.03 - u * 0.82, 0.14 + u * 0.45, (0.3 + 0.12 * u) * Lk, 0.065, p, x=xo, tip=0.3)
    # spiky tufts at the elbow and wrist, pointing back and up
    for (by, n) in [(-0.42, 3), (-0.86, 2)]:
        for j in range(n):
            vfeather2('tuft', by - 0.03 * j, -0.35 + 0.22 * j, 0.32 - 0.06 * j, 0.045, p, x=0.022, tip=0.4)
def armweb(p):
    # skin wing on the arm: four finger bones from the wrist, scalloped edge between the fingertips, a long trailing panel to the body
    tips = [(0, -1.12, -0.18), (0, -1.02, -0.52), (0, -0.86, -0.86), (0, -0.62, -1.08)]
    edge = []
    for k, q in enumerate(tips):
        edge.append(q)
        nxt = tips[k + 1] if k + 1 < len(tips) else (0, -0.3, -0.98)
        mid = ((q[1] + nxt[1]) / 2, (q[2] + nxt[2]) / 2)
        wy, wz = -0.88, -0.05                       # scallop: the edge sags in toward the wrist between fingers
        edge.append((0, mid[0] + (wy - mid[0]) * 0.18, mid[1] + (wz - mid[1]) * 0.18))
    edge += [(0, -0.12, -0.78), (0, 0.0, -0.5)]
    panel('membrane', [(0, 0.0, 0.0), (0, -0.45, 0.01), (0, -0.9, 0.0)] + edge, 'secondary_membrane', p, thick=0.008, side=True)
    for q in tips:
        chain('finger', [(0, -0.88, -0.02, 0.018), (0, (q[1] - 0.88) / 2 - 0.02, q[2] / 2, 0.012), (q[0], q[1], q[2], 0.005)], 'primary', p, levels=1)
    chain('forearm', [(0, 0.0, 0.0, 0.03), (0, -0.88, -0.02, 0.022)], 'primary', p, levels=1)
    prim('claw', 'cone', (0, -0.95, 0.05), (0.01, 0.04, 0.01), 'horn', p, rot=(2.4, 0, 0), seg=5)
wings('armfeather', 'sky,agile', '', armfeather)
wings('armweb', 'sky,predator', '', armweb)
# ---- more heads (survey 2026-12-29)
head('leonine', '', 'proud,strong,predator', 'quadruped', ((0, 0.07, 0.08), 0.14), [(0, 0.03, 0.22, 0.075), (0, 0.02, 0.3, 0.055)], (0.065, 0.1, 0.2, 0.018), (0, 0.17, 0.04), (0, 0.18, 0.1),
     jaw=[(0, -0.04, 0.13, 0.065), (0, -0.04, 0.27, 0.045)],
     extra=lambda p: (nose((0, 0.04, 0.33), 0.025)(p), [prim('ruff', 'sphere', (math.sin(a) * 0.15, 0.06 + math.cos(a) * 0.15, -0.01 - 0.02 * abs(a)), (0.09, 0.09, 0.08), 'secondary', p) for a in [-2.4 + 4.8 * i / 9 for i in range(10)]]))
head('wyvern', '', 'fire,predator,strong', 'quadruped,serpent', ((0, 0.05, 0.1), 0.12), [(0, 0.03, 0.3, 0.075), (0, 0.01, 0.5, 0.045)], (0.075, 0.11, 0.2, 0.015), (0, 0.13, 0.05), (0, 0.14, 0.07),
     jaw=[(0, -0.05, 0.17, 0.065), (0, -0.05, 0.47, 0.03)],
     extra=lambda p: ([chain('horn', [(s * 0.06, 0.12, 0.04, 0.03), (s * 0.1, 0.16, -0.12, 0.022), (s * 0.12, 0.13, -0.28, 0.008)], 'horn', p, levels=1) for s in (-1, 1)],
                      [prim('cheek', 'cone', (s * 0.11, 0.0, 0.06 - i * 0.05), (0.012, 0.05, 0.012), 'horn', p, rot=(-1.3, 0, s * 0.9), seg=6) for s in (-1, 1) for i in range(3)]))
head('basilisk', '', 'poison,stealth,magic', 'serpent,quadruped', ((0, 0.04, 0.12), 0.12), [(0, 0.02, 0.28, 0.07)], (0.08, 0.08, 0.2, 0.016), (0, 0.12, 0.05), (0, 0.13, 0.1),
     jaw=[(0, -0.04, 0.14, 0.065), (0, -0.04, 0.27, 0.04)],
     extra=lambda p: (panel('crown', [(0, 0.1, 0.18), (0, 0.24, 0.1), (0, 0.27, 0.0), (0, 0.22, -0.08), (0, 0.1, -0.02)], 'secondary_membrane', p, thick=0.008, side=True),
                      [prim('fang', 'cone', (s * 0.035, -0.04, 0.27), (0.009, 0.035, 0.009), 'horn_ivory', p, rot=(math.pi, 0, 0), seg=6) for s in (-1, 1)]))
head('griffin', '', 'sky,proud,predator', 'quadruped,bird', ((0, 0.07, 0.06), 0.14), [(0, 0.06, 0.15, 0.1)], (0.075, 0.11, 0.13, 0.018), (0, 0.18, 0.02), (0, 0.19, 0.04),
     extra=lambda p: (chain('beak', [(0, 0.08, 0.19, 0.055), (0, 0.06, 0.28, 0.038), (0, 0.0, 0.34, 0.016), (0, -0.06, 0.33, 0.005)], 'horn', p, levels=1),
                      chain('lowbeak', [(0, 0.0, 0.18, 0.04), (0, -0.01, 0.27, 0.022)], 'horn', p, levels=1),
                      [prim('cheek', 'sphere', (s * 0.07, 0.03, 0.08), (0.06, 0.07, 0.08), 'primary', p) for s in (-1, 1)],
                      [prim('brow', 'sphere', (s * 0.065, 0.13, 0.12), (0.045, 0.018, 0.035), 'primary', p) for s in (-1, 1)],
                      [prim('tuft', 'cone', (s * 0.07, 0.17, -0.03), (0.025, 0.08, 0.015), 'secondary', p, rot=(-0.9, 0, s * 0.35), seg=6) for s in (-1, 1)],
                      [prim('crest', 'cone', (0, 0.15 - 0.02 * i, -0.04 - 0.05 * i), (0.02, 0.07, 0.012), 'secondary', p, rot=(-1.1, 0, 0), seg=6) for i in range(3)]))
head('kirin', '', 'magic,proud,prey', 'quadruped', ((0, 0.08, 0.06), 0.11), [(0, 0.04, 0.2, 0.08), (0, -0.02, 0.36, 0.06), (0, -0.04, 0.44, 0.05)], (0.075, 0.1, 0.12, 0.016), (0, 0.17, 0.03), (0, 0.18, 0.08),
     extra=lambda p: ([chain('antler', [(s * 0.05, 0.15, 0.05, 0.016), (s * 0.08, 0.3, -0.02, 0.012), (s * 0.06, 0.42, -0.1, 0.006)], 'horn', p, levels=1) for s in (-1, 1)],
                      [chain('tine', [(s * 0.075, 0.26, 0.0, 0.009), (s * 0.13, 0.33, 0.06, 0.004)], 'horn', p, levels=1) for s in (-1, 1)],
                      [chain('whisker', [(s * 0.05, -0.03, 0.42, 0.006), (s * 0.16, -0.06, 0.38, 0.004), (s * 0.25, -0.12, 0.3, 0.002)], 'secondary', p, levels=1) for s in (-1, 1)],
                      chain('beard', [(0, -0.07, 0.36, 0.03), (0, -0.16, 0.33, 0.02), (0, -0.22, 0.3, 0.006)], 'secondary', p, levels=1)))
head('frilled', '', 'poison,stealth', 'quadruped,serpent', ((0, 0.04, 0.1), 0.11), [(0, 0.02, 0.26, 0.07), (0, 0.0, 0.38, 0.045)], (0.075, 0.09, 0.18, 0.016), (0, 0.12, 0.04), (0, 0.13, 0.07),
     jaw=[(0, -0.04, 0.15, 0.06), (0, -0.04, 0.36, 0.03)],
     extra=lambda p: panel('frill', [(math.sin(a) * 0.3, 0.04 + math.cos(a) * 0.3, -0.04 - 0.05 * math.cos(a)) for a in [-2.2 + 4.4 * i / 10 for i in range(11)]] + [(0, -0.06, 0.02)], 'secondary_membrane', p, thick=0.01))
head('crested', '', 'sky,proud', 'bird,quadruped', ((0, 0.05, 0.05), 0.1), None, (0.065, 0.08, 0.1, 0.015), (0, 0.13, 0.02), (0, 0.14, 0.04),
     extra=lambda p: (prim('beak', 'cone', (0, 0.04, 0.2), (0.035, 0.1, 0.03), 'horn', p, rot=(math.pi / 2, 0, 0), seg=8),
                      panel('crest', [(0, 0.08, 0.08), (0, 0.28, 0.02), (0, 0.3, -0.08), (0, 0.22, -0.16), (0, 0.08, -0.04)], 'secondary', p, thick=0.01, side=True)))
head('horncrown', '', 'strong,tough,fire', 'quadruped,serpent', ((0, 0.05, 0.1), 0.13), [(0, 0.02, 0.28, 0.08), (0, 0.0, 0.42, 0.05)], (0.08, 0.1, 0.19, 0.015), (0, 0.13, 0.04), (0, 0.15, 0.09),
     jaw=[(0, -0.05, 0.16, 0.07), (0, -0.05, 0.4, 0.035)],
     extra=lambda p: [chain('crown', [(math.sin(a) * 0.12, 0.08 + math.cos(a) * 0.12, -0.02, 0.022), (math.sin(a) * 0.22, 0.1 + math.cos(a) * 0.24, -0.12, 0.004)], 'horn', p, levels=1) for a in [-1.6 + 3.2 * i / 6 for i in range(7)]])
def multieye(p):
    for (x, y, z, r) in [(0.05, 0.13, 0.2, 0.014), (0.08, 0.1, 0.17, 0.012), (0.035, 0.16, 0.15, 0.01)]:
        eyes(p, x, y, z, r)
head('multieye', '', 'night,magic,poison', 'quadruped,insect,serpent', ((0, 0.06, 0.1), 0.12), [(0, 0.03, 0.26, 0.07), (0, 0.02, 0.36, 0.045)], (0.07, 0.07, 0.24, 0.016), (0, 0.15, 0.06), (0, 0.16, 0.12),
     jaw=[(0, -0.03, 0.16, 0.06), (0, -0.03, 0.33, 0.032)], extra=multieye)
leg('webbed', 'water', 'quadruped', lambda p: (chain('leg', [(0, 0.05, 0, 0.07), (0, -0.45, 0.05, 0.045), (0, -0.92, 0.02, 0.035)], 'primary', p),
                                                  flat('web', [(0.0, 0.0), (-0.08, 0.14), (0.0, 0.18), (0.08, 0.14)], 'secondary_membrane', p, axis='xz', y=-0.99)))
leg('talon', 'predator,sky', 'quadruped', lambda p: (chain('leg', [(0, 0.05, 0, 0.085), (0, -0.35, -0.06, 0.055), (0, -0.7, 0.06, 0.035), (0, -0.96, 0.0, 0.03)], 'primary', p),
                                                        [chain('talon', [(dx, -0.97, 0.02, 0.014), (dx * 1.6, -0.99, 0.12, 0.01), (dx * 1.8, -1.02, 0.17, 0.003)], 'horn', p, levels=1) for dx in (-0.035, 0, 0.035)]))
leg('shaggy', 'strong,forest', 'quadruped', lambda p: (chain('leg', [(0, 0.05, 0, 0.09), (0, -0.45, 0.03, 0.065), (0, -0.92, 0.0, 0.05)], 'primary', p),
                                                          chain('fur', [(0, -0.6, 0.0, 0.09), (0, -0.88, 0.0, 0.11), (0, -0.98, 0.02, 0.07)], 'secondary', p),
                                                          prim('hoof', 'cyl', (0, -0.98, 0.02), (0.055, 0.025, 0.06), 'dark', p, seg=10)))
leg('spiked', 'tough,predator', 'quadruped', lambda p: (chain('leg', [(0, 0.05, 0, 0.08), (0, -0.42, 0.06, 0.05), (0, -0.88, 0.0, 0.04)], 'primary', p),
                                                           [prim('spike', 'cone', (0, y, -0.06), (0.012, 0.05, 0.012), 'horn', p, rot=(-1.9, 0, 0), seg=6) for y in (-0.2, -0.45, -0.7)],
                                                           prim('paw', 'sphere', (0, -0.96, 0.05), (0.05, 0.03, 0.07), 'dark', p)))
leg('stilt', 'sky,water', 'bird', lambda p: (chain('leg', [(0, 0.05, 0, 0.035), (0, -0.5, -0.04, 0.015), (0, -0.98, 0.0, 0.012)], 'horn', p, levels=1),
                                                [chain('toe', [(0, -0.98, 0.0, 0.01), (math.sin(a) * 0.14, -1.0, math.cos(a) * 0.14, 0.005)], 'horn', p, levels=1) for a in (-0.5, 0, 0.5, math.pi)]))
leg('clawfoot', 'strong,predator', 'biped', lambda p: (chain('leg', [(0, 0.03, 0, 0.09), (0, -0.45, 0.06, 0.06), (0, -0.85, -0.04, 0.045), (0, -0.96, 0.03, 0.04)], 'primary', p),
                                                          [prim('claw', 'cone', (dx, -0.99, 0.13), (0.014, 0.04, 0.014), 'horn', p, rot=(math.pi / 2, 0, 0), seg=6) for dx in (-0.04, 0, 0.04)]))

# ---- muscular legs with real joints (survey 2026-12-29): thigh and calf muscle, knee, hock, ankle; the foot is a separate part on the 'foot' socket
def mleg(pid, tags, bodies, pts, extra=None, foot=(0, -0.98, 0.03)):
    def b(p):
        chain('leg', pts, 'primary', p)
        if extra: extra(p)
        sock(p, 'foot', foot)
    return leg(pid, tags, bodies, b)
mleg('bigcat', 'predator,agile,strong,stealth', 'quadruped,biped',
     [(0, 0.06, 0, (0.13, 0.15)), (0, -0.1, 0.03, (0.125, 0.145)), (0, -0.3, 0.07, (0.085, 0.095)), (0, -0.4, 0.06, (0.07, 0.08)),
      (0, -0.56, -0.01, (0.065, 0.075)), (0, -0.74, -0.06, 0.045), (0, -0.9, -0.02, 0.04), (0, -0.97, 0.02, 0.045)],
     lambda p: prim('calf', 'sphere', (0, -0.5, 0.0), (0.055, 0.1, 0.06), 'primary', p, seg=10))
mleg('canid', 'forest,agile,predator', 'quadruped',
     [(0, 0.06, 0, (0.095, 0.115)), (0, -0.15, 0.03, (0.085, 0.1)), (0, -0.36, 0.06, 0.052), (0, -0.56, -0.02, (0.045, 0.05)),
      (0, -0.74, -0.06, 0.032), (0, -0.92, -0.01, 0.03), (0, -0.97, 0.02, 0.033)])
mleg('horse', 'prey,magic,strong', 'quadruped',
     [(0, 0.06, 0, (0.12, 0.15)), (0, -0.16, 0.02, (0.115, 0.135)), (0, -0.38, 0.0, (0.07, 0.075)), (0, -0.46, -0.01, (0.06, 0.065)),
      (0, -0.66, 0.0, 0.038), (0, -0.82, 0.01, 0.046), (0, -0.92, 0.03, 0.04)],
     lambda p: chain('feathering', [(0, -0.8, -0.01, 0.05), (0, -0.92, 0.0, 0.065)], 'secondary', p, levels=1), foot=(0, -0.95, 0.04))
def dragonleg_x(p):
    for y in (-0.2, -0.4, -0.62):
        prim('scute', 'sphere', (0, y, 0.09 + (0.04 if y > -0.5 else 0.0)), (0.07, 0.035, 0.03), 'dark', p, seg=8)
    prim('spur', 'cone', (0, -0.62, -0.1), (0.02, 0.07, 0.02), 'horn', p, rot=(-1.9, 0, 0), seg=6)
mleg('dragonleg', 'fire,strong,tough,predator', 'quadruped,biped',
     [(0, 0.06, 0, (0.17, 0.19)), (0, -0.16, 0.05, (0.16, 0.17)), (0, -0.4, 0.09, (0.11, 0.115)), (0, -0.6, 0.0, (0.095, 0.1)),
      (0, -0.78, -0.04, 0.08), (0, -0.93, 0.01, 0.08)], dragonleg_x, foot=(0, -0.97, 0.04))
mleg('frog', 'water,agile,playful', 'quadruped',
     [(0, 0.06, 0, (0.14, 0.15)), (0, -0.14, 0.1, (0.12, 0.13)), (0, -0.34, 0.2, 0.07), (0, -0.52, 0.12, 0.05),
      (0, -0.72, -0.02, 0.045), (0, -0.9, -0.06, 0.035), (0, -0.96, -0.02, 0.035)], foot=(0, -0.98, 0.0))
def raptor_x(p):
    for k in range(7):  # feathered 'trousers' over the thigh, the scaly shin stays bare
        a = k / 7 * math.tau
        prim('fluff', 'sphere', (math.cos(a) * 0.06, -0.3 - 0.03 * (k % 2), math.sin(a) * 0.06), (0.05, 0.09, 0.05), 'secondary', p, seg=8)
    chain('shin', [(0, -0.36, 0.03, 0.04), (0, -0.66, -0.04, 0.028), (0, -0.95, 0.0, 0.03)], 'horn', p, levels=1)
mleg('raptorleg', 'sky,predator', 'bird,biped,quadruped', [(0, 0.06, 0, (0.11, 0.13)), (0, -0.18, 0.04, (0.1, 0.11)), (0, -0.34, 0.03, 0.06)], raptor_x)
def insect_x(p):
    for q in [(0.19, 0.34, 0.0), (0.37, -0.28, 0.02)]:
        prim('joint', 'sphere', q, (0.034, 0.034, 0.034), 'dark', p, seg=10)
    for t in (0.25, 0.5, 0.75):
        x, y = 0.37 + (0.44 - 0.37) * t, -0.28 + (-0.95 + 0.28) * t
        prim('spine', 'cone', (x - 0.02, y, 0.0), (0.006, 0.04, 0.006), 'horn', p, rot=(0, 0, 1.2), seg=5)
def insectleg(p):
    chain('leg', [(0, 0, 0, 0.045), (0.1, 0.22, 0.0, 0.042), (0.19, 0.34, 0.0, 0.032), (0.3, 0.05, 0.01, 0.03), (0.37, -0.28, 0.02, 0.026),
                  (0.41, -0.62, 0.01, 0.018), (0.44, -0.95, 0.0, 0.012)], 'dark', p, levels=1)
    insect_x(p); sock(p, 'foot', (0.44, -0.97, 0.0))
leg('insectleg', 'tough,poison,forest', 'insect', insectleg)
mleg('bear', 'strong,forest,tough', 'quadruped,biped',
     [(0, 0.06, 0, (0.16, 0.18)), (0, -0.2, 0.02, (0.15, 0.16)), (0, -0.45, 0.04, (0.11, 0.12)), (0, -0.7, 0.0, (0.095, 0.1)), (0, -0.92, 0.02, 0.09)],
     lambda p: chain('fur', [(0, -0.3, -0.06, 0.1), (0, -0.55, -0.05, 0.09)], 'primary', p, levels=1), foot=(0, -0.97, 0.04))

# ---- feet (slot 'feet'): pivot at the ankle, toes point +z, sole at about y -0.03; claws are named 'claw' so their length can be changed
def foot(pid, tags, build):
    p = part('feet', pid, tags, ''); build(p); return p
def claws(p, xs, z, y, L=0.045, r=0.012, tilt=1.9):
    for dx in xs: prim('claw', 'cone', (dx, y, z), (r, L, r), 'horn', p, rot=(tilt, 0, 0), seg=6)
foot('paws', 'forest,agile,predator', lambda p: (prim('pad', 'sphere', (0, -0.01, 0.04), (0.065, 0.032, 0.075), 'primary', p, seg=12),
    [prim('toe', 'sphere', (dx, -0.012, 0.1 - abs(dx) * 0.5), (0.024, 0.024, 0.03), 'primary', p, seg=10) for dx in (-0.045, -0.016, 0.016, 0.045)],
    [prim('bean', 'sphere', (dx, -0.038, 0.1 - abs(dx) * 0.5), (0.016, 0.006, 0.018), 'dark', p, seg=8) for dx in (-0.045, -0.016, 0.016, 0.045)],
    claws(p, (-0.045, -0.016, 0.016, 0.045), 0.13, -0.02, L=0.03, r=0.008)))
def talon(p):
    for a in (-0.45, 0.0, 0.45, math.pi):
        L = 0.07 if a == math.pi else 0.12
        e = (math.sin(a) * L, -0.03, math.cos(a) * L)
        chain('toe', [(0, -0.01, 0, 0.022), (e[0] * 0.6, -0.025, e[2] * 0.6, 0.017), (e[0], e[1], e[2], 0.013)], 'horn', p, levels=1)
        prim('claw', 'cone', (e[0] * 1.15, -0.045, e[2] * 1.15), (0.01, 0.04, 0.01), 'dark', p, rot=(2.2 if a != math.pi else -2.2, 0, -math.sin(a) * 0.8), seg=6)
foot('talons', 'sky,predator', talon)
foot('hooves', 'prey,magic', lambda p: (prim('hoof', 'cyl', (0, -0.015, 0.02), (0.05, 0.035, 0.058), 'dark', p, seg=14),
    prim('coronet', 'sphere', (0, 0.025, 0.015), (0.052, 0.02, 0.058), 'primary', p, seg=12)))
def pad(p):
    for a in (-0.7, -0.25, 0.25, 0.7):
        e = (math.sin(a) * 0.15, -0.03, math.cos(a) * 0.15)
        chain('toe', [(0, -0.02, 0, 0.018), (e[0], e[1], e[2], 0.011)], 'primary', p, levels=1)
        prim('tip', 'sphere', e, (0.02, 0.012, 0.02), 'secondary', p, seg=8)
    flat('web', [(0, 0)] + [(math.sin(a) * 0.14, math.cos(a) * 0.14) for a in (-0.7, -0.48, -0.25, 0.0, 0.25, 0.48, 0.7)], 'secondary_membrane', p, axis='xz', y=-0.035, thick=0.005)
foot('pads', 'water,playful', pad)
def dragonfoot(p):
    prim('sole', 'sphere', (0, -0.01, 0.03), (0.09, 0.04, 0.09), 'primary', p, seg=12)
    for dx in (-0.06, -0.02, 0.02, 0.06):
        z = 0.12 - abs(dx) * 0.6
        chain('toe', [(dx * 0.7, -0.01, 0.04, 0.035), (dx, -0.025, z, 0.027)], 'primary', p, levels=1)
        prim('claw', 'cone', (dx, -0.03, z + 0.05), (0.016, 0.06, 0.016), 'horn', p, rot=(1.95, 0, 0), seg=6)
    prim('claw', 'cone', (0, 0.0, -0.08), (0.014, 0.045, 0.014), 'horn', p, rot=(-1.9, 0, 0), seg=6)   # dewclaw at the back
foot('dragonclaw', 'fire,strong,tough', dragonfoot)
def climbclaws(p):
    # climbing claws: a strong grip pad and long hooked claws that curl down to dig into rock
    prim('pad', 'sphere', (0, -0.008, 0.03), (0.07, 0.034, 0.075), 'primary', p, seg=12)
    for dx in (-0.05, -0.017, 0.017, 0.05):
        z = 0.1 - abs(dx) * 0.5
        chain('toe', [(dx * 0.6, -0.01, 0.03, 0.026), (dx, -0.012, z, 0.02)], 'primary', p, levels=1)
        chain('claw', [(dx, -0.005, z + 0.01, 0.014), (dx, 0.0, z + 0.06, 0.011), (dx, -0.03, z + 0.1, 0.007), (dx, -0.07, z + 0.1, 0.002)], 'horn', p, levels=1)
    chain('claw', [(0, 0.0, -0.05, 0.013), (0, -0.02, -0.1, 0.008), (0, -0.06, -0.11, 0.002)], 'horn', p, levels=1)
foot('climbclaws', 'agile,forest,stealth', climbclaws)
foot('hook', 'poison,tough', lambda p: (chain('tarsus', [(0, 0, 0, 0.012), (0.02, -0.04, 0.03, 0.009), (0.03, -0.06, 0.06, 0.006)], 'dark', p, levels=1),
    prim('claw', 'cone', (0.035, -0.07, 0.075), (0.006, 0.025, 0.006), 'horn', p, rot=(2.3, 0, 0), seg=5)))

# ---- feathered tail: long tail with pairs of two-tone feathers along it and a fan at the tip
def plumed(p):
    pts = [(0, 0, 0, 0.09), (0, -0.04, -0.35, 0.06), (0, -0.07, -0.75, 0.035), (0, -0.08, -1.15, 0.012)]
    chain('tail', pts, 'primary', p)
    for i in range(7):
        t = (i + 1) / 8
        z, y = -1.15 * t, -0.08 * t
        L = 0.22 + 0.16 * t
        for s in (-1, 1):
            a = s * (0.9 - 0.45 * t)
            feather('plume', (s * 0.02, z), a, L, 0.04, 'primary', p, y + 0.01)
            dx, dz = math.sin(a), -math.cos(a)
            feather('plume_tip', (s * 0.02 + dx * L * 0.64, z + dz * L * 0.64), a, L * 0.36, 0.037, 'secondary', p, y + 0.013)
    for a in (-0.35, -0.12, 0.12, 0.35):
        feather('fan', (0, -1.12), a, 0.4, 0.05, 'primary', p, -0.075)
        feather('fan_tip', (math.sin(a) * 0.26, -1.12 - math.cos(a) * 0.26), a, 0.14, 0.046, 'secondary', p, -0.072)
tail('plumed', 'sky,magic,proud,night', 'dragon,phoenix', 'quadruped,bird,biped', plumed)

# ---- feathered wyrm set (body, head, tail): long slim dragon covered in layered two-tone feathers
def plumewyrm_body():
    hip, L, gi, neck = 0.52, 1.9, 0.16, 0.72
    p = quad_body('plumewyrm', 'phoenix', 'feathers,sky,night,magic', hip=hip, length=L, girth=gi, neck=neck, chest_up=0.06)
    ny, nz = hip + 0.22 + neck * 0.75, L * 0.42 + neck * 0.42
    sy, sz = hip + gi + 0.06, L * 0.3
    # mane: long feathers down the back of the neck, sweeping back and up
    for i in range(9):
        t = i / 8
        y, z = ny + (sy - ny) * t, nz + (sz - nz) * t
        vfeather2('mane', y, -0.05 + 0.25 * (1 - t), 0.36 + 0.14 * t, 0.05, p, x=0.0, bz=z - 0.03, tip=0.42)
        for s in (-1, 1):
            vfeather2('mane', y - 0.05, 0.35 + 0.2 * t, 0.26 + 0.12 * t, 0.045, p, x=s * gi * 0.55, bz=z - 0.04, tip=0.42)
    # plumes along the spine
    for i in range(8):
        t = i / 7
        z = sz - t * (L * 0.75)
        vfeather2('plume', hip + gi + 0.02, 0.05 - 0.1 * (i % 2), 0.36 - 0.1 * t, 0.055, p, x=0.0, bz=z, tip=0.42)
    # feathers hanging down the flanks like a cloak
    for i in range(7):
        t = i / 6
        z = sz - 0.05 - t * (L * 0.7)
        for s in (-1, 1):
            vfeather2('cloak', hip + gi * 0.5, 0.75 + 0.2 * t, 0.32 - 0.08 * abs(t - 0.4), 0.065, p, x=s * (gi * 1.02), bz=z, tip=0.42)
plumewyrm_body()

# ---- wyvern body: two hind legs, the front limbs ARE the wings (membrane grows on them), deep keeled chest,
# heavy wing muscles over the shoulders, slim waist and long neck
def wyvern_body(pid='wyvernbody', feathered=False):
    hip, L, gi, neck, cu = 0.6, 1.55, 0.2, 0.72, 0.16
    p = quad_body(pid, 'dragon,phoenix' if feathered else 'dragon', ('feathers,sky,magic' if feathered else 'fire,sky,predator,magic'), hip=hip, length=L, girth=gi, neck=neck, chest_up=cu)
    sh_y, sh_z = hip + 0.08 + cu, L * 0.28
    for s in (-1, 1):
        prim('wingmuscle', 'sphere', (s * gi * 0.62, sh_y + gi * 0.45, sh_z + 0.02), (gi * 0.62, gi * 0.55, gi * 0.95), 'primary', p, rot=(0.3, 0, s * 0.35), seg=18)
        prim('pectoral', 'sphere', (s * gi * 0.45, sh_y - gi * 0.35, sh_z + 0.08), (gi * 0.5, gi * 0.6, gi * 0.8), 'primary', p, rot=(-0.4, 0, 0), seg=16)
    prim('keel', 'sphere', (0, sh_y - gi * 0.7, sh_z + 0.05), (gi * 0.45, gi * 0.55, gi * 1.1), 'secondary', p, rot=(-0.25, 0, 0), seg=16)
    for i in range(6):
        t = i / 5
        if not feathered: prim('ridge', 'cone', (0, hip + gi * (1.0 + 0.5 * (1 - t)) + 0.02, sh_z + 0.1 - t * L * 0.75), (0.02, 0.06 - 0.025 * t, 0.05), 'secondary', p, rot=(-0.5, 0, 0), seg=8)
    if feathered:
        # feathered wyvern: ruff down the neck, layered plumes along the spine, feather cloak over the flanks and thighs
        ny, nz = hip + 0.16 + cu + neck * 0.75, L * 0.42 + neck * 0.42
        sy, sz = hip + gi + 0.08, L * 0.3
        for i in range(9):
            t = i / 8
            y, z = ny + (sy - ny) * t, nz + (sz - nz) * t
            vfeather2('mane', y, -0.05 + 0.25 * (1 - t), 0.3 + 0.12 * t, 0.05, p, x=0.0, bz=z - 0.03, tip=0.42)
            for s in (-1, 1):
                vfeather2('mane', y - 0.05, 0.4 + 0.2 * t, 0.22 + 0.1 * t, 0.045, p, x=s * gi * 0.55, bz=z - 0.04, tip=0.42)
        for i in range(8):
            t = i / 7
            vfeather2('plume', hip + gi + 0.02, 0.05 - 0.1 * (i % 2), 0.32 - 0.1 * t, 0.055, p, x=0.0, bz=sz - t * (L * 0.75), tip=0.42)
        for i in range(7):
            t = i / 6
            for s in (-1, 1):
                vfeather2('cloak', hip + gi * 0.5, 0.75 + 0.2 * t, 0.3 - 0.08 * abs(t - 0.4), 0.065, p, x=s * (gi * 1.02), bz=sz - 0.05 - t * (L * 0.7), tip=0.42)
wyvern_body()
wyvern_body('wyvernplume', True)

def plumecrest(p):
    # swept-back feather crest, cheek feathers and small brow spikes
    for i in range(6):
        vfeather2('crest', 0.14 - 0.012 * i, 0.35 + 0.08 * i, 0.5 - 0.04 * i, 0.045, p, x=0.0, bz=0.06 - 0.03 * i, tip=0.42)
    for s in (-1, 1):
        for j in range(3):
            vfeather2('cheek', 0.02 - 0.03 * j, 0.15 + 0.15 * j, 0.24 - 0.04 * j, 0.035, p, x=s * (0.085 + 0.004 * j), bz=0.06 - 0.02 * j)
        prim('brow', 'cone', (s * 0.055, 0.12, 0.16), (0.014, 0.06, 0.014), 'horn', p, rot=(-1.3, 0, s * 0.3), seg=6)
head('plumecrest', 'dragon,phoenix', 'sky,night,magic,predator', 'quadruped,biped,serpent', ((0, 0.05, 0.08), 0.11), [(0, 0.03, 0.24, 0.07), (0, 0.01, 0.38, 0.045)], (0.065, 0.09, 0.19, 0.016), (0, 0.14, 0.04), (0, 0.15, 0.09),
     jaw=[(0, -0.035, 0.15, 0.055), (0, -0.03, 0.36, 0.03)], extra=plumecrest)

def plumewyrm_tail(p):
    pts = [(0, 0, 0, 0.1), (0, -0.03, -0.45, 0.065), (0, -0.05, -0.95, 0.04), (0, -0.04, -1.45, 0.02), (0, -0.02, -1.75, 0.008)]
    chain('tail', pts, 'primary', p)
    # banded tufts: pairs of long feathers along the tail, each dark with a pale tip
    for i in range(10):
        t = (i + 1) / 11
        z, y = -1.7 * t, -0.05 * math.sin(t * math.pi)
        L = 0.26 + 0.12 * math.sin(t * math.pi)
        for s in (-1, 1):
            a = s * (1.1 - 0.5 * t)
            feather('tuft', (s * 0.02, z), a, L, 0.045, 'primary', p, y + 0.01)
            dx, dz = math.sin(a), -math.cos(a)
            feather('tuft_tip', (s * 0.02 + dx * L * 0.6, z + dz * L * 0.6), a, L * 0.4, 0.042, 'secondary', p, y + 0.014)
        vfeather2('ridge', y + 0.05, -0.2, 0.16, 0.035, p, x=0.0, bz=z)
    for a in (-0.4, -0.15, 0.15, 0.4):
        feather('fan', (0, -1.7), a, 0.45, 0.055, 'primary', p, -0.02)
        feather('fan_tip', (math.sin(a) * 0.28, -1.7 - math.cos(a) * 0.28), a, 0.17, 0.05, 'secondary', p, -0.017)
tail('plumewyrm', 'sky,night,magic', 'dragon,phoenix', 'quadruped,biped', plumewyrm_tail)

# ---- original sleek dragon "moonblade": low, smooth, long blade horns, dorsal blade plates, crescent tail blade; dark and pale versions
def sleek_body(pid):
    hip, L, gi = 0.5, 1.45, 0.21
    p = quad_body(pid, '', 'night,stealth,agile,predator,sky', hip=hip, length=L, girth=gi, neck=0.32, chest_up=0.04)
    top = hip + gi * 0.95
    # small blade plates down the spine, raked back
    for i in range(7):
        z = L * 0.3 - i * L * 0.12
        h = 0.07 + 0.02 * math.sin(i / 6 * math.pi)
        panel('blade', [(0, top - 0.01, z + 0.04), (0, top + h, z - 0.06), (0, top - 0.01, z - 0.05)], 'secondary', p, thick=0.008)
    # chevron markings across the back and shoulders
    for i in range(5):
        z = L * 0.22 - i * L * 0.16
        for s in (-1, 1):
            panel('mark', [(s * 0.02, top + 0.012, z), (s * gi * 0.85, top - gi * 0.25, z - 0.09), (s * gi * 0.8, top - gi * 0.3, z - 0.05), (s * 0.02, top + 0.012, z + 0.035)], 'secondary', p, thick=0.004)
    # elbow spurs
    for s in (-1, 1):
        prim('spur', 'cone', (s * gi * 0.85, hip - 0.05, L * 0.26), (0.016, 0.08, 0.016), 'horn', p, rot=(-2.2, 0, -s * 0.4), seg=6)
sleek_body('moonblade_dark')
sleek_body('moonblade_pale')

def bladehorn(p):
    # two pairs of long flat horns swept straight back, and a row of small blades down the snout
    for s in (-1, 1):
        for (y0, z0, L, sp) in [(0.13, 0.04, 0.34, 0.05), (0.07, 0.0, 0.24, 0.09)]:
            panel('horn', [(s * sp, y0, z0 + 0.04), (s * (sp + 0.04), y0 + 0.05, z0 - L), (s * (sp + 0.02), y0 - 0.02, z0 - L * 0.6), (s * sp, y0 - 0.02, z0)], 'horn', p, thick=0.012, side=True)
        panel('mark', [(s * 0.05, 0.1, 0.26), (s * 0.08, 0.08, 0.12), (s * 0.075, 0.06, 0.12), (s * 0.045, 0.085, 0.26)], 'secondary', p, thick=0.004)
    for i in range(3):
        z = 0.3 - i * 0.09
        panel('blade', [(0, 0.08 + 0.01 * i, z + 0.03), (0, 0.13 + 0.015 * i, z - 0.04), (0, 0.08 + 0.01 * i, z - 0.04)], 'secondary', p, thick=0.006)
head('bladehorn', '', 'night,stealth,predator', 'quadruped,serpent', ((0, 0.05, 0.08), 0.12), [(0, 0.03, 0.25, 0.075), (0, 0.01, 0.42, 0.04)], (0.075, 0.085, 0.17, 0.028), (0, 0.14, 0.03), (0, 0.15, 0.06),
     jaw=[(0, -0.04, 0.15, 0.065), (0, -0.035, 0.4, 0.03)], extra=bladehorn)

def crescent_tail(p):
    chain('tail', [(0, 0, 0, 0.12), (0, -0.02, -0.4, 0.08), (0, -0.03, -0.85, 0.045), (0, -0.02, -1.25, 0.02)], 'primary', p)
    for i in range(5):  # bands of the second colour
        z = -0.25 - i * 0.22
        r = 0.115 - i * 0.018
        chain('band', [(0, -0.02, z + 0.025, r * 1.04), (0, -0.02, z - 0.025, r * 1.03)], 'secondary', p, levels=1)
    # crescent blade at the tip, standing upright: it works as the rudder in flight
    outer = [(-0.02 + 0.25 * math.sin(a), -1.22 - 0.25 * math.cos(a) + 0.05) for a in [math.pi * (0.1 + 0.8 * k / 10) for k in range(11)]]
    inner = [(-0.02 + 0.13 * math.sin(a), -1.16 - 0.13 * math.cos(a) + 0.05) for a in [math.pi * (0.9 - 0.8 * k / 10) for k in range(11)]]
    flat('crescent', [(y, z) for (y, z) in outer + inner], 'secondary', p, thick=0.012, axis='yz', z=0.0)
tail('crescent', 'night,stealth,agile', '', 'quadruped', crescent_tail)

# ---- moon blade set: its own wings, legs and feet
def moonwing(p):
    # big gliding wings: long graceful fingers, a blade spur at the wrist, stripes on the leading edge,
    # and spots in the second colour that run out along each finger to the wing edge
    span, a0, spread, flen = 1.4, 1.62, 1.3, 0.7
    membrane(p, span=span, finger=4, a0=a0, spread=spread, flen=flen)
    sh, wr = (0.05, 0.0, 0.0), (span * 0.5, 0.15, 0.07)
    panel('spur', [(wr[0] - 0.02, wr[1] + 0.02, wr[2]), (wr[0] + 0.04, wr[1] + 0.05, wr[2] - 0.05), (wr[0] + 0.03, wr[1] + 0.03, wr[2] - 0.22), (wr[0] + 0.0, wr[1] + 0.02, wr[2] - 0.05)], 'horn', p, thick=0.01)
    for k in range(5):
        u = 0.12 + 0.18 * k
        x, y, z = sh[0] + (wr[0] - sh[0]) * u, sh[1] + (wr[1] - sh[1]) * u + 0.02, sh[2] + (wr[2] - sh[2]) * u
        panel('mark', [(x - 0.03, y + 0.005, z + 0.015), (x + 0.03, y + 0.005, z + 0.015), (x + 0.015, y, z - 0.09), (x - 0.045, y, z - 0.09)], 'secondary', p, thick=0.004)
    for i in range(4):
        a = a0 - i * (spread / 3); L = span * (flen - 0.05 * i); d = (math.sin(a), -math.cos(a))
        for j, u in enumerate((0.45, 0.62, 0.78, 0.92)):
            r = 0.028 - 0.004 * j
            off = 0.05 + 0.02 * j            # just behind the finger, on the skin
            cx, cz = wr[0] + d[0] * L * u - d[1] * off, wr[2] + d[1] * L * u + d[0] * off
            cy = wr[1] + 0.03 * math.sin(u * math.pi) - (0.02 + 0.03 * i) * u * u + 0.012
            panel('spot', [(cx + r * math.cos(q), cy, cz + r * math.sin(q)) for q in [k2 / 8 * math.tau for k2 in range(8)]], 'secondary', p, thick=0.003)
wings('moonwing', 'night,stealth,sky', '', moonwing)

def moonleg_x(p):
    prim('thigh', 'sphere', (0, -0.12, 0.02), (0.11, 0.17, 0.12), 'primary', p, seg=12)
    prim('calf', 'sphere', (0, -0.52, -0.02), (0.06, 0.09, 0.065), 'primary', p, seg=10)
    prim('spur', 'cone', (0, -0.62, -0.08), (0.016, 0.06, 0.016), 'horn', p, rot=(-2.0, 0, 0), seg=6)
    for y in (-0.22, -0.36):
        panel('mark', [(-0.1, y, 0.06), (0.1, y, 0.06), (0.09, y - 0.03, 0.1), (-0.09, y - 0.03, 0.1)], 'secondary', p, thick=0.004)
mleg('moonleg', 'night,stealth,agile,predator', 'quadruped',
     [(0, 0.06, 0, (0.14, 0.16)), (0, -0.14, 0.04, (0.13, 0.14)), (0, -0.36, 0.08, (0.08, 0.085)), (0, -0.48, 0.04, (0.065, 0.07)),
      (0, -0.66, -0.04, 0.05), (0, -0.84, -0.03, 0.045), (0, -0.95, 0.02, 0.05)], moonleg_x, foot=(0, -0.97, 0.03))

# Animal legs like the NPCs': one part holds both shapes, the game shows "front" on front legs and "hind" on back legs.
# Front: shoulder - elbow (points back) - wrist (points forward) - paw.  Hind: hip - stifle (forward) - hock (back) - paw.
def animal_leg(pid, tags, hoof, T=1.0, M=1.0, fur=0.0, spikes=0):
    # T — толщина кости, M — мышцы, fur — пряди шерсти сзади, spikes — шипы-чешуи вдоль ноги.
    # Суставы на тех же высотах, что у animalpaw: сгибы из motion.js подходят всем.
    k = (0.8 if hoof else 1.0) * T
    def extras(p, pts):
        if spikes:
            for i in range(int(spikes)):
                t = i / max(1, spikes - 1); y = -0.1 - t * 0.6
                prim('spike', 'cone', (0, y, -0.1 * T - 0.02 + 0.04 * t), (0.025 * T, 0.05 * T, 0.025 * T), 'dark', p, rot=(-2.2, 0, 0), seg=8)
        if fur:
            for i in range(5):
                t = i / 4; y = -0.08 - t * 0.42
                prim('fur', 'sphere', (0, y, -0.1 * T * (1.2 - t * 0.4)), (0.07 * T * fur, 0.11 * fur, 0.05 * T * fur), 'primary', p, rot=(0.5, 0, 0), seg=10)
    def fr(p):
        chain('leg', [(0, 0.06, 0, (0.13 * T, 0.15 * T)), (0, -0.14, -0.04, (0.12 * T * M, 0.13 * T * M)), (0, -0.36, -0.1, (0.085 * k + 0.01, 0.09 * T)),
                      (0, -0.56, -0.05, 0.06 * k), (0, -0.82, 0.0, 0.045 * k), (0, -0.93, 0.04, 0.045 * k), (0, -0.97, 0.03, 0.045 * T)], 'primary', p)
        prim('elbow', 'sphere', (0, -0.36, -0.13), (0.06 * T, 0.07 * T, 0.06 * T), 'primary', p, seg=10)
        # плечо и предплечье: мышцы спереди и сзади, сухожилие над запястьем
        prim('biceps', 'sphere', (0, -0.18, 0.03 * T), (0.09 * T * M, 0.13, 0.07 * T * M), 'primary', p, seg=12)
        prim('forearm', 'sphere', (0, -0.5, -0.06), (0.055 * k * M, 0.12, 0.05 * k * M), 'primary', p, seg=10)
        prim('wrist', 'sphere', (0, -0.82, -0.005), (0.04 * k, 0.04, 0.042 * k), 'primary', p, seg=8)
        extras(p, None)
        sock(p, 'foot', (0, -0.98, 0.03))
    def hi(p):
        chain('leg', [(0, 0.06, 0, (0.15 * T, 0.17 * T)), (0, -0.16, 0.07, (0.14 * T * M, 0.15 * T * M)), (0, -0.36, 0.12, (0.09 * T, 0.1 * T)),
                      (0, -0.5, 0.0, (0.07 * k, 0.075 * T)), (0, -0.66, -0.12, 0.048 * k), (0, -0.84, -0.06, 0.042 * k), (0, -0.97, 0.03, 0.045 * T)], 'primary', p)
        prim('calf', 'sphere', (0, -0.46, -0.02), (0.06 * T * M, 0.11, 0.065 * T * M), 'primary', p, seg=10)
        prim('heel', 'sphere', (0, -0.65, -0.15), (0.035 * T, 0.04, 0.04 * T), 'primary', p, seg=8)
        # бедро: крупная мышца сзади и сверху, ахиллово сухожилие к пятке
        prim('thigh', 'sphere', (0, -0.12, 0.0), (0.12 * T * M, 0.17, 0.12 * T * M), 'primary', p, seg=12)
        chain('tendon', [(0, -0.48, -0.08, 0.022 * k), (0, -0.63, -0.15, 0.02 * k)], 'primary', p)
        extras(p, None)
        sock(p, 'foot', (0, -0.98, 0.03))
    leg(pid, tags, 'quadruped', fr)
    leg(pid + '_h', 'hidden', 'quadruped', hi)   # задняя пара той же ноги, в конструкторе не показывается
animal_leg('animalpaw', 'forest,agile,predator,strong', False)
animal_leg('animalhoof', 'prey,magic,strong', True)
animal_leg('animalcat', 'agile,predator,forest', False, T=0.82, M=1.15)
animal_leg('animalbear', 'strong,tough,forest', False, T=1.35, M=1.25, fur=1.0)
animal_leg('animaldeer', 'prey,agile,magic', True, T=0.72, M=0.85)
animal_leg('animaldragon', 'strong,fire,predator', False, T=1.2, M=1.2, spikes=4)
animal_leg('animalgoat', 'prey,tough,mountain', True, T=0.95, M=1.05, fur=0.7)

def moonfoot(p):
    # wide gripping foot: three thick toes forward, one back, short dark claws
    prim('sole', 'sphere', (0, -0.012, 0.03), (0.085, 0.035, 0.08), 'primary', p, seg=12)
    for dx in (-0.05, 0.0, 0.05):
        z = 0.11 - abs(dx) * 0.4
        chain('toe', [(dx * 0.6, -0.01, 0.04, 0.032), (dx, -0.018, z, 0.026), (dx * 1.05, -0.024, z + 0.03, 0.02)], 'primary', p, levels=1)
        prim('claw', 'cone', (dx * 1.05, -0.03, z + 0.055), (0.012, 0.035, 0.012), 'dark', p, rot=(1.9, 0, 0), seg=6)
    chain('toe', [(0, -0.01, -0.02, 0.022), (0, -0.02, -0.07, 0.016)], 'primary', p, levels=1)
    prim('claw', 'cone', (0, -0.028, -0.095), (0.01, 0.03, 0.01), 'dark', p, rot=(-1.9, 0, 0), seg=6)
foot('moonfoot', 'night,stealth', moonfoot)

# manes at the neck socket (ring around the neck)
def mane(pid, tags, build):
    p = part('mane', pid, tags, ''); build(p); return p
LION_RINGS = [(0.11, 34, 0.1, 0.045, 0.04, 0.03, 0.6, 0.3, -0.95, 4.09), (0.14, 38, 0.13, 0.05, 0.04, -0.01, 0.8, 0.45, -1.05, 4.19),
              (0.17, 34, 0.15, 0.05, 0.03, -0.06, 1.0, 0.7, -0.85, 3.99)]
mane('lion', 'strong,predator', lambda p: (hair_volume(p, 0.15, 0.04, -0.02, 40, 0.06, -0.9, 4.04, seed=2), mane_locks(p, LION_RINGS, seed=3)))
mane('crest', 'fire,predator', lambda p: [prim('spine', 'cone', (0, 0.12 + 0.02 * math.sin(i), 0.12 - i * 0.07), (0.018, 0.09 - i * 0.008, 0.035), 'secondary_membrane', p, rot=(-0.4, 0, 0), seg=6) for i in range(7)])
mane('shaggy', 'forest,strong', lambda p: (hair_volume(p, 0.12, 0.05, 0.0, 26, 0.05, 0.1, 3.04, seed=4),
                                             mane_locks(p, [(0.11, 28, 0.2, 0.04, 0.06, 0.02, 0.3, 1.0, 0.0, 3.14), (0.13, 26, 0.26, 0.038, 0.05, -0.04, 0.45, 1.2, -0.2, 3.34)], seed=5)))
def ruff(p):   # three layers of feathers, longer outside, overlapping like a real ruff
    for layer, (R, n, L, z) in enumerate([(0.06, 16, 0.16, 0.03), (0.08, 18, 0.2, 0.01), (0.1, 20, 0.25, -0.01)]):
        for k in range(n):
            a = (k + 0.5 * (layer % 2)) / n * math.pi * 2
            if math.sin(a) < -0.75: continue
            c, sn = math.cos(a), math.sin(a)
            w = 0.04 + 0.012 * layer
            out = []
            for q in range(9):   # rounded feather outline: narrow quill end, wide rounded vane, soft tip
                t = q / 8.0; ang = math.pi * t
                along = R + L * (0.5 - 0.5 * math.cos(ang)) ** 0.8
                wide = w * math.sin(ang) ** 0.7
                out.append((c * along - sn * wide, sn * along + c * wide))
            out += [(c * (R + L * (0.5 - 0.5 * math.cos(math.pi * (8 - q) / 8.0)) ** 0.8) + sn * w * math.sin(math.pi * (8 - q) / 8.0) ** 0.7,
                     sn * (R + L * (0.5 - 0.5 * math.cos(math.pi * (8 - q) / 8.0)) ** 0.8) - c * w * math.sin(math.pi * (8 - q) / 8.0) ** 0.7) for q in range(1, 8)]
            flat('feather', out, 'secondary' if layer != 1 else 'primary', p, axis='xy', z=z - 0.006 * (k % 3), thick=0.004)
mane('ruff', 'sky,magic', ruff)

# teeth at the mouth socket
def fangs(pid, tags, build):
    p = part('fangs', pid, tags, ''); build(p); return p
fangs('sabre', 'predator,strong', lambda p: [prim('fang', 'cone', (s * 0.03, -0.06, 0.0), (0.012, 0.07, 0.012), 'horn_ivory', p, rot=(math.pi + 0.15, 0, 0), seg=8) for s in (-1, 1)])
fangs('small', 'predator', lambda p: [prim('fang', 'cone', (s * dx, -0.02, dz), (0.007, 0.025, 0.007), 'horn_ivory', p, rot=(math.pi, 0, 0), seg=6) for s in (-1, 1) for dx, dz in ((0.025, 0.0), (0.035, -0.04))])
fangs('tusks', 'strong,tough', lambda p: [chain('tusk', [(s * 0.05, -0.02, -0.02, 0.016), (s * 0.08, 0.01, 0.06, 0.013), (s * 0.08, 0.08, 0.1, 0.004)], 'horn_ivory', p, levels=1) for s in (-1, 1)])
fangs('mandibles', 'poison,tough', lambda p: [chain('mand', [(s * 0.03, 0, 0, 0.014), (s * 0.08, -0.01, 0.06, 0.01), (s * 0.03, -0.01, 0.11, 0.003)], 'dark', p, levels=1) for s in (-1, 1)])

# back decorations at the back socket (z spans the body: +0.35 front .. -0.45 back)
def back(pid, tags, build):
    p = part('back', pid, tags, ''); build(p); return p
back('spikes', 'fire,predator,tough', lambda p: [prim('spike', 'cone', (0, 0.04, 0.35 - i * 0.1), (0.02, 0.07 + 0.03 * math.sin(i / 8 * math.pi), 0.03), 'horn', p, rot=(-0.35, 0, 0), seg=6) for i in range(9)])
back('sail', 'fire,water', lambda p: flat('sail', [(0.0, 0.3), (0.22, 0.15), (0.26, -0.1), (0.14, -0.38), (0.0, -0.42)], 'secondary_membrane', p, axis='yz', z=0))
back('plates', 'tough,strong', lambda p: [flat('plate', [(0.0, z0 + 0.05), (0.12 + 0.04 * math.sin(i), z0), (0.0, z0 - 0.07)], 'horn', p, axis='yz', z=(0.02 if i % 2 else -0.02), thick=0.02)
                                          for i, z0 in enumerate([0.3, 0.18, 0.06, -0.06, -0.18, -0.3])])
back('quills', 'tough,prey', lambda p: [prim('quill', 'cone', (math.sin(a) * 0.1, math.cos(a) * 0.06, 0.3 - i * 0.07), (0.008, 0.12, 0.008), 'dark', p, rot=(-0.8, 0, -math.sin(a) * 0.8), seg=5)
                                        for i in range(10) for a in (-0.9, -0.3, 0.3, 0.9)])

# ================================================================ SKIN TEXTURES (tinted in game)
N = 256
rng = np.random.default_rng(7)
def upsample(a, px):
    # bilinear, tileable
    n = a.shape[0]
    t = (np.arange(n * px) / px)
    i0 = np.floor(t).astype(int) % n; i1 = (i0 + 1) % n; f = t - np.floor(t)
    f = f * f * (3 - 2 * f)
    rows = a[i0] * (1 - f)[:, None] + a[i1] * f[:, None]
    return rows[:, i0] * (1 - f)[None, :] + rows[:, i1] * f[None, :]
def blur(a, k=2):
    for _ in range(k):
        a = (a + np.roll(a, 1, 0) + np.roll(a, -1, 0) + np.roll(a, 1, 1) + np.roll(a, -1, 1)) / 5
    return a
def noise(scale_px, k=3):
    return blur(upsample(rng.random((N // scale_px, N // scale_px)), scale_px), 2)
def norm01(a):
    return (a - a.min()) / (a.max() - a.min() + 1e-9)

yy, xx = np.mgrid[0:N, 0:N] / N
def tex_fur():
    a = rng.random((N, N))
    for _ in range(14): a = (a + np.roll(a, 1, 0) + np.roll(a, 2, 0)) / 3  # streaks along v
    a = norm01(a) * 0.7 + norm01(noise(32)) * 0.3
    return a, a
def tex_scales(s=10, elong=1.0):
    h = np.zeros((N, N))
    cell = N // s
    for j in range(-1, s + 2):
        for i in range(-1, s + 2):
            cx = (i + (0.5 if j % 2 else 0)) * cell
            cy = j * cell * 0.8 * elong
            d = np.sqrt(((np.arange(N)[None, :] - cx + N / 2) % N - N / 2) ** 2 + (((np.arange(N)[:, None] - cy + N / 2) % N - N / 2) / elong) ** 2) / (cell * 0.62)
            h = np.maximum(h, np.clip(1 - d ** 2, 0, 1) * (0.7 + 0.3 * (j % 3) / 2))
    return norm01(h) * 0.85 + norm01(noise(16)) * 0.15, h
def tex_feathers():
    h, _ = tex_scales(7, 1.9)
    v = np.abs(np.sin(xx * np.pi * 7 * 2)) * 0.15
    return norm01(h + v), h
def tex_stone():
    a = norm01(noise(64)) * 0.5 + norm01(noise(16)) * 0.3 + norm01(noise(4, 1)) * 0.2
    cracks = np.abs(norm01(noise(32)) - 0.5) < 0.02
    a = a - cracks * 0.35
    return norm01(a), a
def tex_smooth():
    a = norm01(noise(64)) * 0.6 + norm01(noise(8)) * 0.4
    return a * 0.4 + 0.6, a * 0.3
def tex_chitin():
    a = norm01(np.sin(yy * np.pi * 14) * 0.5 + 0.5) * 0.3 + norm01(noise(32)) * 0.7
    return a, a

def make_image(name, arr, normal=False):
    img = bpy.data.images.new(name, N, N, alpha=False)
    if normal:
        dx = np.roll(arr, -1, 1) - np.roll(arr, 1, 1)
        dy = np.roll(arr, -1, 0) - np.roll(arr, 1, 0)
        k = 3.0
        n = np.dstack([-dx * k, -dy * k, np.ones_like(arr)])
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        rgb = n * 0.5 + 0.5
        img.colorspace_settings.name = 'Non-Color'
    else:
        v = 0.45 + 0.55 * arr
        rgb = np.dstack([v, v, v])
    rgba = np.dstack([rgb, np.ones((N, N))]).astype(np.float32)
    img.pixels.foreach_set(rgba.ravel())
    img.file_format = 'PNG'
    img.pack()
    return img

def skin_mat(name, gen, rough, metal=0.0):
    col, h = gen()
    m = bpy.data.materials.new('skin__' + name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = make_image('tex_' + name, col); t.image.file_format = 'PNG'
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = make_image('nrm_' + name, norm01(h), normal=True)
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m

lib = part('skins', 'lib')
for i, (nm, gen, rough, metal) in enumerate([('fur', tex_fur, 0.9, 0), ('scales', tex_scales, 0.45, 0.1), ('feathers', tex_feathers, 0.75, 0), ('stone', tex_stone, 0.95, 0),
                                               ('metal', tex_smooth, 0.35, 0.8), ('crystal', tex_smooth, 0.1, 0.1), ('slime', tex_smooth, 0.15, 0), ('shell', tex_chitin, 0.4, 0.05)]):
    m = skin_mat(nm, gen, rough, metal)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.05)
    me = bpy.data.meshes.new('swatch_' + nm); bm.to_mesh(me); bm.free()
    box_uv(me)
    ob = bpy.data.objects.new('swatch_' + nm, me); coll.objects.link(ob)
    me.materials.append(m)
    ob.parent = lib
    ob.location = (i * 0.2, 0, -5)

# ---------------------------------------------------------------- export
parts = [o for o in bpy.data.objects if o.name.startswith('part__')]
if not os.environ.get('PARTS_NOEXPORT'): bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_extras=True, export_apply=True, export_yup=True, use_selection=False)
tri = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
print('PARTS_OK', len(parts), 'faces', tri, 'file', OUT, os.path.getsize(OUT))
