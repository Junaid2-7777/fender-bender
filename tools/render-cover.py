"""Render the original Fender Bender title artwork from the production vehicle meshes.

Run with Blender 5.2 from the project directory:
    blender --background --python tools/render-cover.py
For a smaller composition proof, pass -- --draft --output <proof.png>.
"""

import argparse
import sys
from math import radians
from pathlib import Path
from tempfile import gettempdir

import bpy
from mathutils import Matrix, Vector


PROJECT = Path(__file__).resolve().parents[1]
OUTPUT = PROJECT / "public" / "art" / "cover-diorama.webp"


def linear(value):
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def color(hex_code):
    return tuple(linear(int(hex_code[index:index + 2], 16) / 255) for index in (0, 2, 4))


def material(name, hex_code, roughness=0.73, metallic=0.0, grain=None):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    result.diffuse_color = (*color(hex_code), 1)
    nodes = result.node_tree.nodes
    links = result.node_tree.links
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = result.diffuse_color
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    if grain:
        scale, depth = grain
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = scale
        noise.inputs["Detail"].default_value = 2
        geometry = nodes.new("ShaderNodeNewGeometry")
        links.new(geometry.outputs["Position"], noise.inputs["Vector"])
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.22
        bump.inputs["Distance"].default_value = depth
        links.new(noise.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return result


def finish(obj, name, surface, bevel):
    obj.name = name
    obj.data.materials.append(surface)
    if bevel:
        edges = obj.modifiers.new("Rounded model edges", "BEVEL")
        edges.width = bevel
        edges.segments = 3
        edges.harden_normals = True
        obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    return obj


def block(name, location, dimensions, surface, bevel=0.0, yaw=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.rotation_euler.z = yaw
    return finish(obj, name, surface, bevel)


def cylinder(name, location, radius, length, surface):
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=radius, depth=length, location=location)
    return finish(bpy.context.object, name, surface, min(radius * 0.2, 0.018))


def slab(name, outline, bottom, top, surface, bevel):
    count = len(outline)
    vertices = [(x, y, z) for z in (bottom, top) for x, y in outline]
    faces = [tuple(reversed(range(count))), tuple(range(count, 2 * count))]
    for index in range(count):
        following = (index + 1) % count
        faces.append((index, following, following + count, index + count))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return finish(obj, name, surface, bevel)


def place_model(filename, location, dimensions, yaw=0.0, paint=None):
    previous = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(PROJECT / "public" / "models" / filename))
    imported = set(bpy.data.objects) - previous
    bpy.context.view_layer.update()
    meshes = [obj for obj in imported if obj.type == "MESH"]
    corners = [obj.matrix_world @ Vector(corner) for obj in meshes for corner in obj.bound_box]
    lower = Vector(tuple(min(corner[axis] for corner in corners) for axis in range(3)))
    upper = Vector(tuple(max(corner[axis] for corner in corners) for axis in range(3)))
    center = (lower + upper) / 2
    center.z = lower.z
    scale = tuple(target / size for target, size in zip(dimensions, upper - lower))
    placement = bpy.data.objects.new(filename.removesuffix(".glb"), None)
    bpy.context.collection.objects.link(placement)
    for obj in imported:
        if obj.parent not in imported:
            obj.parent = placement
    placement.matrix_world = Matrix.Translation(location) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Diagonal((*scale, 1)) @ Matrix.Translation(-center)
    if paint:
        for obj in meshes:
            for slot in obj.material_slots:
                if slot.material and slot.material.name.partition(".")[0] == "Paint":
                    slot.material = paint
    return placement


