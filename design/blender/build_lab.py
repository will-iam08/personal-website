"""Build the W.Li Lab in metres, Z up and +Y north.

Blender -b -t 6 -P design/blender/build_lab.py
"""
import math
from pathlib import Path
import random
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bl_common import clip, coll, cube, cyl, empty, mat, mute_clips, reset, sphere, to_coll
from bl_environment import area, bake, camera, compositor, export, lighting, merge_live, render, save

reset()
bpy.context.scene.render.fps=30
lighting((.22,.23,.28), strength=.06)
compositor()
rng = random.Random(127)
def swatch(hex_value):
    rgb = [int(hex_value[i:i+2],16) / 255 for i in (0,2,4)]
    return tuple(((c+.055)/1.055)**2.4 if c>.04045 else c/12.92 for c in rgb)


shell = mat("Charcoal bulkhead", swatch("252C36"), .28, .44)
infill = mat("Acoustic infill", swatch("353A43"), .04, .79)
panel = mat("Brushed titanium", swatch("6E757B"), .55, .34)
ivory = mat("Dark structural alloy", swatch("424B57"), .58, .34)
black = mat("Recessed basalt", swatch("242933"), .08, .70)
slate = mat("Honed slate deck", swatch("252B32"), .20, .27)
deck_inlay = mat("Honed deck variation", swatch("2C333C"), .26, .31)
brass = mat("Anodized bronze", swatch("947044"), .57, .37)
fabric = mat("Charcoal woven fabric", swatch("2D3138"), .00, .80)
leaf = mat("Oxide green", swatch("2C483B"), .08, .66)
teal = mat("Smoked instrumentation", swatch("0C1820"), .15, .28, swatch("13303E"), .52)
glass = mat("Smoked guard glass", swatch("26424B"), .16, .15, alpha=.24)
cyan = mat("Ion cyan", swatch("19C8F0"), 0, .28, swatch("19C8F0"), 2.85)
amber = mat("Safety amber", swatch("E87A14"), 0, .33, swatch("E87A14"), 2.8)
white = mat("Frosted neutral lamp", swatch("DCDFDD"), 0, .33, swatch("DDE7EC"), 3.0)
ink = mat("Etched wayfinding", swatch("CFD5D8"), 0, .64, swatch("A9B8BD"), .85)
slot_lamp = mat("Shielded tungsten", swatch("B69368"), 0, .54, swatch("FFC390"), .78)
sky = mat("Dusk behind observation glass", swatch("2D4054"), 0, .40, swatch("22394D"), .9)
section = coll("Architecture / atrium")
anchors = coll("GLB anchors and collision")
shots = coll("Render-only atmosphere")
runtime = []
basement_landing = []


def box(name, pos, half, m, bevel=0, angle=0):
    return cube(name, pos, half, m, c=section, bevel=bevel, seg=1, rot=(0, 0, angle))


def column(name, pos, radius, depth, m, sides=10, top=None):
    return cyl(name, pos, radius, depth, m, c=section, verts=sides, r2=top)


def rod(name, start, end, width, m, depth=None):
    direction = Vector(end) - Vector(start)
    part = box(name, (Vector(start) + Vector(end)) * .5, (width, depth or width, direction.length * .5), m)
    part.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
    return part


def ring(name, center, radius, width, m, sides=24, phase=0):
    points = [(center[0] + radius * math.cos(a), center[1] + radius * math.sin(a), center[2])
              for a in [phase + i * math.tau / sides for i in range(sides)]]
    for i, point in enumerate(points):
        rod(name, point, points[(i+1) % sides], width, m)


def collision(label, position, half):
    obj = empty("COL_" + label, position, c=anchors, display="CUBE", size=1)
    obj.scale = half
    runtime.append(obj)


def marker(name, position, facing=None, **extras):
    obj = empty(name, position, c=anchors)
    if facing:
        dx, dy = facing[0] - position[0], facing[1] - position[1]
        obj.rotation_euler.z = math.atan2(-dx, dy)
    for key, value in extras.items():
        obj[key] = value
    runtime.append(obj)
    return obj


def station(name, stand, target, eye=None, radius=3.35):
    marker("Station_" + name, stand, target, radius=radius)
    eye_x,eye_y,_ = eye or stand
    marker("Focus_" + name, (eye_x,eye_y,stand[2]+1.65))
    marker("FocusLook_" + name, target)


def local(origin, angle, coords):
    x, y, z = coords
    return (origin[0]+x*math.cos(angle)-y*math.sin(angle),
            origin[1]+x*math.sin(angle)+y*math.cos(angle), origin[2]+z)


def label(text, pos, size, m=ink, angle=0):
    font = bpy.data.curves.new(text, "FONT")
    font.body, font.size, font.align_x = text, size, "CENTER"
    font.resolution_u = 2
    obj = bpy.data.objects.new(text, font)
    section.objects.link(obj)
    obj.location, obj.rotation_euler = pos, (math.pi / 2, 0, angle)
    font.materials.append(m)
    return obj


def quad(name, pos, width, height, m, angle=0, live=False, named=True):
    verts = [local(pos, angle, (u * width / 2, 0, v * height / 2))
             for u, v in [(-1,-1), (1,-1), (1,1), (-1,1)]]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], [(0, 1, 2, 3)])
    obj = bpy.data.objects.new(name, mesh)
    section.objects.link(obj)
    mesh.materials.append(m)
    uv = mesh.uv_layers.new()
    # The application's replacement CanvasTextures retain Three.js flipY.
    for item, coord in zip(uv.data, [(0,1), (1,1), (1,0), (0,0)] if live else
                                    [(0,0), (1,0), (1,1), (0,1)]):
        item.uv = coord
    if named:
        runtime.append(obj)
    return obj


def fascia(name, pos, width, height, m, angle=0):
    box(name, pos, (width / 2 + .17, .12, height / 2 + .15), black, .08, angle)
    box(name + " upper reveal", local(pos, angle, (0,-.145,height/2+.07)),
        (width/2 + .12, .031, .028), m, 0, angle)
    box(name + " lower reveal", local(pos, angle, (0,-.145,-height/2-.07)),
        (width/2 + .12, .031, .020), m, 0, angle)


# Main floor centred at the origin. The annex continues south of the atrium.
box("Atrium deck slab", (0, 0, -.26), (20,24,.26), slate)
box("Arrival deck slab", (0,-29,-.26), (20,5,.26), slate)
collision("Bounds", (0,-5,1.85), (19.55,28.67,1.85))
for x in (-19.65, 19.65):
    box("Side pressure shell", (x,-5,8.5), (.35,29,8.5), shell)
for y in (-33.65,23.65):
    box("End pressure shell", (0,y,9), (19.45,.35,9), shell)
