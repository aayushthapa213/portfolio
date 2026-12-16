#!/usr/bin/env python3
"""Build the phone-first World 2 village blockout and export GLB variants.

Run with Blender 4.5:
  blender -b --python tools/blender/env_town.py -- --output public/models/env
"""
from __future__ import annotations
import json, math, random, sys
from pathlib import Path
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
OUT = ROOT / 'public/models/env'
LAYOUT = ROOT / 'public/models/env/town.layout.json'
RNG = random.Random(713)
bpy.ops.wm.read_factory_settings(use_empty=True)

# Layout uses X/Z on the ground and Y up; Blender uses X/Y on ground and Z up.
def v(x, z, y=0.0): return (x, -z, y)
def material(name, color, rough=0.9, metallic=0.0, emit=0.0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Roughness'].default_value=rough; p.inputs['Metallic'].default_value=metallic
    if emit: p.inputs['Emission Color'].default_value=(*color,1); p.inputs['Emission Strength'].default_value=emit
    return m

M={
 'earth':material('warm valley earth',(0.28,.20,.12)), 'grass':material('terrace grass',(.28,.36,.16)),
 'field':material('sunlit field',(.51,.39,.16)), 'trail':material('rocky trail',(.43,.32,.22)),
 'stone':material('river stone',(.34,.31,.26)), 'water':material('river water',(.16,.31,.32),.3),
 'plaster':material('lime plaster',(.72,.61,.45)), 'brick':material('laterite brick',(.40,.19,.11)),
 'timber':material('weathered timber',(.20,.12,.07)), 'roof':material('dark slate',(.19,.20,.18)),
 'metal':material('aged steel',(.13,.16,.16),.5,.72), 'screen':material('warm display',(.88,.52,.21),.55,.1,1.2),
 'screen_b1':material('display b1',(.88,.52,.21),.55,.1,1.2), 'screen_b2':material('display b2',(.88,.51,.20),.55,.1,1.2),
 'screen_b3':material('display b3',(.87,.52,.20),.55,.1,1.2), 'screen_b4':material('display b4',(.88,.53,.21),.55,.1,1.2),
 'bark':material('pipal bark',(.25,.16,.09)), 'leaf':material('pipal foliage',(.27,.39,.13)),
 'moss':material('deep pipal leaves',(.20,.32,.10)), 'brass':material('aged brass',(.48,.31,.10),.38,.65),
 'flag1':material('prayer flag vermilion',(.65,.12,.06)), 'flag2':material('prayer flag saffron',(.76,.44,.08)),
 'flag3':material('prayer flag indigo',(.13,.22,.42)), 'flag4':material('prayer flag ivory',(.76,.68,.52)),
}

def cube(name, pos, scale, mat, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos); o=bpy.context.object; o.name=name; o.dimensions=scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.data.materials.append(mat)
    if bevel:
        mod=o.modifiers.new('soft cut edges','BEVEL'); mod.width=bevel; mod.segments=2
        o.modifiers.new('weighted corner normals','WEIGHTED_NORMAL')
    return o

def uv(name,pos,scale,mat,segments=12,rings=8):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=pos)
    o=bpy.context.object; o.name=name; o.scale=scale; o.data.materials.append(mat)
    for p in o.data.polygons:p.use_smooth=True
    return o

def cylinder(name,pos,radius,depth,mat,vertices=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=pos)
    o=bpy.context.object; o.name=name; o.data.materials.append(mat); return o