def area(name, location, target, power, temperature, size):
    light = bpy.data.lights.new(name, "AREA")
    light.shape = "DISK"
    light.size = size
    light.energy = power
    light.use_temperature = True
    light.temperature = temperature
    obj = bpy.data.objects.new(name, light)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def build_scene():
    surfaces = {
        "desk": material("Dark petrol tabletop", "172C36", 0.78, grain=(5, 0.008)),
        "base": material("Dark pressed mounting board", "263C46", 0.81, grain=(8, 0.007)),
        "edge": material("Ivory mounting lamination", "8D8B72", 0.81),
        "road": material("Miniature petrol asphalt", "3B5360", 0.9, grain=(7, 0.013)),
        "concrete": material("Concrete pavement", "AFA68C", 0.9, grain=(9, 0.014)),
        "curb": material("Light curb stones", "CAC0A5", 0.84, grain=(9, 0.01)),
        "joint": material("Recessed paving joints", "6F7063", 0.95),
        "yellow": material("Ochre street paint", "D1A34D", 0.77),
        "teal": material("Weathered petrol garage", "3B6267", 0.87, grain=(10, 0.008)),
        "slate": material("Slated garage roof", "374951", 0.85, grain=(12, 0.01)),
        "door": material("Brushed blue shutters", "51767D", 0.61, 0.15),
        "fascia": material("Ivory plaster fascia", "B6AD91", 0.83),
        "metal": material("Cast graphite street furniture", "233A45", 0.52, 0.2),
        "copper": material("Fired clay and copper", "A97350", 0.81),
        "soil": material("Planter soil", "464735", 0.91, grain=(10, 0.023)),
    }

    block("Open dark desk", (0, 0, -0.74), (200, 200, 0.4), surfaces["desk"])
    outline = [(-0.2, -9.25), (10.55, -9.25), (11.45, -8.35), (11.45, 8.73),
               (10.4, 10.02), (1.9, 10.02), (0.26, 8.86), (-1.64, -7.95)]
    slab("Cutaway display board", outline, -0.54, -0.197, surfaces["base"], 0.107)
    slab("Cut edge highlight", outline, -0.212, -0.144, surfaces["edge"], 0.025)
    slab("Asphalt veneer", outline, -0.152, 0.0, surfaces["road"], 0.08)

    block("Continuous cut sidewalk", (8.39, 0.37, 0.068), (4.3, 18.93, 0.162), surfaces["joint"], 0.036)
    for index in range(14):
        y = -8.48 + index * 1.32
        curb_surface = surfaces["curb"] if index % 5 else surfaces["concrete"]
        block(f"Rounded curb {index + 1}", (6.18, y, 0.095), (0.22, 1.296, 0.19), curb_surface, 0.034)
        block(f"Sidewalk slab {index + 1}", (7.55, y, 0.077), (2.51, 1.304, 0.16), surfaces["concrete"], 0.025)

    for x in (3.65, 5.95):
        for y in (-3.32, 3.32):
            block("Parking mouth stripe", (x, y, 0.012), (0.105, 0.96, 0.017), surfaces["yellow"], 0.011)
            corner_shift = 0.30 if x < 5 else -0.30
            arm_shift = 0.43 if y < 0 else -0.43
            block("Parking stripe corner", (x + corner_shift, y + arm_shift, 0.012), (0.62, 0.105, 0.017), surfaces["yellow"], 0.011)
    for y in (-7.5, -0.05, 7.72):
        block("Gutter grate pocket", (5.98, y, 0.014), (0.18, 0.53, 0.018), surfaces["metal"], 0.015)
        for index in range(4):
            block("Gutter grate bar", (5.98, y - 0.16 + index * 0.11, 0.025), (0.16, 0.017, 0.012), surfaces["joint"], 0.004)

    build_garage(surfaces)
    street_furniture(surfaces)

    yellow = material("Butter-yellow hatch paint", "F1B836", 0.32, 0.10)
    yellow.node_tree.nodes.get("Principled BSDF").inputs["Coat Weight"].default_value = 0.14
    blue = material("Desaturated estate blue", "648B9F", 0.42, 0.06)
    cream = material("Warm ivory compact", "DCD0AD", 0.45, 0.06)
    place_model("car-wagon.glb", (4.92, -6.15, 0.032), (1.9, 4.52, 1.54), paint=blue)
    place_model("car-kei.glb", (4.97, 6.18, 0.032), (1.66, 3.46, 1.63), paint=cream)
    hatch = place_model("car-hatch.glb", (3.92, 0.12, 0.031), (1.82, 4.18, 1.47), radians(-23), yellow)
    for obj in hatch.children_recursive:
        if obj.name.startswith("wheel_front") and obj.type == "EMPTY":
            obj.rotation_euler.z -= radians(12)


def build_garage(surfaces):
    block("Garage walls", (9.78, 2.38, 1.41), (3.06, 8.17, 2.52), surfaces["teal"], 0.105)
    block("Garage roof slab", (9.72, 2.38, 2.77), (3.43, 8.51, 0.24), surfaces["slate"], 0.085)
    block("Service annex", (9.83, -3.79, 1.03), (2.92, 3.94, 1.72), surfaces["teal"], 0.074)
    block("Annex roof edging", (9.79, -3.79, 1.94), (3.13, 4.06, 0.18), surfaces["fascia"], 0.041)
    block("Painted garage fascia", (8.12, 2.38, 2.51), (0.14, 8.0, 0.27), surfaces["fascia"], 0.032)
    for y in (0.46, 3.77):
        block("Recessed garage opening", (8.234, y, 1.14), (0.11, 2.78, 1.99), surfaces["metal"], 0.069)
        block("Painted roller shutter", (8.166, y, 1.15), (0.08, 2.51, 1.81), surfaces["door"], 0.035)
        for slat in range(11):
            block("Roller shutter rib", (8.111, y, 0.387 + slat * 0.153), (0.032, 2.46, 0.025), surfaces["slate"], 0.007)
        block("Concrete loading sill", (8.08, y, 0.18), (0.46, 2.8, 0.068), surfaces["curb"], 0.022)
    block("Annex service door", (8.33, -3.73, 0.88), (0.11, 1.16, 1.42), surfaces["copper"], 0.047)
    block("Service door handle", (8.257, -3.51, 0.87), (0.06, 0.17, 0.033), surfaces["metal"], 0.008)
    for index in range(4):
        block("Raised roof seam", (9.73, -0.44 + index * 1.62, 2.903), (3.1, 0.035, 0.029), surfaces["teal"], 0.009)
    block("Roof vent base", (10.08, 4.09, 3.02), (1.03, 0.72, 0.28), surfaces["door"], 0.038)
    block("Roof vent cap", (10.08, 4.09, 3.19), (1.19, 0.87, 0.10), surfaces["slate"], 0.033)