box("Approach ceiling", (0,-24.65,9.05), (19.6,9.3,.12), black)
box("Roof plating", (0,3,24.65), (19.8,20.8,.2), black)
for x in (-16,16):
    box("Atrium clerestory cladding", (x,4.8,20.2), (3.5,18.6,4.4), shell)
for y in (-14.35,23.45):
    box("Atrium end wall", (0,y,20.6), (19.4,.32,4.06), shell)
for i in range(-3, 4):
    x = i*5.6
    for y in range(-29, 23, 5):
        box("Sandblasted floor plate", (x,y,.006), (2.77,2.465,.006), slate if (i+y)%4 else deck_inlay)
for x in (-4.05,4.05):
    for y in range(-30,21,5):
        box("Recessed walkway marker", (x,y,.014), (.048,.14,.012), brass)
for s in (-1,1):
    collision(f"SideWall_{s}", (s*19.05,-5,2.2), (.63,28.65,2.2))
    for y in (-27,-16,-6.5,3,12,21.0):
        x = s*18.8
        box("Recessed acoustic cassette", (x,y,4.85), (.4,3.55,4.8), infill, .12)
        box("Kick plate", (s*18.34,y,.33), (.12,3.5,.33), shell, .04)
        box("Wall return sleeve", (s*18.36,y,8.5), (.13,3.5,.62), black)
        box("Wall wash", (s*18.19,y,8.02), (.061,3.43,.045), cyan)
        for offset in (-2.6,2.6):
            box("Cassette vent", (s*18.31,y+offset,6.97), (.05,.40,.48), shell)
            for row in range(4):
                box("Vent vane", (s*18.24,y+offset,6.68+row*.18), (.034,.35,.023), black)
    for y in (-16.4,-7.75,7.6,17.75):
        x = s*16.91
        rod("Load bearing raked spine", (x,y,0), (s*17.4,y,10.4), .64, ivory, .77)
        rod("Upper arch knee", (s*17.4,y,10.4),(s*13,y,21.9),.54, ivory, .70)
        rod("Arch shoulder member", (s*13,y,21.9),(s*8.3,y,24.35),.37, panel, .61)
        rod("Arch recessed photonics strip", (x-s*.69,y,.94),(s*17.4-s*.69,y,10.4),.047,cyan)
        rod("Upper strip", (s*16.73,y,10.4),(s*12.45,y,21.75),.040,cyan)
        box("Column shoe", (x,y,.24), (.89,.93,.24), black,.08)
        collision(f"Pillar_{s}_{y}", (x,y,2.25), (.91,.96,2.25))
    box("Observation mezzanine deck", (s*15.35,2.2,8.72), (3.3,16.05,.26), panel,.08)
    box("Observation edge band", (s*12.04,2.2,8.78), (.16,16.05,.22), black)
    box("Observation terminal stanchion", (s*14.0,18.21,9.51), (1.95,.075,.53), glass)
    box("Observation terminal header", (s*14.0,18.21,10.06), (1.95,.072,.05), panel)
    for y in range(-13, 17, 4):
        box("Balustrade smoke glass", (s*12.07,y+1.87,9.48), (.026,1.87,.49), glass)
        box("Balustrade stanchion", (s*12.06,y,9.53), (.052,.056,.54), panel)
    box("Mezzanine rail cap", (s*12.06,2.2,10.07), (.06,16.05,.045), panel)
    for y in (-20,-25.5,-31):
        box("Arrival transverse light", (s*8.9,y,8.82), (7.5,.07,.035), white)
for i in range(25):
    step_h=(i+1)*8.98/25
    box("Service stair tread", (16.0,-24+i*.41,step_h-.09), (1.13,.225,.09), panel)
    box("Tread nosing", (16.0,-24.22+i*.41,step_h+.004), (1.08,.021,.009), amber)
for x in (14.8,17.2):
    rod("Balcony stair stringer", (x,-24.43,.1),(x,-13.8,8.9), .15, shell)
    rod("Balcony stair handrail", (x,-24.43,1.18),(x,-13.8,10.1), .045, ivory)
    for i in (0, 6, 12, 18, 24):
        h=(i+1)*8.98/25
        rod("Balcony stair stanchion", (x,-24+i*.41,h), (x,-24+i*.41,h+1.05),.035,panel)
collision("ServiceStairs", (16,-18.95,2.3), (1.28,5.35,2.3))

for y in (-10, -2, 6, 14, 21):
    box("Roof spine", (0,y,23.96), (13.7,.23,.34), panel)
    box("Rib light", (0,y,23.60), (10.5,.057,.04), cyan)
for x in (-6.5, 6.5):
    for y in (-5.5, 6, 16.2):
        box("Louvered skylight", (x,y,23.42), (2.7,3.65,.12), shell)
        for k in range(7):
            box("Louver edge", (x,y+(k-3)*.91,23.26), (2.42,.043,.028), white)
# Entrance frames retain the clear walk-through in front of the exit sill.
for x in (-15.2,15.2):
    box("Compression arch foot", (x,-15,3.68), (.53,.82,3.68), panel,.09)
    rod("Shoulder chamfer", (x,-15,7.3), (x*.88,-15,8.64), .42, ivory,.78)
    box("Arrival reveal strip", (x*.966,-15.85,5.04), (.046,.028,2.1),amber)
    collision(f"EntryArch_{x}",(x,-15,2.2),(.58,.86,2.2))
box("Arrival lintel", (0,-15,8.65), (13.38,.81,.28), shell,.05)
box("Arrival lintel light", (0,-15.84,8.37), (4.5,.058,.041), amber)
label("W.LI LAB  /  RESEARCH ATRIUM", (0,-15.89,8.55), .36, ink)
label("01   RESEARCH FLOOR", (0,23.16,17.7), 1.35, ink)

section = coll("Arrival / exit, bench and awards")
exit_y = -33.23
box("Recessed exit bulkhead", (0,exit_y,2.45), (2.56,.34,2.45), black,.15)
for s in (-1,1):
    box("Exit split doors", (s*.91,exit_y+.36,2.24), (.895,.075,2.22), panel,.09)
    rod("Exit side of chamfer", (s*2.30,exit_y+.51,.08), (s*2.30,exit_y+.51,3.26),.06,amber)
    rod("Exit chamfer", (s*2.30,exit_y+.51,3.26),(s*1.35,exit_y+.51,4.44),.06,amber)
    box("Door lock fingers", (s*.22,exit_y+.46,2), (.07,.025,.34), amber)
rod("Exit lintel light", (-1.35,exit_y+.51,4.44),(1.35,exit_y+.51,4.44),.06,amber)
label("EXIT / ROOFTOP", (0,exit_y+.48,4.92), .47, ink, math.pi)
marker("Spawn_Entry", (0,-29.8,0),(0,3,0))
marker("Spawn_ExitDoor", (0,-32.67,0),(0,-34,0))
station("exit", (0,-31.2,0), (0,exit_y+.515,2.42), radius=2)

