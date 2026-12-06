"""
Seneschal Ares Atelier — Blender 5.1 character performance authoring.

The original web character is imported unchanged. New rigid-node performances
are authored here with two-link contact solving, real props and page joints.
Run with Blender (no external assets or libraries):
  blender -b --factory-startup --python scripts/build-ares-atelier.py
  blender -b --factory-startup --python scripts/build-ares-atelier.py -- --preview

The optional preview produces a Blender working file and isolated rendered
frames under .test-temp, not in the distributed application.
"""
from pathlib import Path
import argparse
import math
import sys

import bpy
from mathutils import Quaternion, Vector, Euler

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "app" / "assets" / "ares" / "ares.glb"
DEST = SOURCE.with_name("ares-atelier.glb")
FPS = 24
DEG = math.radians
args = argparse.ArgumentParser()
args.add_argument("--preview", action="store_true")
args.add_argument("--output", type=Path, default=DEST)
opts = args.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.render.fps = FPS
bpy.ops.import_scene.gltf(filepath=str(SOURCE))
scene = bpy.context.scene
scene.render.fps = FPS
ctrl = {o.name.split(" | ")[-1]: o for o in bpy.data.objects if " | CTRL | " in o.name}
body = ctrl["Body"]
root = ctrl["Hover and root"]
head = ctrl["Head gimbal"]
assert all(key in ctrl for key in ("Shoulder.L", "Elbow.L", "Wrist.L", "Shoulder.R", "Elbow.R", "Wrist.R"))
base = {o.name: (o.location.copy(), o.rotation_quaternion.copy(), o.scale.copy()) for o in ctrl.values()}
original_actions = tuple(bpy.data.actions)
for obj in ctrl.values():
    if obj.animation_data:
        obj.animation_data.action = None


def shade(name, rgb, roughness=.35, metallic=0, emission=0):
    """Linear PBR color from an sRGB hex string."""
    c = tuple(int(rgb[i:i+2], 16)/255 for i in (0, 2, 4))
    c = tuple(v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in c)
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*c, 1)
    m.use_nodes = True
    shader = m.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*c, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    if emission:
        shader.inputs["Emission Color"].default_value = (*c, 1)
        shader.inputs["Emission Strength"].default_value = emission
    return m


ink = shade("Atelier | graphite lacquer", "28343b", .3, .45)
leather = shade("Atelier | bound charcoal leather", "2e302b", .53, .05)
gold = shade("Atelier | brushed champagne", "b79560", .28, .74)
paper = shade("Atelier | warm paper", "ead4a6", .8)
paper_edge = shade("Atelier | paper edges", "aa9172", .7)
page_ink = shade("Atelier | editorial ink", "74644e", .7)
glass = shade("Atelier | smoked teal glass", "15383d", .24, .38)
panel = shade("Atelier | illuminated smoked glass", "244e53", .27, .32)
line = shade("Atelier | quiet mint traces", "54a6a4", .36, .12, .32)
mint = shade("Atelier | bright mint photon", "79f4d4", .28, .12, 1.5)
ivory = shade("Atelier | ceramic keycap", "a6bbb4", .36, .12)
key_base = shade("Atelier | teal glass keycaps", "285257", .26, .24, .12)
amber = shade("Atelier | warm active brass", "e6b76a", .35, .48, .55)
checked = shade("Atelier | check light", "73e8b3", .27, .02, 1.12)


