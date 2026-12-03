"""Blender 4.2.23: one original District03 tower, metres Z-up authoring/Y-up GLB.
blender -b --factory-startup --python-exit-code 1 -P design/blender/build_district03_building.py
No external packages, network, src mutations or concept-commit dependency.
"""
import bpy,bmesh,sys,math,json,hashlib,random
from pathlib import Path
from mathutils import Vector,Matrix,Euler
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(Path(__file__).parent))
import district03_bay_source as kit
OUT=ROOT/'design/renders/district03-building'
OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
kit.OUT=OUT
W=17.722927128767097; D=17.236253188567353; H=137.94749998349613
materials=[]
def mat(name,color,rough,metal=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*color,1)
    b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal
    materials.append(m);return m,b
conc,cb=mat('D03 mineral concrete / baked runoff',(.4,.42,.4),.79)
dark,db=mat('D03 anodised frame / smoked glazing edge',(.027,.041,.049),.34,.55)
room,rb=mat('D03 neutral room / opaque mobile glazing',(.3,.3,.3),.31,.12)
glass_sentinel=bpy.data.materials.new('AUTHORING ONLY glazing aperture')
im=bpy.data.images.new('D03 shared mineral runoff trim 1K',1024,1024)
rng=random.Random(2602);pixels=[]
# Original procedural colour bake: granular aggregate, damp vertical streaks,
# ledge contact shadow. Identical UV range on every repeated facade member.
streak=[rng.random() for i in range(1024)]
for y in range(1024):
    v=y/1023
    for x in range(1024):
        value=.45+.035*(rng.random()-.5)
        runoff=(.5+.5*math.sin(x*.041)+streak[x]*.5)*math.exp(-(1-v)*7)*.16
        value-=runoff+.045*math.exp(-v*30)
        pixels.extend((value*.97,value,value*.965,1))
im.pixels.foreach_set(pixels);im.filepath_raw=str(OUT/'concrete_runoff_1k.jpg');im.file_format='JPEG';im.save()
def texture(m,b,image,emission=False):
    t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=image
    m.node_tree.links.new(t.outputs['Color'],b.inputs['Base Color'])
    if emission:
        m.node_tree.links.new(t.outputs['Color'],b.inputs['Emission Color']);b.inputs['Emission Strength'].default_value=.8
texture(conc,cb,im)
texture(room,rb,kit.interior_trim(),True)

class Batch:
    """Reusable concept box geometry, emitted as three material batches."""
    def __init__(self,name):self.name=name;self.bms={}
    def box(self,m,c,s,rot=(0,0,0)):
        if m==glass_sentinel:
            # Opaque mobile approximation of glass: retain the .32 m glaze datum
            # as thin reflective perimeter strips; room backs stay .94 m deep.
            x,y,z=c;dx,dy,dz=s
            for yy in (y-dy/2+.025,y+dy/2-.025):self.glaze_strip((x,yy,z),(.05,dz),rot)
            for zz in (z-dz/2+.025,z+dz/2-.025):self.glaze_strip((x,y,zz),(dy,.05),rot)
            return
        if m.name not in self.bms:self.bms[m.name]=(bmesh.new(),m)
        bmesh.ops.create_cube(self.bms[m.name][0],size=1,matrix=Matrix.LocRotScale(Vector(c),Euler(rot),Vector(s)))
    def glaze_strip(self,c,s,rot):
        if dark.name not in self.bms:self.bms[dark.name]=(bmesh.new(),dark)
        bm=self.bms[dark.name][0];x,y,z=c;w,h=s;matrix=Euler(rot).to_matrix()
        vs=[bm.verts.new(matrix@Vector(v)) for v in [(x,y-w/2,z-h/2),(x,y-w/2,z+h/2),(x,y+w/2,z+h/2),(x,y+w/2,z-h/2)]]
        bm.faces.new(vs)
    def box_span(self,m,lo,hi):self.box(m,[(a+b)/2 for a,b in zip(lo,hi)],[abs(b-a) for a,b in zip(lo,hi)])
    def flush(self):
        objects=[]
        for bm,m in self.bms.values():
            me=bpy.data.meshes.new(self.name+'/'+m.name);bm.to_mesh(me);bm.free();me.materials.append(m)
            uv=me.uv_layers.new()
            for p in me.polygons:
                for li,co in zip(p.loop_indices,[(.002,.002),(.998,.002),(.998,.998),(.002,.998)]):uv.data[li].uv=co
            objects.append(kit.link(bpy.data.objects.new(self.name,me)))
        self.bms={};return objects

