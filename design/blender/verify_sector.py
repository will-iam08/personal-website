"""Validate exported stencil glyphs against the actual runtime rear sightlines.

blender -b --factory-startup --python-exit-code 1 -P design/blender/verify_sector.py
An optional -- <glb> <report.json> audits another revision, including rejected
813030e. Labels entering/leaving vertically are counted separately; centred
labels must be fully unoccluded by the frame, mullion, rails and power conduits.
"""
from pathlib import Path
import json
import math
import sys
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0,str(Path(__file__).resolve().parent))
from bl_common import import_static_glb,reset

root=Path(__file__).resolve().parents[2]
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
asset=Path(args[0]) if args else root/'public/models/elevator.glb'
output=Path(args[1]) if len(args)>1 else root/'design/renders/elevator-aperture/validation.json'
output.parent.mkdir(parents=True,exist_ok=True)
reset()
import_static_glb(asset)
sc=bpy.context.scene
near=bpy.data.objects['ShaftLoopNear']
far=bpy.data.objects['ShaftLoopFar']

def belongs(o,parent):
    while o:
        if o==parent:return True
        o=o.parent
    return False

def ease(u):
    u=max(0,min(1,u))
    return 4*u*u*u if u<.5 else 1-(-2*u+2)**3/2

def eye_at(t):
    # PlayerController: actual default ride eye, including authored jitter.
    mix=ease((t-1.05)/.5) if t<1.55 else 1 if t<=2.35 else 1-ease((t-2.35)/.6)
    eye=Vector((.05*(1-mix),-(.85+(-.25-.85)*mix),1.65))
    u=max(0,min(1,(t-.7)/2.6))
    speed=math.sin(math.pi*u)**2
    eye.x+=math.sin(t*44*1.7)*.003*speed
    eye.z+=math.sin(t*44*2.3+.8)*.005*speed
    return eye

def mesh_points(o):
    return [o.matrix_world@v.co for v in o.data.vertices]

def obstruction_trees():
    frame_verts,frame_polys,shaft_verts,shaft_polys=[],[],[],[]
    for o in sc.objects:
        if o.type!='MESH' or belongs(o,far):continue
        if any('glass' in m.name for m in o.data.materials):continue
        v=mesh_points(o)
        # Exclude landing modules parked outside the cab.
        for p in o.data.polygons:
            points=[v[i] for i in p.vertices]
            if not all(abs(a.x)<3.5 and a.y<-.9 for a in points):continue
            is_frame=all(-1.55<a.y<-.9 for a in points)
            verts,polys=(frame_verts,frame_polys) if is_frame else (shaft_verts,shaft_polys)
            b=len(verts)
            verts.extend(points)
            polys.append(tuple(range(b,b+len(points))))
    return {kind:BVHTree.FromPolygons(v,p) for kind,v,p in (
        ('frame',frame_verts,frame_polys),('rail_or_conduit',shaft_verts,shaft_polys))}

def labels():
    # Export optimizer batches every far-loop white glyph into one mesh.
    points=[]
    for o in sc.objects:
        if o.type!='MESH' or not belongs(o,far):continue
        kind='glyph' if any(m.name=='ceramic_identification' for m in o.data.materials) else 'backing' if any(m.name=='gasket_graphite' for m in o.data.materials) else None
        if kind:points.extend((kind,p) for p in mesh_points(o))
    # Group a row by its glyph baseline, separated by 1.6m.
    groups={}
    for kind,p in points:
        row=round((p.z-far.location.z-1.52)/1.6)
        groups.setdefault((row,kind),[]).append(p)
    return groups

results=[]
for route in ('l1-to-b1','l2-to-l1'):
    for t,held_rear in ((1.7,False),(2.2,False),(2.7,False),(2.7,True)):
        u=(t-.7)/2.6
        travel=24*(u-math.sin(math.tau*u)/math.tau)
        near.location.z=travel%8
        far.location.z=(travel*.56)%8
        bpy.context.view_layer.update()
        trees=obstruction_trees()
        eye=eye_at(2.2 if held_rear else t)
        for (row,kind),points in labels().items():
            # A centred label has its glyph-row centre inside the aperture.
            centre=sum(points,Vector())/len(points)
            at_window=eye+(centre-eye)*((-1.333-eye.y)/(centre.y-eye.y))
            if not .96<at_window.z<2.18:continue
            blocked={'frame':0,'rail_or_conduit':0}
            for p in points:
                d=p-eye
                for obstacle_kind,tree in trees.items():
                    if tree.ray_cast(eye,d.normalized(),d.length-.001)[0] is not None:
                        blocked[obstacle_kind]+=1
            results.append({'route':route,'t':t,'row':row,'kind':kind,
                            'camera':'held_rear' if held_rear else 'normal', 'eye':list(eye),
                            'projectedCentre':list(at_window),'samples':len(points),**blocked})
report={'asset':str(asset),'cases':results,
        'glyphSamples':sum(r['samples'] for r in results if r['kind']=='glyph'),
        'backingSamples':sum(r['samples'] for r in results if r['kind']=='backing'),
        'frameBlocks':sum(r['frame'] for r in results),
        'railBlocks':sum(r['rail_or_conduit'] for r in results)}
output.write_text(json.dumps(report,indent=2)+'\n')
print('SECTOR_APERTURE',json.dumps(report))
assert report['glyphSamples']>100,'no visible stencil rows audited'
assert report['frameBlocks']==0,'visible stencil glyphs clipped by rear-window frame/mullion'
assert report['railBlocks']==0,'visible stencil glyphs obscured by shaft rail/conduit'