def terrain():
    # Gridded basin with a shallow west ridge, north/east shoulders and stepped southern terrace escarpment.
    verts=[]; faces=[]; nx=nz=81
    for j in range(nz):
        z=-60+j*120/(nz-1)
        for i in range(nx):
            x=-80+i*160/(nx-1)
            ridge=max(0, (abs(x)-55)/25)*2.3 + max(0,(-z-43)/17)*2.7 + max(0,(z-45)/15)*1.2
            wobble=.18*math.sin(x*.17+z*.09)*math.sin(z*.13)
            y=max(0,ridge+wobble)
            # Main village valley and river channel remain low and gently rolling.
            verts.append(v(x,z,y))
    for j in range(nz-1):
        for i in range(nx-1):
            a=j*nx+i; faces.append((a,a+1,a+nx+1,a+nx))
    me=bpy.data.meshes.new('valley terrain mesh'); me.from_pydata(verts,[],faces); me.materials.append(M['earth']); me.materials.append(M['grass'])
    ob=bpy.data.objects.new('terrain valley',me); bpy.context.collection.objects.link(ob)
    for p in me.polygons:
        center= sum((me.vertices[k].co.x for k in p.vertices))/4
        p.material_index=1 if abs(center)>20 else 0
    # Southern stepped retaining edges.
    for k in range(5):
        z=-53+k*3.7; h=1.0+k*.32
        cube(f'terrace riser {k}',v(0,z,-h/2), (155,.42,h), M['stone'],.08)
    # Eastern ridge boundary and western wooded ridge shoulders.
    return ob

def ribbon(name, points, width, mat, lift=.10):
    verts=[]; faces=[]
    for i,(x,z) in enumerate(points):
        if i==0: dx,dz=points[1][0]-x,points[1][1]-z
        else: dx,dz=x-points[i-1][0],z-points[i-1][1]
        l=math.hypot(dx,dz) or 1; nx,nz=-dz/l,dx/l
        for s in (-1,1): verts.append(v(x+nx*width*.5*s,z+nz*width*.5*s,lift))
    for i in range(len(points)-1): a=i*2; faces.append((a,a+1,a+3,a+2))
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.materials.append(mat)
    ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob); return ob

def ground_and_paths(layout):
    # Separate low-poly collision mesh, walkable terrain including gentle outer slopes.
    verts=[]; faces=[]
    for z in range(-60,61,4):
      for x in range(-80,81,4):
        y=max(0,(abs(x)-55)/25*2.3,(-z-43)/17*2.7,(z-45)/15*1.2)
        verts.append(v(x,z,y+.025))
    nx=41
    for j in range(30):
      for i in range(40): a=j*nx+i; faces.append((a,a+1,a+nx+1,a+nx))
    me=bpy.data.meshes.new('walkable ground collision mesh'); me.from_pydata(verts,[],faces)
    ob=bpy.data.objects.new('COLLIDER_ground',me); bpy.context.collection.objects.link(ob)
    # Trail follows the main route and sidestreets; small linked stones soften the edges.
    paths={p['id']:p['points'] for p in layout['paths']}
    for name,mat,width in [('main',M['trail'],3.5),('studio',M['trail'],2.7),('workshop',M['trail'],2.7),('ghat',M['stone'],2.5),('bazaar_loop',M['stone'],3.2)]:
        pts=[(q[0],q[2]) for q in paths[name]]
        ribbon('path '+name,pts,width,mat,.12)
    # River channel curves down the east edge, with a stony bed under the water ribbon.
    river=[(70,60),(69,40),(70,21),(68,5),(70,-12),(68,-32),(66,-60)]
    ribbon('river bed',river,11,M['stone'],-.12)
    ribbon('river surface',river,6.5,M['water'],.02)

def house(name,x,z,front=1.0,wide=9,depth=7):
    # Street-facing brick and limewashed frontage with timber lintels and slate pitched roof.
    y=.08; cube(name+' stone plinth',v(x,z,y+.25),(wide+.35,depth+.25,.5),M['stone'],.08)
    cube(name+' walls',v(x,z,y+1.9),(wide,depth,3.3),M['plaster'],.06)
    # lower brick courses on front and visible side
    cube(name+' brick base',v(x,z+front*(depth/2+.03),y+.55),(wide,.12,.58),M['brick'])
    for dx in (-wide*.34,wide*.34):
        cube(name+' timber post',v(x+dx,z+front*(depth/2+.12),y+1.85),(.18,.18,3.35),M['timber'])
        cube(name+' window',v(x+dx,z+front*(depth/2+.15),y+2.05),(1.15,.08,1.2),M['timber'],.04)
    cube(name+' door',v(x,z+front*(depth/2+.15),y+1.28),(1.05,.12,2.25),M['timber'],.04)
    # two roof planes
    for side in (-1,1):
        o=cube(name+' slate roof',v(x,z+side*depth*.23,y+3.7),(wide+1.0,depth*.58,.18),M['roof'],.04)
        o.rotation_euler[0]=side*.37
    cube(name+' ridge',v(x,z,y+4.05),(wide+1,.2,.18),M['timber'])

