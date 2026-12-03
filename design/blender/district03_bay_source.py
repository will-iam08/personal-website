# Geometry and original room art retained verbatim from concept commit 6e422689bdef177d83b3712df921e51db5cf1455.
import bpy, bmesh, math
from mathutils import Vector, Matrix, Euler
BAY_MESHES=[]
BAY_W,BAY_H=4.8,4.2
def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o
def interior_trim():
    """Original 1K atlas: four room backs, with blinds, perspective returns and dividers.

    This is colour/emission art, not borrowed imagery. Physical recesses supply parallax.
    The JPEG is shared by every bay; UV variants never duplicate a texture or material.
    """
    OUT.mkdir(parents=True, exist_ok=True)
    im = bpy.data.images.new('Original room-depth trim 1K', width=1024, height=1024)
    pix = []
    for y in range(1024):
        v = y / 1023
        for x in range(1024):
            variant = x // 256
            u = (x % 256) / 255
            edge = min(u, 1-u)
            # Ceiling perspective wedge and side returns, then an interior partition.
            ceiling = v > .85 - .23 * (1 - min(1, edge * 5))
            divider = abs(u - (.32 if variant % 2 else .69)) < .014
            blind = variant in (1, 3) and v > (.28 if variant == 1 else .6)
            slat = (int(v * 48) % 3 == 0) if blind else False
            value = .37 + .10 * v
            if ceiling: value *= .38
            if edge < .075: value *= .28 + edge * 5
            if divider: value *= .15
            if blind: value *= .52 if slat else .86
            if .11 < u < .34 and .08 < v < .25: value *= .4  # desk silhouette
            if .76 < u < .9 and .13 < v < .48: value *= .65  # shelf
            # Neutral white rooms, small variations in exposure only.
            value *= (1, .68, .035, .40)[variant]
            pix.extend((value * .96, value * .985, value, 1))
    im.pixels.foreach_set(pix)
    im.filepath_raw = str(OUT / 'room_depth_trim_1k.jpg')
    im.file_format = 'JPEG'
    im.save()
    return im



def bay_prototypes(M):
    """Four linked-mesh variants. Five shared material primitives, 4.8 x 4.2 m.

    Origin at lower front centre; local +X enters the room, +Y runs along facade.
    Room back .94 m, glazing .32 m, mullion -.10 m: genuine separated layers.
    """
    kit_materials(M)
    for variant in range(4):
        B = Batch('FlightBay_%02d' % variant)
        B.box(M['kitconc'], (.38, 0, .22), (1.25, 4.8, .44))
        B.box(M['kitconc'], (.42, -2.25, 2.3), (1.05, .3, 3.76))
        B.box(M['kitconc'], (.42, 2.25, 2.3), (1.05, .3, 3.76))
        B.box(M['kitconc'], (.48, 0, 3.97), (1.16, 4.8, .46))
        for yy in (-2.05, 0, 2.05):
            B.box(M['kitframe'], (-.10, yy, 2.15), (.22, .085, 3.4))
        B.box(M['kitframe'], (-.10, 0, 2.95), (.22, 4.12, .075))
        for yy in (-1.035, 1.035):
            B.box(M['kitglass'], (.32, yy, 2.12), (.025, 1.98, 3.18))
        # Room dividers visibly run from glazing toward the backing plane.
        B.box(M['kitreturn'], (.64, 0, 2.10), (.61, .09, 3.18))
        B.box(M['kitreturn'], (.64, 0, .54), (.61, 4.12, .08))
        B.box(M['kitreturn'], (.64, 0, 3.70), (.61, 4.12, .08))
        objects = B.flush()
        # Single atlas-backed quad with per-variant UV range.
        me = bpy.data.meshes.new('Room back UV')
        me.from_pydata([(.94, -2.05, .58), (.94, 2.05, .58), (.94, 2.05, 3.66), (.94, -2.05, 3.66)], [], [(0, 1, 2, 3)])
        me.materials.append(M['kitroom'])
        uv = me.uv_layers.new()
        for loop, coord in zip(uv.data, [(variant/4, 0), ((variant+1)/4, 0), ((variant+1)/4, 1), (variant/4, 1)]):
            loop.uv = coord
        objects.append(link(bpy.data.objects.new('Room back', me)))
        bpy.ops.object.select_all(action='DESELECT')
        for o in objects: o.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.join()
        proto = bpy.context.object
        proto.data.name = 'FlightBay_%02d_shared' % variant
        BAY_MESHES.append(proto.data)
        bpy.data.objects.remove(proto, do_unlink=True)


def bay_instance(loc, rot, variant):
    o = link(bpy.data.objects.new('FlightBay linked instance', BAY_MESHES[variant % 4]))
    o.location = loc
    o.rotation_euler.z = rot
    return o
