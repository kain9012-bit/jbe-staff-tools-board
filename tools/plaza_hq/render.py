import bpy, math, sys
from mathutils import Vector
glb, out, cam = sys.argv[sys.argv.index('--')+1:sys.argv.index('--')+4]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
sc=bpy.context.scene
sc.render.engine='CYCLES'; sc.cycles.samples=24; sc.cycles.device='CPU'; sc.cycles.use_denoising=True
sc.render.resolution_x=960; sc.render.resolution_y=540
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True
nt=w.node_tree; sky=nt.nodes.new('ShaderNodeTexSky'); 
try: sky.sky_type='HOSEK_WILKIE'
except: pass
sky.sun_direction=(0.3,-0.6,0.7)
nt.links.new(sky.outputs[0], nt.nodes['Background'].inputs[0]); nt.nodes['Background'].inputs[1].default_value=1.0
s=bpy.data.lights.new('sun','SUN'); s.energy=4; so=bpy.data.objects.new('sun',s); sc.collection.objects.link(so); so.rotation_euler=(math.radians(40),0,math.radians(30))
g=bpy.data.meshes.new('g'); g.from_pydata([(-300,-300,0),(300,-300,0),(300,300,0),(-300,300,0)],[],[(0,1,2,3)]); go=bpy.data.objects.new('g',g); sc.collection.objects.link(go)
gm=bpy.data.materials.new('gm'); gm.use_nodes=True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(0.35,0.33,0.3,1); g.materials.append(gm)
cd=bpy.data.cameras.new('c'); cd.lens=30; co=bpy.data.objects.new('c',cd); sc.collection.objects.link(co); sc.camera=co
px,py,pz,tx,ty,tz=[float(v) for v in cam.split(',')]
co.location=(px,py,pz); d=Vector((tx,ty,tz))-Vector((px,py,pz)); co.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
sc.render.filepath=out; bpy.ops.render.render(write_still=True)
