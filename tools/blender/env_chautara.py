"""Procedural Nepali chautara and broad pipal, built from compact primitives."""
from __future__ import annotations
import math
import bpy
from mathutils import Vector


def add(env):
    V=env.v; cube=env.cube; cylinder=env.cylinder; uv=env.uv; M=env.M
    cx,cz=8,-4
    # Chautara: broad lower plinth and raised circular seat ledge.
    cylinder('chautara lower stone platform',V(cx,cz,.18),7.1,.36,M['stone'],48)
    cylinder('chautara upper seat ledge',V(cx,cz,.52),5.6,.42,M['stone'],48)
    cylinder('chautara inner earth',V(cx,cz,.76),4.45,.12,M['earth'],40)
    # Hand-set rim blocks give the seat edge a locally built stone rhythm.
    for ring,radius,count,y in ((0,6.6,28,.48),(1,5.15,24,.77)):
        for i in range(count):
            a=2*math.pi*i/count
            block=cube('chautara rim stone',V(cx+math.cos(a)*radius,cz+math.sin(a)*radius,y),(.72,.34,.38),M['stone'],.06)
            block.rotation_euler[2]=-a
    # Thick pipal bole with low faceted buttress roots and radiating boughs.
    cylinder('pipal trunk',V(cx,cz,4.65),.92,7.8,M['bark'],20)
    for i in range(8):
        a=2*math.pi*i/8
        start=Vector(V(cx+math.cos(a)*.52,cz+math.sin(a)*.52,1.0))
        end=Vector(V(cx+math.cos(a)*2.55,cz+math.sin(a)*2.55,.9))
        mid=(start+end)*.5
        direction=end-start
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=.68, radius2=.2, depth=direction.length, location=mid)
        root=bpy.context.object; root.name='pipal buttress root'; root.rotation_euler=direction.to_track_quat('Z','Y').to_euler(); root.data.materials.append(M['bark'])
    branches=[(-4,7,3.7),(-2,9,4),(1,9,4.4),(3,8,4),(5,7,3.8),(0,-4,3.9)]
    for dx,dz,h in branches:
        a=Vector(V(cx,cz,5.2)); b=Vector(V(cx+dx,cz+dz,h)); d=b-a
        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=.28, depth=d.length, location=(a+b)*.5)
        branch=bpy.context.object; branch.name='pipal bough'; branch.rotation_euler=d.to_track_quat('Z','Y').to_euler(); branch.data.materials.append(M['bark'])
    # Overlapping low-poly leaf masses form a wide, irregular pipal crown.
    crown=[(-4,-1,8.7,3.3,3.1,2.0),(-2,2,9.7,3.4,3.5,2.4),(1,1,10.0,3.6,3.4,2.5),(4,0,8.8,3.2,3.2,2.1),
           (-3,4,10.1,3.1,3.0,2.2),(2,4,10.5,3.4,3.2,2.3),(0,-3,9.0,3.3,3.1,2.2),(5,-3,8.0,2.7,2.8,1.8),
           (-5,-4,7.8,2.8,2.6,1.8),(-1,-5,8.2,3.0,2.7,1.9)]
    for i,(dx,dz,y,sx,sz,sy) in enumerate(crown):
        uv('pipal canopy cluster',V(cx+dx,cz+dz,y),(sx,sz,sy),M['leaf'] if i%3 else M['moss'] if 'moss' in M else M['leaf'],12,8)
    # Brass lota and folded newspaper are quiet scale cues on the ledge.
    pot=cylinder('brass water pot',V(cx-3.6,cz+1.1,1.03),.27,.48,M['gold'] if 'gold' in M else M['metal'],16)
    cylinder('water pot neck',V(cx-3.6,cz+1.1,1.31),.13,.12,M['metal'],12)
    paper=cube('folded newspaper',V(cx+3.7,cz+1.0,.99),(.42,.32,.035),M['plaster'],.015); paper.rotation_euler[2]=.12
    # Five prayer flags hang beneath the outer canopy in muted cloth tones.
    for i in range(5):
        x=cx-4.4+i*2.15; z=cz-1.2-abs(2-i)*.6; y=7.15-abs(2-i)*.28
        for j,key in enumerate(('flag1','flag2','flag3','flag4')):
            f=cube('pipal prayer flag',V(x+j*.54,z,y-j*.12),(.5,.045,.28),M[key]); f.rotation_euler[1]=-.12
    return None