# Reception and the two direct-action desks.
box("Reception console pedestal", (-4.5,-25,.53), (1.25,.48,.53), shell,.11)
box("Reception faceted worktop", (-4.5,-25,1.13), (1.54,.60,.065), panel,.065)
box("Embedded reception glass", (-4.5,-25.05,1.203), (.91,.36,.010), teal,.02)
box("Reception label inset", (-4.5,-25.513,.77), (1.09,.031,.20), black,.027)
label("RECEPTION", (-4.5,-25.549,.695), .238)
box("Reception kick reveal", (-4.5,-25.48,.265), (.98,.024,.010), brass)
collision("Reception", (-4.5,-25,.61), (1.56,.61,.61))
station("lectern", (-4.5,-27.12,0), (-4.5,-25.3,1.20), radius=2.6)
for s, id_, sign in [(-1,"resume-chest","RESUME LOCKER"),(1,"contact-desk","COMMS TERMINAL")]:
    x,y = s*11.7,-29
    box(sign, (x,y,.89), (1.04,.47,.89), shell,.075)
    box(sign+" inset", (x,y-.466,1.13), (.93,.042,.53), black,.038)
    box(sign+" controls", (x,y-.513,1.20), (.68,.026,.17), teal)
    box(sign+" pilot light", (x,y-.518,1.43), (.79,.015,.018), amber if s<0 else cyan)
    label(sign, (x,y-.524,1.52), .17)
    for i in range(5):
        box("Contact pads", (x+(i-2)*.22,y-.516,.95), (.041,.012,.020), ink)
    collision(id_, (x,y,.90),(1.05,.53,.90))
    station(id_, (x,y-2.15,0),(x,y-.52,1.20),radius=2.45)

# Electronics bench with a physical scope, board assemblies and soldering stand.
bx, by = 10.8,-11.5
box("ESD worktop", (bx,by,1.15), (1.92,.63,.05), panel,.055)
box("Black dissipative bench mat",(bx-.48,by-.17,1.206),(.94,.38,.006),black,.014)
for x in (bx-1.52,bx+1.52):
    box("Steel drawer stack", (x,by,.54), (.32,.53,.54), shell,.04)
    for q in range(4):
        box("Drawer pull", (x,by-.546,.21+q*.22), (.14,.023,.014), panel)
box("Perforated electronics backplane", (bx,by+.58,1.84), (1.89,.062,.64), black,.045)
box("Task light baffle", (bx,by+.31,2.49), (1.82,.28,.092), ivory,.031)
box("Illuminated task bar", (bx,by+.29,2.387), (1.69,.15,.018), white)
label("ELECTRONICS / ESD", (bx,by+.014,2.437), .165)
for i in range(10):
    for j in range(3):
        box("Pegboard index", (bx+(i-4.5)*.33,by+.514,1.94+j*.12), (.010,.008,.010), panel)
sx, sy = bx+.84,by+.05
rod("Monitor arm riser",(bx+.87,by+.37,1.20),(bx+.92,by+.37,1.61),.032,panel)
rod("Monitor hinge arm",(bx+.92,by+.37,1.61),(sx,sy+ .22,1.54),.028,panel)
box("Compact oscilloscope body", (sx,sy,1.50), (.37,.18,.23), ivory,.031)
box("Oscilloscope bezel", (sx-.04,sy-.185,1.52), (.283,.016,.192), black)
quad("Screen_scope", (sx-.055,sy-.205,1.53),.50,.31,teal,live=True)
section,workbench = shots,section
points=[(sx-.29+i*.019,sy-.209,1.53+.064*math.sin(i*.52)*(.7+.3*math.cos(i*.23))) for i in range(25)]
for a,b in zip(points,points[1:]):
    rod("Scope waveform",a,b,.004,cyan)
section=workbench
for i in range(3):
    column("Scope dial", (sx+.305,sy-.190,1.40+i*.10), .027,.031,brass,10).rotation_euler.x=math.pi/2
for offset, wide in [(-1.14,.20),(-.56,.23),(-.03,.11)]:
    box("Breadboard" if offset==-.56 else "PCB", (bx+offset,by-.28,1.222), (wide,.15,.013),panel if offset==-.56 else leaf)
    for i in range(7):
        for y in (-.37,-.21):
            box("Board pin", (bx+offset+(i-3)*wide*.24,by+y,1.24),(.010,.014,.005),brass)
    box("Controller package", (bx+offset,by-.29,1.248),(wide*.37,.06,.012),black)
rod("Soldering iron stand",(bx-1.58,by+.02,1.20),(bx-1.47,by+.05,1.49),.018,brass)
rod("Soldering iron",(bx-1.63,by-.04,1.40),(bx-1.25,by-.04,1.49),.022,black)
collision("ElectronicsBench",(bx,by,1.26),(1.94,.66,1.26))
station("bench",(bx,by-2.52,0),(bx+.17,by-.16,1.50),(bx-.21,by-3.39,1.65))

# Awards lounge.
ax,ay = -11.9,-10.75
box("Awards alcove back", (ax,ay,2.05),(3.15,.24,2.05),black,.10)
for k in range(3):
    x=ax+(k-1)*1.89
    box("Plaque recess", (x,ay-.25,2.15),( .84,.22,1.27),shell,.05)
    box("Display shelf", (x,ay-.63,1.22),(.86,.64,.065),ivory,.04)
    box("Brass plaque", (x,ay-.64,2.06),(.61,.057,.69),brass,.04)
    box("Plaque cut centre", (x,ay-.707,2.06),(.52,.019,.57),black,.03)
    label(("PRESIDENT'S","AP SCHOLAR","RAIDER")[k], (x,ay-.735,2.11),.142)
    label(("DISTINCTION","DISTINCTION","NATIONALS")[k], (x,ay-.735,1.91),.125)
    box("Showcase footlight", (x,ay-.83,1.302),(.67,.026,.016),amber)
label("SELECTED AWARDS", (ax,ay-.27,3.7), .38)
collision("AwardsShelf", (ax,ay-.26,2.1),(3.17,1.04,2.1))
for x, y in ((-17.2,-17.9),(-17.2,-20.7)):
    for side in (-1,1):
        box("Brushed sofa legs",(x+side*.83,y,.12),(.042,.34,.12),panel)
    box("Lounge sofa base", (x,y,.282),(1.08,.41,.068),black,.06)
    box("Lounge sofa back", (x,y+.33,.60),(1.04,.092,.22),fabric,.079)
    for k in (-1,0,1):
        box("Modular lounge cushion", (x+k*.63,y,.389),(.30,.37,.061),fabric,.048)
    for s in (-1,1):
        box("Lounge sofa armrest", (x+s*1.045,y,.487),(.055,.37,.13),fabric,.035)
    collision(f"Lounge_{y}", (x,y,.41),(1.11,.43,.41))