def board(board_id,x,z,yaw=0):
    # Screen is a named front-facing quad, placed in Blender local axes then rotated to face path.
    base=Vector(v(x,z,0))
    frame=cube('board frame '+board_id,base+Vector((0,0,2.3)),(4.8,.3,2.85),M['metal'],.07)
    frame.rotation_euler[2]=yaw
    screen=cube('SCREEN_'+board_id,base+Vector((0,.18,2.3)),(4.15,.05,2.2),M['screen'],.02); screen.data.materials[0]=M['screen_'+board_id]; screen.rotation_euler[2]=yaw
    for dx in (-2.12,2.12):
        post=cube('board post '+board_id,base+Vector((dx,0,1.25)),(.16,.18,2.5),M['metal']); post.rotation_euler[2]=yaw
    lip=cube('board cap '+board_id,base+Vector((0,0,3.8)),(5.1,.6,.16),M['timber']); lip.rotation_euler[2]=yaw

def set_pieces():
    # Clustered village fronts bound the lanes without blocking the authored walk paths.
    house('studio editing house',-54,18,1,10,7); house('studio lane home',-67,27,1,8,6); house('studio lane home',-67,8,1,8,6)
    house('bazaar shop',-16,29,-1,8,6); house('bazaar shop',-6,32,-1,8,6); house('tea stall',16,27,-1,7,6)
    house('skills workshop',-55,-28,1,11,8); house('workshop store',-68,-25,1,7,6)
    house('hill pavilion',0,-52,1,10,7)
    board('b1',-8,20,0); board('b2',7,20,0); board('b3',57,-14,math.pi/2); board('b4',-43,-29,math.pi/2)
    # Footbridge crosses the river at the ghat.
    cube('river footbridge',v(69,-3,.55),(18,2.6,.25),M['timber'],.06)
    for x in (63,75):
      for side in (-1,1): cube('bridge rail',v(x,-3+side*1.1,1.2),(.15,.15,1.3),M['timber'])
    for i in range(7):
      z=-1.0-i*.24; x=55+i*.25
      for j,mi in enumerate(('flag1','flag2','flag3','flag4')):
        ob=cube('prayer flag',v(x+j*.55,z,4-i*.32),(.52,.04,.27),M[mi]); ob.rotation_euler[1]=-.22