def group(name, parent, position=(0, 0, 0), rotation=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = position
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Euler(rotation).to_quaternion()
    return obj


def box(name, parent, location, dimensions, material, bevel=0, rotation=(0, 0, 0)):
    # Mesh dimensions are baked, so modifiers and GLB scales remain independent.
    x, y, z = (d/2 for d in dimensions)
    points = [(a*x, b*y, c*z) for a,b,c in ((-1,-1,-1),(-1,-1,1),(-1,1,-1),(-1,1,1),(1,-1,-1),(1,-1,1),(1,1,-1),(1,1,1))]
    faces = [(0,2,6,4),(1,5,7,3),(0,4,5,1),(2,3,7,6),(0,1,3,2),(4,6,7,5)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = location
    obj.rotation_euler = rotation
    mesh.materials.append(material)
    if bevel:
        bpy.context.view_layer.objects.active = obj
        modifier = obj.modifiers.new("Machined radius", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        modifier.affect = "EDGES"
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    return obj


def line_segment(name, parent, start, end, thickness, material, depth=None):
    """Thin modeled line; used for cover tooling and display traces."""
    start, end = Vector(start), Vector(end)
    vec = end - start
    obj = box(name, parent, (start+end)/2, (thickness, depth or thickness, vec.length), material, thickness*.2)
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = vec.to_track_quat("Z", "Y")
    return obj


def rectangle(name, parent, center, width, height, thickness, mat, y):
    # x/z plane, front side at fixed y.
    x,z = center
    for i, (a,b) in enumerate((
        ((x-width/2,y,z-height/2),(x+width/2,y,z-height/2)),
        ((x+width/2,y,z-height/2),(x+width/2,y,z+height/2)),
        ((x+width/2,y,z+height/2),(x-width/2,y,z+height/2)),
        ((x-width/2,y,z+height/2),(x-width/2,y,z-height/2)),
    )):
        line_segment(f"{name}.{i}", parent, a,b,thickness,mat)


# Four real props are parented to the same body coordinate system as the hands.
# No raster mock-up, billboards, scripted screenshots or external texture URLs.
BOOK = group("ARES_PROP_BOOK", body, (0,-1.13,-.14), (DEG(37),0,0))
book_l = group("Atelier.Book.left hinge", BOOK, rotation=(0,DEG(16),0))
book_r = group("Atelier.Book.right hinge", BOOK, rotation=(0,DEG(-16),0))
for sign, leaf, side in ((-1, book_l,"L"), (1, book_r,"R")):
    box(f"Atelier.Book.leather cover.{side}", leaf, (sign*.47,0,-.091), (.96,.91,.08), leather, .045)
    box(f"Atelier.Book.brass cover edge.{side}", leaf, (sign*.47,0,-.044), (.92,.87,.018), gold, .017)
    box(f"Atelier.Book.page block.{side}", leaf, (sign*.454,0,.020), (.86,.81,.115), paper_edge, .025)
    box(f"Atelier.Book.reading surface.{side}", leaf, (sign*.454,0,.085), (.85,.80,.018), paper, .012)
    for i in range(6):
        length = (.59,.67,.53,.66,.63,.39)[i]
        box(f"Atelier.Book.typeset rule.{side}.{i}", leaf,
            (sign*.45, .26-i*.087, .096), (length,.018,.006), page_ink, .003)
    # Gold tooling visible on the underside even from low desktop viewing angle.
    for sign_y in (-1,1):
        box(f"Atelier.Book.gold border long.{side}.{sign_y}", leaf,
            (sign*.47,sign_y*.386,-.135), (.76,.018,.008), gold, .004)
    for x in (sign*.10,sign*.84):
        box(f"Atelier.Book.gold border short.{side}.{x}", leaf,
            (x,0,-.135), (.016,.77,.008), gold, .004)
box("Atelier.Book.elaborate rounded spine", BOOK, (0,0,-.032), (.15,.9,.20), gold, .052)
for y in (-.31,-.15,.15,.31):
    box(f"Atelier.Book.bound spine band.{y}", BOOK, (0,y,-.066),(.18,.044,.21),leather,.018)
PAGE = group("Atelier.Book.turning page hinge", BOOK, (0,0,.115))
box("Atelier.Book.turning paper leaf",PAGE,(.405,0,0),(.81,.77,.021),paper,.012)
for i in range(5):
    box(f"Atelier.Book.turning rule.{i}",PAGE,(.405,.225-i*.095,.014),(.63-i*.035,.015,.006),page_ink)

KEYBOARD = group("ARES_PROP_KEYBOARD",body,(0,-1.12,-.11),(DEG(25),0,0))
box("Atelier.Keyboard.sculpted chassis",KEYBOARD,(0,0,0),(1.89,.81,.105),ink,.065)
box("Atelier.Keyboard.champagne edge",KEYBOARD,(0,0,.064),(1.82,.74,.035),gold,.035)
box("Atelier.Keyboard.glass deck",KEYBOARD,(0,0,.088),(1.76,.68,.038),glass,.030)
box("Atelier.Keyboard.mint underglow",KEYBOARD,(0,-.379,-.018),(1.57,.026,.045),mint,.010)
keys=[]
for row in range(4):
    for col in range(9):
        x=-.747+col*.187
        y=.247-row*.153
        k=box(f"Atelier.Keyboard.key.{row}.{col}",KEYBOARD,(x,y,.129),(.142,.102,.049),key_base,.014)
        box(f"Atelier.Keyboard.key legend.{row}.{col}",KEYBOARD,(x,y,.158),(.095,.018,.009),line,.003)
        keys.append(k)
box("Atelier.Keyboard.space key",KEYBOARD,(0,-.284,.129),(.69,.065,.05),ivory,.012)
for x in (-.67,.67):
    box(f"Atelier.Keyboard.indicator.{x}",KEYBOARD,(x,-.285,.127),(.13,.035,.038),amber,.009)
KEY_GLOW_L=group("Atelier.Keyboard.left active key glow",KEYBOARD,(-.374,.092,.139))
KEY_GLOW_R=group("Atelier.Keyboard.right active key glow",KEYBOARD,(.374,.092,.139))
for suffix,g in (("L",KEY_GLOW_L),("R",KEY_GLOW_R)):
    box(f"Atelier.Keyboard.active light.{suffix}",g,(0,0,.012),(.136,.102,.038),mint,.014)

# Planning is an intimate working console, near the waist. The display is
# tabletop-like and faces up toward its owner, with a lightly turned chassis.
# The two palms work at comfortable separated points, never near Ares's face.
BOARD = group("ARES_PROP_BOARD",body,(-.04,-1.16,-.26),(DEG(-87),0,DEG(6)))
box("Atelier.Board.graphite rim",BOARD,(0,0,0),(1.16,.11,.93),ink,.052)
box("Atelier.Board.brushed metal trim",BOARD,(0,-.066,0),(1.10,.034,.87),gold,.041)
box("Atelier.Board.smoked display",BOARD,(0,-.089,0),(1.04,.029,.81),glass,.036)
for z in (.31,-.32):
    box(f"Atelier.Board.header.rule.{z}",BOARD,(0,-.111,z),(.88,.017,.024),line,.006)
node_positions=[(-.25,.17),(.21,.08),(-.21,-.19),(.30,-.20)]
for i,(x,z) in enumerate(node_positions):
    box(f"Atelier.Board.node.{i}",BOARD,(x,-.124,z),(.30,.021,.111),gold,.022)
    box(f"Atelier.Board.node glass.{i}",BOARD,(x,-.142,z),(.259,.013,.075),panel,.016)
    box(f"Atelier.Board.node notation.{i}",BOARD,(x,-.155,z),(.164,.012,.021),line,.006)
for i,(a,b) in enumerate((((-.10,.17),(.06,.08)),((.21,.025),(.30,-.143)),((.14,.08),(-.06,-.19)))):
    line_segment(f"Atelier.Board.routing trace.{i}",BOARD,(a[0],-.119,a[1]),(b[0],-.119,b[1]),.023,line)
ACTIVE_NODE=group("Atelier.Board.selected node",BOARD,(.21,-.169,.08))
box("Atelier.Board.selected node outer",ACTIVE_NODE,(0,0,0),(.31,.035,.119),mint,.022)
box("Atelier.Board.selected node inner",ACTIVE_NODE,(0,-.024,0),(.258,.013,.078),glass,.015)
box("Atelier.Board.selected node content",ACTIVE_NODE,(0,-.034,0),(.16,.015,.024),mint,.006)

# A separate portrait slate is balanced at the lower chest, tilted deliberately
# toward the actor. The supporting hand is at the left edge and the right hand
# checks near-side boxes: no forced cross-body reach or display-to-camera pose.
REVIEW = group("ARES_PROP_REVIEW",body,(.06,-1.14,-.25),(DEG(-96),0,DEG(-5)))
box("Atelier.Review.tablet chassis",REVIEW,(0,0,0),(.77,.13,1.08),ink,.059)
box("Atelier.Review.champagne bezel",REVIEW,(0,-.073,0),(.72,.04,1.01),gold,.046)
box("Atelier.Review.smoked screen",REVIEW,(0,-.10,0),(.649,.025,.933),glass,.042)
box("Atelier.Review.top heading",REVIEW,(0,-.122,.346),(.47,.016,.045),mint,.007)
for row,z in enumerate((.17,-.05,-.27)):
    rectangle(f"Atelier.Review.checkbox.{row}",REVIEW,(.18,z),.137,.137,.018,line,-.137)
    box(f"Atelier.Review.row line.{row}",REVIEW,(-.09,-.134,z+.024),(.30,.022,.028),ivory,.008)
    box(f"Atelier.Review.row detail.{row}",REVIEW,(-.064,-.134,z-.035),(.224,.018,.016),line,.005)
CHECKS=[]
for row,z in enumerate((.17,-.05,-.27)):
    g=group(f"Atelier.Review.check mark joint.{row}",REVIEW,(.18,-.155,z))
    line_segment(f"Atelier.Review.check short.{row}",g,(-.048,0,0),(-.013,0,-.035),.033,checked)
    line_segment(f"Atelier.Review.check long.{row}",g,(-.013,0,-.035),(.059,0,.063),.033,checked)
    CHECKS.append(g)

PROPS=(BOOK,KEYBOARD,BOARD,REVIEW)
animated_extra = [*PROPS,book_l,book_r,PAGE,KEY_GLOW_L,KEY_GLOW_R,ACTIVE_NODE,*CHECKS]

# Merge the rigid pieces of each prop/joint into a single multi-material mesh.
# This preserves every modeled detail while drastically reducing draws and
# node traversal in the browser, mobile card and native capture renderer.
for parent in animated_extra:
    children=[child for child in parent.children if child.type=="MESH"]
    if len(children)>1:
        bpy.ops.object.select_all(action="DESELECT")
        for child in children:
            child.select_set(True)
        bpy.context.view_layer.objects.active=children[0]
        bpy.ops.object.join()
        children[0].name=f"{parent.name} | joined detail"
for obj in animated_extra:
    base[obj.name]=(obj.location.copy(),obj.rotation_quaternion.copy(),obj.scale.copy())
# Inactive props default to a tiny scale to preserve the original rest camera.
# Runtime also hides inactive groups to prevent cross-fade geometry leakage.
HIDE=.0001
for p in PROPS:
    base[p.name]=(p.location.copy(),p.rotation_quaternion.copy(),Vector((HIDE,)*3))


def scale(obj,value):
    obj.scale=(value,)*3


def rot(obj,degrees):
    obj.rotation_quaternion = base[obj.name][1] @ Euler(tuple(DEG(x) for x in degrees), "XYZ").to_quaternion()


def reset():
    for obj in [*ctrl.values(),*animated_extra,*GAZE]:
        loc,q,s=base[obj.name]
        obj.location=loc
        obj.rotation_mode="QUATERNION"
        obj.rotation_quaternion=q
        obj.scale=s


def point(parent,xyz):
    """Map prop-local contact targets into common Body coordinates."""
    scaled=Vector(tuple(value*parent.scale[i] for i,value in enumerate(xyz)))
    return parent.rotation_quaternion @ scaled + parent.location


# The imported arm is rigid but fully jointed. Solve actual two-link contact at
# the fixed finger seal's local center, preserving the palm orientation via a
# final wrist quaternion. No disconnected eyes-only/pivot-only imitation.
TIP = {"L":Vector((-.22,-.175,-.295)), "R":Vector((.05,-.055,-.405))}

# The previous point-target solver ignored the imported 1.15x wrist scale
# and the substantial thickness of the rigid finger/palm geometry. Sample the
# actual hand in wrist coordinates so planar contact uses the swept support
# surface, not a fictional point inside the hand.
bpy.context.view_layer.update()
HAND_POINTS={}
for side in ("L","R"):
    wrist=ctrl[f"Wrist.{side}"]
    inv=wrist.matrix_world.inverted()
    vertices=[]
    for mesh in wrist.children:
        if mesh.type=="MESH":
            relative=inv @ mesh.matrix_world
            for v in mesh.data.vertices:
                p=relative @ v.co
                vertices.append(Vector(tuple(p[i]*wrist.scale[i] for i in range(3))))
    assert vertices, f"Missing hand geometry {side}"
    HAND_POINTS[side]=vertices
    TIP[side]=Vector(tuple(TIP[side][i]*wrist.scale[i] for i in range(3)))

# The existing pupils/glints remain recognizable. Their small gaze movement is
# confined inside the luminous iris rather than rotating the whole face alone.
GAZE=[]
for side in ("L","R"):
    for label in (f"glass pupil.{side}",f"display glint.{side}.0"):
        obj=next((x for x in bpy.data.objects if x.name.endswith(label)),None)
        if obj:
            GAZE.append(obj)
            base[obj.name]=(obj.location.copy(),obj.rotation_quaternion.copy(),obj.scale.copy())


def wrist_rotation(side,direction,twist):
    direction=Vector(direction).normalized()
    return Quaternion(direction,DEG(twist)) @ TIP[side].normalized().rotation_difference(direction)


def aim_wrist(side, desired, world_hand, outward=True):
    """Choose anatomical elbow pole and solve the two actual rigid links."""
    s,e,w=(ctrl[f"{joint}.{side}"] for joint in ("Shoulder","Elbow","Wrist"))
    anchor=s.location
    u=e.location.copy()
    v=w.location.copy()
    delta=desired-anchor
    distance=max(.001,delta.length)
    ray=delta/distance
    length_a,length_b=u.length,v.length
    d=max(abs(length_a-length_b)+.008,min(length_a+length_b-.008,distance))
    target=anchor+ray*d
    pole=Vector(((-1 if side=="L" else 1)*(1 if outward else .2),.12,-.78))
    projected=pole-ray*pole.dot(ray)
    if projected.length<.05:
        projected=Vector((0,.6,-1))-ray*Vector((0,.6,-1)).dot(ray)
    projected.normalize()
    along=(length_a**2-length_b**2+d*d)/(2*d)
    perpendicular=math.sqrt(max(0,length_a**2-along**2))
    elbow=anchor+ray*along+projected*perpendicular
    q1=u.normalized().rotation_difference((elbow-anchor).normalized())
    q2=v.normalized().rotation_difference((q1.inverted()@(target-elbow)).normalized())
    s.rotation_quaternion=q1
    e.rotation_quaternion=q2
    w.rotation_quaternion=(q1@q2).inverted()@world_hand
    return (desired-target).length


def touch(side, contact, finger_direction, twist=0, outward=True):
    """Point a scaled finger seal towards an ordinary free-space target."""
    rotation=wrist_rotation(side,finger_direction,twist)
    desired=Vector(contact)-rotation @ TIP[side]
    return aim_wrist(side,desired,rotation,outward)


def surface_touch(side, contact, normal, direction, twist=0, clearance=.028, outward=True, precise=False):
    """Place every hand vertex on the accessible side of a real prop face.

    The wrist center is adjusted using the furthest extent of the orientation-
    transformed palm, fingers and bearing. The visible finger reaches the
    screen; the rest of the hand remains in front of it.
    """
    normal=Vector(normal).normalized()
    rotation=wrist_rotation(side,direction,twist)
    contact=Vector(contact)
    if precise:
        # Choose the real touching vertex near the modeled finger seal *on
        # the facing support plane*. A centerline target alone can miss the
        # button visibly because the imported mitt is asymmetric and broad.
        vertices=[rotation @ v for v in HAND_POINTS[side]]
        support=min(normal.dot(v) for v in vertices)
        ideal=rotation @ TIP[side]
        touching=min((v for v in vertices if normal.dot(v)<support+.004),
                     key=lambda v:(v-ideal).length_squared)
        desired=contact-touching+normal*clearance
        desired+=normal*max(0,normal.dot(contact)+clearance-support-normal.dot(desired))
    else:
        desired=contact-rotation @ TIP[side]
        support=min(normal.dot(rotation @ v) for v in HAND_POINTS[side])
        required=normal.dot(contact)+clearance-support
        desired+=normal*(required-normal.dot(desired))
    return aim_wrist(side,desired,rotation,outward)


def panel_touch(side,prop,x,z,lift=0,twist=0):
    normal=prop.rotation_quaternion @ Vector((0,-1,0))
    outward=prop.rotation_quaternion @ Vector((0,0,-1))
    # The finger reaches *along* the console and then dips onto its surface.
    # A shallow approach gives a softly extended wrist rather than raising a
    # clenched palm in front of the cheek just to point at a tiny display.
    return surface_touch(side,point(prop,(x,-.205-lift,z)),normal,
                         -normal*.42+outward*.90,twist,clearance=.008,precise=True)


def support_slate(prop,x,z,side="L",twist=0):
    sign=-1 if side=="L" else 1
    edge=prop.rotation_quaternion @ Vector((sign,0,0))
    forward=prop.rotation_quaternion @ Vector((0,0,-1))
    normal=prop.rotation_quaternion @ Vector((0,-1,0))
    # Touch the rigid side rim with the palm and first fingers. Approach from
    # slightly behind and along the edge; all geometry stays beyond the edge
    # plane, so the support reads as an ergonomic hold rather than clipping.
    return surface_touch(side,point(prop,(x,-.02,z)),edge,
                         -edge*.62+forward*.74-normal*.13,twist,clearance=.004,precise=True)


def desk_touch(side,prop,xyz,twist=0):
    normal=prop.rotation_quaternion @ Vector((0,0,1))
    tangent=prop.rotation_quaternion @ Vector((.1 if side=="L" else -.1,-.38,0))
    return surface_touch(side,point(prop,xyz),normal,-normal*.92+tangent,twist,
                         clearance=.014)


def pose_common(t,look=(0,0,0),torso=(0,0,0),lift=0,eye=1,brow=(0,0,0)):
    root.location.z += lift
    rot(body,torso)
    rot(head,look)
    for side in ("L","R"):
        e=ctrl[f"Eye blink.{side}"]
        e.scale=(base[e.name][2].x,base[e.name][2].y,base[e.name][2].z*eye)
        rot(ctrl[f"Eyebrow.{side}"],brow if side=="L" else (-brow[0],-brow[1],brow[2]))


def focus_on(target,scan=0,max_pitch=40,extra_pitch=25,max_yaw=46):
    """Aim head + screen pupils down and towards the actual local work point.

    The eye plane sits above and in front of the head hinge; the extra pitch
    accounts for that parallax while preserving an expressive three-quarter
    view. Local pupil offsets add the final gaze cue inside each iris.
    """
    delta=Vector(target)-head.location
    yaw=math.degrees(math.atan2(delta.x,max(.15,-delta.y)))
    down=math.degrees(math.atan2(-delta.z,math.hypot(delta.x,delta.y)))
    yaw=max(-max_yaw,min(max_yaw,yaw*.91+scan*2.0))
    pitch=max(15,min(max_pitch,down+extra_pitch))
    rot(head,(pitch,0,yaw))
    for obj in GAZE:
        loc=base[obj.name][0].copy()
        loc.x+=max(-.052,min(.052,yaw*.0011+scan*.013))
        loc.z-=.055
        obj.location=loc

def book_pose(t,phase=0,leaf=25,scan=0,show_page=1,open=1,show_book=1):
    scale(BOOK,show_book)
    pose_common(t, look=(0,0,0),torso=(2,0,-4),lift=.035,
                eye=.81,brow=(0,10,0))
    focus_on(point(BOOK,(scan*.42,0,.12)),scan)
    # The left stabilizes the page stack while the right rides the leaf arc.
    # A paper hinge turns the physically modeled printed page.
    PAGE.rotation_quaternion=Quaternion((0,1,0),DEG(-leaf))
    scale(PAGE,show_page if open>.9 else HIDE)
    fold=16+(1-open)*64
    book_l.rotation_quaternion=Quaternion((0,1,0),DEG(fold))
    book_r.rotation_quaternion=Quaternion((0,1,0),DEG(-fold))
    outer=.77*(.32+.68*open)
    lip=.14+.55*(1-open)
    touch("L",point(BOOK,(-outer,-.05,lip)),(.57,-.46,-.57),-9)
    if phase>=.15:
        leaf_contact=PAGE.rotation_quaternion @ Vector((.68,-.08,.028)) + PAGE.location
        contact=point(BOOK,leaf_contact)
        touch("R",contact,(-.45,-.58,-.65),15)
    else:
        touch("R",point(BOOK,(outer,-.06,lip)),(-.55,-.46,-.60),10)


def type_pose(t,left=0,right=0,key=0,look=0):
    scale(KEYBOARD,1)
    pose_common(t,look=(0,0,0),torso=(3,0,-7),lift=.015,
                eye=.76,brow=(0,12,0))
    lx=-.44+(key%3)*.10
    rx=.43-(key%3)*.091
    focus_on(point(KEYBOARD,(look*.3,.03,.18)),look)
    desk_touch("L",KEYBOARD,(lx,.045,.18+left),-15)
    desk_touch("R",KEYBOARD,(rx,.045,.18+right),12)
    KEY_GLOW_L.location.x=lx
    KEY_GLOW_R.location.x=rx
    KEY_GLOW_L.scale=(1,1,.95 if left<.08 else .002)
    KEY_GLOW_R.scale=(1,1,.95 if right<.08 else .002)


def tool_pose(t,selector=-.18,lift=.0,gesture=0,look=0):
    """Deliberate console selection instead of another identical typing loop."""
    scale(KEYBOARD,1)
    pose_common(t,look=(0,0,0),torso=(2,0,-5),lift=.02,
                eye=.84,brow=(0,8,0))
    focus_on(point(KEYBOARD,(selector,.11,.18)),look*.25)
    desk_touch("L",KEYBOARD,(selector,.11,.18+lift),-22)
    if gesture>.4:
        touch("R",(1.42,-.49,.62),(.72,-.36,.60),34)
    else:
        desk_touch("R",KEYBOARD,(.63,-.18,.18+lift),12)
    KEY_GLOW_L.location=(selector,.11,.139)
    KEY_GLOW_R.location=(.63,-.18,.139)
    KEY_GLOW_L.scale=(1,1,1 if lift<.07 else .002)
    KEY_GLOW_R.scale=(1,1,1 if gesture<.4 else .002)


def plan_pose(t,node=(.21,.08),wrist_z=.035,look=0):
    scale(BOARD,1)
    pose_common(t,look=(0,0,0),torso=(1,0,10),lift=.025,
                eye=.87,brow=(0,8,0))
    ACTIVE_NODE.location=(node[0],-.169,node[1])
    focus_on(point(BOARD,(node[0],-.205,node[1])),look*.15,max_pitch=29,extra_pitch=11,max_yaw=17)
    support_slate(BOARD,-.584,-.04,twist=-28)
    panel_touch("R",BOARD,node[0],node[1],wrist_z,twist=8)


def review_pose(t,row=0,complete=-1,raised=.05):
    scale(REVIEW,1)
    pose_common(t,look=(0,0,0),torso=(2,0,-9),lift=.02,
                eye=.83,brow=(0,11,0))
    for n,g in enumerate(CHECKS):
        scale(g,1 if n<=complete else HIDE)
    z=.17-row*.22
    focus_on(point(REVIEW,(.18,-.19,z)),max_pitch=29,extra_pitch=11,max_yaw=16)
    panel_touch("R",REVIEW,.18,z,raised,twist=9)
    support_slate(REVIEW,-.389,.025,twist=-25)


def request_pose(t,wave=0,hop=0,tilt=0,waiting=False):
    pose_common(t,look=(2,tilt,3+wave*2),torso=(2,-3*tilt/8,-3),lift=hop,
                eye=1,brow=(0,-6,0))
    touch("L",(-1.98-.12*wave,-.50,1.60+.10*wave),(-.58-.18*wave,-.08,.82),15+22*wave)
    touch("R",(1.22,-.3,-.08),(.44,-.45,-.77),10)


def question_pose(t,tilt=0,openness=0):
    pose_common(t,look=(3,-14-tilt*.3,5+tilt*.2),torso=(-3,3,0),lift=.025,eye=1,brow=(0,-6,0))
    touch("L",(-1.59-.09*openness,-.55,.47+.10*openness),(-.83,-.2,.53),-35)
    touch("R",(1.55+.10*openness,-.54,.48+.1*openness),(.82,-.24,.52),30)


def finished_pose(t,hop=0,arms=.0):
    pose_common(t,look=(3+arms*5,-3,-5),torso=(-4,0,4),lift=hop,eye=.90,brow=(0,-6,0))
    touch("L",(-1.94-.07*arms,-.46,1.40+.21*arms),(-.53,-.08,.85),10)
    touch("R",(1.52,-.41,.56+.10*arms),(.75,-.3,.57),25)


def concern_pose(t,tilt=0,open_hand=.0):
    pose_common(t,look=(11,9,-11+tilt),torso=(3,0,1),lift=-.045,
                eye=.74,brow=(0,13,-2))
    touch("R",(1.11,-.54,.92+tilt*.018),(-.50,-.22,.84),4)
    touch("L",(-1.46,-.48,.13+.14*open_hand),(-.91,-.20,.36),-33)


def search_pose(t,look=0,lean=0):
    pose_common(t,look=(8+lean,look/2,look),torso=(3,look/4,0),lift=.025,
                eye=.78,brow=(0,11,0))
    touch("L",(-1.37,-.55,.38),(-.6,-.6,.53),-17)
    touch("R",(1.2,-.34,.83),(-.44,-.24,.87),6)


objects=[*ctrl.values(),*animated_extra,*GAZE]


def channels(obj):
    if obj in GAZE: return ("location",)
    if obj==root: return ("location","rotation_quaternion")
    if obj==body or obj==head: return ("rotation_quaternion",)
    if obj.name.endswith("Eye blink.L") or obj.name.endswith("Eye blink.R"): return ("scale",)
    if obj in ctrl.values(): return ("rotation_quaternion",)
    if obj in PROPS: return ("location","rotation_quaternion","scale")
    if obj == PAGE: return ("rotation_quaternion","scale")
    if obj in (book_l,book_r): return ("rotation_quaternion",)
    if obj in (*CHECKS,): return ("scale",)
    return ("location","scale")


def author(name,beats,painter):
    """A Blender multi-slot action shared by each keyed prop and control."""
    action=bpy.data.actions.new(name=f"Seneschal_{name}")
    action.use_fake_user=True
    slots={}
    for obj in objects:
        ad=obj.animation_data_create()
        ad.action=action
        slot=action.slots.new(id_type="OBJECT",name=obj.name)
        ad.action_slot=slot
        slots[obj.name]=slot
    # Compute contact poses at 12 FPS for the two upright work surfaces.
    # Sparse quaternion interpolation had allowed a real finger to cross a
    # tablet between individually correct poses. Smooth eased interpolation of
    # the contact coordinates, then re-solve IK, keeps the full trajectory on
    # the actual face (and lets check states stay discrete).
    if name in ("Planning","ToolReview"):
        defaults=({"node":(.21,.08),"wrist_z":.035,"look":0} if name=="Planning"
                  else {"row":0,"complete":-1,"raised":.05})
        samples=[]
        for i in range(len(beats)-1):
            at,a=beats[i];bt,b=beats[i+1]
            start,end={**defaults,**a},{**defaults,**b}
            frames=max(1,round((bt-at)*12))
            for n in range(frames):
                p=n/frames
                ease=p*p*(3-2*p)
                out={}
                for k,v in start.items():
                    target=end[k]
                    out[k]=v if k=="complete" else tuple(x+(y-x)*ease for x,y in zip(v,target)) if isinstance(v,tuple) else v+(target-v)*ease
                samples.append((at+(bt-at)*p,out))
        beats=[*samples,beats[-1]]
    for time,params in beats:
        reset()
        painter(time,**params)
        frame=round(time*FPS)
        for obj in objects:
            for path in channels(obj):
                obj.keyframe_insert(data_path=path,frame=frame,group="Atelier Performance")
    # Use the Blender keyframe handles for natural acceleration and follow-through.
    for layer in action.layers:
        for strip in layer.strips:
            for slot in action.slots:
                bag=strip.channelbag(slot)
                if bag:
                    for curve in bag.fcurves:
                        for k in curve.keyframe_points:
                            k.interpolation="BEZIER"
                            k.handle_left_type=k.handle_right_type="AUTO_CLAMPED"
    for obj in objects:
        ad=obj.animation_data
        ad.action=None
        track=ad.nla_tracks.new()
        track.name=action.name
        strip=track.strips.new(action.name,0,action)
        strip.action_slot=slots[obj.name]
        track.mute=True
    return action


def cue(t,**params): return (t,params)


# Human-paced loops from sparse, individually placed key poses. Several beats
# contain different actions, not sinusoidal joint wobble over the Idle clip.
reading=[cue(0,scan=-1),cue(.8,scan=-.4),cue(1.7,scan=.65),cue(2.4,scan=1),
         cue(2.9,phase=1,leaf=22,scan=.8),cue(3.35,phase=1,leaf=74,scan=.35),
         cue(3.74,phase=1,leaf=132,scan=-.3),cue(4.05,phase=1,leaf=163,scan=-.7),
         cue(4.50,phase=0,leaf=168,scan=-1),cue(5.1,phase=0,leaf=168,scan=-.45),
         cue(5.13,leaf=168,scan=-.45,show_page=HIDE),cue(5.17,leaf=24,scan=-.45,show_page=HIDE),
         cue(5.21,leaf=24,scan=-.4),cue(6.6,scan=.75),cue(7.5,scan=-1)]
# The second paper leaf exists in the underlying book. Reset only after the
# right hand releases the page so it is read as a stack, not a held sheet.
author("Reading",reading,book_pose)
author("ReadingEnter",[cue(0,open=.05,show_book=.20,show_page=HIDE),
                       cue(.24,open=.12,show_book=.75,show_page=HIDE),
                       cue(.55,open=.72,show_book=1,show_page=HIDE),
                       cue(.86,open=1,show_book=1,scan=-1),cue(1.05,scan=-1)],book_pose)
author("Researching",[(t,{**p,"scan":-p.get("scan",0)}) for t,p in reading],book_pose)
typing=[cue(0,left=.12,right=.03,key=0),cue(.29,left=.02,right=.13,key=1,look=1),
        cue(.58,left=.15,right=.01,key=2,look=1),cue(.85,left=.01,right=.08,key=2),
        cue(1.2,left=.10,right=.01,key=1),cue(1.48,left=.01,right=.11,key=0,look=-1),
        cue(1.90,left=.14,right=.14,key=0,look=-1),cue(2.32,left=.13,right=.13,key=2),
        cue(2.7,left=.02,right=.12,key=1),cue(3.0,left=.13,right=.02,key=2),
        cue(3.38,left=.03,right=.13,key=0),cue(3.70,left=.13,right=.03,key=1),
        cue(4.06,left=.03,right=.12,key=2,look=1),cue(4.38,left=.11,right=.04,key=1),
        cue(4.70,left=.12,right=.12,key=0,look=-1),cue(5.30,left=.12,right=.03,key=0)]
building=author("Building",typing,type_pose)
author("Working",typing,type_pose)
author("UsingTools",[cue(0,selector=-.22,gesture=1,lift=.09),cue(.5,selector=-.22,gesture=1),
                     cue(1.05,selector=.02,gesture=1,lift=.15),cue(1.4,selector=.02,gesture=1),
                     cue(1.9,selector=-.31,gesture=0,lift=.08),cue(2.4,selector=-.31,gesture=0),
                     cue(3.1,selector=-.12,gesture=1,lift=.08,look=3),cue(3.6,selector=-.12,gesture=1),
                     cue(4.2,selector=.12,gesture=1,lift=.12),cue(4.75,selector=.12,gesture=1),
                     cue(5.3,selector=-.22,gesture=1,lift=.09)],tool_pose)
author("Planning",[cue(0),cue(.65,wrist_z=.11),cue(1.25,node=(.21,.08),wrist_z=.025),
                    cue(1.7,node=(.31,.20),wrist_z=.02,look=-4),cue(2.2,node=(.26,-.09),wrist_z=.02),
                    cue(2.8,node=(.30,-.20),wrist_z=.05),cue(3.4,node=(.30,-.20),wrist_z=.13,look=3),
                    cue(4.4,node=(.16,-.02),wrist_z=.13),cue(5.7,node=(.21,.08),wrist_z=.035)],plan_pose)
author("ToolReview",[cue(0,row=0,complete=-1),cue(.62,row=0,raised=.0,complete=0),
                      cue(1.1,row=0,raised=.1,complete=0),cue(1.7,row=1,raised=.08,complete=0),
                      cue(2.3,row=1,raised=.0,complete=1),cue(2.85,row=1,raised=.12,complete=1),
                      cue(3.35,row=2,raised=.1,complete=1),cue(3.95,row=2,raised=.0,complete=2),
                      cue(4.65,row=2,raised=.18,complete=2),cue(5.5,row=0,raised=.1,complete=2)],review_pose)
author("ApprovalEnter",[cue(0,wave=0,hop=0),cue(.16,wave=-.8,hop=-.14,tilt=-4),
                         cue(.38,wave=.6,hop=.34,tilt=4),cue(.56,wave=-.7,hop=.46),
                         cue(.76,wave=.8,hop=.27,tilt=4),cue(.94,wave=-.3,hop=-.08),
                         cue(1.22,wave=0,hop=.025),cue(1.50,wave=0,hop=.025)],request_pose)
author("ApprovalWaiting",[cue(0,hop=.025),cue(.7,hop=.05,tilt=3),cue(1.8,hop=.02),
                          cue(3.35,hop=.04,wave=.12),cue(4.1,hop=.025),
                          cue(5.2,wave=-.65,hop=.06,tilt=-2),cue(5.55,wave=.66,hop=.07,tilt=3),
                          cue(5.9,wave=-.30,hop=.035),cue(6.2,hop=.025),cue(7.5,hop=.025)],request_pose)
author("QuestionWaiting",[cue(0),cue(.5,tilt=9,openness=1),cue(1.4,tilt=6,openness=.8),
                           cue(2.3,tilt=-2,openness=.4),cue(4.8,tilt=9,openness=.8),cue(6.4)],question_pose)
author("TurnEndEnter",[cue(0,hop=0,arms=-.4),cue(.15,hop=-.10,arms=-.8),cue(.43,hop=.43,arms=1),
                        cue(.65,hop=.40,arms=.85),cue(.89,hop=-.04,arms=.1),cue(1.16,hop=.04,arms=0),
                        cue(1.45,hop=.04,arms=0)],finished_pose)
author("TurnEnd",[cue(0,hop=.03),cue(.85,hop=.05,arms=.2),cue(2.0,hop=.02,arms=-.14),
                   cue(3.7,hop=.05,arms=.1),cue(5.2,hop=.03)],finished_pose)
author("Concern",[cue(0),cue(.6,tilt=-4,open_hand=.5),cue(1.5,tilt=2,open_hand=1),
                   cue(2.8,tilt=5,open_hand=.5),cue(4.0,tilt=0,open_hand=0),cue(5.8)],concern_pose)
author("Searching",[cue(0,look=-5),cue(.6,look=-13,lean=3),cue(1.6,look=-3),
                     cue(2.6,look=10,lean=4),cue(3.6,look=2),cue(5.2,look=-5)],search_pose)

# Restore the exact neutral state before export. Original slots remain intact.
reset()
for obj in objects:
    if obj.animation_data:
        original=next((a for a in original_actions if a.name=="Seneschal_Idle"),None)
        slot=next((s for s in original.slots if s.identifier[2:]==obj.name),None) if original else None
        if slot and obj in ctrl.values():
            obj.animation_data.action=original
            obj.animation_data.action_slot=slot
        else:
            obj.animation_data.action=None
scene.frame_set(0)
bpy.context.view_layer.update()

opts.output.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(opts.output),export_format="GLB",
    export_animations=True,export_animation_mode="ACTIONS",export_force_sampling=False,
    export_frame_range=False,export_anim_slide_to_zero=True,export_nla_strips=True,
    export_morph=True,export_morph_animation=True,
)
print("ARES_ATELIER_OK",opts.output,opts.output.stat().st_size)

if opts.preview:
    preview=ROOT/".test-temp"/"ares-atelier-authoring"
    preview.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(preview/"ares-atelier.blend"))
    scene.render.engine="BLENDER_EEVEE"
    scene.render.resolution_x=720
    scene.render.resolution_y=720
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format="PNG"
    scene.world=bpy.data.worlds.new("Atelier neutral studio")
    scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.025,.038,.053,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value=.5
    def light(name,pos,power,color,size):
        data=bpy.data.lights.new(name,"AREA")
        data.energy=power
        data.color=color
        data.shape="DISK"
        data.size=size
        obj=bpy.data.objects.new(name,data)
        scene.collection.objects.link(obj)
        obj.location=pos
        obj.rotation_euler=(Vector((0,0,2.4))-obj.location).to_track_quat("-Z","Y").to_euler()
    light("Key",(-4,-6,7),1100,(1,.91,.79),4)
    light("Fill",(4,-4,4),550,(.65,.90,.97),4)
    light("Rim",(2,3,6),900,(1,.78,.56),3)
    camera=bpy.data.objects.new("Atelier camera",bpy.data.cameras.new("Atelier camera"))
    scene.collection.objects.link(camera)
    camera.location=(0,-12.3,4.0)
    camera.rotation_euler=(Vector((0,0,2.55))-camera.location).to_track_quat("-Z","Y").to_euler()
    camera.data.type="ORTHO"
    camera.data.ortho_scale=5.75
    scene.camera=camera
    for n,frame in (("Reading",46),("Reading",83),("Building",19),("Planning",48),("ToolReview",100),("ApprovalEnter",13),("QuestionWaiting",33),("TurnEndEnter",10),("Concern",53)):
        action=bpy.data.actions[f"Seneschal_{n}"]
        for obj in objects:
            slot=next((s for s in action.slots if s.name_display==obj.name),None)
            if not slot:
                slot=next((s for s in action.slots if s.identifier[2:]==obj.name),None)
            if slot:
                obj.animation_data.action=action
                obj.animation_data.action_slot=slot
        scene.frame_set(frame)
        scene.render.filepath=str(preview/f"{n}-{frame}.png")
        bpy.ops.render.render(write_still=True)
    print("ARES_ATELIER_PREVIEW",preview)