box("Low lounge table pedestal", (-17.2,-19.31,.21),(.54,.26,.21),shell,.04)
box("Low lounge table top", (-17.2,-19.31,.44),(.67,.33,.044),brass,.025)
collision("LoungeTable",(-17.2,-19.31,.25),(.68,.34,.25))
for x,y in ((-16.7,-11.05),(-7.48,-11.28),(14.1,-29.3)):
    column("Cast planter", (x,y,.32),.31,.64,shell,8,.37)
    for i in range(9):
        a=i*2.39996
        p=(x+.35*math.cos(a),y+.35*math.sin(a),.86+rng.random()*.36)
        tip=sphere("Long leaves",p,(.07,.031,.22),leaf,c=section,seg=6,rings=4)
        tip.rotation_euler=(.55,0,a)
        rod("Leaf stem", (x,y,.64),p,.009,leaf)
    collision(f"Planter_{x}", (x,y,.74),(.39,.39,.74))
station("awards",(ax,ay-3.1,0),(ax,ay-.75,2.12),(ax+.6,ay-5.65,2.75))

section = coll("Atrium exhibits")
# Screen quads preserve the canvas contract. Standby art is visible only in Blender.
for x,w,h,z in [(-10.75,6.1,4.5,2.90),(0,6.30,3.38,2.39),(10.75,6.1,4.5,2.90)]:
    id_ = ("viewport_L" if x<0 else "viewport_R") if x else "project-screen"
    name = "Recessed city viewport" if x else "Project index display"
    fascia(name, (x,22.93,z),w,h,cyan if x else amber)
    quad("Screen_"+id_, (x,22.79,z),w,h,sky if x else teal,live=True)
    if x:
        for u in (-1,1):
            box("Viewport pressure mullion",(x+u*w/6,22.48,z),(.065,.31,h*.50),ivory,.03)
        for u in (-1,1):
            box("Deep viewport jamb",(x+u*(w/2+.16),22.49,z),(.15,.43,h*.54),panel,.08)
    header = z+h/2+.24
    box("Inset display header",(x,22.58,header),(w/2+.16,.25,.17),shell,.04)
    label("PROJECT INDEX" if x==0 else "CITY OBSERVATION", (x,22.315,header-.104),.333)
    section,exhibits=shots,section
    if x:
        for i in range(17):
            u=x+(i-8)*.345
            tall=rng.uniform(.4,1.9)
            v=z-h/2+tall/2
            box("Observation skyline tower",(u,22.76,v),(.154,.018,tall/2),black)
            for floor in range(int(tall/.135)):
                if rng.random()>.35:
                    glow=amber if i%5==0 else ink
                    box("Observation city light",(u,22.734,z-h/2+.076+floor*.137),(.052,.006,.013),glow)
    else:
        label("W.LI LAB  /  PROJECT TELEMETRY", (0,22.774,3.50),.22,ink)
        label("AWAITING PROJECT FEED", (0,22.774,1.67),.24,ink)
        box("Display standby line",(0,22.772,3.36),(2.84,.012,.013),cyan)
        points=[(-2.42+i*.145,22.772,2.52+math.sin(i*.43)*.24+math.cos(i*.69)*.14)
                for i in range(34)]
        for a,b in zip(points,points[1:]):
            rod("Standby telemetry trace",a,b,.009,cyan)
    section=exhibits
station("project-screen",(0,18.22,0),(0,22.79,2.39),radius=4.1)
# Original wireframe core, suspended rings and photon-emitter table.
hy=5
column("Hologram service base", (0,hy,.17),2.39,.34,black,32,2.28)
column("Hologram machined plinth", (0,hy,.60),1.73,.67,ivory,32,1.91)
column("Hologram counter bevel", (0,hy,1.063),2.13,.244,panel,32,2.40)
column("Smoked optical glass", (0,hy,1.193),2.24,.026,teal,32)
ring("Table status ring", (0,hy,1.215),2.20,.023,cyan,32)
for k in range(12):
    a=k*math.tau/12
    box("Emitter fin",(2.27*math.cos(a),hy+2.27*math.sin(a),.93),(.052,.134,.21),brass,angle=a)
for z,r,phase in [(1.45,1.86,0),(2.55,1.31,.14),(3.68,2.24,.31),(4.06,2.57,.31),
                   (5.22,1.60,.53),(6.15,.71,.83)]:
    ring("Projected orbital section", (0,hy,z),r,.023,cyan,12,phase)
for i in range(12):
    a=i*math.tau/12
    points=[(1.86*math.cos(a),hy+1.86*math.sin(a),1.45),
            (1.31*math.cos(a+.14),hy+1.31*math.sin(a+.14),2.55),
            (2.24*math.cos(a+.31),hy+2.24*math.sin(a+.31),3.68),
            (1.60*math.cos(a+.53),hy+1.60*math.sin(a+.53),5.22),
            (.71*math.cos(a+.83),hy+.71*math.sin(a+.83),6.15)]
    for p,q in zip(points,points[1:]):
        rod("Projected geodesic",p,q,.018,cyan)
    for j,(x,y,z) in enumerate(points[1:4]):
        sphere("Tracking point",(x,y,z),(.062,)*3,white if (i+j)%3 else amber,c=section,seg=6,rings=3)
for radius,depth,z,m in [(3.6,.31,23.26,ivory),(3.11,.04,23.04,panel),(2.94,.030,22.99,white)]:
    bpy.ops.mesh.primitive_torus_add(major_radius=radius,minor_radius=depth,
                                    major_segments=56,minor_segments=6,location=(0,hy,z))
    oculus=bpy.context.object
    oculus.name="Ceiling oculus"
    oculus.data.materials.append(m)
    for face in oculus.data.polygons:
        face.use_smooth=True
    to_coll(oculus,section)
marker("Holo_Center",(0,hy,4.25))
collision("HoloPlinth",(0,hy,.65),(2.44,2.44,.65))
station("skills",(0,1.65,0),(0,hy,2.60),(0,-1.1,1.65),radius=3.3)

# Compact sidewall galleries, each oriented towards the player.
section = coll("Gallery / movie, exercise and hiking")
side = (-17.7,0,0)
angle = math.pi / 2


def gallery_box(name, center, offsets, half, m, bevel=0):
    return box(name,local(center,angle,offsets),half,m,bevel,angle)


movie = (side[0],12.2,0)
gym = (side[0],3.22,0)
hike = (side[0],-4.0,0)
for title,center in [("01 / FILM",movie),("02 / TRAINING",gym),("03 / TRAILS",hike)]:
    gallery_box("Dark recessed alcove",center,(0,.15,1.48),(1.87,.34,1.48),black,.08)
    gallery_box("Alcove lintel",center,(0,-.074,2.72),(1.87,.36,.24),ivory,.065)
    gallery_box("Inset tungsten lamp",center,(0,.035,2.443),(1.52,.12,.008),slot_lamp,.007)
    gallery_box("Dark sign inlay",center,(0,-.439,2.71),(1.12,.012,.115),black,.015)
    label(title,local(center,angle,(0,-.461,2.65)),.201,ink,angle)
    for s in (-1,1):
        gallery_box("Alcove jamb",center,(s*1.79,-.06,1.22),(.14,.37,1.22),panel,.05)
    collision(title.split()[-1] + "Wall",(center[0]+.06,center[1],1.48),(.42,1.90,1.48))