def scatter_vegetation():
    """Scatter linked low-poly tree prototypes; gltf-transform packs them as GPU instances."""
    prototypes=[]
    for species,leaf_mat,canopy in [('broadleaf',M['leaf'],[(0,0,3.3,1.8),(1.2,.2,3.5,1.25),(-1.0,-.3,3.45,1.35)]),
                                   ('ridge_pine',M['leaf'],[(0,0,3.0,1.45),(0,0,4.0,1.05),(0,0,4.8,.65)])]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=8,radius=.24,depth=2.6,location=(0,0,1.3))
        trunk=bpy.context.object; trunk.name=f'INSTANCE_{species}_trunk'; trunk.data.materials.append(M['bark'])
        parts=[trunk]
        for dx,dz,height,radius in canopy:
            if species=='ridge_pine':
                bpy.ops.mesh.primitive_cone_add(vertices=8,radius1=radius,radius2=.08,depth=height,location=(dx,dz,height))
                crown=bpy.context.object
            else:
                bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=1,location=(dx,dz,height))
                crown=bpy.context.object; crown.scale=(radius,radius*.88,radius*.78)
            crown.name=f'INSTANCE_{species}_crown'; crown.data.materials.append(leaf_mat); parts.append(crown)
        prototypes.append(parts)
    # Edge groves, mixed sizes, and trees along the far side of the ghat. Keep roads and plazas open.
    positions=[]
    for sign in (-1,1):
        for _ in range(66): positions.append((sign*RNG.uniform(59,77),RNG.uniform(-33,56)))
    for _ in range(44): positions.append((RNG.uniform(-76,76),RNG.uniform(-59,-49)))
    for _ in range(26): positions.append((RNG.uniform(-78,78),RNG.uniform(51,59)))
    for i,(x,z) in enumerate(positions):
        if any(math.hypot(x-px,z-pz)<16 for px,pz in [(-54,18),(-55,-28),(0,20),(8,-4),(0,-52),(2,56)]):
            continue
        species=prototypes[1 if abs(x)>66 or z<-50 else 0]
        scale=RNG.uniform(.78,1.18); y=max(0,(abs(x)-55)/25*2.3,(-z-43)/17*2.7,(z-45)/15*1.2)
        for source in species:
            obj=source.copy(); obj.data=source.data; obj.name=source.name
            bpy.context.collection.objects.link(obj); obj.location=Vector((x,-z,y))+source.location; obj.scale*=scale
    for source in [part for tree in prototypes for part in tree]:
        bpy.data.objects.remove(source,do_unlink=True)

def render_preview(path):
    bpy.ops.object.camera_add(location=v(0,125,115)); cam=bpy.context.object; cam.name='Preview camera'; cam.rotation_euler=(math.radians(37),0,0)
    # camera points toward town centre
    direction=Vector(v(0,0,0))-cam.location; cam.rotation_euler=direction.to_track_quat('-Z','Y').to_euler()
    bpy.context.scene.camera=cam
    bpy.ops.object.light_add(type='AREA',location=v(-25,-20,90)); bpy.context.object.data.energy=85000; bpy.context.object.data.shape='DISK'; bpy.context.object.data.size=100
    bpy.ops.object.light_add(type='SUN', location=v(-30,-20,45)); bpy.context.object.data.energy=2.0; bpy.context.object.rotation_euler=(math.radians(25),0,math.radians(-28))
    world=bpy.data.worlds.new('golden hour preview'); bpy.context.scene.world=world; world.use_nodes=True
    world.node_tree.nodes['Background'].inputs['Color'].default_value=(0.42,0.32,0.20,1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value=0.7
    scene=bpy.context.scene; scene.render.engine='BLENDER_EEVEE_NEXT'; scene.render.resolution_x=1400; scene.render.resolution_y=1050; scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'; scene.render.filepath=str(Path(path).resolve()); scene.camera.data.lens=52
    scene.view_settings.view_transform='AgX'; bpy.ops.render.render(write_still=True)

def render_eye_shots(directory):
    """Five eye-level evidence renders: gate, studio, bazaar, chautara, and ghat."""
    scene=bpy.context.scene; scene.render.engine='BLENDER_EEVEE_NEXT'
    scene.eevee.taa_render_samples=12; scene.render.resolution_x=960; scene.render.resolution_y=720
    camera_specs={
      'gate':((2,56,1.65),(8,10,5.5)), 'studio':((-54,33,1.6),(-54,21.5,2.3)),
      'bazaar':((-20,12,1.6),(0,20,2.3)), 'chautara':((8,-28,1.65),(8,-4,6.0)),
      'river-ghat':((58,-20,1.7),(69,-3,2.6)),
    }
    for name,(origin,target) in camera_specs.items():
        bpy.ops.object.camera_add(location=v(*origin)); cam=bpy.context.object
        cam.rotation_euler=(Vector(v(*target))-cam.location).to_track_quat('-Z','Y').to_euler(); cam.data.lens=42; scene.camera=cam
        scene.render.image_settings.file_format='PNG'; scene.render.filepath=str((Path(directory)/f'town-{name}.png').resolve())
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cam,do_unlink=True)