def street_furniture(surfaces):
    lens = material("Warm lamppost lens", "E4AE69", 0.36)
    shader = lens.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Emission Color"].default_value = (*color("F6BD6E"), 1)
    shader.inputs["Emission Strength"].default_value = 0.9

    for y in (-3.92, 4.92):
        cylinder("Lamppost foot", (6.72, y, 0.24), 0.15, 0.15, surfaces["metal"])
        cylinder("Cast lamppost", (6.72, y, 1.58), 0.056, 2.75, surfaces["metal"])
        block("Lamppost cantilever", (6.48, y, 2.92), (0.56, 0.085, 0.089), surfaces["metal"], 0.039)
        block("Lamp shade", (6.21, y, 2.89), (0.27, 0.37, 0.15), surfaces["metal"], 0.042)
        block("Warm lamp lens", (6.21, y, 2.807), (0.207, 0.294, 0.031), lens, 0.024)
        area("Low local lamplight", (6.21, y, 2.77), (5.12, y, 0), 14, 2900, 0.25)

    for y in (-7.28, 7.77):
        block("Fired-clay planter", (7.32, y, 0.37), (1.20, 1.51, 0.43), surfaces["copper"], 0.105)
        block("Inset soil", (7.32, y, 0.592), (1.02, 1.32, 0.06), surfaces["soil"], 0.052)
        place_model("tree-broadleaf.glb", (7.32, y, 0.609), (1.85, 1.89, 2.52), radians(y * 15))

    for y in (-1.67, 1.99, 5.65):
        cylinder("Curb protection post", (7.77, y, 0.46), 0.073, 0.60, surfaces["metal"])
        cylinder("Ochre reflective post cap", (7.77, y, 0.758), 0.073, 0.065, surfaces["yellow"])

    block("Concrete service step", (8.07, -3.71, 0.23), (0.48, 1.25, 0.135), surfaces["curb"], 0.029)
    for index in range(3):
        block("Rear alley staircase", (9.6, 6.45 + index * 0.44, 0.15 + index * 0.095), (1.27, 0.54, 0.14 + index * 0.18), surfaces["concrete"], 0.04)


def render(options):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24 if options.draft else 72
    scene.cycles.use_denoising = True
    scene.cycles.adaptive_threshold = 0.055 if options.draft else 0.025
    scene.cycles.max_bounces = 7

    world = bpy.data.worlds.new("Cool room spill")
    world.use_nodes = True
    world.node_tree.nodes.get("Background").inputs[0].default_value = (*color("7895AF"), 1)
    world.node_tree.nodes.get("Background").inputs[1].default_value = 0.29
    scene.world = world
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    area("Warm desk lamp", (2.35, -6.55, 10.7), (4.75, 0, 0), 2400, 4280, 4.5)
    area("Cool broad fill", (10.8, 5.95, 11.2), (6, 0, 0), 1400, 7500, 8.0)
    area("Warm edge light", (13.2, 4.65, 7.5), (7.6, 1.25, 1.1), 480, 4750, 4.4)

    target = Vector((-0.29, 3.27, 0.24))
    camera = bpy.data.cameras.new("Diorama camera")
    camera.type = "ORTHO"
    camera.ortho_scale = 34.5
    view = bpy.data.objects.new("Diorama camera", camera)
    bpy.context.collection.objects.link(view)
    view.location = target + Vector((-13.9, -22.0, 31.6))
    view.rotation_euler = (target - view.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = view

    scene.render.resolution_x = 1008 if options.draft else 1680
    scene.render.resolution_y = 567 if options.draft else 945
    scene.render.resolution_percentage = 100
    output = options.output or (Path(gettempdir()) / "fender-cover-proof.png" if options.draft else OUTPUT)
    output = output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    scene.render.image_settings.file_format = "PNG" if output.suffix.lower() == ".png" else "WEBP"
    scene.render.image_settings.quality = 88
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = str(output)
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--draft", action="store_true")
    parser.add_argument("--output", type=Path)
    render(parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []))