# Original geometric fan art: a distant star, a ship silhouette and an anonymous astronaut.
movie_bg = mat("Poster ink / midnight", (.035,.021,.11),0,.65,(.019,.022,.104),.65)
movie_sun = mat("Poster ink / rust", (.66,.129,.028),0,.62,(.49,.067,.013),.7)
movie_suit = mat("Poster ink / bone", (.68,.60,.48),0,.67,(.40,.28,.18),.5)
gallery_section,section=section,coll("Gallery / editable movie print")
gallery_box("Movie print mount", movie,(0,-.264,2.61),(1.34,.038,1.72),panel,.02)
gallery_box("Original geometric movie poster", movie,(0,-.307,2.61),(1.28,.026,1.66),movie_bg)
sun = column("Dimming star",local(movie,angle,(.31,-.339,2.89)),.79,.012,movie_sun,24)
sun.rotation_euler.y=math.pi/2
for i in range(32):
    u,v = rng.uniform(-1.22,1.22),rng.uniform(1.23,3.78)
    if (u-.31)**2+(v-2.89)**2>.79**2:
        gallery_box("Poster star",movie,(u,-.342,v),(.010,.008,.010),ink)
for label_, u,v,hw,hh in [("Anonymous astronaut body",-.53,1.86,.18,.35),("Ancillary pack",-.72,1.91,.11,.26),
                          ("Glove",-.28,1.87,.08,.21),("Boot",-.57,1.46,.15,.09)]:
    gallery_box(label_,movie,(u,-.345,v),(hw,.012,hh),movie_suit)
helmet=column("Anonymous astronaut helmet",local(movie,angle,(-.52,-.36,2.246)),.19,.018,movie_suit,12)
helmet.rotation_euler.y=math.pi/2
gallery_box("Visor",movie,(-.46,-.375,2.263),(.127,.015,.08),movie_bg)
for u,v,hw,hh in [( .83,2.84,.25,.026),(.86,2.88,.12,.047),( .77,2.79,.12,.02)]:
    gallery_box("Distant ship silhouette",movie,(u,-.362,v),(hw,.015,hh),movie_bg)
label("PROJECT HAIL MARY",local(movie,angle,(0,-.357,3.98)),.197,movie_suit,angle)
label("FAN ART / 2026",local(movie,angle,(0,-.354,1.09)),.121,ink,angle)
poster_transform=(Matrix.Translation((movie[0]+.20,movie[1],1.51))
                  @ Matrix.Scale(.53,4)
                  @ Matrix.Translation((-movie[0],-movie[1],-2.61)))
bpy.context.view_layer.update()
for obj in section.objects:
    obj.matrix_world=poster_transform @ obj.matrix_world
section=gallery_section
station("hobbies",(-14.1,12.2,0),(-17.31,12.2,1.62),(-14.2,12.1,1.65))

gallery_box("Inset rubber gym mat",gym,(0,-1.37,.023),(1.60,1.09,.013),fabric,.027)
for s in (-1,1):
    rod("Angled rack standard",local(gym,angle,(s*.92,-1.07,.045)),
        local(gym,angle,(s*.92,-.74,.855)),.034,panel)
for tier,rail_z in enumerate((.43,.82)):
    d=-.93+.19*tier
    gallery_box("Dumbbell tier",gym,(0,d,rail_z),(1.04,.22,.034),panel,.013)
    for i in range(5):
        p=local(gym,angle,((i-2)*.386,d,rail_z+.11))
        r=.067+i*.011
        for s in (-1,1):
            c=column("Hex dumbbell cast iron",(p[0]+s*.126,p[1],p[2]),r,.075,black,6)
            c.rotation_euler.y=math.pi/2
        rod("Chrome dumbbell handle",(p[0]-.115,p[1],p[2]),(p[0]+.115,p[1],p[2]),.022,panel)
for s in (-1,1):
    gallery_box("Weight bench steel legs",gym,(s*.47,-1.94,.20),(.042,.20,.20),panel,.018)
gallery_box("Leather weight bench pad",gym,(0,-1.94,.42),(.64,.23,.03),fabric,.026)
gallery_box("Training equipment tag",gym,(0,-.251,1.39),(.598,.025,.105),shell,.016)
label("FREE WEIGHTS",local(gym,angle,(0,-.280,1.35)),.133,ink,angle)
collision("GymRack",(-16.85,3.22,.48),(.33,1.07,.48))
collision("GymBench",(-15.76,3.22,.225),(.24,.65,.225))
station("gym",(-14.3,3.22,0),(-16.67,3.22,1.47),(-13.20,3.22,1.65))

gallery_box("Hiking model plinth",hike,(0,-.91,.44),(1.00,.53,.44),shell,.045)
gallery_box("Model terrain inlay",hike,(0,-.91,.90),(1.07,.57,.026),brass,.025)
terrain=[]
cols, rows=23, 15
for row in range(rows):
    v=(row/(rows-1)-.5)*1.03
    for col in range(cols):
        u=(col/(cols-1)-.5)*2.01
        f=max(0,1-(u/1.07)**4)*max(0,1-(v/.56)**4)
        height=max(.54*math.exp(-((u+.29)**2/.19+(v-.17)**2/.052)),
                   .40*math.exp(-((u-.34)**2/.13+(v+.04)**2/.038)))
        terrain.append(Vector(local(hike,angle,(u,v-.91,.929+f*height))))
triangles=[]
for row in range(rows-1):
    for col in range(cols-1):
        j=row*cols+col
        triangles.extend(((j,j+1,j+cols+1),(j,j+cols+1,j+cols)))
mesh=bpy.data.meshes.new("Sculpted basalt relief")
mesh.from_pydata(terrain,[],triangles)
relief=bpy.data.objects.new("Sculpted basalt relief",mesh)
section.objects.link(relief)
mesh.materials.append(black)
for level in (1.00,1.09,1.18,1.27,1.36):
    verts=[]
    faces=[]
    for tri in triangles:
        edges=[(terrain[a],terrain[b]) for a,b in zip(tri,(tri[1],tri[2],tri[0]))]
        pts=[a.lerp(b,(level-a.z)/(b.z-a.z)) for a,b in edges if (a.z<level)!=(b.z<level)]
        if len(pts)==2 and (pts[1]-pts[0]).length>.005:
            a,b=pts
            side=Vector((b.y-a.y,a.x-b.x,0)).normalized()*.004
            lift=Vector((0,0,.009))
            base=len(verts)
            verts.extend((a-side+lift,b-side+lift,b+side+lift,a+side+lift))
            faces.append(tuple(range(base,base+4)))
    mesh=bpy.data.meshes.new("Elevation contour")
    mesh.from_pydata(verts,[],faces)
    obj=bpy.data.objects.new("Elevation contour",mesh)
    section.objects.link(obj)
    mesh.materials.append(amber)
