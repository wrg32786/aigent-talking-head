"""Light an extruded brand silhouette using Blender's curve and Cycles APIs.
In: JSON with oriented contours, colour texture and requested finish.
Out: RGBA PNG.
"""
import bpy
import json
from mathutils import Matrix, Vector
from pathlib import Path
import sys

spec = json.loads(Path(sys.argv[-1]).read_text(encoding="utf-8"))
style = spec["style"]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, value, metal, roughness, transmission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (value, value, value, 1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Transmission Weight" if "Transmission Weight" in shader.inputs else "Transmission"].default_value = transmission
    return mat


def disk(name, material, radius, top, depth, bevel, aspect=1):
    bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=radius, depth=depth, location=(0, 0, top-depth/2))
    obj = bpy.context.object
    obj.name = name
    obj.scale.y = aspect
    obj.data.materials.append(material)
    mod = obj.modifiers.new("Rounded rim", "BEVEL")
    mod.width, mod.segments = bevel, 5
    obj.modifiers.new("Flat face normals", "WEIGHTED_NORMAL")


def aim(obj):
    obj.rotation_euler = (-obj.location).to_track_quat("-Z", "Y").to_euler()


def softbox(name, position, size, power):
    lamp = bpy.data.lights.new(name, "AREA")
    lamp.energy, lamp.shape, lamp.size = power, "DISK", size
    obj = bpy.data.objects.new(name, lamp)
    scene.collection.objects.link(obj)
    obj.location = position
    aim(obj)


curve = bpy.data.curves.new("Owner mark contours", "CURVE")
curve.dimensions, curve.fill_mode = "2D", "BOTH"
curve.extrude = .075 if style == "extruded" else .022
curve.bevel_depth = .009 if style == "extruded" else .004
curve.bevel_resolution = 4
for ring in spec["rings"]:
    spline = curve.splines.new("POLY")
    spline.points.add(len(ring)-1)
    for point, (x, y) in zip(spline.points, ring):
        point.co = (x, y, 0, 1)
    spline.use_cyclic_u = True
mark = bpy.data.objects.new("Mark", curve)
scene.collection.objects.link(mark)
face = material("Original face colours", .25, .25, .26)
tree = face.node_tree
# These mark vertices lie in the XY plane at the world origin. Generated
# coordinates on a filled curve use Blender's tessellation bounds.
coords = tree.nodes.new("ShaderNodeNewGeometry")
uv = tree.nodes.new("ShaderNodeVectorMath")
uv.operation = "MULTIPLY_ADD"
uv.inputs[1].default_value = (1/spec["width"], 1/spec["height"], 0)
uv.inputs[2].default_value = (.5, .5, 0)
tree.links.new(coords.outputs["Position"], uv.inputs[0])
texture = tree.nodes.new("ShaderNodeTexImage")
texture.image = bpy.data.images.load(spec["source"])
texture.extension = "EXTEND"
tree.links.new(uv.outputs["Vector"], texture.inputs["Vector"])
tree.links.new(texture.outputs["Color"], tree.nodes.get("Principled BSDF").inputs["Base Color"])
curve.materials.append(face)
if style != "extruded":
    radius = (spec["width"]**2 + spec["height"]**2)**.5 / 2 + .12
    aspect = max(.46, min(1, spec["height"]/spec["width"]+.18))
    base = .045 if spec["light"] else .63
    if style == "glass":
        disk("Polished glass lens", material("Glass", .85, .05, .09, .88), radius+.08, -.055, .19, .085, aspect)
        disk("Smoked reflection", material("Backing", base, .38, .2), radius-.13, -.21, .035, .014, aspect)
    else:
        disk("Metal medallion", material("Brushed silver", .53, .86, .21), radius+.05, -.09, .17, .045, aspect)
        disk("Inset enamel", material("Enamel", base, .23, .28), radius-.02, -.045, .09, .028, aspect)

softbox("Key", (-2.8, 3.5, 4), 3, 360)
softbox("Fill", (3, -.5, 2), 2.5, 155)
softbox("Rim", (-2, -3, .9), 1.5, 250)
scene.world = bpy.data.worlds.new("Studio reflections")
scene.world.use_nodes = True
scene.world.node_tree.nodes.get("Background").inputs[0].default_value = (.38, .38, .38, 1)
bpy.ops.object.camera_add(location=(2.15, -1.55, 6))
scene.camera = bpy.context.object
back = scene.camera.location.normalized()
right = Vector((0, 1, 0)).cross(back).normalized()
scene.camera.rotation_euler = Matrix((right, back.cross(right), back)).transposed().to_euler()
scene.camera.data.type = "ORTHO"
scene.camera.data.ortho_scale = 2.55 if style == "extruded" else 2*radius+.48
scene.render.engine = "CYCLES"
scene.cycles.samples, scene.cycles.device = 48, "CPU"
scene.cycles.use_denoising = False
scene.render.resolution_x = scene.render.resolution_y = 640
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = spec["output"]
bpy.ops.render.render(write_still=True)
