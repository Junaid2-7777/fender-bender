"""Build the original Fender Bender meshes with Blender's Python runtime.

Run Blender in the project directory with `--background --python tools/generate-models.py`.
The Blender origin is the footprint center, and local -Y is the vehicle nose.
"""

from math import cos, pi, radians, sin
from pathlib import Path

import bpy


OUTPUT = Path(__file__).resolve().parents[1] / "public" / "models"


def material(name, rgb, roughness=0.68, metallic=0.0):
    result = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    result.use_nodes = True
    result.diffuse_color = (*rgb, 1)
    shader = result.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return result


PAINT = material("Paint", (0.42, 0.20, 0.07), 0.36, 0.08)
GLASS = material("Tinted glass", (0.045, 0.085, 0.098), 0.31)
RUBBER = material("Tire rubber", (0.036, 0.041, 0.044), 0.86)
TRIM = material("Graphite trim", (0.083, 0.091, 0.096), 0.77)
ALLOY = material("Satin alloy", (0.40, 0.44, 0.40), 0.44, 0.38)
CREAM = material("Ivory insert", (0.70, 0.68, 0.54), 0.65)
WOOD = material("Slat wood", (0.34, 0.24, 0.12), 0.88)
LAMP = material("Warm lens", (0.88, 0.76, 0.46), 0.42)
RED = material("Tail lens", (0.51, 0.065, 0.038), 0.43)
LEAVES = material("Sage leaves", (0.15, 0.28, 0.15), 0.95)
LIGHT_LEAVES = material("Olive leaves", (0.25, 0.37, 0.17), 0.98)
BARK = material("Bark", (0.21, 0.15, 0.10), 0.93)


def finish(obj, name, surface, bevel=0.0):
    obj.name = name
    obj.data.materials.append(surface)
    if bevel:
        modifier = obj.modifiers.new("Pressed edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        modifier.affect = "EDGES"
        modifier.harden_normals = True
        normals = obj.modifiers.new("Panel normals", "WEIGHTED_NORMAL")
        normals.keep_sharp = True
    return obj


def box(name, dimensions, location, surface, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, name, surface, bevel)


def cylinder(name, radius, depth, location, surface, rotation=(0, 0, 0), vertices=20):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=location, rotation=rotation)
    return finish(bpy.context.object, name, surface, min(depth * 0.2, radius * 0.14))


def shell(name, stations, surface, bevel):
    vertices = []
    for y, half_width, bottom, top in stations:
        vertices.extend((
            (-half_width * 0.82, y, bottom),
            (-half_width, y, bottom + (top - bottom) * 0.23),
            (-half_width * 0.98, y, top - (top - bottom) * 0.22),
            (-half_width * 0.76, y, top),
            (half_width * 0.76, y, top),
            (half_width * 0.98, y, top - (top - bottom) * 0.22),
            (half_width, y, bottom + (top - bottom) * 0.23),
            (half_width * 0.82, y, bottom),
        ))
    count = len(stations) * 8
    faces = [tuple(reversed(range(8))), tuple(range(count - 8, count))]
    for offset in range(0, count - 8, 8):
        for edge in range(8):
            following = (edge + 1) % 8
            faces.append((offset + edge, offset + following, offset + 8 + following, offset + 8 + edge))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return finish(obj, name, surface, bevel)


def wheel(side, axle, half_width, radius, tire_width, front=False):
    x = side * (half_width - tire_width * 0.49)
    group = bpy.data.objects.new(f"wheel_{'front' if front else 'rear'}_{'left' if side < 0 else 'right'}", None)
    bpy.context.collection.objects.link(group)
    group.location = (x, axle, radius)
    turn = (0, radians(90), 0)
    tire = cylinder("Sidewall", radius, tire_width, (0, 0, 0), RUBBER, turn)
    rim = cylinder("Rim", radius * 0.66, 0.036, (side * tire_width * 0.49, 0, 0), ALLOY, turn, 18)
    inset = cylinder("Deep rim", radius * 0.48, 0.021, (side * tire_width * 0.55, 0, 0), TRIM, turn, 18)
    hub = cylinder("Hub", radius * 0.24, 0.029, (side * tire_width * 0.57, 0, 0), ALLOY, turn, 12)
    for part in (tire, rim, inset, hub):
        part.parent = group
    for spoke in range(5):
        angle = 2 * pi * spoke / 5
        item = box("Pressed spoke", (0.016, radius * 0.33, radius * 0.09), (side * tire_width * 0.57, cos(angle) * radius * 0.33, sin(angle) * radius * 0.33), ALLOY, 0.006)
        item.rotation_euler.x = angle
        item.parent = group


