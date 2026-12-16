"""blender -b <layout.blend> -P scripts/render-fixed-views.py -- <view> [mood] [--high-res]"""
import math
import sys
from contextlib import contextmanager
from pathlib import Path

import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

scene = bpy.context.scene
root = Path(bpy.data.filepath).resolve().parent.parent
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
view = args[0] if args else 'living'
only = args[1] if len(args) > 1 else None
if view not in ('overview', 'living', 'detail', 'window', 'room4'):
    raise ValueError(f'Unknown camera: {view}')
scene.camera = bpy.data.objects["거실 전체 · 기본 뷰"]
living_rotation = scene.camera.rotation_euler.to_quaternion()
scene.camera.data.sensor_fit = 'HORIZONTAL'
scene.camera.data.angle = math.radians(100)
scene.render.resolution_x = 1600
scene.render.resolution_y = 992
scene.render.resolution_percentage = 100
scene.render.use_border = False
scene.render.film_transparent = False
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 96
scene.cycles.samples = 12 if view == 'room4' else 24
scene.cycles.use_denoising = True
if view in ('window', 'room4'):
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_min_samples = 6
    scene.cycles.adaptive_threshold = .045

# Blender coordinates are (browser z, browser x - 1.2151, browser y).
if view in ('detail', 'window', 'room4'):
    poses = {
        'detail': ((1.93, -2.98, 1.10), (3.10, -.27, .40), 2 * math.atan(18 / 41)),
        'window': ((4.15, -2.38, 1.35), (2.70, -.32, .47), math.radians(78)),
        'room4': ((.38, 2.15 - 1.2151, 1.85), (-1.35, 2.38 - 1.2151, .72), math.radians(99)),
    }
    position, target, angle = poses[view]
    camera = scene.camera
    camera.location = position
    camera.rotation_euler = (Vector(target) - Vector(position)).to_track_quat('-Z', 'Y').to_euler()
    camera.data.angle = angle

