"""Render the class selector portraits from the production GLB vehicles.

Run with Blender 5.2 or later, for example:
    blender --background --python-exit-code 1 --python tools/render-vehicle-portraits.py
Pass -- --draft --output-dir <directory> for a composition proof.
"""

import argparse
import sys
from math import cos, radians, sin
from pathlib import Path
from runpy import run_path

import bpy
from mathutils import Vector


PROJECT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT = 416, 216
CAMERA_DIRECTION = Vector((-12.0, -6.1, 10.8)).normalized()
WORKSHOP = run_path(str(PROJECT / "tools" / "render-cover.py"))
area = WORKSHOP["area"]
block = WORKSHOP["block"]
color = WORKSHOP["color"]
material = WORKSHOP["material"]
place_model = WORKSHOP["place_model"]
HORIZONTAL_FILL = {"car": 0.58, "suv": 0.68, "truck": 0.90}


def painted(name, tint, roughness=0.37):
    result = material(name, tint, roughness, 0.08)
    result.node_tree.nodes.get("Principled BSDF").inputs["Coat Weight"].default_value = 0.13
    return result


def build_vehicle(mode):
    if mode == "car":
        place_model("car-hatch.glb", (0, 0, 0.028), (1.82, 4.18, 1.47), paint=painted("Butter yellow", "F1B836", 0.32))
        return [(0, 0, 1.82, 4.18, 0)]
    elif mode == "suv":
        place_model("suv-box.glb", (0, 0, 0.028), (2.15, 4.86, 1.92), paint=painted("Petrol teal", "357F6E"))
        return [(0, 0, 2.15, 4.86, 0)]
    else:
        tow_y = -3.55
        hitch_y = tow_y + 2.71
        angle = radians(6)
        cargo_x, cargo_y = -sin(angle) * 4.30, hitch_y + cos(angle) * 4.30
        place_model("truck-bonnet.glb", (0, tow_y, 0.028), (2.48, 5.4, 2.96), paint=painted("Rust cab", "B15B42"))
        place_model("trailer-container.glb", (cargo_x, cargo_y, 0.028),
                    (2.43, 7.35, 2.89), angle, painted("Cobalt cargo", "466D9F", 0.43))
        graphite = material("Coupling steel", "3B4546", 0.51, 0.12)
        block("Visible tow coupling", (-sin(angle) * 0.26, hitch_y + 0.26, 0.56),
              (0.23, 0.89, 0.145), graphite, 0.025, angle)
        return [(0, tow_y, 2.48, 5.4, 0), (cargo_x, cargo_y, 2.43, 7.35, angle)]


def fit_camera(scene, mode):
    bpy.context.view_layer.update()
    points = [obj.matrix_world @ vertex.co for obj in scene.objects if obj.type == "MESH" for vertex in obj.data.vertices]
    orientation = (-CAMERA_DIRECTION).to_track_quat("-Z", "Y")
    right = orientation @ Vector((1, 0, 0))
    up = orientation @ Vector((0, 1, 0))
    horizontal = [right.dot(point) for point in points]
    vertical = [up.dot(point) for point in points]
    aspect = HEIGHT / WIDTH
    scale = max((max(horizontal) - min(horizontal)) / HORIZONTAL_FILL[mode],
                (max(vertical) - min(vertical)) / (aspect * 0.80))
    center_x = (max(horizontal) + min(horizontal)) / 2
    # Keep the lowest tire near the same pixel row across the three class cards.
    center_y = min(vertical) + scale * aspect * 0.365
    center = right * center_x + up * center_y
    camera_data = bpy.data.cameras.new("Elevated side portrait")
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = scale
    camera = bpy.data.objects.new("Elevated side portrait", camera_data)
    bpy.context.collection.objects.link(camera)
    camera.location = center + CAMERA_DIRECTION * 24
    camera.rotation_euler = orientation.to_euler()
    scene.camera = camera


def light_workbench(scene):
    world = bpy.data.worlds.new("Cool workshop spill")
    world.use_nodes = True
    background = world.node_tree.nodes.get("Background")
    background.inputs[0].default_value = (*color("7895AF"), 1)
    background.inputs[1].default_value = 0.29
    scene.world = world
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    area("Warm workbench key", (-4.2, -5.5, 8.9), (0, -0.7, 0.4), 1150, 4280, 5.0)
    area("Cool overhead fill", (4.5, 3.65, 7.7), (0, 0, 0.6), 670, 7500, 8.5)
    area("Warm edge light", (-0.9, 6.8, 5.3), (0, 1.3, 0.75), 320, 4750, 5.0)


def add_contacts(footprints):
    shadow = bpy.data.materials.new("Soft contact shadow")
    shadow.use_nodes = True
    nodes, links = shadow.node_tree.nodes, shadow.node_tree.links
    nodes.clear()
    coordinates = nodes.new("ShaderNodeTexCoord")
    radial = nodes.new("ShaderNodeVectorMath")
    radial.operation = "DISTANCE"
    radial.inputs[1].default_value = (0.5, 0.5, 0)
    links.new(coordinates.outputs["UV"], radial.inputs[0])
    falloff = nodes.new("ShaderNodeValToRGB")
    falloff.color_ramp.interpolation = "EASE"
    inner, edge = falloff.color_ramp.elements
    inner.position, inner.color = 0.14, (0.42, 0.42, 0.42, 1)
    edge.position, edge.color = 0.50, (0, 0, 0, 1)
    links.new(radial.outputs["Value"], falloff.inputs["Fac"])
    transparent = nodes.new("ShaderNodeBsdfTransparent")
    ink = nodes.new("ShaderNodeEmission")
    ink.inputs["Color"].default_value = (*color("081317"), 1)
    mix = nodes.new("ShaderNodeMixShader")
    links.new(falloff.outputs["Color"], mix.inputs[0])
    links.new(transparent.outputs[0], mix.inputs[1])
    links.new(ink.outputs[0], mix.inputs[2])
    output = nodes.new("ShaderNodeOutputMaterial")
    links.new(mix.outputs[0], output.inputs["Surface"])

    for index, (x, y, width, length, yaw) in enumerate(footprints):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(x + 0.10, y + 0.03, 0.002 * index))
        plane = bpy.context.object
        plane.name = "Tire contact shadow"
        plane.scale = (width * 1.68, length * 1.13, 1)
        plane.rotation_euler.z = yaw
        plane.visible_shadow = False
        plane.data.materials.append(shadow)


def render(mode, options):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24 if options.draft else 56
    scene.cycles.adaptive_threshold = 0.045 if options.draft else 0.025
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.render.film_transparent = True
    scene.render.resolution_x = WIDTH
    scene.render.resolution_y = HEIGHT
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 88

    footprints = build_vehicle(mode)
    fit_camera(scene, mode)
    light_workbench(scene)
    add_contacts(footprints)
    scene.render.filepath = str(options.output_dir / f"vehicle-{mode}.webp")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--draft", action="store_true")
    parser.add_argument("--output-dir", type=Path, default=PROJECT / "public" / "art")
    parser.add_argument("--mode", action="append", choices=tuple(HORIZONTAL_FILL))
    options = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    options.output_dir = options.output_dir.resolve()
    options.output_dir.mkdir(parents=True, exist_ok=True)
    for vehicle in options.mode or HORIZONTAL_FILL:
        render(vehicle, options)