def passenger(length, width, height, style, suv):
    half = width / 2
    nose = -length / 2
    end = length / 2
    radius = 0.36 if suv else 0.30
    belt = height * (0.62 if suv else 0.60)
    floor = radius * 0.72
    boxy = style in {"van", "kei", "utility", "box"}
    long_roof = style in {"wagon", "estate", "touring", "box", "van"}
    sport = style in {"sport", "coupe", "liftback"}
    front_top = 0.66 if boxy else (0.82 if sport else 0.75)
    rear_top = 0.92 if long_roof else (0.73 if sport else 0.78)
    shell("Pressed body", (
        (nose + 0.035, half * 0.83, floor + 0.06, belt - 0.11),
        (nose + length * 0.12, half * 0.95, floor, belt),
        (-length * 0.16, half * 0.98, floor, belt + 0.025),
        (length * 0.12, half * 0.97, floor, belt + 0.007),
        (end - length * 0.11, half * 0.96, floor + 0.02, belt - 0.02),
        (end - 0.03, half * 0.84, floor + 0.07, belt - 0.13),
    ), PAINT, 0.07)
    front_window = nose + length * (0.22 if boxy else 0.29)
    front_roof = nose + length * (0.33 if boxy else 0.46 if sport else 0.41)
    rear_roof = nose + length * (0.80 if long_roof else 0.69 if sport else 0.72)
    rear_window = nose + length * (0.91 if long_roof else 0.86 if sport else 0.84)
    roof = height * (0.93 if sport else 1.0)
    shell("Window band", (
        (front_window, half * front_top * 0.90, belt - 0.025, belt + 0.025),
        (front_roof, half * front_top, belt - 0.01, roof - 0.045),
        (rear_roof, half * rear_top, belt - 0.01, roof - 0.055),
        (rear_window, half * rear_top * 0.95, belt - 0.01, belt + 0.04),
    ), GLASS, 0.055)
    shell("Roof panel", (
        (front_roof - 0.055, half * front_top * 0.81, roof - 0.12, roof - 0.056),
        (front_roof + 0.02, half * front_top * 0.88, roof - 0.10, roof),
        (rear_roof - 0.04, half * rear_top * 0.89, roof - 0.10, roof - 0.009),
        (rear_roof + 0.04, half * rear_top * 0.80, roof - 0.12, roof - 0.056),
    ), PAINT, 0.028)
    for side in (-1, 1):
        box("Door sill", (0.10, length * 0.49, 0.075), (side * half * 0.93, length * 0.012, floor + 0.018), TRIM, 0.016)
        box("Door mirror", (0.16, 0.20, 0.08), (side * (half - 0.08), front_roof - 0.11, belt + 0.13), PAINT, 0.037)
        box("Mirror glass", (0.12, 0.025, 0.042), (side * (half - 0.08), front_roof - 0.011, belt + 0.135), ALLOY, 0.009)
        box("Pillar", (0.045, 0.083, (roof - belt) * 0.78), (side * half * 0.77, (front_roof + rear_roof) / 2, (roof + belt) / 2 - 0.02), TRIM, 0.012)
        if suv or long_roof:
            box("Roof rail", (0.043, (rear_roof - front_roof) * 0.8, 0.062), (side * half * 0.47, (front_roof + rear_roof) / 2, roof - 0.012), TRIM, 0.009)
        box("Headlamp", (width * 0.21, 0.11, 0.11), (side * half * 0.63, nose + 0.065, belt - 0.18), LAMP, 0.043)
        box("Rear lens", (width * 0.19, 0.115, 0.112), (side * half * 0.64, end - 0.059, belt - 0.17), RED, 0.028)
        wheel(side, -length * 0.29, half, radius, 0.23 if suv else 0.18, True)
        wheel(side, length * 0.29, half, radius, 0.23 if suv else 0.18)
    box("Front intake", (width * 0.48, 0.091, 0.14), (0, nose + 0.056, belt - 0.24), TRIM, 0.045)
    box("Rear lower bumper", (width * 0.76, 0.14, 0.11), (0, end - 0.07, floor + 0.15), TRIM, 0.035)
    box("Rear number plate", (0.37, 0.025, 0.12), (0, end + 0.004, belt - 0.27), CREAM, 0.015)


