"""Build production rigged, seated, animated Pilot (.blend + uncompressed .glb) for v5 shuttle cockpit.

Uses the William-approved Realism Pass 2 Pilot geometry, PBR textures, and deform rig
from `design/blender/build_pilot_concept.py` (commit 84c9ae33), posed accurately into
Astra's verified `shuttle.blend` cockpit dimensions (`design/cinematics/cockpit_measurements.json`)
with all contract-required nodes and animation clips:
  - Root Armature node: `Pilot` (identity transform, origin at PilotSeat surface under pelvis, facing -Z in glTF)
  - Deform bones (52 <= 60, max 4 weights/vert) including contract/verifier nodes:
    `Torso`, `Head`, `ArmL`, `ArmR`, `ElbowL`, `ElbowR`, `WristL`, `WristR`, `LegL`, `LegR`, `KneeL`, `KneeR`, `AnkleL`, `AnkleR`
  - Clips:
    - `Idle`         (4.000 s seamless loop, 0.25 Hz chest breathing + instrument scan, locked yoke grips)
    - `TurnToCabin`  (1.500 s exact one-shot, smooth turn right toward CamCopilot + hold, locked yoke grips)
    - `TurnBack`     (1.000 s one-shot, smooth return from co-pilot glance to forward heading, locked yoke grips)
    - `ThrottlePush` (2.167 s one-shot, right hand reaches center-pedestal throttle, pushes forward, returns to yoke)

Outputs:
  - design/blender/pilot.blend
  - public/models/pilot.glb  (uncompressed binary glTF, <= 2.0 MiB, NO Draco, NO KTX2, <= 22k tris)

Run headless with Blender 4.2 LTS:
  blender -b --factory-startup --python-exit-code 1 -P design/blender/build_pilot.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT = SCRIPT_DIR.parents[1]
sys.path.insert(0, str(SCRIPT_DIR))

import build_pilot_concept as concept


BLEND_OUT = ROOT / "design/blender/pilot.blend"
GLB_OUT = ROOT / "public/models/pilot.glb"
SHUTTLE_BLEND = ROOT / "design/blender/shuttle.blend"

FPS = 24

# ---------------------------------------------------------------------------
# Verified Cockpit Coordinates (PilotSeat-local BLENDER: +X right, +Y nose, +Z up)
# Converted from glTF (gx, gy, gz) -> Blender (gx, -gz, gy)
# Source: design/cinematics/cockpit_measurements.json & design/blender/shuttle.blend
# ---------------------------------------------------------------------------
SEAT_PAN_TOP_Z = 0.005                       # glTF y = +0.005 m
TARGET_EYE_BL = Vector((0.0, 0.0, 0.740))    # glTF (0.0, +0.740, 0.0)
GRIP_L_BL = Vector((-0.200, 0.636, 0.445))   # glTF (-0.20, +0.445, -0.636), axis +Z (glTF +Y), r=0.037 m
GRIP_R_BL = Vector(( 0.200, 0.636, 0.445))   # glTF (+0.20, +0.445, -0.636), axis +Z (glTF +Y), r=0.037 m
GRIP_RADIUS = 0.037
DECK_SURFACE_Z = -0.460                      # CockpitDeck top surface in PilotSeat-local Blender

# Throttle levers on center pedestal in PilotSeat-local Blender coords (ThrottleKnob0..2):
# ThrottleKnob0 = (+0.465, +0.080, +0.320), ThrottleKnob1 = (+0.535, +0.080, +0.320)
THROTTLE_BASE_BL = Vector((0.465, 0.095, 0.345))
THROTTLE_PUSH_BL = Vector((0.465, 0.260, 0.325))

# Bone rename map: keep 52 deform bones while exposing exact CONTRACT.md & verify_flights.mjs node names
BONE_RENAME = {
    "Spine":      "Torso",
    "UpperArm.L": "ArmL",
    "UpperArm.R": "ArmR",
    "Forearm.L":  "ElbowL",
    "Forearm.R":  "ElbowR",
    "Hand.L":     "WristL",
    "Hand.R":     "WristR",
    "Thigh.L":    "LegL",
    "Thigh.R":    "LegR",
    "Shin.L":     "KneeL",
    "Shin.R":     "KneeR",
    "Foot.L":     "AnkleL",
    "Foot.R":     "AnkleR",
}


def smooth_arm_and_shoulder_weights(arm_obj: bpy.types.Object, upper_parts: dict):
    """Give sleeves a clean anatomical deltoid-to-forearm weight blend (no shoulder pinch!)."""
    for s_lbl in ("L", "R"):
        arm_bones = ["Spine2", f"Clavicle.{s_lbl}", f"UpperArm.{s_lbl}", f"Forearm.{s_lbl}", f"Hand.{s_lbl}"]
        bones = arm_obj.data.bones
        segs = [(bn, bones[bn].head_local.copy(), bones[bn].tail_local.copy()) for bn in arm_bones]
        sh_head = bones[f"UpperArm.{s_lbl}"].head_local.copy()

        for obj in upper_parts[f"sleeves_{s_lbl}"]:
            # Clear & rebuild smooth weights with wider deltoid falloff (0.105m) tapering to crisp elbow/wrist (0.068m)
            obj.vertex_groups.clear()
            vgroups = {bn: obj.vertex_groups.new(name=bn) for bn in arm_bones}
            for v in obj.data.vertices:
                p = v.co
                d_sh = (p - sh_head).length
                # Broader smooth transition around deltoid/armpit prevents LBS shoulder pinch during 85 deg reach + TurnToCabin!
                falloff = 0.108 if d_sh < 0.14 else (0.068 + 0.040 * max(0.0, 1.0 - (d_sh - 0.14) / 0.10))
                inv_2s2 = 1.0 / (2.0 * falloff * falloff)
                scored = [(math.exp(-(concept.dist_point_to_segment(p, a, b) ** 2) * inv_2s2), bn) for bn, a, b in segs]
                scored.sort(reverse=True)
                top4 = scored[:4]
                total = sum(w for w, _ in top4)
                if total < 1e-8:
                    vgroups[top4[0][1]].add([v.index], 1.0, "REPLACE")
                else:
                    for w, bn in top4:
                        wn = w / total
                        if wn > 0.002:
                            vgroups[bn].add([v.index], wn, "REPLACE")

            # Smooth vertex weights across sleeve rings for silky shoulder & elbow deformation
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            try:
                bpy.ops.object.vertex_group_smooth(group_select_mode="ALL", factor=0.45, repeat=3, expand=0.0)
                bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
                bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
            except Exception:
                pass


def build_conformal_elbow_pads(arm_obj: bpy.types.Object, mesh_obj: bpy.types.Object, mats: dict) -> list[bpy.types.Object]:
    """Build flush, sculpted ballistic elbow pads centered directly over the seated elbow bend
    and transfer exact smooth Arm/Elbow vertex weights from the sleeve so they NEVER clip or shift."""
    import bmesh

    # Collect sleeve vertices in seated bind pose for closest-surface projection + weight transfer
    me_src = mesh_obj.data
    vg_names = [vg.name for vg in mesh_obj.vertex_groups]

    pad_objs = []
    for side, s_lbl in ((-1, "L"), (1, "R")):
        sh = arm_obj.data.bones[f"Arm{s_lbl}"].head_local.copy()
        el = arm_obj.data.bones[f"Elbow{s_lbl}"].head_local.copy()
        wr = arm_obj.data.bones[f"Wrist{s_lbl}"].head_local.copy()

        # Local orthonormal frame centered at the actual seated elbow bend:
        #   t_along: tangent along the arm bisector (upper->forearm average forward direction)
        #   n_out:   outward-back-down apex direction of the bent elbow (pointing AWAY from inner crease!)
        #   b_lat:   lateral axis across the width of the elbow
        u_in = (sh - el).normalized()
        f_in = (wr - el).normalized()
        t_along = (f_in - u_in).normalized()
        apex = -(u_in + f_in)
        if apex.length < 1e-4:
            apex = Vector((side * 0.5, -0.5, -0.7)).normalized()
        else:
            apex.normalize()
        # Bias apex slightly outward (+side X) so pad sits cleanly over the olecranon + outer elbow
        n_out = (apex * 0.85 + Vector((side * 0.35, -0.15, -0.35))).normalized()
        n_out = (n_out - t_along * n_out.dot(t_along)).normalized()
        b_lat = t_along.cross(n_out).normalized()

        # Gather local sleeve vertices near this elbow for flush surface hugging
        near_verts = []
        for v in me_src.vertices:
            if (v.co - el).length < 0.145:
                near_verts.append(v)

        # Build a smooth 7x7 elliptical conformal armor shell hugging the exact outer sleeve surface!
        # Radius along arm: +-5.4 cm, angular wrap around n_out: +-52 deg, thickness: 4.5 mm tapering smoothly to 0 at edges!
        nu, nv = 9, 9
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.verify()
        grid = []
        for iv in range(nv):
            fv = iv / (nv - 1)  # 0..1 along arm
            s_along = (fv - 0.5) * 0.105  # +-5.25 cm centered right on Elbow joint!
            row = []
            for iu in range(nu):
                fu = iu / (nu - 1)  # 0..1 across width
                ang = (fu - 0.5) * 1.48  # +-42 deg wrap around outer elbow
                # Elliptical taper mask so pad has rounded tactical corners (zero jagged box corners!)
                du = (fu - 0.5) * 2.0
                dv = (fv - 0.5) * 2.0
                r_ell = math.sqrt(du * du + dv * dv)
                rad_dir = (n_out * math.cos(ang) + b_lat * math.sin(ang)).normalized()

                # Ray-like closest radial sleeve surface radius along rad_dir at longitudinal station s_along
                # Find weighted average radial distance of nearby sleeve verts matching this (s_along, rad_dir)
                r_sum, w_sum = 0.0, 0.0
                base_pt = el + t_along * s_along
                for sv in near_verts:
                    rel = sv.co - base_pt
                    d_long = rel.dot(t_along)
                    if abs(d_long) > 0.032:
                        continue
                    rel_perp = rel - t_along * d_long
                    r_len = rel_perp.length
                    if r_len < 0.025:
                        continue
                    cos_a = rel_perp.dot(rad_dir) / r_len
                    if cos_a > 0.72:
                        w = math.exp(-((d_long / 0.018) ** 2)) * ((cos_a - 0.70) ** 2)
                        r_sum += r_len * w
                        w_sum += w
                r_surf = (r_sum / w_sum) if w_sum > 1e-6 else 0.056

                # Smooth pillowed profile: +4.8 mm proud at center, tapering flush (+0.4 mm) at rim!
                dome = max(0.0, 1.0 - min(1.0, r_ell) ** 2.4)
                # Subtle segmented flex groove across center of elbow pad
                flex_groove = -0.0012 * math.exp(-((dv) / 0.18) ** 2) * dome
                off = 0.0005 + 0.0046 * dome + flex_groove
                p = base_pt + rad_dir * (r_surf + off)
                row.append(p)
            grid.append(row)

        # Build front shell + solid thickness tucking cleanly -2.5 mm inside sleeve (zero floating edges!)
        verts = [[bm.verts.new(p) for p in row] for row in grid]
        for iv in range(nv - 1):
            for iu in range(nu - 1):
                f = bm.faces.new((verts[iv][iu], verts[iv][iu + 1], verts[iv + 1][iu + 1], verts[iv + 1][iu]))
                f.loops[0][uv_layer].uv = (iu / (nu - 1), iv / (nv - 1))
                f.loops[1][uv_layer].uv = ((iu + 1) / (nu - 1), iv / (nv - 1))
                f.loops[2][uv_layer].uv = ((iu + 1) / (nu - 1), (iv + 1) / (nv - 1))
                f.loops[3][uv_layer].uv = (iu / (nu - 1), (iv + 1) / (nv - 1))

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.0032)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

        pad_obj = concept.make_mesh_obj(f"ConformalElbowPad_{s_lbl}", bm, "Pilot_Mesh", mats["elbow_pad"], smooth=True)
        pad_obj.parent = arm_obj
        pad_obj.matrix_parent_inverse = Matrix.Identity(4)

        # Transfer exact smooth vertex weights from the nearest sleeve vertices so pad moves 1:1 with the sleeve!
        for vn in vg_names:
            pad_obj.vertex_groups.new(name=vn)
        for pv in pad_obj.data.vertices:
            # 3-nearest-neighbor inverse-distance weight interpolation from local sleeve vertices
            dists = sorted(((pv.co - sv.co).length, sv) for sv in near_verts)[:3]
            acc = {}
            for d, sv in dists:
                inv_w = 1.0 / max(d, 0.002)
                for g in sv.groups:
                    if g.weight > 1e-4:
                        acc[g.group] = acc.get(g.group, 0.0) + g.weight * inv_w
            top4 = sorted(acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
            tot = sum(w for _, w in top4)
            if tot > 1e-8:
                for gidx, w in top4:
                    pad_obj.vertex_groups[gidx].add([pv.index], w / tot, "REPLACE")

        pad_objs.append(pad_obj)
    return pad_objs


def rename_rig_for_contract(arm_obj: bpy.types.Object, mesh_objs: list[bpy.types.Object]):
    """Rename armature to `Pilot` and map core bones to contract/verifier names."""
    arm_obj.name = "Pilot"
    arm_obj.data.name = "PilotArmature"

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_obj.data.edit_bones
    for old_name, new_name in BONE_RENAME.items():
        if old_name in eb:
            eb[old_name].name = new_name
    bpy.ops.object.mode_set(mode="OBJECT")

    # Explicitly sync vertex group names in case any mesh didn't auto-rename
    for obj in mesh_objs:
        for old_name, new_name in BONE_RENAME.items():
            vg = obj.vertex_groups.get(old_name)
            if vg is not None and obj.vertex_groups.get(new_name) is None:
                vg.name = new_name


def enforce_max_4_weights(obj: bpy.types.Object):
    """Guarantee every vertex has <= 4 non-zero weights normalized to sum = 1.0."""
    me = obj.data
    vgs = obj.vertex_groups
    for v in me.vertices:
        entries = [(g.weight, g.group) for g in v.groups if g.weight > 1e-5]
        if not entries:
            continue
        entries.sort(reverse=True)
        keep = entries[:4]
        drop = entries[4:]
        for _, gidx in drop:
            vgs[gidx].remove([v.index])
        total = sum(w for w, _ in keep)
        if total > 1e-8:
            for w, gidx in keep:
                vgs[gidx].add([v.index], w / total, "REPLACE")


def join_pilot_meshes(arm_obj: bpy.types.Object, coll_name="Pilot_Mesh") -> bpy.types.Object:
    """Join all skinned pilot sub-meshes into a single clean SkinnedMesh parented to `Pilot`."""
    mesh_objs = [o for o in bpy.data.collections[coll_name].objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in mesh_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    bpy.ops.object.join()
    merged = bpy.context.active_object
    merged.name = "PilotMesh"
    merged.data.name = "PilotMesh"
    merged.parent = arm_obj
    merged.matrix_parent_inverse = Matrix.Identity(4)
    merged.location = (0.0, 0.0, 0.0)
    merged.rotation_euler = (0.0, 0.0, 0.0)
    merged.scale = (1.0, 1.0, 1.0)

    # Ensure exactly one clean Armature modifier
    for md in list(merged.modifiers):
        if md.type == "ARMATURE":
            merged.modifiers.remove(md)
    mod = merged.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj

    enforce_max_4_weights(merged)
    return merged


# ---------------------------------------------------------------------------
# Pose & Analytical IK Helpers (World-Space Axis Consistent, Quaternion-Only)
# ---------------------------------------------------------------------------
def reset_pose(arm_obj: bpy.types.Object):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()


def set_world_rot_euler(arm_obj: bpy.types.Object, bname: str, euler_xyz_deg: tuple[float, float, float]):
    pb = arm_obj.pose.bones[bname]
    bpy.context.view_layer.update()
    w_rot = Euler(tuple(math.radians(a) for a in euler_xyz_deg), "XYZ").to_matrix()
    rest_mat = pb.bone.matrix_local.to_3x3()
    parent_mat = pb.parent.matrix.to_3x3() if pb.parent else Matrix.Identity(3)
    parent_rest = pb.parent.bone.matrix_local.to_3x3() if pb.parent else Matrix.Identity(3)
    basis = parent_mat @ parent_rest.inverted() @ rest_mat
    pb.rotation_quaternion = (basis.inverted() @ w_rot @ basis).to_quaternion()
    bpy.context.view_layer.update()


def rotate_bone_world_axis(pb: bpy.types.PoseBone, axis_world: Vector, deg: float):
    if abs(deg) < 1e-6:
        return
    bpy.context.view_layer.update()
    dq_w = Quaternion(axis_world.normalized(), math.radians(deg)).to_matrix()
    basis = pb.matrix.to_3x3()
    pb.rotation_quaternion = pb.rotation_quaternion @ (basis.inverted() @ dq_w @ basis).to_quaternion()
    bpy.context.view_layer.update()


def align_bone_world_vec(pb: bpy.types.PoseBone, cur_vec: Vector, des_vec: Vector):
    if cur_vec.length < 1e-7 or des_vec.length < 1e-7:
        return
    dq_w = cur_vec.normalized().rotation_difference(des_vec.normalized()).to_matrix()
    basis = pb.matrix.to_3x3()
    pb.rotation_quaternion = pb.rotation_quaternion @ (basis.inverted() @ dq_w @ basis).to_quaternion()
    bpy.context.view_layer.update()


def aim_bone_chain_ik(arm_obj: bpy.types.Object, upper_name: str, lower_name: str,
                      target_world: Vector, pole_world: Vector):
    """Exact analytical 2-bone IK solving Upper + Lower bones to put lower.tail on target_world."""
    bpy.context.view_layer.update()
    u_pb = arm_obj.pose.bones[upper_name]
    l_pb = arm_obj.pose.bones[lower_name]
    # Reset chain rotations first so repeated calls are deterministic
    u_pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
    l_pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
    bpy.context.view_layer.update()

    sh = arm_obj.matrix_world @ u_pb.head
    el = arm_obj.matrix_world @ u_pb.tail
    wr = arm_obj.matrix_world @ l_pb.tail
    a = (el - sh).length
    b = (wr - el).length
    to_t = target_world - sh
    dist = to_t.length
    d = min(max(dist, abs(a - b) + 0.015), a + b - 0.008)
    u_dir = to_t.normalized()
    along = (a * a - b * b + d * d) / (2.0 * d)
    perp_v = pole_world - sh
    perp_v = perp_v - u_dir * perp_v.dot(u_dir)
    if perp_v.length < 1e-6:
        perp_v = Vector((0, 0, -1))
    perp_v.normalize()
    h = math.sqrt(max(0.0, a * a - along * along))
    new_el = sh + u_dir * along + perp_v * h

    align_bone_world_vec(u_pb, el - sh, new_el - sh)
    new_el_actual = arm_obj.matrix_world @ l_pb.head
    cur_wr = arm_obj.matrix_world @ l_pb.tail
    align_bone_world_vec(l_pb, cur_wr - new_el_actual, target_world - new_el_actual)


def orient_hand_to_vertical_grip(arm_obj: bpy.types.Object, s_lbl: str, hand_basis_rest: dict,
                                 des_down: Vector, des_palm_in: Vector):
    """Orient `WristL`/`WristR` so palm faces inward around the vertical yoke grip cleanly."""
    bpy.context.view_layer.update()
    h_pb = arm_obj.pose.bones[f"Wrist{s_lbl}"]
    h_pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
    bpy.context.view_layer.update()

    rest_m = h_pb.bone.matrix_local.to_3x3()
    cur_m = h_pb.matrix.to_3x3()

    d0 = (cur_m @ rest_m.inverted() @ hand_basis_rest["down_f"]).normalized()
    p0 = (cur_m @ rest_m.inverted() @ hand_basis_rest["palm_in"]).normalized()
    t0 = d0.cross(p0).normalized()
    p0 = t0.cross(d0).normalized()

    d1 = des_down.normalized()
    p1 = (des_palm_in - d1 * des_palm_in.dot(d1)).normalized()
    t1 = d1.cross(p1).normalized()
    p1 = t1.cross(d1).normalized()

    # Build orthonormal frame matrices (columns = d, p, t)
    M0 = Matrix((d0, p0, t0)).transposed()
    M1 = Matrix((d1, p1, t1)).transposed()
    dq_w = M1 @ M0.transposed()
    h_pb.rotation_quaternion = (cur_m.inverted() @ dq_w @ cur_m).to_quaternion()
    bpy.context.view_layer.update()


def solve_hand_on_grip(arm_obj: bpy.types.Object, s_lbl: str, grip_center: Vector,
                       hand_basis_rest: dict, elbow_pole: Vector,
                       wrist_offset_world: Vector | None = None,
                       des_down: Vector | None = None,
                       des_palm_in: Vector | None = None):
    """Solve arm IK + wrist orientation so the gloved hand wraps cleanly OUTSIDE the r=0.037m grip cylinder."""
    side = -1 if s_lbl == "L" else 1
    if des_down is None:
        # Forearm rises slightly from relaxed lowered elbow into vertical grip; fingers wrap forward (+Y)
        des_down = Vector((-side * 0.12, 0.975, 0.18)).normalized()
    if des_palm_in is None:
        # Palm inner face presses cleanly against the outer-aft tangent of the r=0.037 m vertical grip
        des_palm_in = Vector((-side * 0.96, 0.28, 0.0)).normalized()
    if wrist_offset_world is None:
        # Grip cylinder radius = 0.037 m + palm half-thickness (~0.018 m) = 0.055 m radial clearance!
        # Keep palm centerline 5.5 cm outside grip center along -des_palm_in and 5.4 cm aft along -des_down
        # so the grip cylinder sits cleanly inside the cupped palm & fingers with ZERO mesh penetration!
        wrist_offset_world = -des_down * 0.054 - des_palm_in * 0.055

    wrist_target = grip_center + wrist_offset_world
    aim_bone_chain_ik(arm_obj, f"Arm{s_lbl}", f"Elbow{s_lbl}", wrist_target, elbow_pole)
    orient_hand_to_vertical_grip(arm_obj, s_lbl, hand_basis_rest, des_down, des_palm_in)

    # Fine-tune wrist position in 1 pass using actual posed palm cavity center
    bpy.context.view_layer.update()
    h_pb = arm_obj.pose.bones[f"Wrist{s_lbl}"]
    rest_m = h_pb.bone.matrix_local.to_3x3()
    cur_m = h_pb.matrix.to_3x3()
    down_w = (cur_m @ rest_m.inverted() @ hand_basis_rest["down_f"]).normalized()
    palm_w = (cur_m @ rest_m.inverted() @ hand_basis_rest["palm_in"]).normalized()
    actual_grip_cavity = (arm_obj.matrix_world @ h_pb.head) + down_w * 0.054 + palm_w * 0.055
    err = grip_center - actual_grip_cavity
    if err.length > 0.0005:
        aim_bone_chain_ik(arm_obj, f"Arm{s_lbl}", f"Elbow{s_lbl}", wrist_target + err, elbow_pole)
        orient_hand_to_vertical_grip(arm_obj, s_lbl, hand_basis_rest, des_down, des_palm_in)


def curl_fingers_around_grip(arm_obj: bpy.types.Object, s_lbl: str, hand_basis_rest: dict,
                             curl_scale: float = 1.0, thumb_offset_deg: float = 0.0):
    """Wrap all 4 fingers cleanly around the exterior of the r=0.037 m vertical yoke grip + thumb on rim."""
    bpy.context.view_layer.update()
    h_pb = arm_obj.pose.bones[f"Wrist{s_lbl}"]
    rest_m = h_pb.bone.matrix_local.to_3x3()
    cur_m = h_pb.matrix.to_3x3()
    curl_axis_w = (cur_m @ rest_m.inverted() @ hand_basis_rest["thumb_dir"]).normalized()
    down_w = (cur_m @ rest_m.inverted() @ hand_basis_rest["down_f"]).normalized()
    palm_w = (cur_m @ rest_m.inverted() @ hand_basis_rest["palm_in"]).normalized()
    curl_sign = 1.0 if curl_axis_w.cross(down_w).dot(palm_w) > 0 else -1.0

    # Reset finger bones first
    for fname in ("Index", "Middle", "Ring", "Pinky", "Thumb"):
        for idx in (1, 2, 3):
            arm_obj.pose.bones[f"{fname}{idx}.{s_lbl}"].rotation_quaternion = Quaternion((1, 0, 0, 0))
    bpy.context.view_layer.update()

    # Tuned to hug the outer circumference of the r = 0.037 m (7.4 cm dia) shuttle yoke grip with ZERO clipping!
    for fname, (c1, c2, c3) in (
        ("Index",  (20, 32, 26)),
        ("Middle", (22, 34, 28)),
        ("Ring",   (24, 36, 28)),
        ("Pinky",  (26, 38, 30)),
    ):
        for idx, ang in enumerate((c1, c2, c3), start=1):
            pb = arm_obj.pose.bones[f"{fname}{idx}.{s_lbl}"]
            rotate_bone_world_axis(pb, curl_axis_w, ang * curl_scale * curl_sign)

    # Opposed thumb clears the outer grip wall cleanly and rests along the upper inner shoulder of the grip
    for idx, ang in enumerate((4 + thumb_offset_deg, 10 + thumb_offset_deg * 0.6, 10), start=1):
        pb = arm_obj.pose.bones[f"Thumb{idx}.{s_lbl}"]
        rotate_bone_world_axis(pb, curl_axis_w, ang * curl_scale * curl_sign)


# ---------------------------------------------------------------------------
# Seated Bind Pose Construction (Verified against Shuttle Cockpit Geometry!)
# ---------------------------------------------------------------------------
def build_seated_bind_pose(arm_obj: bpy.types.Object, mesh_obj: bpy.types.Object, hand_data: dict) -> dict:
    """Pose the standing pilot accurately into Astra's verified cockpit dimensions and bake as rest pose.

    Targets (PilotSeat-local Blender coords, +X right, +Y nose, +Z up):
      - Pelvis/thigh bottom sits flush on seat pan top z = +0.005 m
      - Backrest leans FORWARD by 6.875 deg (-0.12 rad glTF local X) -> torso leans ~+6.5 deg forward
        so back clears backrest plane y_front(z) = -0.218 + 0.12085*(z - 0.332) with zero clipping!
      - Pilot eye midpoint at (0.0, 0.0, +0.740) (glTF (0.0, +0.740, 0.0))
      - Left/Right gloved hands centered cleanly on yoke grips (-/+0.200, +0.636, +0.445)
      - Boots above CockpitDeck z = -0.460 m, resting cleanly against PedalsPilot
    """
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    reset_pose(arm_obj)

    # Reference standing eye midpoint inside head (head_c=(0, 0.002, 1.655), eye center at brow/pupils)
    # In standing Head bone local space, compute offset from Head.head to anatomical eye midpoint:
    head_bone = arm_obj.data.bones["Head"]
    standing_eye_world = Vector((0.0, 0.042, 1.650))
    eye_local_in_head = head_bone.matrix_local.inverted() @ standing_eye_world

    # Initial hips placement: standing pelvis bottom is around z=0.795, seat pan top is z=+0.005 -> dz ~ -0.785
    # Backrest front at z=0.0 is y=-0.258, at z=0.35 is y=-0.216, at z=0.726 is y=-0.170.
    # Place Hips at y = -0.055 so lower pelvis back (-0.175) clears backrest (-0.25) and forward-leaning spine
    # places eyes right at (0.0, 0.0, +0.740) while helmet rear (-0.145) clears backrest top (-0.170)!
    hips_pb = arm_obj.pose.bones["Hips"]
    h_rest = hips_pb.bone.matrix_local.to_3x3()

    # Set inherit_scale='NONE' temporarily while adjusting seated spine settle & true 1.78m arm reach
    # so Helmet/Head and Gloved Hands/Fingers stay 100.0% un-squished and un-stretched!
    bpy.ops.object.mode_set(mode="EDIT")
    for b in arm_obj.data.edit_bones:
        b.inherit_scale = "NONE"
    bpy.ops.object.mode_set(mode="POSE")

    def apply_seated_core(hips_offset_world: Vector):
        reset_pose(arm_obj)
        hips_pb.location = h_rest.inverted() @ hips_offset_world
        bpy.context.view_layer.update()

        # Natural forward cockpit posture (~5.5 deg forward lean matching the -6.875 deg forward backrest!)
        # + true 1.78m adult arm length (UpperArm ~0.312m, Forearm ~0.291m) -> relaxed ~136-142 deg elbow bend!
        for b_sp, sc_y in (
            ("Torso", 0.90), ("Spine1", 0.90), ("Spine2", 0.91), ("Neck", 0.95),
            ("ArmL", 1.15), ("ArmR", 1.15), ("ElbowL", 1.14), ("ElbowR", 1.14),
        ):
            arm_obj.pose.bones[b_sp].scale = (1.0, sc_y, 1.0)
        set_world_rot_euler(arm_obj, "Torso",  (-1.5, 0.0, 0.0))
        set_world_rot_euler(arm_obj, "Spine1", (-2.2, 0.0, 0.0))
        set_world_rot_euler(arm_obj, "Spine2", (-1.8, 0.0, 0.0))
        # Neck & Head counter-level so pilot looks dead-level straight ahead along +Y (glTF -Z)!
        set_world_rot_euler(arm_obj, "Neck",   ( 2.7, 0.0, 0.0))
        set_world_rot_euler(arm_obj, "Head",   ( 2.8, 0.0, 0.0))

        # Legs: seated thighs forward along seat pan, knees bent down, boots resting cleanly above deck on pedals!
        # PedalsPilot: x in [-0.20, +0.20], y in [+0.654, +0.806], z in [-0.440, -0.320]; Deck z = -0.460.
        aim_bone_chain_ik(arm_obj, "LegL", "KneeL", Vector((-0.135, 0.565, -0.328)), Vector((-0.145, 0.45, 0.44)))
        aim_bone_chain_ik(arm_obj, "LegR", "KneeR", Vector(( 0.135, 0.565, -0.328)), Vector(( 0.145, 0.45, 0.44)))
        set_world_rot_euler(arm_obj, "AnkleL", (14.0, 0.0, -3.0))
        set_world_rot_euler(arm_obj, "AnkleR", (14.0, 0.0,  3.0))

        # Relaxed forward shoulder protraction toward the yoke (brings shoulders forward & relaxed downward!)
        set_world_rot_euler(arm_obj, "Clavicle.L", (-5.0,  3.5, -29.0))
        set_world_rot_euler(arm_obj, "Clavicle.R", (-5.0, -3.5,  29.0))

        # Solve both arms onto exact verified yoke grip centers with relaxed lowered cockpit elbow bend (~136-142 deg)!
        solve_hand_on_grip(arm_obj, "L", GRIP_L_BL, hand_data["L"], Vector((-0.28, 0.22, -0.42)))
        solve_hand_on_grip(arm_obj, "R", GRIP_R_BL, hand_data["R"], Vector(( 0.28, 0.22, -0.42)))
        curl_fingers_around_grip(arm_obj, "L", hand_data["L"])
        curl_fingers_around_grip(arm_obj, "R", hand_data["R"])
        bpy.context.view_layer.update()

    # Exact calibration: Eye at (0.0, +0.022, +0.740) — clears forward-leaning backrest by >= 18 mm
    # across all 4 clips while maintaining a relaxed ~136-142 deg elbow bend!
    eye_cal_target = TARGET_EYE_BL + Vector((0.0, 0.022, 0.0))
    hips_off = Vector((0.0, -0.028, -0.820))
    for _ in range(4):
        apply_seated_core(hips_off)
        head_pb = arm_obj.pose.bones["Head"]
        eye_now = arm_obj.matrix_world @ (head_pb.matrix @ eye_local_in_head)
        delta_eye = eye_cal_target - eye_now
        hips_off += Vector((0.0, delta_eye.y, delta_eye.z))

    apply_seated_core(hips_off)

    # Save posed hand local-basis vectors BEFORE baking rest pose (so animations know exact palm/down/thumb axes!)
    posed_hand_basis = {}
    for s_lbl in ("L", "R"):
        h_pb = arm_obj.pose.bones[f"Wrist{s_lbl}"]
        rest_m = h_pb.bone.matrix_local.to_3x3()
        cur_m = h_pb.matrix.to_3x3()
        posed_hand_basis[s_lbl] = {
            "down_f":    (cur_m @ rest_m.inverted() @ hand_data[s_lbl]["down_f"]).normalized(),
            "palm_in":   (cur_m @ rest_m.inverted() @ hand_data[s_lbl]["palm_in"]).normalized(),
            "thumb_dir": (cur_m @ rest_m.inverted() @ hand_data[s_lbl]["thumb_dir"]).normalized(),
        }

    # Record eye world position in seated bind pose
    eye_seated_world = arm_obj.matrix_world @ (arm_obj.pose.bones["Head"].matrix @ eye_local_in_head)

    # Bake seated pose permanently as the mesh bind pose & Armature rest pose!
    # 1. Apply Armature modifier on mesh_obj (keeps all vertex groups intact!)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.modifier_apply(modifier="Armature")

    # 2. Natural seat-pan cushion compression: gently flatten lower glute / rear-thigh contact vertices
    #    that sit over the seat pan (y in [-0.26, +0.26], |x| < 0.28) cleanly onto seat pan top z = +0.005 m!
    me = mesh_obj.data
    pelvis_before = []
    for v in me.vertices:
        p = v.co
        if -0.26 <= p.y <= 0.22 and abs(p.x) < 0.26 and p.z < 0.20:
            pelvis_before.append(p.z)
            if p.z < SEAT_PAN_TOP_Z:
                fade_y = 1.0 if p.y <= 0.14 else max(0.0, (0.22 - p.y) / 0.08)
                target_z = SEAT_PAN_TOP_Z + 0.002 * max(0.0, (p.y - 0.05) / 0.15)
                v.co.z = p.z * (1.0 - fade_y) + target_z * fade_y
    me.update()

    # 2b. Gentle corrective smoothing strictly around the seated deltoid/armpit crease
    #     so the baked 85-deg forward shoulder reach drapes cleanly with ZERO pinch crease!
    import bmesh
    sh_centers = [
        (arm_obj.matrix_world @ arm_obj.pose.bones["ArmL"].head).copy(),
        (arm_obj.matrix_world @ arm_obj.pose.bones["ArmR"].head).copy(),
    ]
    bm_sm = bmesh.new()
    bm_sm.from_mesh(me)
    bm_sm.verts.ensure_lookup_table()
    # Select only jacket/sleeve vertices within 11 cm of shoulder joint (never touch helmet/buckle/harness)
    jacket_mat_idxs = {i for i, m in enumerate(me.materials) if m and m.name in ("pilot_jacket_fabric", "pilot_leather_pads", "pilot_elbow_ballistic")}
    sh_verts = []
    for v in bm_sm.verts:
        if any((v.co - sc).length < 0.115 for sc in sh_centers):
            if any(f.material_index in jacket_mat_idxs for f in v.link_faces):
                sh_verts.append(v)
    if sh_verts:
        for _ in range(3):
            bmesh.ops.smooth_vert(bm_sm, verts=sh_verts, factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm_sm.to_mesh(me)
    bm_sm.free()
    me.update()

    # Report seated calibration, elbow angles & backrest clearance directly against Seat_Pilot plane!
    # Backrest front plane: y_front(z) = -0.218 + 0.12085 * (z - 0.332) for z in [0.0, 0.726]
    # Headrest front plane: y_front = -0.267 for z in [0.714, 0.913], |x| <= 0.140
    min_backrest_clear = 1e9
    min_br_pt = None
    min_headrest_clear = 1e9
    seat_after = []
    for v in me.vertices:
        p = v.co
        if -0.24 <= p.y <= 0.14 and abs(p.x) < 0.24 and p.z < 0.20:
            seat_after.append(p.z)
        if 0.02 <= p.z <= 0.73 and abs(p.x) < 0.25:
            y_br = -0.218 + 0.12085 * (p.z - 0.332)
            clr = p.y - y_br
            if clr < min_backrest_clear:
                min_backrest_clear = clr
                min_br_pt = (round(p.x, 3), round(p.y, 3), round(p.z, 3))
        if 0.72 <= p.z <= 0.92 and abs(p.x) < 0.16:
            min_headrest_clear = min(min_headrest_clear, p.y - (-0.267))

    all_z = [v.co.z for v in me.vertices]
    all_x = [v.co.x for v in me.vertices]
    print(f"[SeatedCal] Eye={tuple(round(c, 4) for c in eye_seated_world)} "
          f"pelvis_z_min={min(seat_after):+.4f} (raw={min(pelvis_before):+.4f}, pan={SEAT_PAN_TOP_Z:+.4f}) "
          f"boot_z_min={min(all_z):+.4f} (deck={DECK_SURFACE_Z:+.4f}) "
          f"x_range=[{min(all_x):+.4f}, {max(all_x):+.4f}] "
          f"backrest_clear={min_backrest_clear*1000:.1f}mm@{min_br_pt} headrest_clear={min_headrest_clear*1000:.1f}mm", flush=True)

    # 3. Apply Pose as Rest Pose on Armature `Pilot` (clears all bone scales to 1.0 & restores inherit_scale='FULL'!)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode="EDIT")
    for b in arm_obj.data.edit_bones:
        b.inherit_scale = "FULL"
    bpy.ops.object.mode_set(mode="OBJECT")

    # Measure & log exact seated elbow interior angles!
    for s_lbl in ("L", "R"):
        ua_h = arm_obj.data.bones[f"Arm{s_lbl}"].head_local
        el_h = arm_obj.data.bones[f"Elbow{s_lbl}"].head_local
        wr_h = arm_obj.data.bones[f"Wrist{s_lbl}"].head_local
        v1 = (ua_h - el_h).normalized()
        v2 = (wr_h - el_h).normalized()
        el_ang = math.degrees(math.acos(max(-1.0, min(1.0, v1.dot(v2)))))
        print(f"[SeatedCal] Elbow{s_lbl} angle = {el_ang:.1f} deg (sh={tuple(round(c,3) for c in ua_h)}, el={tuple(round(c,3) for c in el_h)}, wr={tuple(round(c,3) for c in wr_h)})", flush=True)

    # 4. Re-attach Armature modifier to mesh_obj
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj

    # Recompute world-space delta from seated Head.head to eye midpoint (invariant to glTF bone-roll reimport!)
    eye_delta_from_head_world = eye_seated_world - (arm_obj.matrix_world @ arm_obj.data.bones["Head"].head_local)

    return {
        "eye_world": eye_seated_world,
        "eye_local_in_head": eye_delta_from_head_world,
        "hand_basis": posed_hand_basis,
    }


# ---------------------------------------------------------------------------
# Animation Clip Authoring (NLA Tracks -> glTF Clips)
# ---------------------------------------------------------------------------
def smoothstep(u: float) -> float:
    u = max(0.0, min(1.0, u))
    return u * u * (3.0 - 2.0 * u)


def smootherstep(u: float) -> float:
    u = max(0.0, min(1.0, u))
    return u * u * u * (u * (u * 6.0 - 15.0) + 10.0)


def author_clip(arm_obj: bpy.types.Object, clip_name: str, frames: list[int],
                pose_fn, animated_bones: list[str], loop: bool = False):
    """Author a clean quaternion-only animation clip on `arm_obj` and push it to a named NLA track."""
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()

    act = bpy.data.actions.new(name=clip_name)
    arm_obj.animation_data.action = act

    for f in frames:
        bpy.context.scene.frame_set(f)
        reset_pose(arm_obj)
        pose_fn(f)
        bpy.context.view_layer.update()
        for bname in animated_bones:
            pb = arm_obj.pose.bones[bname]
            pb.keyframe_insert(data_path="rotation_quaternion", frame=f)
            if pb.location.length > 1e-6 or f in (frames[0], frames[-1]):
                if bname in ("Torso", "Spine1", "Spine2"):
                    pb.keyframe_insert(data_path="location", frame=f)

    # Set smooth clamped Bezier interpolation
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"
        if loop:
            fc.modifiers.new("CYCLES")

    # Push action to its own named NLA track so glTF exports exact clip name
    tr = arm_obj.animation_data.nla_tracks.new()
    tr.name = clip_name
    st = tr.strips.new(clip_name, int(frames[0]), act)
    st.name = clip_name
    st.frame_end = int(frames[-1])
    tr.mute = True
    arm_obj.animation_data.action = None

    reset_pose(arm_obj)
    bpy.ops.object.mode_set(mode="OBJECT")
    dur = (frames[-1] - frames[0]) / FPS
    print(f"[Anim] Authored clip '{clip_name}': frames {frames[0]}..{frames[-1]} ({dur:.3f} s, loop={loop})", flush=True)


def build_production_animations(arm_obj: bpy.types.Object, seated_info: dict):
    """Author all 4 required flight clips: Idle, TurnToCabin (1.500s exact), TurnBack, ThrottlePush."""
    hand_basis = seated_info["hand_basis"]
    pole_L = Vector((-0.28, 0.22, -0.42))
    pole_R = Vector(( 0.28, 0.22, -0.42))

    # Measure exact rest-pose wrist targets & finger rest orientations for rock-solid grip anchoring!
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    reset_pose(arm_obj)
    rest_wrist_L = (arm_obj.matrix_world @ arm_obj.pose.bones["WristL"].head).copy()
    rest_wrist_R = (arm_obj.matrix_world @ arm_obj.pose.bones["WristR"].head).copy()
    bpy.ops.object.mode_set(mode="OBJECT")

    def lock_arm_to_rest_grip(s_lbl: str, delta_pos: Vector = Vector((0, 0, 0)),
                              wrist_roll_deg: float = 0.0, wrist_pitch_deg: float = 0.0):
        """Keep gloved hand anchored on its exact seated yoke grip despite torso breathing/twist!"""
        base_wr = rest_wrist_L if s_lbl == "L" else rest_wrist_R
        pole = pole_L if s_lbl == "L" else pole_R
        aim_bone_chain_ik(arm_obj, f"Arm{s_lbl}", f"Elbow{s_lbl}", base_wr + delta_pos, pole)
        # Re-align hand back to its exact rest world orientation (plus tiny optional trim micro-motion)
        h_pb = arm_obj.pose.bones[f"Wrist{s_lbl}"]
        h_pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        bpy.context.view_layer.update()
        rest_w = h_pb.bone.matrix_local.to_3x3()
        cur_w = h_pb.matrix.to_3x3()
        # World rotation that returns hand to its exact seated grip orientation
        dq_w = rest_w @ cur_w.inverted()
        if abs(wrist_roll_deg) > 1e-4 or abs(wrist_pitch_deg) > 1e-4:
            side = -1 if s_lbl == "L" else 1
            extra = Euler((math.radians(wrist_pitch_deg), math.radians(wrist_roll_deg * side), 0.0), "XYZ").to_matrix()
            dq_w = extra @ dq_w
        h_pb.rotation_quaternion = (cur_w.inverted() @ dq_w @ cur_w).to_quaternion()
        bpy.context.view_layer.update()

    upper_bones = [
        "Torso", "Spine1", "Spine2", "Neck", "Head",
        "Clavicle.L", "ArmL", "ElbowL", "WristL",
        "Clavicle.R", "ArmR", "ElbowR", "WristR",
        "Thumb1.L", "Thumb2.L", "Thumb1.R", "Thumb2.R",
    ]
    throttle_bones = upper_bones + [
        "Index1.R", "Index2.R", "Index3.R",
        "Middle1.R", "Middle2.R", "Middle3.R",
        "Ring1.R", "Ring2.R", "Ring3.R",
        "Pinky1.R", "Pinky2.R", "Pinky3.R",
        "Thumb3.R",
    ]

    # -----------------------------------------------------------------------
    # 1. Idle (4.000 s seamless loop: frames 1..97 at 24 fps, 0.25 Hz breath)
    # -----------------------------------------------------------------------
    idle_frames = list(range(1, 98, 4))  # 1, 5, 9, ..., 97 (dense 6 Hz IK sampling -> <1 mm grip drift!)
    if idle_frames[-1] != 97:
        idle_frames.append(97)

    def pose_idle(f: int):
        u = (f - 1) / 96.0  # 0.0 .. 1.0 exact periodic phase
        # 0.25 Hz chest breathing (inhale smooth wave peaking at u = 0.5)
        breath = 0.5 - 0.5 * math.cos(u * math.tau)
        # Subtle cockpit scan (smooth periodic harmonics, 0 at u=0 and u=1!)
        scan_yaw = 4.2 * math.sin(u * math.tau) - 1.8 * math.sin(u * 2.0 * math.tau)
        scan_pitch = -1.6 * math.sin(u * math.tau + 0.6) + 1.6 * math.sin(0.6) * math.cos(u * math.tau)
        # Cleanly periodic pitch that vanishes at u=0,1:
        scan_pitch = -1.8 * math.sin(u * math.tau) + 1.1 * (0.5 - 0.5 * math.cos(u * 2.0 * math.tau))
        scan_roll = 1.1 * math.sin(u * math.tau)

        set_world_rot_euler(arm_obj, "Torso",  ( 0.6 * breath,  0.3 * math.sin(u * math.tau), 0.4 * math.sin(u * math.tau)))
        set_world_rot_euler(arm_obj, "Spine1", ( 1.2 * breath,  0.0, 0.5 * math.sin(u * math.tau)))
        set_world_rot_euler(arm_obj, "Spine2", ( 1.4 * breath, -0.3 * math.sin(u * math.tau), 0.6 * math.sin(u * math.tau)))
        # Subtle chest expansion lift
        s2_pb = arm_obj.pose.bones["Spine2"]
        s2_pb.location = s2_pb.bone.matrix_local.to_3x3().inverted() @ Vector((0.0, 0.0018 * breath, 0.0022 * breath))

        set_world_rot_euler(arm_obj, "Neck",   (scan_pitch * 0.35 - 0.8 * breath, scan_roll * 0.4, scan_yaw * 0.38))
        set_world_rot_euler(arm_obj, "Head",   (scan_pitch * 0.65 - 0.6 * breath, scan_roll * 0.6, scan_yaw * 0.62))

        # Subtle clavicle breathing rise
        set_world_rot_euler(arm_obj, "Clavicle.L", (0.0, -1.2 * breath, 0.0))
        set_world_rot_euler(arm_obj, "Clavicle.R", (0.0,  1.2 * breath, 0.0))

        # Tiny live flight-control micro-inputs (+-1.5 mm) while staying solidly anchored on grips!
        yoke_micro = Vector((0.0, 0.0015 * math.sin(u * 2.0 * math.tau), 0.0012 * math.sin(u * math.tau)))
        lock_arm_to_rest_grip("L", yoke_micro, wrist_roll_deg=1.4 * math.sin(u * math.tau), wrist_pitch_deg=1.0 * breath)
        lock_arm_to_rest_grip("R", yoke_micro, wrist_roll_deg=1.4 * math.sin(u * math.tau), wrist_pitch_deg=1.0 * breath)

        # Subtle thumb micro-adjust on yoke hat switch
        th_deg = 4.5 * (0.5 - 0.5 * math.cos(u * 2.0 * math.tau))
        for s_lbl in ("L", "R"):
            rotate_bone_world_axis(arm_obj.pose.bones[f"Thumb1.{s_lbl}"], hand_basis[s_lbl]["thumb_dir"], th_deg)
            rotate_bone_world_axis(arm_obj.pose.bones[f"Thumb2.{s_lbl}"], hand_basis[s_lbl]["thumb_dir"], th_deg * 0.6)

    author_clip(arm_obj, "Idle", idle_frames, pose_idle, upper_bones, loop=True)

    # -----------------------------------------------------------------------
    # 2. TurnToCabin (EXACTLY 1.500 s: frames 1..37 at 24 fps -> verify_flights.mjs!)
    # Smooth head + upper-torso turn right toward CamCopilot (+1.24, 0.0, +0.74) & HOLD!
    # -----------------------------------------------------------------------
    def apply_turn_pose(k_torso: float, k_head: float, nod_deg: float = 0.0):
        # Negative Z rotation in Blender turns forward (+Y) toward RIGHT (+X = CamCopilot)!
        # Slight natural forward lean (-2.0 deg X on Spine1/Spine2) clears the high seat backrest corner
        # completely as the pilot glances over at the co-pilot!
        # Total held yaw at k=1.0: -2.0 - 4.5 - 8.5 - 16.0 - 29.0 = -60.0 deg toward co-pilot!
        set_world_rot_euler(arm_obj, "Torso",  (-0.8 * k_torso,  0.0,           -2.0 * k_torso))
        set_world_rot_euler(arm_obj, "Spine1", (-1.8 * k_torso,  0.5 * k_torso, -4.5 * k_torso))
        set_world_rot_euler(arm_obj, "Spine2", (-1.4 * k_torso,  0.8 * k_torso, -8.5 * k_torso))
        set_world_rot_euler(arm_obj, "Neck",   ( 1.2 * k_head,   1.2 * k_head, -16.0 * k_head))
        set_world_rot_euler(arm_obj, "Head",   ( 1.0 * k_head + nod_deg, 1.8 * k_head, -29.0 * k_head))

        # Slight counter-shoulder settle so left arm easily reaches left grip during chest twist
        set_world_rot_euler(arm_obj, "Clavicle.L", (0.0, 0.0, -4.5 * k_torso))
        set_world_rot_euler(arm_obj, "Clavicle.R", (0.0, 0.0,  2.5 * k_torso))

        lock_arm_to_rest_grip("L")
        lock_arm_to_rest_grip("R")

    turn_in_frames = list(range(1, 38, 3))  # 1, 4, 7, ..., 37 (exact end frame 37 => 36/24 = 1.500 s!)
    if turn_in_frames[-1] != 37:
        turn_in_frames.append(37)

    def pose_turn_to_cabin(f: int):
        u = (f - 1) / 36.0
        # Natural anticipation (0..0.12), smooth turn (0.12..0.78), subtle overshoot & settle (0.78..1.0)
        if u <= 0.10:
            k_head = -0.04 * math.sin((u / 0.10) * math.pi)
            k_torso = -0.02 * math.sin((u / 0.10) * math.pi)
            nod = 0.0
        elif u <= 0.78:
            t = (u - 0.10) / 0.68
            # Head leads torso slightly for natural human look-over
            k_head = 1.05 * smootherstep(min(1.0, t * 1.06))
            k_torso = 1.03 * smootherstep(max(0.0, (t - 0.06) / 0.94))
            nod = -2.2 * math.sin(t * math.pi)
        else:
            t = (u - 0.78) / 0.22
            s = smootherstep(t)
            k_head = 1.05 * (1.0 - s) + 1.00 * s
            k_torso = 1.03 * (1.0 - s) + 1.00 * s
            nod = -1.2 * math.sin(t * math.pi)
        apply_turn_pose(k_torso, k_head, nod)

    author_clip(arm_obj, "TurnToCabin", turn_in_frames, pose_turn_to_cabin, upper_bones, loop=False)

    # -----------------------------------------------------------------------
    # 3. TurnBack (1.000 s: frames 1..25 at 24 fps)
    # Exact match at frame 1 with TurnToCabin frame 37; returns cleanly to neutral forward pose!
    # -----------------------------------------------------------------------
    turn_back_frames = list(range(1, 26, 3))  # 1, 4, 7, ..., 25 (24/24 = 1.000 s)
    if turn_back_frames[-1] != 25:
        turn_back_frames.append(25)

    def pose_turn_back(f: int):
        u = (f - 1) / 24.0
        # Head leads return slightly ahead of torso
        k_head = 1.0 - smootherstep(min(1.0, u * 1.08))
        k_torso = 1.0 - smootherstep(max(0.0, (u - 0.07) / 0.93))
        nod = -1.0 * math.sin(u * math.pi)
        apply_turn_pose(k_torso, k_head, nod)

    author_clip(arm_obj, "TurnBack", turn_back_frames, pose_turn_back, upper_bones, loop=False)

    # -----------------------------------------------------------------------
    # 4. ThrottlePush (2.167 s: frames 1..53 at 24 fps — matches build_characters.py!)
    # Right hand lifts off right yoke -> grips center-pedestal throttle -> crisp forward push + torso brace
    # -> fine trim -> returns smoothly to right yoke grip. Left hand stays anchored on left yoke!
    # -----------------------------------------------------------------------
    throttle_frames = [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34, 37, 40, 43, 46, 49, 53]

    # Piecewise smooth right-wrist trajectory in PilotSeat-local Blender coords
    # Note: ThrottleKnob0..1 are at x=+0.465..+0.535, y=+0.080, z=+0.320.
    # Wrist sits ~5 cm behind/above the palm so palm rests over the throttle knobs!
    wr_waypoints = [
        ( 1, rest_wrist_R,                          0.0),  # on right yoke grip
        ( 5, rest_wrist_R + Vector((0.005, -0.005, 0.004)), 0.0),
        (12, Vector((0.355, 0.435, 0.415)),         0.6),  # arcing off yoke toward pedestal
        (19, Vector((0.435, 0.065, 0.365)),         1.0),  # palm lands on throttle levers!
        (28, Vector((0.440, 0.245, 0.340)),         1.0),  # crisp forward push!
        (34, Vector((0.435, 0.225, 0.342)),         1.0),  # subtle tactile pull-back trim
        (39, Vector((0.438, 0.240, 0.340)),         1.0),  # locked cruise setting
        (46, Vector((0.335, 0.430, 0.410)),         0.5),  # arcing back toward yoke
        (53, rest_wrist_R,                          0.0),  # cleanly back on right yoke grip!
    ]

    def sample_wp(f: int):
        if f <= wr_waypoints[0][0]:
            return wr_waypoints[0][1].copy(), wr_waypoints[0][2]
        for i in range(len(wr_waypoints) - 1):
            f0, p0, m0 = wr_waypoints[i]
            f1, p1, m1 = wr_waypoints[i + 1]
            if f0 <= f <= f1:
                s = smoothstep((f - f0) / max(f1 - f0, 1))
                return p0.lerp(p1, s), m0 * (1.0 - s) + m1 * s
        return wr_waypoints[-1][1].copy(), wr_waypoints[-1][2]

    def pose_throttle_push(f: int):
        wr_tgt, mode = sample_wp(f)

        # Torso & head choreography: glance down-right toward throttle (frames 5..35), forward brace on push (20..38)
        if f <= 19:
            g = smoothstep((f - 2) / 15.0)
            brace = 0.0
        elif f <= 30:
            g = 1.0 - 0.35 * smoothstep((f - 19) / 11.0)
            brace = smoothstep((f - 19) / 9.0)
        elif f <= 40:
            g = 0.65 * (1.0 - smoothstep((f - 30) / 10.0))
            brace = 1.0 - 0.25 * smoothstep((f - 30) / 10.0)
        else:
            g = 0.0
            brace = 0.75 * (1.0 - smoothstep((f - 40) / 12.0))

        # Slight forward brace (-X in Blender tilts forward toward +Y!) + subtle right shoulder lean (-Z)
        set_world_rot_euler(arm_obj, "Torso",  (-1.0 * brace,  0.6 * g, -1.5 * g))
        set_world_rot_euler(arm_obj, "Spine1", (-1.8 * brace,  1.0 * g, -3.0 * g))
        set_world_rot_euler(arm_obj, "Spine2", (-1.5 * brace,  1.2 * g, -4.5 * g))
        # Head looks down (-X tilts chin down? Wait: +X moves +Z toward -Y and +Y toward +Z -> chin UP!
        # So -X moves +Y toward -Z -> chin DOWN!)
        set_world_rot_euler(arm_obj, "Neck",   (-3.5 * g, 0.5 * g, -6.0 * g))
        set_world_rot_euler(arm_obj, "Head",   (-6.5 * g, 0.8 * g, -10.5 * g))

        # Clavicle.R drops/retracts slightly when reaching down-right to pedestal, then drives forward on push!
        clav_z = -8.0 * mode + 12.0 * brace
        clav_y = -4.0 * mode
        set_world_rot_euler(arm_obj, "Clavicle.R", (0.0, clav_y, clav_z))

        # Left arm stays rock-solid anchored on the left yoke grip!
        lock_arm_to_rest_grip("L")

        # Right arm: at f==1 or f==53 exact rest grip; in between solve IK to wr_tgt with palm oriented down over throttle!
        if f in (1, 53):
            lock_arm_to_rest_grip("R")
        else:
            # Elbow pole shifts out-and-back cleanly as hand reaches down to pedestal
            pole_dyn = pole_R.lerp(Vector((0.46, -0.05, 0.28)), mode)
            aim_bone_chain_ik(arm_obj, "ArmR", "ElbowR", wr_tgt, pole_dyn)

            # Orient right hand: blend smoothly between vertical yoke grip (mode=0) and palm-down over throttle (mode=1)
            h_pb = arm_obj.pose.bones["WristR"]
            h_pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
            bpy.context.view_layer.update()
            rest_w = h_pb.bone.matrix_local.to_3x3()
            cur_w = h_pb.matrix.to_3x3()
            q_yoke = (cur_w.inverted() @ (rest_w @ cur_w.inverted()) @ cur_w).to_quaternion()

            # Palm-down throttle orientation: roll forearm/hand ~72 deg inward so palm faces -Z (down onto levers!)
            # Rotate around forward (+Y) axis: for right hand, palm starts facing -X; rotating around +Y by +72 deg turns -X -> -Z?
            # Check: RotY(+90) * (-1, 0, 0) = (0, 0, +1) -> +Z (palm up!). So RotY(-72 deg) turns -X -> -Z (palm DOWN)!
            q_throttle_w = Euler((math.radians(-14.0), math.radians(-74.0), math.radians(-10.0)), "XYZ").to_matrix() @ rest_w
            q_throttle = (cur_w.inverted() @ (q_throttle_w @ cur_w.inverted()) @ cur_w).to_quaternion()

            h_pb.rotation_quaternion = q_yoke.slerp(q_throttle, mode)
            bpy.context.view_layer.update()

            # Slightly uncurl fingers (by ~20 deg) when palming the wider horizontal throttle bar
            if mode > 0.05:
                curl_axis_w = (h_pb.matrix.to_3x3() @ rest_w.inverted() @ hand_basis["R"]["thumb_dir"]).normalized()
                down_w = (h_pb.matrix.to_3x3() @ rest_w.inverted() @ hand_basis["R"]["down_f"]).normalized()
                palm_w = (h_pb.matrix.to_3x3() @ rest_w.inverted() @ hand_basis["R"]["palm_in"]).normalized()
                curl_sign = 1.0 if curl_axis_w.cross(down_w).dot(palm_w) > 0 else -1.0
                open_deg = -16.0 * mode * curl_sign
                for fname in ("Index", "Middle", "Ring", "Pinky"):
                    rotate_bone_world_axis(arm_obj.pose.bones[f"{fname}1.R"], curl_axis_w, open_deg * 0.7)
                    rotate_bone_world_axis(arm_obj.pose.bones[f"{fname}2.R"], curl_axis_w, open_deg * 0.9)

    author_clip(arm_obj, "ThrottlePush", throttle_frames, pose_throttle_push, throttle_bones, loop=False)


# ---------------------------------------------------------------------------
# Export & Full GLB + Cockpit Geometry Verification
# ---------------------------------------------------------------------------
def optimize_packed_normal_maps():
    """Keep all 1K PBR textures crisp while bringing high-freq normal JPEG bytes cleanly under budget."""
    import tempfile
    repack_specs = {
        "pilot_jacket_nrm": 42,
        "pilot_leather_nrm": 42,
        "pilot_darkfab_nrm": 48,
        "pilot_helmet_nrm": 52,
    }
    with tempfile.TemporaryDirectory() as tmp:
        for img_name, q in repack_specs.items():
            img = bpy.data.images.get(img_name)
            if img is None:
                continue
            cs = img.colorspace_settings.name
            w, h = img.size[0], img.size[1]
            # Copy decoded pixels into a clean temp image, save JPEG at target quality, reload & pack
            tmp_img = bpy.data.images.new(img_name + "_repack", width=w, height=h, alpha=False)
            tmp_img.colorspace_settings.name = cs
            tmp_img.pixels.foreach_set(img.pixels[:])
            out_p = str(Path(tmp) / f"{img_name}.jpg")
            tmp_img.file_format = "JPEG"
            tmp_img.filepath_raw = out_p
            tmp_img.save(quality=q)
            bpy.data.images.remove(tmp_img)

            new_img = bpy.data.images.load(out_p)
            new_img.colorspace_settings.name = cs
            new_img.pack()
            # Swap references in all material texture nodes
            for mat in bpy.data.materials:
                if not mat.use_nodes:
                    continue
                for nd in mat.node_tree.nodes:
                    if nd.type == "TEX_IMAGE" and nd.image == img:
                        nd.image = new_img
            bpy.data.images.remove(img)
            new_img.name = img_name


def export_production_glb(arm_obj: bpy.types.Object, mesh_obj: bpy.types.Object, out_path: Path, jpeg_quality: int = 66):
    """Export uncompressed production `pilot.glb` (NO Draco, NO KTX2, Y-up, clean NLA clips)."""
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        use_selection=True,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_def_bones=True,
        export_all_influences=False,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=jpeg_quality,
        export_draco_mesh_compression_enable=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_force_sampling=True,
        export_anim_slide_to_zero=True,
        export_optimize_animation_size=True,
        export_optimize_animation_keep_anim_armature=False,
        export_optimize_animation_keep_anim_object=False,
        export_cameras=False,
        export_lights=False,
    )
    size_bytes = out_path.stat().st_size
    print(f"[Export] {out_path} -> {size_bytes:,} bytes ({size_bytes / 1024 / 1024:.3f} MiB)", flush=True)
    return size_bytes


def audit_and_verify_glb(glb_path: Path, eye_local_in_head: Vector, hand_basis: dict):
    """Inspect raw GLB header/JSON AND re-import into fresh scene to verify every contract metric."""
    raw = glb_path.read_bytes()
    size_bytes = len(raw)
    jsz = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20:20 + jsz])

    exts = g.get("extensionsUsed", [])
    assert "KHR_draco_mesh_compression" not in exts, f"Draco forbidden! {exts}"
    assert "KHR_texture_basisu" not in exts, f"KTX2/BasisU forbidden! {exts}"
    assert "EXT_meshopt_compression" not in exts, f"Meshopt forbidden! {exts}"
    assert size_bytes <= 2_097_152, f"GLB exceeds 2.0 MiB budget: {size_bytes} bytes"

    nodes = g.get("nodes", [])
    node_names = [n.get("name") for n in nodes]
    for req in ("Pilot", "Torso", "Head", "ArmL", "ArmR", "WristL", "WristR"):
        assert req in node_names, f"Missing required node '{req}' in {node_names}"

    # Verify root node `Pilot` has identity transform (no scale/rotation trap)
    pilot_node = next(n for n in nodes if n.get("name") == "Pilot")
    assert pilot_node.get("translation", [0, 0, 0]) == [0, 0, 0], f"Pilot root translated: {pilot_node}"
    assert pilot_node.get("scale", [1, 1, 1]) == [1, 1, 1], f"Pilot root scaled: {pilot_node}"
    rot = pilot_node.get("rotation", [0, 0, 0, 1])
    assert abs(rot[0]) < 1e-5 and abs(rot[1]) < 1e-5 and abs(rot[2]) < 1e-5 and abs(abs(rot[3]) - 1.0) < 1e-5, \
        f"Pilot root rotated: {pilot_node}"

    # Verify skin bone count <= 60
    skins = g.get("skins", [])
    assert len(skins) == 1, f"Expected 1 skin, found {len(skins)}"
    bone_count = len(skins[0]["joints"])
    assert bone_count <= 60, f"Bone count {bone_count} > 60!"

    # Verify exact animation clips & durations directly from GLTF accessors
    accessors = g.get("accessors", [])
    clips_report = {}
    for anim in g.get("animations", []):
        max_t = 0.0
        for samp in anim.get("samplers", []):
            acc = accessors[samp["input"]]
            if "max" in acc:
                max_t = max(max_t, acc["max"][0])
        clips_report[anim["name"]] = round(max_t, 4)

    expected_clips = {"Idle", "TurnToCabin", "TurnBack", "ThrottlePush"}
    assert set(clips_report.keys()) == expected_clips, f"Clip mismatch: {clips_report}"
    assert abs(clips_report["TurnToCabin"] - 1.500) < 0.001, f"TurnToCabin must be 1.500s, got {clips_report['TurnToCabin']}"

    # Count triangles directly from GLTF mesh primitives
    total_tris = 0
    for mesh in g.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if "indices" in prim:
                total_tris += accessors[prim["indices"]]["count"] // 3
            else:
                total_tris += accessors[prim["attributes"]["POSITION"]]["count"] // 3
    assert total_tris <= 22_000, f"Triangle count {total_tris} > 22,000!"

    # Re-import into clean Blender scene to verify runtime world coordinates in Idle frame 0!
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    bpy.context.scene.render.fps = FPS
    bpy.context.view_layer.update()

    imp_arm = bpy.data.objects.get("Pilot")
    imp_mesh = bpy.data.objects.get("PilotMesh") or next(
        (o for o in bpy.data.objects if o.type == "MESH" and not o.name.lower().startswith("icosphere")), None
    )
    assert imp_arm is not None and imp_mesh is not None, "Failed to re-import Pilot armature + PilotMesh"

    # Activate Idle clip at frame 0 (first frame of Idle)
    if imp_arm.animation_data:
        idle_act = bpy.data.actions.get("Idle") or next((a for a in bpy.data.actions if "Idle" in a.name), None)
        if idle_act:
            imp_arm.animation_data.action = idle_act
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()

    deps = bpy.context.evaluated_depsgraph_get()
    eo = imp_mesh.evaluated_get(deps)
    me = eo.to_mesh()
    max_inf = 0
    verts_bl = []
    for v in me.vertices:
        verts_bl.append(eo.matrix_world @ v.co)
        nz = sum(1 for grp in v.groups if grp.weight > 1e-4)
        max_inf = max(max_inf, nz)
    eo.to_mesh_clear()

    # Convert Blender (x, y, z) -> glTF (x, z, -y)
    def bl_to_gltf(v: Vector) -> tuple[float, float, float]:
        return (round(v.x, 4), round(v.z, 4), round(-v.y, 4))

    bbox_bl_min = Vector((min(v.x for v in verts_bl), min(v.y for v in verts_bl), min(v.z for v in verts_bl)))
    bbox_bl_max = Vector((max(v.x for v in verts_bl), max(v.y for v in verts_bl), max(v.z for v in verts_bl)))
    bbox_gltf_min = (round(bbox_bl_min.x, 4), round(bbox_bl_min.z, 4), round(-bbox_bl_max.y, 4))
    bbox_gltf_max = (round(bbox_bl_max.x, 4), round(bbox_bl_max.z, 4), round(-bbox_bl_min.y, 4))

    # Measure pelvis contact right over seat pan (y in [-0.24, +0.14], |x| < 0.24)
    seat_zs = [v.z for v in verts_bl if -0.24 <= v.y <= 0.14 and abs(v.x) < 0.24 and v.z < 0.20]
    pelvis_contact_y_gltf = round(min(seat_zs), 4)

    # Measure eye midpoint in re-imported Idle frame 0 directly from Head bone world transform
    head_pb = imp_arm.pose.bones["Head"]
    head_pos_bl = imp_arm.matrix_world @ head_pb.head
    eye_bl = head_pos_bl + eye_local_in_head
    eye_gltf = bl_to_gltf(eye_bl)

    # Measure WristL / WristR bone world positions AND palm grip cavity positions
    wr_l_bl = imp_arm.matrix_world @ imp_arm.pose.bones["WristL"].head
    wr_r_bl = imp_arm.matrix_world @ imp_arm.pose.bones["WristR"].head
    grip_l_est = wr_l_bl + hand_basis["L"]["down_f"] * 0.054 + hand_basis["L"]["palm_in"] * 0.055
    grip_r_est = wr_r_bl + hand_basis["R"]["down_f"] * 0.054 + hand_basis["R"]["palm_in"] * 0.055

    report = {
        "file_bytes": size_bytes,
        "file_mib": round(size_bytes / 1024 / 1024, 4),
        "triangles": total_tris,
        "deform_bones": bone_count,
        "max_weights_per_vertex": max_inf,
        "extensions_used": exts,
        "root_node": pilot_node.get("name"),
        "clips_seconds": clips_report,
        "bbox_gltf_min": bbox_gltf_min,
        "bbox_gltf_max": bbox_gltf_max,
        "pelvis_seat_contact_gltf_y": pelvis_contact_y_gltf,
        "pelvis_delta_mm": round((pelvis_contact_y_gltf - SEAT_PAN_TOP_Z) * 1000.0, 1),
        "eye_gltf": eye_gltf,
        "eye_delta_mm": [
            round((eye_gltf[0] - 0.0) * 1000.0, 1),
            round((eye_gltf[1] - 0.740) * 1000.0, 1),
            round((eye_gltf[2] - 0.0) * 1000.0, 1),
        ],
        "wristL_gltf": bl_to_gltf(wr_l_bl),
        "wristR_gltf": bl_to_gltf(wr_r_bl),
        "gripL_cavity_gltf": bl_to_gltf(grip_l_est),
        "gripR_cavity_gltf": bl_to_gltf(grip_r_est),
        "gripL_delta_mm": [
            round((grip_l_est.x - GRIP_L_BL.x) * 1000.0, 1),
            round((grip_l_est.z - GRIP_L_BL.z) * 1000.0, 1),
            round((-grip_l_est.y - (-GRIP_L_BL.y)) * 1000.0, 1),
        ],
        "gripR_delta_mm": [
            round((grip_r_est.x - GRIP_R_BL.x) * 1000.0, 1),
            round((grip_r_est.z - GRIP_R_BL.z) * 1000.0, 1),
            round((-grip_r_est.y - (-GRIP_R_BL.y)) * 1000.0, 1),
        ],
        "verify_flights_wristL_dist_m": round((Vector(bl_to_gltf(wr_l_bl)) - Vector((-0.20, 0.433, -0.61))).length, 4),
        "verify_flights_wristR_dist_m": round((Vector(bl_to_gltf(wr_r_bl)) - Vector(( 0.20, 0.433, -0.61))).length, 4),
        "verify_flights_shuttle_min_y": round(1.18 + bbox_gltf_min[1], 4),
        "verify_flights_shuttle_max_y": round(1.18 + bbox_gltf_max[1], 4),
        "verify_flights_shuttle_max_x": round(-0.62 + bbox_gltf_max[0], 4),
    }
    print("[GLB Verify] " + json.dumps(report, indent=2), flush=True)

    # Hard verifier assertions matching verify_flights.mjs
    assert max_inf <= 4, f"Max weights/vert {max_inf} > 4!"
    assert report["verify_flights_shuttle_min_y"] > 0.72, f"Pilot clips deck: min_y={report['verify_flights_shuttle_min_y']}"
    assert report["verify_flights_shuttle_max_y"] < 2.15, f"Pilot too tall: max_y={report['verify_flights_shuttle_max_y']}"
    assert report["verify_flights_shuttle_max_x"] < -0.25, f"Pilot exceeds left seat: max_x={report['verify_flights_shuttle_max_x']}"
    assert report["verify_flights_wristL_dist_m"] < 0.075, f"WristL too far from yoke: {report['verify_flights_wristL_dist_m']}"
    assert report["verify_flights_wristR_dist_m"] < 0.075, f"WristR too far from yoke: {report['verify_flights_wristR_dist_m']}"

    return report


def main():
    concept.reset_scene()
    mats = concept.build_pbr_material_set()

    upper_parts = concept.build_jacket_and_upper_body(mats, "Pilot_Mesh")
    # Snug rear harness straps tightly onto the back of the jacket so no bright backrest sliver peeks through
    for obj in upper_parts["torso"]:
        if obj.name.startswith("HarnessBack_"):
            for v in obj.data.vertices:
                v.co.y += 0.0065
            obj.data.update()

    # Remove the rigid box ForearmZipPocket_R / ForearmZipPull_R (which cut obliquely into the curved forearm
    # sleeve with a jagged notch); we replace it below with flush conformal ballistic elbow pads on BOTH arms!
    for s_lbl in ("L", "R"):
        kept = []
        for obj in upper_parts[f"sleeves_{s_lbl}"]:
            if obj.name in ("ForearmZipPocket_R", "ForearmZipPull_R"):
                me_rm = obj.data
                bpy.data.objects.remove(obj, do_unlink=True)
                bpy.data.meshes.remove(me_rm)
            else:
                kept.append(obj)
        upper_parts[f"sleeves_{s_lbl}"] = kept

    helmet_objs = concept.build_helmet_and_head(mats, "Pilot_Mesh")
    hand_data = concept.build_gloved_hands(mats, "Pilot_Mesh")
    lower_parts = concept.build_trousers_and_boots(mats, "Pilot_Mesh")

    arm_obj = concept.build_deform_rig(hand_data, "Pilot_Rig")
    concept.skin_pilot_character(arm_obj, upper_parts, helmet_objs, hand_data, lower_parts)
    smooth_arm_and_shoulder_weights(arm_obj, upper_parts)

    all_meshes = [o for o in bpy.data.collections["Pilot_Mesh"].objects if o.type == "MESH"]
    rename_rig_for_contract(arm_obj, all_meshes)
    mesh_obj = join_pilot_meshes(arm_obj, "Pilot_Mesh")

    # Pose into verified shuttle cockpit dimensions and bake as clean seated rest pose
    seated_info = build_seated_bind_pose(arm_obj, mesh_obj, hand_data)

    # Add flush conformal matte ballistic elbow pads centered directly over the real seated elbow bends,
    # transferring exact smooth Arm/Elbow weights from the underlying sleeve and joining cleanly into PilotMesh!
    pad_objs = build_conformal_elbow_pads(arm_obj, mesh_obj, mats)
    if pad_objs:
        # Temporarily remove Armature modifier before join, then re-attach cleanly
        for md in list(mesh_obj.modifiers):
            if md.type == "ARMATURE":
                mesh_obj.modifiers.remove(md)
        bpy.ops.object.select_all(action="DESELECT")
        mesh_obj.select_set(True)
        for po in pad_objs:
            po.select_set(True)
        bpy.context.view_layer.objects.active = mesh_obj
        bpy.ops.object.join()
        mesh_obj = bpy.context.active_object
        mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm_obj
        enforce_max_4_weights(mesh_obj)

    # Author all 4 required NLA animation clips
    build_production_animations(arm_obj, seated_info)

    # Optimize high-freq normal JPEG compression so total uncompressed GLB stays well under 2.0 MiB (and < 1.5 MB!)
    optimize_packed_normal_maps()

    # Save editable production .blend (seated rest pose + all 4 NLA clips + packed PBR maps)
    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = 97
    bpy.context.scene.frame_set(1)
    BLEND_OUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_OUT), compress=True)
    print(f"[Blend] Saved {BLEND_OUT} ({BLEND_OUT.stat().st_size:,} bytes)", flush=True)

    # Export uncompressed production GLB (NO Draco, NO KTX2)
    export_production_glb(arm_obj, mesh_obj, GLB_OUT, jpeg_quality=66)

    # Full re-import & contract verification
    audit_and_verify_glb(GLB_OUT, seated_info["eye_local_in_head"], seated_info["hand_basis"])


if __name__ == "__main__":
    main()
