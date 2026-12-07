"""blender -b models/wood-living.blend -P scripts/render-fixed-views.py -- <view> [mood]"""
import math
import sys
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
def render(mood):
    if only and mood != only:
        return
    assert projection() == reference, 'A structural landmark moved'
    extension = 'png' if view == 'overview' else 'jpg'
    scene.render.filepath = str(root / 'assets/renders' / f'{view}-{mood}.{extension}')
    bpy.ops.render.render(write_still=True)

if view == 'room4':
    light = bpy.data.lights.new('룸4 간접광', 'AREA')
    light.energy, light.shape, light.size = 75, 'DISK', 1.1
    fixture = bpy.data.objects.new(light.name, light)
    scene.collection.objects.link(fixture)
    fixture.location = (-1.25, 1.16, 2.58)
render('warm')
clay = finish('모델 확인용 무채색', (.60, .59, .56), .85)
for slot, material, obj in slots:
    if obj.name != 'CAD 26' and material != bpy.data.materials['창 유리'] and not (view == 'overview' and obj.name == 'cut'):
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


blue = finish('블루 직물', (.018, .068, .185), .85)
for slot, material, obj in slots:
    if obj in sofa and material and 'wood' not in material.name.lower():
        slot.material = blue
if view in ('detail', 'window', 'room4'):
    cool_wall = finish('쿨 그레이 벽', (.54, .63, .69), .90)
    for slot, material, obj in slots:
        if material == bpy.data.materials['따뜻한 회벽']:
            slot.material = cool_wall
product_palette(
    recolored('brushed honey oak', '라이트 그레이 애시', (.40, .43, .46), (.69, .72, .74)),
    recolored('espresso woven suede', '코발트 블루 패드', (.016, .065, .24), (.047, .18, .49)),
)
render('blue')

night_wall = finish('웜 차콜 벽', (.125, .113, .108), .91)
night_sofa = finish('차콜 소파', (.046, .042, .041), .74)
for slot, material, obj in slots:
    if obj in sofa:
        slot.material = night_sofa
    elif material == bpy.data.materials['따뜻한 회벽']:
        slot.material = night_wall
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
            obj.data.color = (1, .55, .28)
if view == 'overview':
    for anchor in ('룸 1 킹사이즈 침대', '룸 2 싱글 침대', '룸 3 싱글 침대', '식탁', '세면대'):
        obj = bpy.data.objects[anchor]
        center = sum((obj.matrix_world @ Vector(c) for c in obj.bound_box), Vector()) / 8
        lamp = bpy.data.lights.new(anchor + ' 간접조명', 'AREA')
        lamp.energy, lamp.shape, lamp.size = 32, 'DISK', 1.25
        lamp.color = (1, .62, .37)
        fixture = bpy.data.objects.new(lamp.name, lamp)
        scene.collection.objects.link(fixture)
        fixture.location = (center.x, center.y, 2.60)
render('modern-night')
