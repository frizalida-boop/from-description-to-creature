# Renders a clay contact sheet of an npcs.glb for checking the sculpt.
# Run: blender --background --factory-startup --python tools/render_npcs.py -- <glb> <out.png> [views e.g. side,q] [ids]
import bpy, sys, math, os
import numpy as np
from mathutils import Vector, Matrix
a = sys.argv[sys.argv.index('--') + 1:]
glb, out = a[0], a[1]; views = (a[2] if len(a) > 2 else 'side,q').split(','); ids = set(a[3].split(',')) if len(a) > 3 and a[3] else None
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
sc = bpy.context.scene
arms = sorted([o for o in bpy.data.objects if o.name.startswith('npc__') and (not ids or o.name[5:] in ids)], key=lambda o: o.name)
tops = {}
for o in bpy.data.objects:
    if o.name.startswith('npc__'):
        t = o
        while t.parent: t = t.parent
        tops[o.name] = t
sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading
sh.light = 'MATCAP'; sh.color_type = 'SINGLE'; sh.single_color = (0.8, 0.76, 0.72)
try: sh.studio_light = 'clay_studio.exr'
except Exception as ex: print('MATCAPS', [l.name for l in bpy.context.preferences.studio_lights if l.type == 'MATCAP'])
sh.show_cavity = True; sh.cavity_type = 'BOTH'; sh.cavity_ridge_factor = 1.4; sh.cavity_valley_factor = 1.4
sh.show_shadows = False
W, H = int(os.environ.get('RW', 420)), int(os.environ.get('RH', 340))
sc.render.resolution_x = W; sc.render.resolution_y = H
sc.render.film_transparent = False
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'
co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
tiles = []
tmp = out + '.tmp.png'
for o in arms:
    for n, t in tops.items():
        for x in [t] + list(t.children_recursive): x.hide_render = (n != o.name)
    t = tops[o.name]
    row = []
    for v in views:
        t.rotation_mode = 'XYZ'
        t.rotation_euler = (0, 0, {'side': math.radians(-90), 'q': math.radians(-35), 'front': 0, 'back': math.pi}[v])
        bpy.context.view_layer.update()
        pts = []
        for x in t.children_recursive:
            if x.type == 'MESH':
                pts += [x.matrix_world @ Vector(c) for c in x.bound_box]
        mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
        c = (mn + mx) / 2
        el = math.radians(8 if v != 'q' else 18)
        d = Vector((0, -math.cos(el), math.sin(el)))
        co.location = c + d * 10
        co.rotation_euler = (math.pi / 2 - el, 0, 0)
        cam.ortho_scale = max(mx.x - mn.x, (mx.z - mn.z) * W / H) * 1.12
        sc.render.filepath = tmp
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(tmp); px = np.array(img.pixels[:]).reshape(H, W, 4); bpy.data.images.remove(img)
        row.append(px)
    tiles.append(np.concatenate(row, 1))
cols = max(1, int(math.ceil(math.sqrt(len(tiles) / len(views) * 1.3 / 1.0)))) if len(views) == 1 else max(1, int(math.ceil(math.sqrt(len(tiles) * 0.6))))
rows = int(math.ceil(len(tiles) / cols))
th, tw = tiles[0].shape[:2]
sheet = np.ones((rows * th, cols * tw, 4))
for i, tl in enumerate(tiles):
    r, cc = i // cols, i % cols
    sheet[(rows - 1 - r) * th:(rows - r) * th, cc * tw:(cc + 1) * tw] = tl
img = bpy.data.images.new('sheet', cols * tw, rows * th)
img.pixels = sheet.ravel().tolist(); img.filepath_raw = out; img.file_format = 'PNG'; img.save()
os.remove(tmp)
print('RENDERED', out, len(tiles))