def truck(style):
    half = 1.13
    nose = -2.75
    end = 2.75
    bonnet = style == "bonnet"
    cab_front = -1.72 if bonnet else -2.63
    cab_back = 0.48 if style == "tow" else -0.12
    roof = 2.70 if style == "day" else 2.91
    shell("Tapered main frame", (
        (nose + 0.01, 0.82, 0.34, 0.72),
        (nose + 0.26, 0.88, 0.34, 0.72),
        (0.65, 0.88, 0.34, 0.72),
        (1.78, 0.70, 0.34, 0.69),
        (end - 0.03, 0.28, 0.37, 0.63),
    ), TRIM, 0.065)
    box("Cab lower", (2.24, cab_back - cab_front, 0.83), (0, (cab_front + cab_back) / 2, 1.15), PAINT, 0.22)
    if bonnet:
        box("Power bonnet", (1.78, 1.40, 0.69), (0, -2.00, 1.20), PAINT, 0.15)
    shell("Cab glazing", ((cab_front + 0.03, 0.97, 1.52, 2.27), (cab_front + 0.26, 0.96, 1.53, roof - 0.10), (cab_back - 0.11, 0.98, 1.53, roof - 0.13), (cab_back, 0.79, 1.56, 2.22)), GLASS, 0.10)
    box("Cab roof", (1.82, cab_back - cab_front - 0.35, 0.21), (0, (cab_front + cab_back) / 2 + 0.09, roof - 0.11), PAINT, 0.105)
    box("Grille", (1.38, 0.14, 0.42), (0, nose + 0.1, 1.17), TRIM, 0.070)
    for index in range(4):
        box("Grille bar", (1.24, 0.024, 0.029), (0, nose + 0.02, 1.03 + index * 0.094), ALLOY, 0.009)
    box("Front bumper", (2.26, 0.22, 0.23), (0, nose + 0.11, 0.68), ALLOY, 0.07)
    box("Fifth wheel plate", (1.39, 1.15, 0.115), (0, 1.40, 0.80), ALLOY, 0.12)
    for side in (-1, 1):
        box("Mirror arm", (0.34, 0.065, 0.065), (side * (half - 0.12), cab_front + 0.39, 1.89), ALLOY, 0.02)
        box("Mirror", (0.12, 0.19, 0.24), (side * (half - 0.06), cab_front + 0.38, 1.94), TRIM, 0.022)
        box("Headlamp", (0.34, 0.12, 0.23), (side * 0.83, nose + 0.123, 0.98), LAMP, 0.05)
        box("Tail light", (0.16, 0.065, 0.15), (side * 0.17, end - 0.014, 0.60), RED, 0.032)
        box("Fuel tank", (0.36, 1.05, 0.32), (side * half * 0.79, 0.34, 0.62), ALLOY, 0.09)
        wheel(side, -1.65, half, 0.46, 0.27, True)
        wheel(side, 1.71, half, 0.46, 0.29)


def trailer(style):
    length = 7.6
    width = 2.35
    half = width / 2
    height = 2.86
    low = style in {"utility", "slat"}
    shell("Tapered trailer frame", (
        (-length / 2, 0.28, 0.55, 0.78),
        (-length * 0.35, 0.85, 0.55, 0.78),
        (length * 0.40, 0.94, 0.55, 0.78),
        (length / 2, 0.81, 0.55, 0.78),
    ), TRIM, 0.06)
    box("Deck", (width, length * 0.90, 0.16), (0, 0.175, 0.88), ALLOY, 0.045)
    if low:
        box("Covered load", (width * 0.92, length * 0.86, 1.40), (0, 0.13, 1.67), PAINT, 0.18)
        if style == "slat":
            for side in (-1, 1):
                for row in range(4):
                    box("Slatted wall", (0.092, 6.65, 0.16), (side * 1.11, 0.14, 1.05 + row * 0.235), WOOD, 0.02)
    else:
        box("Box panels", (width, length * 0.912, height - 0.96), (0, 0.17, (height + 0.96) / 2), PAINT, 0.10)
        box("Rolled roof", (width * 0.96, length * 0.89, 0.13), (0, 0.17, height - 0.05), CREAM if style == "refrigerated" else PAINT, 0.05)
        ribs = 14 if style == "container" else 6 if style in {"panel", "refrigerated"} else 3
        for side in (-1, 1):
            for rib in range(ribs):
                y = -3.15 + (6.5 / (ribs - 1)) * rib
                box("Panel seam", (0.035, 0.057, 1.62), (side * (half - 0.022), y, 1.91), ALLOY if style == "refrigerated" else PAINT, 0.01)
            box("Reflective side strip", (0.024, 6.42, 0.056), (side * (half - 0.008), 0, 1.03), CREAM, 0.01)
        for x in (-0.62, 0.62):
            box("Door", (0.96, 0.085, 1.62), (x * 0.86, length * 0.475, 1.91), PAINT, 0.04)
            box("Door latch bar", (0.052, 0.065, 1.48), (x, length * 0.483, 1.91), ALLOY, 0.016)
    for side in (-1, 1):
        box("Tail light", (0.233, 0.084, 0.145), (side * 0.89, length / 2 - 0.025, 0.75), RED, 0.024)
        wheel(side, length * 0.21, half, 0.41, 0.25)
    box("Tow coupling", (0.21, 0.27, 0.17), (0, -length / 2 + 0.12, 0.59), ALLOY, 0.035)