collision("HikingPlinth",(-16.79,-4,.71),(.59,1.09,.71))
station("hiking",(-14.49,-4.0,0),(-16.50,-4.0,1.18),(-14.43,-4.0,1.65))

section = coll("Gallery / signal wall, arcade and lift")
angle = -math.pi / 2
right = (17.8,0,0)
signal = (right[0],13.4,0)
fascia("Signal Wall",local(signal,angle,(0,0,1.82)),4.03,2.23,cyan,angle)
gallery_box("Physical signal-wall header",signal,(0,-.057,3.22),(2.19,.11,.17),shell,.04)
label("SIGNAL WALL",local(signal,angle,(0,-.176,3.145)),.269,ink,angle)
collision("SignalWall",(17.8,13.4,1.80),(.21,2.2,1.60))
quad("Screen_signal",local(signal,angle,(0,-.16,1.82)),4.03,2.23,teal,angle,live=True)
section,wall=shots,section
for j in range(4):
    for k in range(3):
        u=(k-1)*1.28
        gallery_box("Standby receiver tile",signal,(u,-.179,2.47-j*.41),(.56,.018,.138),black)
        gallery_box("Standby receiver status",signal,(u-.39,-.201,2.47-j*.41),(.063,.01,.013),cyan if (j+k)%3 else amber)
        gallery_box("Standby receiver spectrum",signal,(u+.09,-.201,2.47-j*.41),(.17,.009,.010),ink)
section=wall
station("sign-wall",(13.03,13.4,0),(17.62,13.4,2.15))

arc = (16.32,5.4,0)
gallery_box("Tennis lower chassis",arc,(0,0,.48),(.39,.31,.48),ivory,.050)
gallery_box("Tennis upper chassis",arc,(0,.074,1.33),(.39,.234,.45),ivory,.050)
gallery_box("Tennis arcade recessed CRT",arc,(0,-.164,1.40),(.336,.048,.226),black,.038)
quad("Screen_tennis",local(arc,angle,(0,-.215,1.40)),.58,.366,teal,angle,live=True)
section,arcade=shots,section
for y in (-.127,.127):
    gallery_box("Court baseline",arc,(0,-.220,1.40+y),(.235,.004,.006),ink)
for x in (-.235,.235,0):
    gallery_box("Court sideline",arc,(x,-.221,1.40),(.006,.004,.127),ink)
for u,v in ((-.15,.05),(.17,-.046)):
    gallery_box("Arcade paddle",arc,(u,-.225,1.40+v),(.011,.004,.034),cyan)
gallery_box("Arcade ball",arc,(.065,-.226,1.42),(.013,.004,.013),amber)
section=arcade
gallery_box("Tennis marquee",arc,(0,-.184,1.70),(.355,.042,.072),shell,.02)
label("TENNIS / 01",local(arc,angle,(0,-.232,1.674)),.104,ink,angle)
gallery_box("Tennis control ledge",arc,(0,-.231,1.055),(.388,.25,.042),panel,.025)
for x in (-.20,.16,.25):
    column("Arcade control",local(arc,angle,(x,-.32,1.106)),.027,.024,amber if x<0 else cyan,12)
collision("TennisArcade",(16.19,5.4,.89),(.36,.408,.89))
station("tennis",(13.87,5.4,0),(16.10,5.4,1.41),(13.66,5.4,1.65))

lx,ly=16.35,-3.4
lift=(lx,ly,0)


def lift_landing(origin, prefix, title):
    gallery_box("Lift vestibule rear",origin,(0,.96,1.55),(1.57,.14,1.55),black,.051)
    gallery_box("Lift vestibule roof",origin,(0,.02,2.59),(1.76,1.05,.135),ivory,.065)
    gallery_box("Lift top frieze",origin,(0,-1.03,2.49),(1.81,.19,.17),shell,.055)
    gallery_box("Lift vestibule raised sill",origin,(0,-.08,.02),(2.11,1.06,.022),panel)
    gallery_box("Recessed lift ceiling lamp",origin,(0,.06,2.442),(.54,.44,.014),white)
    axis=Vector((math.cos(angle), math.sin(angle), 0))
    leaves=[]
    for s,suffix in [(-1,"L"),(1,"R")]:
        gallery_box("Lift armour pocket",origin,(s*1.34,-1.041,1.155),(.515,.15,1.155),shell,.08)
        gallery_box("Lift pocket interior",origin,(s*1.40,.10,1.21),(.260,.89,1.21),ivory,.055)
        gallery_box("Lift guide lamp",origin,(s*.936,-1.198,1.20),(.024,.017,.42),amber,.012)
        door=empty(prefix+"_"+suffix,local(origin,angle,(s*.411,-.91,.02)),c=section)
        leaves.append(door)
        runtime.append(door)
        leaf=gallery_box("Lift sliding door leaf",origin,(s*.411,-.91,1.165),(.409,.047,1.145),panel,.035)
        seal=gallery_box("Lift join reveal",origin,(s*.06,-.969,1.155),(.023,.013,.98),ivory,.009)
        handle=gallery_box("Lift door interlock",origin,(s*.148,-.968,1.155),(.017,.017,.21),amber,.008)
        for part in (leaf,seal,handle):
            part.parent=door
            part.location-=door.location
            runtime.append(part)
        base=door.location.copy()
        for animation,keys in [("DoorsOpen",[(1,0),(5,0),(29,.775),(37,.836)]),
                               ("DoorsClose",[(1,.836),(7,.815),(33,.009),(37,0)])]:
            clip(door,animation,[(frame,{("location",None):base+s*distance*axis})
                                  for frame,distance in keys])
        door.location=base
    label(title,local(origin,angle,(0,-1.228,2.423)),.230,ink,angle)
    return leaves


lift_landing(lift,"LabDoor","LIFT / SERVER CORE")
collision("ElevatorHousing",(lx-.16,ly,1.36),(1.06,1.86,1.36))
station("trapdoor",(12.82,ly,0),(15.42,ly,1.48),radius=2.9)
marker("Spawn_Elevator",(12.1,ly,0),(0,0,0))

for npc,points in {
    "aria":[(-1.5,-26.5),(2.7,-22.2),(-1.5,-19.8)],
    "dr-volt":[(9.8,-6.1),(10.1,0.0),(9.2,9.4),(7.2,15.7)],
    "courier-7":[(4.9,-27),(6.0,-19),(4.93,-11),(5.1,2),(6.0,12.5)],
    "pong-bot":[(13.4,7.1),(12.7,5.5),(13.4,3.65)],
    "byte":[(-.95,-27.8)]
}.items():
    for i,(x,y) in enumerate(points,1):
        marker(f"NPC_{npc}_{i}",(x,y,0))
