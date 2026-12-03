# Blender scene for Studio motion tracks (kit/motion/blender.mjs runs it headless:
#   blender -b --factory-startup --python scene3d.py -- '<json>'
# json: { kind: "stamp" | "spin", text, color: "#rrggbb", seconds, fps, w, h, out: "<dir>", samples }
# Renders a PNG sequence with a clear background (0001.png ...) with Cycles on the CPU, so it needs no GPU or display.
#   stamp  the word as a thick 3D stamp with a border, flying in tilted and slamming flat, then a slow wobble
#   spin   the word turning a full circle on its vertical axis, like a 3D logo sting
import bpy, sys, json, math

args = json.loads(sys.argv[sys.argv.index('--') + 1])
kind, text = args.get('kind', 'stamp'), str(args.get('text', 'ILLEGAL'))[:24]
fps, secs = int(args.get('fps', 30)), float(args.get('seconds', 1.5))
W, H = int(args.get('w', 800)), int(args.get('h', 400))
col = args.get('color', '#ee3a3f').lstrip('#')
rgb = tuple(int(col[i:i + 2], 16) / 255 for i in (0, 2, 4))
lin = tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb)

sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = int(args.get('samples', 24))
sc.cycles.use_denoising = True
sc.render.film_transparent = True
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100
sc.render.fps = fps
sc.frame_start, sc.frame_end = 1, max(1, round(secs * fps))
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGBA'
sc.render.filepath = args['out'].rstrip('/') + '/'
sc.view_settings.view_transform = 'Standard'

mat = bpy.data.materials.new('ink'); mat.use_nodes = True
nt = mat.node_tree; bsdf = nt.nodes.get('Principled BSDF')
bsdf.inputs['Base Color'].default_value = (*lin, 1)
bsdf.inputs['Roughness'].default_value = 0.35
for k in ('Emission Color', 'Emission'):
    if k in bsdf.inputs: bsdf.inputs[k].default_value = (*lin, 1); break
if 'Emission Strength' in bsdf.inputs: bsdf.inputs['Emission Strength'].default_value = 0.6

bpy.ops.object.text_add(location=(0, 0, 0))
t = bpy.context.object; t.data.body = text
if args.get('font'):
    try: t.data.font = bpy.data.fonts.load(args['font'])
    except Exception as e: print('font', e)
t.data.align_x, t.data.align_y = 'CENTER', 'CENTER'
t.data.extrude, t.data.bevel_depth, t.data.bevel_resolution = 0.12, 0.025, 3
t.data.size = 1.0; t.data.space_character = 1.05
t.data.materials.append(mat)
bpy.ops.object.convert(target='MESH'); t = bpy.context.object
dims = t.dimensions
root = bpy.data.objects.new('root', None); sc.collection.objects.link(root)
t.parent = root
if kind == 'stamp':
    # a rounded border around the word
    bw, bh = dims.x + 0.55, dims.y + 0.5
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0))
    fr = bpy.context.object; fr.scale = (bw, bh, 1); bpy.ops.object.transform_apply(scale=True)
    m = fr.modifiers.new('wire', 'WIREFRAME'); m.thickness = 0.14; m.use_even_offset = True
    b = fr.modifiers.new('bev', 'BEVEL'); b.width = 0.03; b.segments = 2
    s = fr.modifiers.new('sol', 'SOLIDIFY'); s.thickness = 0.14
    fr.data.materials.append(mat); fr.parent = root

cam_d = max(dims.x + 0.9, (dims.y + 0.9) * W / H)
bpy.ops.object.camera_add(location=(0, 0, cam_d * 1.45)); cam = bpy.context.object
cam.data.lens = 50; sc.camera = cam
bpy.ops.object.light_add(type='AREA', location=(-2, -3, 6)); L = bpy.context.object; L.data.energy = 900; L.data.size = 6
L.rotation_euler = (math.radians(30), math.radians(-15), 0)
bpy.ops.object.light_add(type='POINT', location=(3, 2, 3)); P = bpy.context.object; P.data.energy = 300
world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.25

def key(f, rot, scale, loc=(0, 0, 0)):
    root.rotation_euler = tuple(math.radians(a) for a in rot); root.scale = (scale,) * 3; root.location = loc
    root.keyframe_insert('rotation_euler', frame=f); root.keyframe_insert('scale', frame=f); root.keyframe_insert('location', frame=f)

N = sc.frame_end
if kind == 'stamp':
    land = max(2, round(0.22 * fps))
    key(1, (55, -25, -30), 2.8, (0, 0, 1.5))
    key(land, (0, 0, -8), 1.0)
    key(land + 3, (4, 2, -7), 0.95)
    key(land + 7, (0, 0, -8), 1.0)
    key(N, (6, -10, -6), 1.02)
else:
    key(1, (10, 0, 0), 1.0); key(N, (10, 360, 0), 1.0)
    for fc in root.animation_data.action.fcurves if hasattr(root.animation_data.action, 'fcurves') else []:
        for k in fc.keyframe_points: k.interpolation = 'LINEAR'
bpy.ops.render.render(animation=True)
print('STUDIO3D_DONE', N)