def render_chapter_shots(layout, directory):
    """Render every authored camera from its layout anchor and report ground/LOS clearance."""
    scene=bpy.context.scene; scene.render.engine='BLENDER_EEVEE_NEXT'
    scene.eevee.taa_render_samples=12; scene.render.resolution_x=1024; scene.render.resolution_y=640
    targets={
      'c1_cam':(8, -4, 8), 'c2_cam':(-52, 18, 2.2), 'c3_cam':(-52, -28, 2.2),
      'c4_cam':(8, -4, 8), 'c5_cam':(0, 10, 5),
    }
    depsgraph=bpy.context.evaluated_depsgraph_get()
    anchors={a['id']:a for a in layout['anchors']}
    Path(directory).mkdir(parents=True,exist_ok=True)
    for anchor_id,target in targets.items():
        anchor=anchors[anchor_id]; camera_position=Vector(v(*anchor['position'])); subject=Vector(v(*target))
        ground_hit=scene.ray_cast(depsgraph,camera_position,Vector((0,0,-1)))
        clearance=(camera_position-ground_hit[1]).length if ground_hit[0] else float('inf')
        ray=(subject-camera_position).normalized(); hit=scene.ray_cast(depsgraph,camera_position,ray,distance=(subject-camera_position).length)
        obstruction='none'
        if hit[0] and (hit[1]-camera_position).length < (subject-camera_position).length-1.2:
            obstruction=hit[4].name
        print(f'CAMERA {anchor_id} ground_clearance={clearance:.2f}m los_obstruction={obstruction}')
        bpy.ops.object.camera_add(location=camera_position); cam=bpy.context.object
        cam.rotation_euler=(subject-camera_position).to_track_quat('-Z','Y').to_euler(); cam.data.lens=42; scene.camera=cam
        scene.render.image_settings.file_format='PNG'; scene.render.filepath=str((Path(directory)/f'town-{anchor_id}.png').resolve())
        bpy.ops.render.render(write_still=True); bpy.data.objects.remove(cam,do_unlink=True)

def consolidate_meshes():
    """Join static primitives by material while preserving collision and board screen names."""
    groups={}
    for obj in list(bpy.context.scene.objects):
        if obj.type!='MESH' or obj.name=='COLLIDER_ground' or obj.name.startswith(('SCREEN_','INSTANCE_')):
            continue
        key=obj.data.materials[0].name if obj.data.materials else 'unpainted'
        groups.setdefault(key,[]).append(obj)
    for key,objects in groups.items():
        if len(objects)<2: continue
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objects: obj.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        bpy.ops.object.join()
        bpy.context.object.name='static_merged_'+key.replace(' ','_')

def main():
    argv=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    import argparse
    ap=argparse.ArgumentParser(); ap.add_argument('--output',default=str(OUT)); ap.add_argument('--preview',default=''); ap.add_argument('--shots',default=''); ap.add_argument('--chapter-shots',default=''); args=ap.parse_args(argv)
    out=Path(args.output); out.mkdir(parents=True,exist_ok=True)
    layout=json.loads(LAYOUT.read_text(encoding='utf-8-sig'))
    terrain(); ground_and_paths(layout); set_pieces()
    import env_chautara
    env_chautara.add(sys.modules[__name__])
    scatter_vegetation()
    consolidate_meshes()
    bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active=bpy.context.selected_objects[0]
    raw=ROOT/'tools/blender/out/town.raw.glb'; raw.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(raw),export_format='GLB',use_selection=True,export_apply=True,export_yup=True,export_cameras=False,export_lights=False)
    if args.preview: render_preview(args.preview)
    if args.shots: render_eye_shots(args.shots)
    if args.chapter_shots: render_chapter_shots(layout,args.chapter_shots)
    print('EXPORTED',raw)

if __name__=='__main__': main()