for n,position,color,power,reach in [
    ("Hologram",(0,4,5.2),"#B4DDEA",198,14),
    ("Arrival",(-1.7,-23.5,4.35),"#FFD09D",145,16),
    ("Project",(0,20.45,5.7),"#BDD4EA",195,12),
    ("Reception",(-4.8,-26,3.04),"#FFC195",55,10),
    ("Bench",(9.95,-12.62,2.81),"#CDE6EE",73,9),
    ("Awards",(-11.9,-13.3,3.7),"#FFD1A8",102,9),
    ("Film",(-15.82,12.2,3.04),"#FFC38C",70,9),
    ("Gym",(-15.1,4.6,2.37),"#FFD1A8",45,9),
    ("Terrain",(-15.6,-4.0,3.13),"#FFD1A8",70,9),
    ("Signal",(15.15,12.75,4.7),"#CADCEE",108,10),
    ("Lift",(13.6,-3.4,3.44),"#FFD2A3",76,9),
]:
    marker("Light_"+n,position,color=color,intensity=power,distance=reach)

section = coll("Basement / server core")
for s in (-1,1):
    box("Raised server floor", (s*3.94,7.7,-60.16),(3.56,12.2,.16),slate)
box("Central cable trench", (0,7.7,-60.17),(.46,12.3,.061),black)
box("Recessed cable tray lamp", (0,7.7,-60.096),(.054,11.9,.013),amber)
for i in range(102):
    box("Perforated trench cover", (0,-4.32+i*.237,-60.015),(.397,.084,.015),ivory)
box("Server core ceiling", (0,7.7,-56.44),(7.5,12.2,.16),black)
for x in (-7.33,7.33):
    box("Server room acoustic liner",(x,7.7,-58.30),(.177,12.2,1.7),infill)
    collision(f"BasementSide_{x}",(x,7.7,-58.30),(.18,12.2,1.70))
box("Core entry wall", (0,-4.42,-58.30),(7.5,.15,1.70),shell)
collision("BasementSouth", (0,-4.42,-58.30),(7.5,.15,1.70))
box("Core vent corridor sealed", (0,19.75,-58.30),(7.5,.15,1.70),black)
collision("BasementNorth", (0,19.75,-58.30),(7.5,.15,1.70))
for s in (-1,1):
    for x in (1.23,2.14,5.0):
        rod("Overhead coolant conduit",(s*x,-4.3,-56.74),(s*x,19.54,-56.74),.062,panel)
    for y in (-3.05,.85,6.05,11.92,17.8):
        rod("Steel bulkhead post",(s*6.92,y,-60),(s*6.92,y,-57.95),.116,ivory,.19)
        rod("Chamfered bulkhead shoulder",(s*6.92,y,-57.95),(s*5.90,y,-56.73),.116,ivory,.19)
        box("Restrained overhead task lamp",(s*4.92,y+.40,-56.94),(.21,.47,.025),white,.023)
for y in (-2.5,1.3,6.6,12.6,17.9):
    box("Rib and cable tray mount", (0,y-.38,-56.76),(6.01,.17,.17),ivory,.035)
    box("Baffled downlight casing", (0,y,-56.79),(1.81,.25,.124),shell,.04)
    box("Recessed server room lamp", (0,y,-56.924), (1.67,.18,.015),white)
    area("Server corridor pool",(0,y,-56.97),(0,y,-60),375,(.62,.75,1),3.35,.33)
    marker("Light_B1_" + str(y),(0,y,-57.04),color="#C1D6EA",intensity=67,distance=8)
for i in range(6):
    s=(-1,1)[i%2]
    x,y=s*5.8,3.2+i//2*5.8
    angle=s*-math.pi/2
    rack=(x,y,-60)
    gallery_box("42U server rack chassis",rack,(0,0,1.10),(.375,.46,1.10),shell,.049)
    gallery_box("Smoked perforated server rack fascia",rack,(0,-.46,1.088),(.332,.025,.982),black,.027)
    for k in range(14):
        z=.212+k*.118
        gallery_box("Hot-swappable network tray",rack,(0,-.487,z),(.274,.014,.037),panel,.009)
        for q in (-.204,.216):
            quad("Server blade status",local(rack,angle,(q,-.505,z)),.025,.014,
                 amber if (i+k)%4==0 else cyan,angle,named=False)
    gallery_box("Flush rack ID slot",rack,(0,-.473,2.038),(.290,.019,.074),ivory,.008)
    label(f"BAY {i+1:02d}",local(rack,angle,(0,-.495,2.009)),.092,ink,angle)
    collision(f"ServerRack_{i+1}",(x,y,-58.9),(.51,.39,1.1))
    station(f"bay_{i+1}",(s*2.25,y-.29,-60),(s*5.29,y,-58.59))
label("SERVER CORE   /   B1", (0,19.19,-56.97),.32)
box("Sector 05 heavy blast shutter", (0,19.48,-58.67),(1.91,.15,1.33),ivory,.12)
for s in (-1,1):
    rod("Sector 05 frame haunch",(s*2.11,19.23,-60),(s*2.11,19.23,-57.92),.081,shell)
    rod("Sector 05 frame bevel",(s*2.11,19.23,-57.92),(s*1.60,19.23,-57.23),.081,shell)
    box("Hazard stanchion", (s*2.38,18.47,-59.46),(.070,.072,.54),panel,.028)
    box("Hazard stanchion band", (s*2.38,18.47,-59.22),(.076,.078,.076),amber)
for j in range(6):
    box("Tunnel shutter rib",(0,19.30,-59.76+j*.42),(1.83,.04,.025),black)
box("Sector 05 backlit header",(0,19.22,-58.25),(1.40,.075,.17),black,.024)
label("SECTOR 05 / UNDER CONSTRUCTION", (0,19.14,-58.27),.153,ink)
collision("CoreTunnelShutter",(0,19.46,-58.67),(1.93,.18,1.33))
angle=math.pi
b1=(0,-4.36,-60)
basement_landing.extend(lift_landing(b1,"B1Door","B1 / ATRIUM LIFT"))
gallery_box("B1 call station housing",b1,(1.49,-1.203,1.24),(.118,.034,.185),black,.028)
gallery_box("B1 call station face",b1,(1.49,-1.245,1.26),(.085,.016,.128),panel,.018)
gallery_box("B1 call switch lamp",b1,(1.49,-1.273,1.24),(.041,.014,.041),amber,.014)
basement_landing.append(marker("Btn_Call_B1",local(b1,angle,(1.49,-1.302,1.24))))
collision("B1LiftRecess",(0,-3.80,-58.8),(1.87,.54,1.20))
area("B1 lift arrival pool",(0,-1.33,-57.32),(0,-3.35,-58.65),335,(1,.74,.52),3.11,1.0)
marker("Spawn_Basement",(0,-1.8,-60),(0,5,-60))
station("tunnel",(0,17.1,-60),(0,19.14,-58.25),radius=2.6)
station("trapdoor_basement",(0,-2.5,-60),(0,-3.93,-58.69),radius=2.1)

