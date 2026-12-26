# 賭けのチップ（chip-me.png・chip-foe.png）を立体で作る。
# 使い方：Blender -b --factory-startup -P tools/chip.py -- 出力フォルダ
import bpy, math, sys
out = sys.argv[sys.argv.index('--') + 1]
lin = lambda h: tuple((c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))) + (1,)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.samples = 64; S.cycles.use_denoising = False
S.render.film_transparent = True; S.render.resolution_x = 384; S.render.resolution_y = 320; S.view_settings.view_transform = 'Standard'
S.world = S.world or bpy.data.worlds.new('w'); S.world.use_nodes = True; bg = S.world.node_tree.nodes.get('Background') or S.world.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value = (.75, .8, .9, 1); bg.inputs[1].default_value = .22

def clay(name, color, rough=.42):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = lin(color); b.inputs['Roughness'].default_value = rough
    n, l = m.node_tree.nodes, m.node_tree.links; t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 60; bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .06; l.new(t.outputs[0], bp.inputs['Height']); l.new(bp.outputs[0], b.inputs['Normal']); return m

def rim(color, spot): # 縁に差し込まれた色の帯（6か所）を、角度で塗り分ける
    m = clay('rim', color); n, l = m.node_tree.nodes, m.node_tree.links; g = n.new('ShaderNodeTexCoord'); s = n.new('ShaderNodeSeparateXYZ'); l.new(g.outputs['Object'], s.inputs[0])
    def f(op, a, b=None):
        x = n.new('ShaderNodeMath'); x.operation = op
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): x.inputs[i].default_value = v
            else: l.new(v, x.inputs[i])
        return x.outputs[0]
    k = f('LESS_THAN', f('FRACT', f('ADD', f('MULTIPLY', f('ARCTAN2', s.outputs[1], s.outputs[0]), 6 / math.tau), 10.2)), .38)
    c = n.new('ShaderNodeMix'); c.data_type = 'RGBA'; c.inputs[6].default_value = lin(color); c.inputs[7].default_value = lin(spot); l.new(k, c.inputs[0]); l.new(c.outputs[2], n['Principled BSDF'].inputs['Base Color']); return m

def disc(r, h, z, mat, bevel):
    bpy.ops.mesh.primitive_cylinder_add(vertices=160, radius=r, depth=h, location=(0, 0, z)); o = bpy.context.object; b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 5; b.limit_method = 'ANGLE'
    for p in o.data.polygons: p.use_smooth = len(p.vertices) == 4
    o.data.materials.append(mat); return o

def light(loc, size, power):
    bpy.ops.object.light_add(type='AREA', location=loc); o = bpy.context.object; o.data.size = size; o.data.energy = power; o.rotation_euler = (-o.location).to_track_quat('-Z', 'Y').to_euler()
light((-2.6, -1.5, 4.2), 1.3, 235); light((3, 2.5, 2.5), 1.6, 80)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam; a = math.radians(48); cam.location = (0, -9 * math.cos(a), 9 * math.sin(a)); cam.rotation_euler = (math.pi / 2 - a, 0, 0); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2.08

for name, color, spot in (('me', '9cc814', 'f4efdf'), ('foe', 'd8452f', 'f4efdf')):
    made = [disc(1, .27, 0, rim(color, spot), .06), disc(.74, .03, .13, clay('groove', '1a1a1c', .6), .01), disc(.7, .03, .138, clay('ring', color), .014), disc(.58, .03, .144, clay('label', 'f4efdf', .6), .008)]
    pts = [(.11, .44), (-.27, -.07), (-.04, -.07), (-.11, -.44), (.27, .07), (.04, .07)] # 中央の稲妻（サイトのアイコンと同じ印）
    me = bpy.data.meshes.new('z'); me.from_pydata([(x, y, 0) for x, y in pts], [], [(0, 1, 2, 5), (5, 2, 3, 4)]); z = bpy.data.objects.new('z', me); S.collection.objects.link(z); z.location.z = .16; s = z.modifiers.new('s', 'SOLIDIFY'); s.thickness = .012; s.offset = 1; me.materials.append(clay('bolt', '17171a')); made.append(z)
    S.render.filepath = f'{out}/chip-{name}.png'; bpy.ops.render.render(write_still=True)
    for o in made: bpy.data.objects.remove(o, do_unlink=True)