def kit_materials(M):M.update(kitconc=conc,kitframe=dark,kitreturn=dark,kitglass=glass_sentinel,kitroom=room)
kit.Batch=Batch;kit.kit_materials=kit_materials
kit.bay_prototypes({})
body=Batch('District03 shell and service decks')
# Original monolith four-tier setbacks, fit within the selected footprint.
# Roof plant included within the previous full silhouette height.
roof=H-6.8
tiers=[(0,.32*roof,0,0),(.32*roof+5,.57*roof,2.4,1.5),(.57*roof+5,.81*roof,5.8,2.25),(.81*roof+5,roof,8.2,4)]
bay_count=0
for tier,(za,zb,setback,shift) in enumerate(tiers):
    front=W/2-.95-setback;back=-W/2+.25
    ya=-D/2+.95+shift;yb=D/2-.3
    rows=int((zb-za)/4.2);cols=int((yb-ya)/4.8);endcols=int((front-back)/4.8)
    # Recessed core never fills the .94 m room depth; end facade also has a core offset.
    body.box_span(conc,(back,ya+1.15,za),(front-1.15,yb,zb))
    for row in range(rows):
        for col in range(cols):
            kit.bay_instance((front,ya+(col+.5)*4.8,za+row*4.2),math.pi,(col*7+row*3+tier)%4);bay_count+=1
        for col in range(endcols):
            kit.bay_instance((front-(col+.5)*4.8,ya,za+row*4.2),math.pi/2,(col+row*3+tier)%4);bay_count+=1
    # Close fractional floor/column leftovers, without changing module dimensions.
    if zb>za+rows*4.2:body.box_span(conc,(front-.7,ya,za+rows*4.2),(front+.24,yb,zb))
    if yb>ya+cols*4.8:body.box_span(conc,(front-.7,ya+cols*4.8,za),(front+.24,yb,zb))
    if zb>za+rows*4.2:body.box_span(conc,(back,ya-.24,za+rows*4.2),(front,ya+.7,zb))
    if front-endcols*4.8>back:body.box_span(conc,(back,ya-.24,za),(front-endcols*4.8,ya+.7,zb))
    if tier:
        body.box_span(dark,(back,ya+.3,za-5),(front-1.4,yb,za))
        for dz in (.5,1.2,1.9,2.6,3.3):body.box(dark,(front-.85,(ya+yb)/2,za-4.5+dz),(.4,yb-ya,.18))
    body.box_span(conc,(back,ya-.7,zb),(front+.9,yb+.2,zb+.65))
    body.box(conc,(front+.3,yb-.65,(za+zb)/2),(1.1,1.3,zb-za))
body.box(dark,(-W*.22,D*.15,roof+2.8),(4.0,3.3,4.8))
body.box(conc,(-W*.22,D*.15,roof+5.4),(4.5,3.8,.4))
body.box(dark,(-W*.22,D*.15,H-.5),(.3,.3,1))
body.flush()