def foliage(evergreen):
    cylinder("Trunk", 0.14, 2.45, (0, 0, 1.225), BARK, vertices=10)
    if evergreen:
        for index, radius in enumerate((1.30, 1.13, 0.90, 0.62)):
            bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=radius, radius2=0.085, depth=1.55, location=(0, 0, 2.03 + index * 0.52))
            finish(bpy.context.object, "Pine boughs", LIGHT_LEAVES if index % 2 else LEAVES, 0.045)
        return
    for index, (x, y, z, size) in enumerate(((0, 0, 2.99, 1.20), (0.77, 0.0, 2.67, 0.83), (-0.69, 0.23, 2.83, 0.92), (0.08, -0.72, 2.80, 0.84), (0.16, 0.56, 3.20, 0.86))):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=size, location=(x, y, z))
        bpy.context.object.rotation_euler.z = index * 0.48
        finish(bpy.context.object, "Leaf crown", LIGHT_LEAVES if index % 3 == 1 else LEAVES)


def simplify_draw_calls():
    bpy.ops.object.select_all(action="DESELECT")
    batches = {}
    for obj in tuple(bpy.context.scene.objects):
        if obj.type != "MESH":
            continue
        pivot = obj.parent if obj.parent and obj.parent.name.startswith("wheel_front") else None
        mesh_material = obj.data.materials[0]
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        for modifier in tuple(obj.modifiers):
            bpy.ops.object.modifier_apply(modifier=modifier.name)
        obj.select_set(False)
        if obj.parent is not pivot:
            transform = obj.matrix_world.copy()
            obj.parent = pivot
            obj.matrix_world = transform
        batches.setdefault((pivot, mesh_material), []).append(obj)
    for (pivot, mesh_material), objects in batches.items():
        if len(objects) == 1:
            continue
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.join()
        objects[0].name = f"{pivot.name if pivot else 'body'} {mesh_material.name}"
        objects[0].select_set(False)


def export(name, create):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    create()
    simplify_draw_calls()
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / f"{name}.glb"), export_format="GLB", export_apply=True, export_materials="EXPORT")


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    car_shapes = {
        "hatch": (4.12, 1.73, 1.48), "liftback": (4.38, 1.79, 1.38), "sedan": (4.53, 1.82, 1.49),
        "coupe": (4.56, 1.88, 1.36), "wagon": (4.72, 1.83, 1.65), "van": (4.30, 1.90, 1.83),
        "sport": (4.17, 1.88, 1.32), "kei": (3.51, 1.57, 1.59),
    }
    suv_shapes = {
        "estate": (4.83, 1.98, 1.92), "utility": (4.94, 2.02, 2.13), "crossover": (4.61, 1.96, 1.82),
        "touring": (4.97, 2.04, 1.96), "sport": (4.85, 2.03, 1.86), "box": (4.77, 2.02, 2.12),
    }
    for name, shape in car_shapes.items():
        export(f"car-{name}", lambda: passenger(*shape, name, False))
    for name, shape in suv_shapes.items():
        export(f"suv-{name}", lambda: passenger(*shape, name, True))
    for name in ("flat", "bonnet", "day", "tow"):
        export(f"truck-{name}", lambda: truck(name))
    for name in ("panel", "box", "utility", "refrigerated", "container", "slat"):
        export(f"trailer-{name}", lambda: trailer(name))
    export("tree-broadleaf", lambda: foliage(False))
    export("tree-evergreen", lambda: foliage(True))


if __name__ == "__main__":
    main()