# Render keys complement the practical positions exported as Light_*.
for x in (-8.1,8.1):
    for y in (-8.8,5.7,17.8):
        area("Neutral atrium downlight",(x,y,22.85),(x*.44,y-1,0),16100,(.61,.75,1),5.5,2.8)
for s in (-1,1):
    for y in (-12,-3,5.7,14,21):
        area("Mezzanine gallery wash",(s*12.7,y,8.68),(s*18.2,y,2),1700,(.73,.79,.96),4.5,1.9)
    area("Approach amber wash",(s*6,-26,8.4),(s*4,-20,0),3350,(1,.55,.31),6.5,3)
    area("Arrival ceiling bounce",(s*11,-24.4,8.5),(s*15,-21,0),2300,(.59,.73,.87),8,3.5)
area("Entrance reveal",(0,-30.4,6.95),(0,-32.9,2.55),6240,(1,.34,.09),5,1.7)
area("Centered oculus key",(0,5,22.87),(0,5,0),25400,(.68,.86,1),3.1,3.1)
area("Project wall wash",(0,18.8,11.1),(0,22.6,3),9200,(.57,.70,.93),12,2)
area("Awards shelf uplighting",(-11.9,-13.35,3.75),(-11.9,-11.2,2.1),1720,(1,.54,.23),3.9,.45)
area("Reception tungsten pool",(-4.9,-27.6,4.05),(-4.5,-25.1,.72),505,(1,.64,.39),2.7,1.0)
area("Electronics task lamps",(10.45,-12.42,3.11),(10.8,-11.6,1.2),420,(.68,.82,1),3.2,.67)
for y in (12.2,3.22,-4):
    area("Warm alcove key",(-15.75,y,3.31),(-17.35,y,1.31),405,(1,.64,.40),2.05,.85)

# Narrow, render-only shafts use real volume scattering. Their GLB counterparts
# are transparent low-opacity shells, preserving the silhouettes without real-time lights.
section = coll("Architecture / sky beam shells")
beam_mat=mat("Skylight scattering proxy",(.08,.29,.45),0,1,(.053,.19,.31),.76,.028)
volume=bpy.data.materials.new("Skylight haze")
volume.use_nodes=True
tree=volume.node_tree
tree.nodes.clear()
scatter=tree.nodes.new("ShaderNodeVolumeScatter")
scatter.inputs["Color"].default_value=(.40,.68,1,1)
scatter.inputs["Density"].default_value=.026
scatter.inputs["Anisotropy"].default_value=.26
output=tree.nodes.new("ShaderNodeOutputMaterial")
tree.links.new(scatter.outputs["Volume"],output.inputs["Volume"])
for x,y in ((0,5),):
    a,b=Vector((x,y,22.94)),Vector((x,y,1.22))
    for m,c in ((beam_mat,section),(volume,shots)):
        obj=cyl("Louver shaft",(a+b)/2,2.44,(a-b).length,m,c=c,verts=10,r2=.39)
        obj.rotation_euler=(a-b).to_track_quat("Z","Y").to_euler()
        obj.hide_render = m == beam_mat
        if m == beam_mat:
            runtime.append(obj)

atrium=camera("01 / Atrium", (.4,-13.15,1.65), (0,6.5,10.8), 16)
hobbies=camera("02 / Hobbies",(-9.65,-8.1,1.65),(-17.4,4.18,1.47), 19)
basement=camera("03 / Server core",(0,-3.63,-58.35),(0,14.2,-58.28), 23)
arrival=camera("04 / Arrival",(0.2,-29.8,1.65),(0,-13.2,3.5),19)
signage=camera("05 / Observation signs",(0,10.55,1.65),(0,22.8,3.38),17)
signalcam=camera("06 / Signal Wall",(13.03,13.4,1.65),(17.62,13.4,2.15),28)
elevatorcam=camera("07 / Lift threshold",(12.22,-4.64,1.65),(15.42,-3.4,1.63),27)
b1cam=camera("08 / B1 lift threshold",(1.02,.64,-58.35),(0,-3.28,-58.60),30)
scene=bpy.context.scene
scene.view_settings.exposure=-.77
mute_clips()
scene.frame_set(1)
scene.camera=atrium
save("lab")

if "--render-only" in sys.argv:
    render(atrium,"lab_atrium")
    render(hobbies,"lab_hobby_corner")
    render(basement,"lab_basement", samples=16)
    render(arrival,"lab_arrival", samples=16)
    render(signage,"lab_observation", samples=16)
    render(signalcam,"lab_signal", samples=16)
    render(elevatorcam,"lab_lift", samples=16)
    sys.exit()

# Convert label outlines and batch the export by material. Separating B1 keeps
# the authored basement switchable in worlds that still use a procedural core.
bpy.context.view_layer.layer_collection.children[shots.name].exclude=True
editable=[obj for c in list(bpy.context.scene.collection.children)
          if c.name not in (shots.name,"Cameras","GLB anchors and collision","Studio lighting")
          for obj in c.objects if obj.type in {"MESH","FONT"} and obj not in runtime]
zones={True:[],False:[]}
for obj in editable:
    is_basement=any(c.name.startswith("Basement") for c in obj.users_collection)
    if obj.type=="FONT":
        obj.data.resolution_u=1
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active=obj
        bpy.ops.object.convert(target="MESH")
        obj=bpy.context.object
    zones[is_basement].append(obj)

for below,objects in zones.items():
    family="Basement" if below else "Atrium"
    bpy.context.view_layer.update()
    bake_parts=[obj for obj in objects if obj.data.materials[0] == infill]
    # Ignore extra geometry from bevel modifiers on the low-poly export copies.
    for obj in bake_parts:
        obj.modifiers.clear()
    baked=bake(bake_parts, family + "_Acoustic_AO", ao=True)
    static=[obj for obj in objects if obj not in bake_parts]
    batches=[baked]
    by_material = {}
    for obj in static:
        obj.modifiers.clear()
        for uv in list(obj.data.uv_layers):
            obj.data.uv_layers.remove(uv)
        by_material.setdefault(obj.data.materials[0], []).append(obj)
    for m, parts in by_material.items():
        batch=merge_live(parts,family+" / "+m.name)
        batches.append(batch)
    if below:
        # Station and collision metadata remain outside the hideable render group.
        root=empty("Basement")
        runtime.append(root)
        for obj in batches+basement_landing:
            obj.parent=root
    runtime.extend(batches)

export("lab",runtime,animation=True)