# Flatten reusable modules once, retaining atlas UV variants, into one mesh with
# exactly three material primitives. No per-window nodes/draws at runtime.
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:o.select_set(True)
bpy.context.view_layer.objects.active=meshes[0];bpy.ops.object.join()
tower=bpy.context.object;tower.name='District03_Building';tower.data.name='District03_3MaterialBatch'
bpy.context.scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
tower['gridIdentity']='SkylineCity seed5 gx=-20 gz=-104';tower['units']='metres'
tower['front']='+X';tower['bayCount']=bay_count
# Collapse duplicate slots created by joining linked prototype variants.
old=list(tower.data.materials);indices=[materials.index(old[p.material_index]) for p in tower.data.polygons]
tower.data.materials.clear()
for m in materials:tower.data.materials.append(m)
for p,i in zip(tower.data.polygons,indices):p.material_index=i
bpy.context.view_layer.update()
bounds=[[min((tower.matrix_world@v.co)[j] for v in tower.data.vertices),max((tower.matrix_world@v.co)[j] for v in tower.data.vertices)] for j in range(3)]
assert bounds[0][0]>=-W/2-.001 and bounds[0][1]<=W/2+.001,bounds
assert bounds[1][0]>=-D/2-.001 and bounds[1][1]<=D/2+.001,bounds
asset=ROOT/'public/models/district03-building.glb'
bpy.ops.export_scene.gltf(filepath=str(asset),export_format='GLB',use_selection=True,export_yup=True,export_texcoords=True,export_normals=True,export_materials='EXPORT',export_image_format='JPEG',export_jpeg_quality=88,export_extras=True)
# Verify the export visually, including embedded JPEGs, by rendering its reimport.
bpy.data.objects.remove(tower,do_unlink=True)
bpy.ops.import_scene.gltf(filepath=str(asset))

# Product sample in restrained cool cockpit-adjacent illumination, no exported lights.
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=32
scene.cycles.use_denoising=True
scene.world=bpy.data.worlds.new('D03 cool ambient');scene.world.use_nodes=True
scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.09,.12,.17,1)
scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.35
prefs=bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type='OPTIX';prefs.get_devices()
    for device in prefs.devices:device.use=device.type=='OPTIX'
    if any(d.use for d in prefs.devices):scene.cycles.device='GPU'
except Exception:pass
def light(name,pos,color,power,size,target):
    d=bpy.data.lights.new(name,'AREA');d.energy=power;d.color=color;d.shape='DISK';d.size=size
    o=kit.link(bpy.data.objects.new(name,d));o.location=pos;o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
light('Cool sky',(50,-25,150),(.53,.72,1),180000,75,(0,0,85))
light('Warm city bounce',(10,50,80),(1,.67,.43),55000,45,(0,0,70))
def camera(name,pos,target,lens):
    d=bpy.data.cameras.new(name);o=kit.link(bpy.data.objects.new(name,d));o.location=pos
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler();d.lens=lens;scene.camera=o
scene.render.resolution_x=1200;scene.render.resolution_y=1000;scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
camera('Asset silhouette',(112,-145,124),(0,0,H/2),52)
scene.camera.data.type='ORTHO';scene.camera.data.ortho_scale=180
scene.render.filepath=str(OUT/'silhouette.jpg');scene.render.image_settings.file_format='JPEG';scene.render.image_settings.quality=92
bpy.ops.render.render(write_still=True)
# Exact sampled default camera at flight_in 8 s, translated into building local.
cam=Vector((22.332914375739737,117.93987168954787,-103.3216512606482));base=Vector((-17.8084591151,0,-102.7723479135))
f=Vector((-.9668300664364059,.09170127137229349,-.23839148362154183));p=cam-base
camera('Route t8 asset detail',(p.x,-p.z,p.y),(p.x+f.x*40,-p.z-f.z*40,p.y+f.y*40),28)
scene.render.resolution_x=1600;scene.render.resolution_y=900
scene.camera.data.type='PERSP';scene.camera.data.sensor_fit='VERTICAL';scene.camera.data.angle_y=math.radians(66)
scene.render.filepath=str(OUT/'route_t8_asset_only.jpg');bpy.ops.render.render(write_still=True)
report=dict(blender=bpy.app.version_string,bays=bay_count,authoringBoundsXYZ=bounds,assetBytes=asset.stat().st_size,assetSHA256=hashlib.sha256(asset.read_bytes()).hexdigest(),placement=dict(gx=-20,gz=-104,openingBase=[-17.80845911512545,0,-102.77234791348332],footprintAndHeight=[W,H,D],yaw=0,scale=1,bestTimestamp=8,route='flight_in'))
(OUT/'build_manifest.json').write_text(json.dumps(report,indent=2))
print('D03_BUILD',json.dumps(report))