if view == 'overview':
    # The browser uses a 36-degree vertical lens on a fixed 16:9 canvas.
    camera = scene.camera
    camera.location = (15, 7 - 1.2151, 16)
    camera.rotation_euler = (Vector((0, -1.2151, .4)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
    camera.data.angle = 2 * math.atan(math.tan(math.radians(18)) * 16 / 9)
    bpy.data.objects['거실 천장'].hide_render = True
    scene.render.resolution_y = 900
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'

def finish(name, rgb, roughness):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Roughness'].default_value = roughness
    return material

# Only material slots and lighting may vary across plates. Include every
# mesh corner in the projection check, including glazing and upholstery.
meshes = [o for o in scene.objects if o.type == 'MESH' and not o.hide_render]
if view == 'overview':
    edge = finish('벽 단면', (.025, .026, .027), .85)
    bpy.data.objects['cut'].data.materials[0] = edge
slots = [(slot, slot.material, obj) for obj in meshes for slot in obj.material_slots]
def projection():
    bpy.context.view_layer.update()
    return [tuple(world_to_camera_view(scene, scene.camera, obj.matrix_world @ Vector(c)))
            for obj in meshes for c in obj.bound_box]

reference = projection()
@contextmanager
def window_lighting(mood):
    if view != 'window' or mood == 'clay':
        yield
        return

    # The camera sits just inside the living-room glazing at x=4.55.
    lamps = [o for o in scene.objects if o.type == 'LIGHT']
    visibility = {o: o.hide_render for o in lamps}
    background = next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND')
    strength = background.inputs['Strength']
    previous_strength = strength.default_value
    night = mood == 'modern-night'
    washer = bpy.data.objects['거실 슬레이트 간접등'] if night else None
    old_power = washer.data.energy if washer else None
    light = bpy.data.lights.new('창가 천장등' if night else '거실 창 개구부', 'SPOT' if night else 'AREA')
    source = bpy.data.objects.new(light.name, light)
    scene.collection.objects.link(source)
    try:
        for lamp in lamps:
            lamp.hide_render = True
        strength.default_value = .008 if night else .12
        if night:
            washer.hide_render = False
            washer.data.energy = 185
            # Same ceiling spot and aim as the interactive scene, in Blender coordinates.
            source.location = (4.12, -3.0151, 2.55)
            direction = (.30, 0, -1.90)
            light.energy, light.color = 55, (1, .75, .52)
            light.spot_size, light.spot_blend = math.radians(85), .9
        else:
            source.location = (4.53, -2.165, 1.26)
            direction = (-1, 0, 0)
            light.shape, light.size, light.size_y = 'RECTANGLE', 3.34, 1.99
            light.energy, light.color = (510, (1, .88, .75)) if mood == 'warm' else (640, (1, .95, .88))
        source.rotation_euler = Vector(direction).to_track_quat('-Z', 'Y').to_euler()
        yield
    finally:
        bpy.data.objects.remove(source, do_unlink=True)
        bpy.data.lights.remove(light)
        strength.default_value = previous_strength
        if washer:
            washer.data.energy = old_power
        for lamp, hidden in visibility.items():
            lamp.hide_render = hidden


def render(mood):
    if only and mood != only:
        return
    assert projection() == reference, 'A structural landmark moved'
    extension = 'png' if view == 'overview' else 'jpg'
    scene.render.filepath = str(root / 'assets/renders' / f'{view}-{mood}.{extension}')
    if '--high-res' in args:
        destination = root / 'outputs/renders'
        destination.mkdir(parents=True, exist_ok=True)
        scene.render.filepath = str(destination / f'{mood}-{view}-high-res.{extension}')
        scene.render.resolution_percentage = 150
        scene.render.image_settings.quality = 98
        scene.cycles.use_adaptive_sampling = True
        scene.cycles.adaptive_min_samples = 24
        scene.cycles.adaptive_threshold = .018
    samples = scene.cycles.samples
    if mood == 'blue':
        scene.cycles.samples = 144
    try:
        with window_lighting(mood):
            bpy.ops.render.render(write_still=True)
    finally:
        scene.cycles.samples = samples

if view == 'room4':
    light = bpy.data.lights.new('룸4 간접광', 'AREA')
    light.energy, light.shape, light.size = 75, 'DISK', 1.1
    fixture = bpy.data.objects.new(light.name, light)
    scene.collection.objects.link(fixture)
    fixture.location = (-1.25, 1.16, 2.58)
def daylight_window_material(filename):
    glass = bpy.data.materials['창 유리'].copy()
    nodes = glass.node_tree.nodes
    link = glass.node_tree.links.new
    output = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
    original = output.inputs['Surface'].links[0].from_socket
    ray = nodes.new('ShaderNodeNewGeometry').outputs['Incoming']

    def component(axis):
        dot = nodes.new('ShaderNodeVectorMath')
        dot.operation = 'DOT_PRODUCT'
        dot.inputs[1].default_value = living_rotation @ Vector(axis)
        link(ray, dot.inputs[0])
        return dot.outputs['Value']

    # Anchor the landscape to the living camera's viewing directions so it
    # stays in place as the observer moves to another fixed interior camera.
    depth = component((0, 0, -1))
    uv = nodes.new('ShaderNodeCombineXYZ')
    for i, (axis, coverage, offset) in enumerate([
        ((1, 0, 0), 2.95, -1.31), ((0, 1, 0), 2.74, -1.10)
    ]):
        divide = nodes.new('ShaderNodeMath')
        divide.operation = 'DIVIDE'
        link(component(axis), divide.inputs[0])
        link(depth, divide.inputs[1])
        fit = nodes.new('ShaderNodeMath')
        fit.operation = 'MULTIPLY_ADD'
        link(divide.outputs[0], fit.inputs[0])
        aspect = 1600 / 992 if i else 1
        fit.inputs[1].default_value = coverage * aspect / (2 * math.tan(math.radians(50)))
        fit.inputs[2].default_value = coverage * .5 + offset
        link(fit.outputs[0], uv.inputs[i])
    image = nodes.new('ShaderNodeTexImage')
    image.image = bpy.data.images.load(str(root / 'assets/environments' / filename))
    image.extension = 'EXTEND'
    link(uv.outputs[0], image.inputs['Vector'])
    outside = nodes.new('ShaderNodeEmission')
    outside.inputs['Strength'].default_value = 1.35
    link(image.outputs['Color'], outside.inputs['Color'])
    mix = nodes.new('ShaderNodeMixShader')
    link(nodes.new('ShaderNodeLightPath').outputs['Is Camera Ray'], mix.inputs[0])
    link(original, mix.inputs[1])
    link(outside.outputs[0], mix.inputs[2])
    link(mix.outputs[0], output.inputs['Surface'])
    return glass


if view != 'overview' and only in (None, 'warm'):
    daylight_glass = daylight_window_material('wood-hills-day.jpg')
    for slot, material, obj in slots:
        if material == bpy.data.materials['창 유리']:
            slot.material = daylight_glass
render('warm')
for slot, material, obj in slots:
    if material == bpy.data.materials['창 유리']:
        slot.material = material
clay = finish('모델 확인용 무채색', (.60, .59, .56), .85)
if view == 'living':
    preview_glazing = finish('창 모델링 미리보기', (.69, .73, .74), .52)
for slot, material, obj in slots:
    if view == 'living' and material == bpy.data.materials['창 유리']:
        slot.material = preview_glazing
    elif obj.name != 'CAD 26' and material != bpy.data.materials['창 유리'] and not (view == 'overview' and obj.name == 'cut'):
        slot.material = clay
render('clay')
for slot, material, obj in slots:
    slot.material = material

sofa = set(bpy.data.objects['거실 소파'].children_recursive)
def recolored(source, name, dark, light):
    material = bpy.data.materials[source].copy()
    material.name = name
    ramp = next(node.color_ramp for node in material.node_tree.nodes if node.type == 'VALTORGB')
    ramp.elements[0].color = (*dark, 1)
    ramp.elements[-1].color = (*light, 1)
    return material


def product_palette(body, pad):
    body_ramp = next(node.color_ramp for node in body.node_tree.nodes if node.type == 'VALTORGB')
    grain = recolored('세로결 오크', body.name + ' 세로결',
                      body_ramp.elements[0].color[:3], body_ramp.elements[-1].color[:3])
    for slot, original, obj in slots:
        if obj.name.startswith('CAD ') or obj.name in ('wall tread', 'wall tread pad', 'perch', 'inset cushion'):
            if original == bpy.data.materials['brushed honey oak']:
                slot.material = body
            elif original == bpy.data.materials['세로결 오크']:
                slot.material = grain
            elif original == bpy.data.materials['espresso woven suede']:
                slot.material = pad


def tiled_floor(name, width, height, colors, grout):
    material = finish(name, colors[0], .76)
    nodes = material.node_tree.nodes
    link = material.node_tree.links.new
    position = nodes.new('ShaderNodeNewGeometry').outputs['Position']
    brick = nodes.new('ShaderNodeTexBrick')
    brick.offset = 0
    for key, value in [('Scale', 1), ('Brick Width', width), ('Row Height', height),
                       ('Mortar Size', .0025), ('Color1', (*colors[0], 1)),
                       ('Color2', (*colors[1], 1)), ('Mortar', (*grout, 1))]:
        brick.inputs[key].default_value = value
    link(position, brick.inputs['Vector'])
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    link(brick.outputs['Color'], shader.inputs['Base Color'])
    grain = nodes.new('ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = 125
    link(position, grain.inputs['Vector'])
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .17
    bump.inputs['Distance'].default_value = .001
    link(grain.outputs['Fac'], bump.inputs['Height'])
    link(bump.outputs['Normal'], shader.inputs['Normal'])
    return material


def scanned_surface(material, surface, repeat, dark, light, relief, roughness):
    # Poly Haven scans: R = tonal variation, G = roughness, B = height.
    nodes = material.node_tree.nodes
    link = material.node_tree.links.new
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    mapping = nodes.new('ShaderNodeVectorMath')
    mapping.operation = 'SCALE'
    mapping.inputs['Scale'].default_value = 1 / repeat
    link(nodes.new('ShaderNodeNewGeometry').outputs['Position'], mapping.inputs[0])
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(str(root / 'assets/materials' / (surface+'-surface.jpg')), check_existing=True)
    tex.image.colorspace_settings.name = 'Non-Color'
    tex.projection = 'BOX'
    tex.projection_blend = .12
    link(mapping.outputs[0],tex.inputs['Vector'])
    channels = nodes.new('ShaderNodeSeparateColor')
    link(tex.outputs['Color'], channels.inputs[0])
    tint = nodes.new('ShaderNodeValToRGB')
    for stop,rgb in zip(tint.color_ramp.elements,(dark,light)):
        stop.color = (*rgb,1)
    link(channels.outputs[0],tint.inputs[0])
    link(tint.outputs[0],shader.inputs['Base Color'])
    gloss = nodes.new('ShaderNodeMapRange')
    gloss.inputs['To Min'].default_value, gloss.inputs['To Max'].default_value = roughness
    link(channels.outputs[1], gloss.inputs['Value'])
    link(gloss.outputs[0], shader.inputs['Roughness'])
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value = relief
    bump.inputs['Strength'].default_value = .5
    link(channels.outputs[2],bump.inputs['Height'])
    link(bump.outputs[0],shader.inputs['Normal'])
    return shader


blue = finish('블루 직물', (.018, .068, .185), .85)
for slot, material, obj in slots:
    if obj in sofa and material and 'wood' not in material.name.lower():
        slot.material = blue
product_palette(
    recolored('brushed honey oak', '라이트 그레이 애시', (.40, .43, .46), (.69, .72, .74)),
    recolored('espresso woven suede', '코발트 블루 패드', (.016, .065, .24), (.047, .18, .49)),
)
if only in (None, 'blue'):
    cotto = tiled_floor('테라코타 타일', .36, .36, ((.46, .19, .094), (.65, .33, .17)), (.68, .51, .36))
    lime = finish('라임워시 화이트', (.88, .91, .87), .94)
    aegean = finish('에게해 블루 도장', (.025, .16, .29), .67)
    sage = finish('올리브 그린 도장', (.23, .34, .25), .74)
    for slot, original, obj in slots:
        if original == bpy.data.materials['오크 마루']:
            slot.material = cotto
        elif original == bpy.data.materials['따뜻한 회벽']:
            slot.material = lime
        elif obj.name.startswith(('옷장', '싱크대', '아일랜드 식탁', '식탁 의자', '주방 측면 조리대')):
            slot.material = aegean
        elif obj.name.startswith(('룸 1 킹사이즈 침대', '룸 2 싱글 침대', '룸 3 싱글 침대', '협탁')) and original == bpy.data.materials['brushed honey oak']:
            slot.material = sage
    coast = daylight_window_material('mediterranean-coast-day.jpg')
    curtain = finish('오프화이트 리넨', (.78, .75, .67), .89)
    scanned_surface(cotto, 'cotto', 3.24, (.245,.136,.087), (.45,.273,.178), .004, (.51,.82))
    scanned_surface(lime, 'plaster', 1.65, (.74,.73,.69), (.89,.88,.84), .0013, (.76,.96))
    for material, dark, light in [
        (blue,(.013,.049,.098),(.052,.155,.249)),
        (curtain,(.60,.55,.45),(.88,.84,.73)),
        (bpy.data.materials['코발트 블루 패드'],(.016,.047,.15),(.052,.15,.37))
    ]:
        shader = scanned_surface(material, 'linen', .42, dark, light, .0012, (.72,.94))
        shader.inputs['Sheen Weight'].default_value = .32
    # Thin clear panes admit daylight and preserve the camera-facing landscape.
    nodes = coast.node_tree.nodes
    link = coast.node_tree.links.new
    output = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
    visible = output.inputs['Surface'].links[0].from_socket
    mix = nodes.new('ShaderNodeMixShader')
    link(nodes.new('ShaderNodeLightPath').outputs['Is Shadow Ray'], mix.inputs[0])
    link(visible,mix.inputs[1])
    link(nodes.new('ShaderNodeBsdfTransparent').outputs[0],mix.inputs[2])
    link(mix.outputs[0],output.inputs['Surface'])
    for slot, original, obj in slots:
        if view != 'overview' and original == bpy.data.materials['창 유리']:
            slot.material = coast
        elif obj.name.startswith('curtain'):
            slot.material = curtain
render('blue')
for slot, original, obj in slots:
    slot.material = original

def mineral_finish(name, dark, light, scale, roughness, slabs=False, vertical=False):
    material = finish(name, dark, roughness)
    nodes = material.node_tree.nodes
    link = material.node_tree.links.new
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    position = nodes.new('ShaderNodeNewGeometry').outputs['Position']
    mapping = nodes.new('ShaderNodeVectorMath')
    mapping.operation = 'MULTIPLY'
    mapping.inputs[1].default_value = scale
    link(position, mapping.inputs[0])
    cloud = nodes.new('ShaderNodeTexNoise')
    cloud.inputs['Scale'].default_value = 1
    cloud.inputs['Detail'].default_value = 5
    cloud.inputs['Distortion'].default_value = .32
    link(mapping.outputs[0], cloud.inputs['Vector'])
    tint = nodes.new('ShaderNodeValToRGB')
    for stop, value, rgb in zip(tint.color_ramp.elements, (.29, .71), (dark, light)):
        stop.position = value
        stop.color = (*rgb, 1)
    link(cloud.outputs['Fac'], tint.inputs[0])
    color = tint.outputs[0]
    if slabs:
        uv = position
        if vertical:
            rotate = nodes.new('ShaderNodeVectorRotate')
            rotate.rotation_type = 'X_AXIS'
            rotate.inputs['Angle'].default_value = math.pi / 2
            link(position, rotate.inputs['Vector'])
            uv = rotate.outputs[0]
        brick = nodes.new('ShaderNodeTexBrick')
        brick.offset = .5 if vertical else 0
        for key, value in [('Scale', 1), ('Brick Width', 1.2), ('Row Height', .60),
                           ('Mortar Size', .002), ('Mortar Smooth', .65),
                           ('Mortar', (.012, .014, .016, 1))]:
            brick.inputs[key].default_value = value
        link(uv, brick.inputs['Vector'])
        link(color, brick.inputs['Color1'])
        link(color, brick.inputs['Color2'])
        color = brick.outputs['Color']
    link(color, shader.inputs['Base Color'])
    grain = nodes.new('ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = 195
    link(position, grain.inputs['Vector'])
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .23
    bump.inputs['Distance'].default_value = .0014
    link(grain.outputs['Fac'], bump.inputs['Height'])
    link(bump.outputs['Normal'], shader.inputs['Normal'])
    return material


night_wall = mineral_finish('흑연색 미장', (.045, .046, .049), (.147, .139, .132), (1.9, 1.9, 2.7), .88)
stone = mineral_finish('무광 현무암 바닥', (.044, .047, .051), (.10, .105, .11), (2.8, 4.3, 2), .56, slabs=True)
slate = mineral_finish('층리가 드러나는 흑슬레이트', (.024, .027, .031), (.13, .138, .145), (1.8, 2, 8), .48, slabs=True, vertical=True)
night_sofa = finish('차콜 소파', (.046, .042, .041), .74)
cabinet = finish('무광 흑연 도장', (.055, .054, .052), .67)
for slot, material, obj in slots:
    if obj in sofa:
        slot.material = night_sofa
    elif material == bpy.data.materials['따뜻한 회벽']:
        slot.material = night_wall
    elif material == bpy.data.materials['오크 마루']:
        slot.material = stone
    elif obj.name.startswith(('옷장', '싱크대', '아일랜드 식탁', '주방 측면 조리대')):
        slot.material = cabinet

wall = bpy.data.objects['wall']
wall.data.materials.append(slate)
for polygon in wall.data.polygons:
    center = wall.matrix_world @ polygon.center
    normal = wall.matrix_world.to_3x3().inverted().transposed() @ polygon.normal
    if abs(center.y) < .005 and normal.y < -.99 and .8 < center.x < 4.46:
        polygon.material_index = len(wall.data.materials) - 1
product_palette(
    recolored('brushed honey oak', '차콜 브라운 월넛', (.012, .016, .019), (.044, .049, .056)),
    recolored('espresso woven suede', '웜 토프 패드', (.18, .127, .096), (.32, .237, .18)),
)
bg = next(node for node in scene.world.node_tree.nodes if node.type == 'BACKGROUND')
bg.inputs['Strength'].default_value = .012
for obj in scene.objects:
    if obj.type == 'LIGHT':
        if obj.data.type == 'SUN':
            obj.data.energy = 0
        elif obj.data.type == 'AREA':
            obj.data.energy *= .84
            obj.data.color = (1, .83, .68)
# A concealed linear wall washer casts grazing light along the slate face.
wash = bpy.data.lights.new('거실 슬레이트 간접등', 'AREA')
wash.shape, wash.size, wash.size_y = 'RECTANGLE', 3.38, .045
wash.energy, wash.color = 110, (1, .77, .56)
fixture = bpy.data.objects.new(wash.name, wash)
scene.collection.objects.link(fixture)
fixture.location = (2.68, -.12, 2.66)
fixture.rotation_euler = Vector((0, .21, -1)).to_track_quat('-Z', 'Y').to_euler()
if view == 'overview':
    bg.inputs['Strength'].default_value = .14
    for anchor in ('룸 1 킹사이즈 침대', '룸 2 싱글 침대', '룸 3 싱글 침대', '식탁', '세면대', '벽걸이 TV'):
        obj = bpy.data.objects[anchor]
        center = sum((obj.matrix_world @ Vector(c) for c in obj.bound_box), Vector()) / 8
        lamp = bpy.data.lights.new(anchor + ' 간접조명', 'AREA')
        lamp.energy, lamp.shape, lamp.size = 135, 'DISK', 2.25
        lamp.color = (1, .78, .59)
        fixture = bpy.data.objects.new(lamp.name, lamp)
        scene.collection.objects.link(fixture)
        fixture.location = (center.x, center.y, 2.60)
render('modern-night')
