"""Original faceted meshes for the pass. Z up, +Y forward, feet at Z=0.
Each closed loft uses explicit silhouette sections. Paint is stored on GLB corners,
so a whole character uses one draw material, including its cloth and details.
"""
from math import sin, cos, pi, tau, sqrt
from pathlib import Path
from random import Random

import bpy
import bmesh
from mathutils import Vector, Matrix

OUT = Path(__file__).parent / 'assets'
INK, BOOT, HAIR, IRON, SLATE, EDGE = '101629','211b2d','171428','233654','405c80','82a4bb'
GOLD, HONEY, BRASS, IVORY = 'ffbe51','ffe399','ae562c','ffedbc'
WINE, RED, SCARLET, CORAL = '591932','b82932','ed3935','ff6340'
SKIN, SHADOW, BROWN, DARK = 'f5aa71','b96048','854335','412638'
TEAL, JADE = '10848a','50e1c3'
SIDES = (-1, 1)


def rgb(color):
    if isinstance(color, str):
        return tuple(bytes.fromhex(color))
    return color


def shade(color, f):
    return tuple(min(255, v*f) for v in rgb(color))


def blend(a, b, t):
    return tuple(x+(y-x)*t for x,y in zip(rgb(a),rgb(b)))


class Sculpture:
    def __init__(self, name):
        self.name = name
        self.verts, self.faces, self.paint = [], [], []
        self.frame = Matrix.Identity(4)
        self.joints = []

    def loft(self, rings, color):
        """Join transverse rings. A list paints separate bands along the surface."""
        n, start = len(rings[0]), len(self.verts)
        colors = color if isinstance(color, list) else [color]*(len(rings)-1)
        assert len(colors) == len(rings)-1
        for row in rings:
            assert len(row) == n
            self.verts.extend(self.frame @ Vector(p) for p in row)
        self.faces.append(tuple(reversed(range(start,start+n))))
        self.paint.append(colors[0])
        for k,c in enumerate(colors):
            for i in range(n):
                a, b = start+k*n+i, start+k*n+(i+1)%n
                self.faces.append((a,b,b+n,a+n))
                self.paint.append(c)
        self.faces.append(tuple(range(len(self.verts)-n,len(self.verts))))
        self.paint.append(colors[-1])

    def profile(self, color, rows, n=10, angle=0):
        # z, half width, half depth, x, y
        self.loft([[(x+rx*cos(i*tau/n+angle), y+ry*sin(i*tau/n+angle), z)
                    for i in range(n)] for z,rx,ry,x,y in rows], color)

    def sweep(self, color, path, n=7, flat=1, axis=(1,0,0)):
        # Parallel transport around bends keeps ribbon folds from twisting.
        pts = [Vector(p[:3]) for p in path]
        u = Vector(axis)
        rings = []
        for i,(p,section) in enumerate(zip(pts,path)):
            t = (pts[min(i+1,len(pts)-1)] - pts[max(0,i-1)]).normalized()
            if abs(t.dot(u)) > .985:
                u = t.orthogonal().normalized()
            v = t.cross(u).normalized()
            u = v.cross(t)
            r = section[3]
            rings.append([p+r*(u*cos(j*tau/n)+v*flat*sin(j*tau/n)) for j in range(n)])
        self.loft(rings,color)

    def jewel(self, color, pos, r, n=7):
        x,y,z = pos
        a,b,c = (r,r,r) if isinstance(r,(float,int)) else r
        self.profile(color, [(z+c*h,a*w,b*w,x,y) for h,w in [(-.92,.4),(-.2,1),(.5,.88),(.95,.36)]], n)

    def panel(self, color, points, offset):
        self.loft([points,[Vector(p)+Vector(offset) for p in points]], color)

    def save(self, lighting=None, glow=False):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.verts,[],self.faces)
        assert not mesh.validate(), self.name
        bm = bmesh.new()
        bm.from_mesh(mesh)
        assert all(e.is_manifold for e in bm.edges)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        if self.name == 'courtyard':
            # Tops and bevels only. The fixed camera never sees the underside.
            bm.normal_update()
            keep = [f.normal.z > .01 for f in bm.faces]
            self.paint = [c for c,visible in zip(self.paint,keep) if visible]
            bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.normal.z<=.01],context='FACES')
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        soft = self.name in ('player','infantry','boss','wolf','cavalry','flame')
        if soft:
            for polygon in mesh.polygons:
                polygon.use_smooth = True
            mesh.set_sharp_from_angle(angle=1.18)
        colors = mesh.color_attributes.new(name='Paint',type='FLOAT_COLOR',domain='CORNER')
        # A cool fill and warm key keep overlapping plates legible at phone size.
        assert len(mesh.polygons)==len(self.paint)
        for face,c in zip(mesh.polygons,self.paint):
            nx,ny,nz = face.normal
            value = .89 + nz*.105 + nx*.08
            for i in face.loop_indices:
                p = mesh.vertices[mesh.loops[i].vertex_index].co
                if soft:
                    normal = mesh.corner_normals[i].vector
                    # Hand-painted shadow ramp, with a blue sky fill and gold backlight.
                    f = .92 + normal.z*.133 + normal.x*.067
                    highlight = max(0, -.65*normal.x-.71*normal.y+.27*normal.z)**5
                    col = blend(shade(c, f), 'ffd187', .235*highlight)
                else:
                    col = lighting(p, c) if lighting else shade(c, value)
                colors.data[i].color = (*[(v/255)**2.2 for v in rgb(col)],1)
        obj = bpy.data.objects.new(self.name,mesh)
        bpy.context.collection.objects.link(obj)
        mat = bpy.data.materials.new(self.name+'Paint')
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        paint = nodes.new('ShaderNodeVertexColor')
        paint.layer_name = 'Paint'
        surf = nodes.get('Principled BSDF')
        mat.node_tree.links.new(paint.outputs['Color'],surf.inputs['Base Color'])
        surf.inputs['Roughness'].default_value = .78
        if glow:
            surf.inputs['Emission Color'].default_value = (.64,.045,.002,1)
        # Keep the original rest pose in GLB. Isolate rigid limbs around hip
        # pivots for the lightweight stride cycle driven by the game clock.
        if self.joints:
            self.joints.append((len(self.faces), None, None))
            assert self.joints[0][0] == 0
            for (start,name,pivot), (end,_,_) in zip(self.joints,self.joints[1:]):
                first = min(self.faces[start])
                last = max(max(f) for f in self.faces[start:end])+1
                part = bpy.data.meshes.new(name)
                part.from_pydata([v-pivot for v in self.verts[first:last]], [],
                    [tuple(i-first for i in f) for f in self.faces[start:end]])
                for polygon in part.polygons:
                    polygon.use_smooth = True
                part.set_sharp_from_angle(angle=1.18)
                part_colors = part.color_attributes.new(name='Paint',type='FLOAT_COLOR',domain='CORNER')
                offset = mesh.polygons[start].loop_start
                for i,corner in enumerate(part_colors.data):
                    corner.color=colors.data[offset+i].color
                part.materials.append(mat)
                limb = bpy.data.objects.new(name,part)
                limb.location = pivot
                bpy.context.collection.objects.link(limb)
            bpy.data.objects.remove(obj,do_unlink=True)
        else:
            mesh.materials.append(mat)
        path = OUT / (self.name+'.glb')
        bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',export_yup=True,
                                  export_vertex_color='MATERIAL',export_texcoords=False)
        print(self.name,len(mesh.loop_triangles),'triangles',path.stat().st_size,'bytes')


def face(m, boss, hero):
    # Sculpted jaw, cheeks, nose, brows. A dark edge follows the helmet opening.
    m.profile(SKIN,[(1.59,.076,.08,0,.16),(1.63,.145,.155,0,.116),
                    (1.75,.195,.184,0,.091),(1.92,.186,.18,0,.074),(1.99,.115,.11,0,.064)],12)
    m.sweep([SKIN,SHADOW],[(0,.253,1.799,.012),(0,.295,1.722,.034),(0,.252,1.71,.026)],5)
    m.sweep(SHADOW,[(-.055,.267,1.673,.006),(.002,.277,1.678,.009),(.054,.265,1.675,.005)],4)
    for s in SIDES:
        m.panel(IVORY,[(s*x,y,z) for x,y,z in [(.028,.275,1.753),(.124,.235,1.784),(.101,.251,1.742),(.048,.273,1.737)]],(0,.008,0))
        m.jewel(INK,(s*.067,.272,1.757),(.021,.011,.027),6)
        m.sweep(HAIR,[(s*.018,.277,1.786,.013),(s*.1,.26,1.815,.022),(s*.152,.215,1.824,.006)],4)
        m.panel(IRON,[(s*x,y,z) for x,y,z in [(.134,.213,1.859),(.231,.111,1.891),(.24,.025,1.63),(.182,.151,1.565),(.148,.204,1.686)]],(0,-.082,0))
        m.jewel(GOLD,(s*.193,.169,1.759),.023,5)
    if boss:
        m.sweep(HAIR,[(0,.186,1.68,.167),(0,.228,1.566,.139),(0,.264,1.404,.027)],9,.58)
        for s in SIDES:
            m.sweep(HAIR,[(0,.279,1.70,.024),(.102*s,.276,1.668,.04),(.172*s,.269,1.68,.007)],5)
    for k in range(3):
        z,r = 1.525+.097*k,.291-.019*k
        m.profile([BRASS if k==0 else SLATE, IRON],[(z,r,.176,0,-.038),(z+.017,r,.18,0,-.04),(z+.14,r-.041,.164,0,-.007)],10)
    m.profile([INK,GOLD,IRON,SLATE,IRON,BRASS],[(1.824,.244,.255,0,.069),(1.85,.26,.265,0,.065),
              (1.878,.25,.255,0,.065),(1.975,.242,.23,0,.056),(2.052,.183,.172,0,.035),
              (2.102,.095,.097,0,.008),(2.122,.067,.07,0,.002)],14)
    for s in SIDES:
        m.sweep(BRASS,[(s*.209,-.08,1.88,.013),(s*.175,-.105,1.972,.013),(s*.111,-.108,2.043,.014),(0,0,2.104,.01)],5)
        m.sweep(GOLD,[(s*.19,.231,1.859,.014),(s*.078,.308,1.888,.02),(0,.337,1.831,.014)],5)
    m.jewel(JADE if hero else CORAL,(0,.317,1.905),(.04,.024,.057),5)
    if hero:
        m.sweep([GOLD,HAIR,'33273a',HAIR],[(0,.002,2.095,.086),(0,-.025,2.147,.079),(0,-.076,2.184,.109),(0,-.105,2.258,.091),(0,-.108,2.28,.052)],10)
    else:
        m.sweep([GOLD,RED,SCARLET,RED,WINE],[(0,.01,2.084,.072),(0,-.001,2.163,.05),(0,-.115,2.266,.098),(0,-.272,2.236,.098),(.038,-.414,2.092,.061),(.086,-.5,2.044,.006)],8)
    if boss:
        for s in SIDES:
            m.sweep([BRASS,GOLD,HONEY,IVORY],[(s*.19,.045,1.953,.099),(s*.311,.04,1.964,.08),(s*.417,.062,2.024,.057),(s*.48,.103,2.147,.033),(s*.486,.112,2.26,.003)],7)


def legs(m, riding):
    for s in SIDES:
        if not riding:
            m.joints.append((len(m.faces), 'StrideL' if s<0 else 'StrideR', m.frame @ Vector((s*.161,0,.938))))
        x,y = (.368*s,.09) if riding else (.248*s,-s*.064)
        knee = (.405*s,.232,.61) if riding else (.259*s,y*.65+.11,.463)
        # Braced stance. Each silhouette changes at knee, calf and ankle.
        h = .219 if riding else 0
        m.sweep([INK,IRON,INK],[(s*.161,0,.99,.131),(s*.192,.041,.752,.163),(*knee,.124),(x,y,h+.29,.09)],8)
        m.sweep([BOOT,SLATE,IRON,BRASS,INK],[(x,y,h+.061,.094),(x,y,h+.168,.084),
                (x*.96,y+.032,h+.303,.104),(*knee,.122),(knee[0],knee[1],knee[2]+.028,.119),(knee[0],knee[1],knee[2]+.072,.088)],8)
        m.profile([INK,BOOT,DARK],[(h,.11,.196,x,y+.061),(h+.044,.117,.198,x,y+.064),
                 (h+.11,.107,.167,x,y+.058),(h+.175,.087,.095,x,y)],8)


def armor(m, hero, boss, riding):
    cloth = TEAL if hero else RED
    m.profile([INK, cloth, WINE if not hero else IRON],[(.498,.419,.323,0,-.055),(.555,.42,.327,0,-.055),(.834,.32,.24,0,0),(1,.253,.188,0,0)],12)
    for i in range(8):
        a=i*tau/8
        def pleat(z,r,d):
            return (sin(a+d)*r,cos(a+d)*r*.79-(.95-z)*.12,z)
        m.panel(IRON if i%2==0 else SLATE,[pleat(.988,.263,-.375),pleat(.988,.263,.375),pleat(.661,.416,.346),pleat(.563,.435,0),pleat(.661,.416,-.346)],(-.023*sin(a),-.023*cos(a),0))
        m.sweep(BRASS,[(*pleat(.674,.419,-.353),.01),(*pleat(.581,.441,0),.014),(*pleat(.674,.419,.353),.01)],4)
    m.profile([INK,BRASS,BOOT,INK],[(.936,.28,.221,0,0),(.965,.285,.224,0,0),(.992,.286,.227,0,0),(1.077,.28,.21,0,0),(1.1,.26,.2,0,0)],12)
    for i in range(4):
        z,w = 1.076+i*.108,.275+.026*i
        m.profile([SLATE if i<3 else BRASS,IRON],[(z,w+.009,.22+i*.013,0,.018),(z+.019,w+.012,.22+i*.013,0,.018),(z+.134,w,.204+i*.013,0,.031)],12)
        for s in SIDES:
            for f in SIDES:
                m.jewel(GOLD,(s*w*.49,.028+f*(.19+i*.011),z+.047),.013,5)
    m.profile([cloth, JADE if hero else SCARLET,cloth],[(1.49,.311,.252,0,.025),(1.556,.316,.276,0,.026),(1.591,.269,.24,0,.046),(1.667,.228,.203,0,.045)],12)
    for f in SIDES:
        m.jewel(GOLD,(0,f*.229,1.016),(.092,.023,.075),6)
        m.jewel(JADE if hero else WINE,(0,f*.252,1.016),(.044,.014,.044),4)
    if hero:
        # Wind lifts two scarf tails away from the back silhouette.
        for k in range(2):
            m.sweep([TEAL,'1bb7aa',TEAL,JADE], [(-.112,-.147,1.562,.071),(-.28,-.3,1.49,.092),(-.42,-.435,1.314+k*.116,.089),(-.62,-.55,1.282+k*.17,.074),(-.84+.13*k,-.609,1.362+k*.106,.003)],5,.21,axis=(0,0,1))
        m.sweep([BRASS,BROWN,BRASS,DARK,GOLD], [(-.215,-.251,.857,.085),(-.195,-.254,.895,.092),(.174,-.272,1.36,.119),(.19,-.277,1.384,.121),(.311,-.28,1.55,.122),(.333,-.286,1.58,.124)],8)
        for i in range(4):
            x,y,z=.276+.039*i,-.285+.041*(i%2),1.518-.023*i
            m.sweep([BROWN,IVORY,SCARLET],[(x,y,z,.014),(x+.136,y,z+.175,.016),(x+.196,y,z+.266,.034),(x+.22,y,z+.296,.013)],5)
    else:
        m.joints.append((len(m.faces),'Mantle',m.frame @ Vector((0,-.152,1.556))))
        span = .88 if boss else .53
        rings=[]
        for z,w,y in [(1.556,.29,-.152),(1.259,span*.77,-.353),(.73,span,-.613),(.69,span,-.64),(.595,span,-.7)]:
            row=[(i*w/4+.18*(1.55-z),y+.081*cos(i*2.7),z+.034*i+.062*cos(i*1.58)) for i in range(-4,5)]
            rings.append(row+[(x,v+.023,h) for x,v,h in reversed(row)])
        m.loft(rings,[SCARLET,RED,GOLD,WINE])


def arms(m, hero, boss, riding):
    for s in SIDES:
        m.joints.append((len(m.faces),'ArmL' if s<0 else 'ArmR',m.frame @ Vector((s*.346,0,1.449))))
        if hero:
            elbow,hand = ((-.422,.359,1.294),(.107,.799,1.397)) if s<0 else ((.531,-.071,1.29),(.139,.354,1.355))
        else:
            elbow = (s*.46,.107,1.162)
            hand = (.57,.453,1.344) if s>0 else ((-.197,.551,1.205) if riding else (-.382,.446,1.202))
        shoulder = (.346*s,-s*.096 if hero else 0,1.449)
        wrist = Vector(elbow).lerp(Vector(hand),.8)
        m.sweep([IRON if hero else RED, INK,SLATE,BRASS], [(*shoulder,.151),(*elbow,.125),(*Vector(elbow).lerp(wrist,.21),.12),(*wrist,.085),(*hand,.066)],8)
        m.jewel(SKIN,hand,(.086,.108,.088))
        m.jewel(SHADOW,(hand[0]+s*.058,hand[1]+.025,hand[2]+.041),(.039,.066,.044),5)
        for j in range(3):
            x,y,z = (.461-.057*j)*s,shoulder[1],1.259+.102*j
            w = (.221 if boss else .155)+.015*j
            m.profile([GOLD if j==2 else BRASS,SLATE if j==2 else IRON, IRON],
                      [(z,w,.189,x,y),(z+.026,w+.009,.192,x,y),(z+.118,w*.79,.176,x-.023*s,y),(z+.158,w*.46,.127,x-.052*s,y)],8)
        if boss:
            for k in (-1,1):
                m.sweep([BRASS,HONEY],[(s*.446,k*.104,1.547,.086),(s*.503,k*.136,1.658,.059),(s*.596,k*.179,1.772,.004)],6)
    if hero:
        return
    # The round sun insignia reads even when the infantry is only 48 px tall.
    if not riding and not boss:
        m.joints.append((len(m.faces),'Sun',Vector((-.382,.446,1.202))))
        m.sweep([INK,GOLD,BRASS,WINE,RED,GOLD,BRASS], [(-.391,y,1.182,r) for y,r in [(.474,.38),(.528,.407),(.565,.405),(.578,.357),(.61,.305),(.644,.201),(.67,.118),(.712,.06)]],14)
        for i in range(8):
            a = i*tau/8
            m.panel(GOLD,[(-.391+r*cos(a+d),y,1.182+r*sin(a+d)) for r,d,y in [(.126,-.257,.667),(.342,0,.602),(.126,.257,.667)]],(0,-.018,0))
    m.joints.append((len(m.faces),'Standard',m.frame @ Vector((.57,.453,1.344))))
    m.sweep([DARK,BROWN,GOLD,SCARLET,EDGE,IVORY],[(.425,.38,.26,.029),(.57,.453,1.34,.031),(.696,.514,2.28,.028),(.703,.52,2.345,.05),(.71,.527,2.408,.038),(.723,.535,2.519,.083),(.75,.55,2.73,.002)],6)
    m.sweep([SCARLET,RED,WINE],[(.703,.52,2.367,.044),(.847,.424,2.31,.091),(.931,.23,2.291,.074),(1.012,.147,2.33,.005)],5,.23,axis=(0,0,1))
    if boss:
        m.panel(GOLD,[(x,.5,z) for x,z in [(.684,2.018),(.886,2.157),(1.12,2.106),(1.052,2.384),(.88,2.545),(.709,2.449)]],(0,.082,0))
        m.joints.append((len(m.faces),'Crests',m.frame @ Vector((0,-.31,1.207))))
        for s in SIDES:
            m.sweep([BRASS,RED,SCARLET],[(.29*s,-.31,1.207,.096),(.53*s,-.476,1.771,.123),(.756*s,-.609,2.14,.155),(1.015*s,-.82,2.308,.01)],5,.21)


def soldier(name):
    if name == 'player':
        return guardian()
    hero,boss,riding = False,name=='boss',name=='cavalry'
    m = Sculpture(name)
    if riding:
        horse(m)
        m.frame = Matrix.Translation((0,-.128,.852)) @ Matrix.Scale(.819,4)
        m.joints.append((len(m.faces),'Rider',m.frame @ Vector((0,0,.8))))
    if boss:
        m.frame = Matrix.Diagonal((1.77,1.58,1.493,1))
    legs(m,riding)
    if not riding:
        m.joints.append((len(m.faces),name,Vector()))
    armor(m,hero,boss,riding)
    arms(m,hero,boss,riding)
    m.joints.append((len(m.faces),'Head',m.frame @ Vector((0,.04,1.56))))
    face(m,boss,hero)
    m.save()


def beast_legs(m, wolf):
    for s in SIDES:
        for f in SIDES:
            x = s*(.245 if wolf else .227)
            y = f*.492
            # Contralateral feet in different phases of a gallop. Hind hock folds back.
            lift = 0
            tip = y+s*f*.061
            h = .78 if wolf else 1.05
            label = ('Front' if f>0 else 'Rear')+('L' if s<0 else 'R')
            m.joints.append((len(m.faces),label,Vector((x,y,h))))
            m.sweep([SLATE if wolf else BROWN,IRON if wolf else DARK,INK if wolf else BOOT,BOOT],
                    [(x,y,h,.182),(x*1.14,y-f*.123,h*.69+lift*.24,.132),
                     (x*1.13,y+f*.127+s*f*.099,h*.37+lift,.084),(x*1.12,tip,.148+lift,.061),
                     (x*1.132,tip+.038,.076+lift,.084)],7,1.16)
            m.profile([INK,EDGE if wolf else DARK],[(lift,.098,.154,x*1.13,tip+.089),(lift+.07,.114,.147,x*1.13,tip+.087),(lift+.156,.076,.079,x*1.13,tip+.032)],7)


    m.joints.append((len(m.faces),m.name,Vector()))


def horse(m):
    beast_legs(m,False)
    m.sweep([DARK,BROWN,'a95236',BROWN,DARK],[(0,-.881,1.113,.135),(0,-.616,1.128,.353),(0,-.312,1.109,.311),(0,.11,1.092,.312),(0,.485,1.128,.371),(0,.763,1.212,.192)],11,1.17)
    m.sweep([BROWN,'a65234',BROWN],[(0,.437,1.161,.327),(0,.611,1.492,.253),(0,.737,1.758,.201),(0,.864,1.861,.165)],10,1.5)
    m.sweep([BROWN,'c46c45',BRASS,DARK],[(0,.713,1.902,.172),(0,.989,1.807,.202),(0,1.206,1.589,.133),(0,1.245,1.55,.15),(0,1.327,1.492,.118)],9,1.16)
    m.sweep([HAIR,INK,HAIR],[(0,-.69,1.336,.108),(.096,-.965,1.184,.141),(.216,-1.118,.773,.124),(.36,-1.345,.586,.014)],7)
    for i in range(5):
        m.sweep(HAIR,[(0,.812-i*.084,1.967-i*.116,.093),(.02,.669-i*.083,2.041-i*.107,.101),(.031,.362-i*.07,1.902-i*.119,.004)],6)
    for s in SIDES:
        m.sweep([BROWN,DARK],[(s*.132,.808,1.938,.079),(s*.155,.79,2.057,.06),(s*.204,.759,2.16,.007)],6)
        m.jewel(INK,(s*.173,1.067,1.825),(.033,.056,.038))
        m.jewel(HONEY,(s*.193,1.081,1.838),.015,5)
        m.jewel(INK,(s*.091,1.391,1.52),(.025,.017,.026),5)
        m.sweep(GOLD,[(s*.12,1.254,1.509,.024),(s*.207,.96,1.752,.023),(s*.18,.796,1.965,.021)],5)
        m.sweep(DARK,[(s*.127,1.272,1.552,.018),(s*.277,.832,1.391,.019),(s*.308,.466,1.478,.018),(s*.166,.301,1.866,.017)],5)
        m.panel(RED,[(s*.342,y,z) for y,z in [(-.708,1.308),(.181,1.326),(.19,1.057),(-.555,.807)]],(-s*.067,0,0))
        m.sweep(GOLD,[(s*.347,.19,1.057,.021),(s*.347,-.555,.807,.022),(s*.347,-.708,1.308,.022)],5)
    m.sweep(IVORY,[(0,.94,2.008,.071),(0,1.147,1.858,.047),(0,1.309,1.66,.021)],5,.52)
    m.profile([RED,DARK],[(1.347,.292,.454,0,-.153),(1.447,.322,.451,0,-.153),(1.522,.24,.32,0,-.132)])


def wolf():
    m = Sculpture('wolf')
    beast_legs(m,True)
    m.sweep([IRON,SLATE,IRON,SLATE,IRON],[(0,-.795,.744,.119),(0,-.551,.751,.281),(0,-.197,.749,.211),(0,.156,.802,.286),(0,.453,.848,.378),(0,.704,.844,.247)],10,1.223)
    m.joints.append((len(m.faces),'Brush',Vector((0,-.66,.87))))
    m.sweep([IRON,SLATE,SLATE,EDGE,IVORY,IVORY],[(0,-.662,.87,.112),(-.093,-.842,.924,.152),(-.167,-1.045,1.011,.205),(-.28,-1.184,1.15,.188),(-.402,-1.28,1.232,.131),(-.57,-1.348,1.268,.071),(-.702,-1.414,1.252,.009)],10)
    m.joints.append((len(m.faces),'Mane',Vector((0,.41,.91))))
    for i in range(4):
        m.sweep(IRON,[(0,.656-i*.15,1.057,.232),(0,.434-i*.152,1.359-i*.056,.161),(0,.165-i*.147,1.526-i*.085,.005)],7)
    m.sweep([SLATE,EDGE,SLATE],[(0,.39,.92,.312),(0,.642,1.04,.417),(0,.913,1.02,.372),(0,1.144,.944,.223)],11)
    m.sweep([INK,IVORY],[(0,1.003,.814,.197),(0,1.288,.708,.149),(0,1.472,.702,.097)],8,.42)
    m.sweep(WINE,[(0,1.042,.839,.153),(0,1.38,.783,.128)],7,.38)
    m.sweep([EDGE,IVORY,INK],[(0,1.057,.974,.202),(0,1.279,.937,.152),(0,1.424,.924,.15),(0,1.52,.936,.098)],8,.676)
    for s in SIDES:
        m.sweep([IRON,SLATE],[(s*.197,.798,1.204,.159),(s*.239,.74,1.379,.144),(s*.334,.612,1.663,.008)],6,.66)
        m.panel('d27569',[(s*.158,.849,1.353),(s*.306,.802,1.362),(s*.31,.67,1.572)],(0,-.028,0))
        for k in range(3):
            z=.843+k*.144
            m.sweep([EDGE,IVORY if k==0 else SLATE],[(s*.212,.904,z,.172),(s*(.391+.033*k),.634,z-.059,.135),(s*(.467+.044*k),.266,z-.241+.138*k,.004)],6)
        m.sweep(INK,[(s*.096,1.185,1.046,.038),(s*.217,1.116,1.091,.079),(s*.352,.978,1.139,.004)],6)
        m.sweep('4bffff',[(s*.124,1.222,1.039,.009),(s*.226,1.167,1.067,.043),(s*.307,1.081,1.121,.004)],6)
        m.sweep(IVORY,[(s*.125,1.38,.883,.041),(s*.129,1.405,.728,.005)],6)
        m.sweep(IVORY,[(s*.117,1.272,.718,.033),(s*.134,1.264,.827,.005)],5)
    m.save()


STONE, MORTAR, CAP = '405578','17263f','7185a2'


def block(m, color, center, size, bevel=.025):
    x,y,z = center
    w,d,h = [a*.5 for a in size]
    b = min(w*.3,d*.3,h*.6,bevel)
    def rim(a,c,v):
        return [(x+u,y+t,z+v) for u,t in [(-a,-c),(a,-c),(a,c),(-a,c)]]
    if b:
        m.loft([rim(w,d,-h),rim(w,d,h-b),rim(w-b,d-b,h)], [color,shade(color,1.18)])
    else:
        m.loft([rim(w,d,-h),rim(w,d,h)],color)


def masonry(m,width,depth,rows,count,base,step,rng):
    block(m,MORTAR,(0,0,base+step*rows/2),(width-.061,depth-.061,step*rows-.012))
    for i in range(rows):
        edges=[0]+[j+.5*(i%2) for j in range(count) if j or i%2]+[count]
        for l,r in zip(edges,edges[1:]):
            x = ((l+r)/count-1)*width*.5
            col = shade(STONE,rng.uniform(.84,1.19))
            block(m,col,(x,0,base+step*(i+.5)),((r-l)*width/count-.014,depth,step-.012),.017)


def rampart():
    m = Sculpture('rampart')
    masonry(m,4,.6,4,5,0,.278,Random(13))
    block(m,CAP,(0,0,1.16),(4,.696,.12))
    for x in (-1.5,-.5,.5,1.5):
        block(m,STONE,(x,0,1.422),(.611,.55,.43))
        block(m,CAP,(x,0,1.672),(.659,.63,.105))
    m.save()


def tower():
    m = Sculpture('tower')
    masonry(m,2.16,2.16,7,3,0,.313,Random(92))
    block(m,CAP,(0,0,2.216),(2.47,2.47,.179))
    for s in SIDES:
        for t in SIDES:
            block(m,MORTAR,(s*.954,t*.954,1.109),(.296,.296,2.218))
            block(m,'733540',(s*.893,t*.893,2.798),(.163,.163,1.187))
        for x in (-.625,0,.625):
            block(m,INK,(x,s*1.09,1.587),(.116,.055,.416))
            block(m,'ff913c',(x,s*1.121,1.569),(.051,.014,.287))
        block(m,DARK,(0,s*.923,2.504),(2.13,.123,.165))
        block(m,GOLD,(0,s*.923,2.592),(2.13,.126,.04))
        block(m,DARK,(s*.923,0,2.504),(.123,2.13,.165))
        for j in range(-2,3):
            block(m,'ffb050',(j*.263,s*.696,2.817),(.202,.087,.61))
            block(m,'df6336',(s*.696,j*.263,2.817),(.087,.202,.61))
    block(m,DARK,(0,0,2.747),(1.36,1.36,.951))
    # Overhanging, concave roof with turned-up corners and contrasting ridges.
    for z,r in [(3.092,1.566),(3.921,1.142)]:
        def eaves(w,h,bend):
            return [(w*cos(i*pi/2)-w*q*sin(i*pi/2),w*sin(i*pi/2)+w*q*cos(i*pi/2),z+h+bend*q**4)
                    for i in range(4) for q in (-1,-.5,0,.5)]
        m.loft([eaves(r-.12,-.142,.218),eaves(r,-.049,.225),eaves(r,.014,.24),eaves(r*.59,.206,.047),eaves(.195,.738,0)], [DARK,BRASS,'233657','314968'])
        for s in SIDES:
            for t in SIDES:
                m.sweep('6684a5',[(s*.128,t*.128,z+.758,.072),(s*r*.58,t*r*.58,z+.247,.056),(s*r,t*r,z+.236,.052),(s*r*1.064,t*r*1.064,z+.399,.026)],6)
        if r>1.2:
            block(m,'672e31',(0,0,z+.611),(1.25,1.25,.477))
    m.sweep([BRASS,GOLD,HONEY],[(0,0,4.574,.168),(0,0,4.735,.152),(0,0,4.84,.087),(0,0,5.123,.008)],8)
    m.save()


def beacon():
    m = Sculpture('beacon')
    for z,r,h,c in [(.096,2.576,.192,MORTAR),(.229,2.437,.118,CAP),(.478,2.262,.404,STONE),(.689,2.344,.1,BRASS),(.75,2.138,.083,'fc511a')]:
        block(m,c,(0,0,z),(r,r,h),.05)
    for j in range(4):
        m.frame = Matrix.Rotation(j*pi/2,4,'Z')
        for i in range(3):
            x=(i-1)*.717
            block(m,STONE,(x,1.016,.861),(.705,.292,.333))
            block(m,'856774',(x,1.019,1.064),(.713,.349,.098))
        block(m,BRASS,(1.011,1.011,.688),(.326,.326,.96))
        block(m,GOLD,(1.011,1.011,1.134),(.348,.348,.082))
        block(m,INK,(0,1.14,.468),(.421,.075,.319))
        m.jewel(GOLD,(0,1.2,.468),(.144,.038,.143),4)
        m.sweep([DARK,'bd421a','ff8c21'],[(-.713,.409,1.053,.104),(-.14,.172,.959,.111),(.339,.04,.939,.122),(.794,-.126,1.106,.095)],6)
    m.save(lambda p,c: blend(c,'ff6621',.45*max(0,p.z-.2)) if p.x*p.x+p.y*p.y<1.31 else c)


def flame():
    m = Sculpture('flame')
    rng=Random(819)
    for i in range(10):
        a = i*2.4
        x,y = cos(a)*.426,sin(a)*.426
        h,r = rng.uniform(.65,1.48),rng.uniform(.15,.269)
        if i==0:
            x,y,h,r=0,0,1.823,.445
        m.sweep(['ff5711','ffb73e','ff7414','f73609'],[(x*.87,y*.87,0,r*.67),(x,y,.285,r),(x-.096,y,h*.517,r*.691),(x+.106,y*.91,h*.819,r*.269),(x+.018,y*.931,h,.004)],6)
    for i in range(14):
        x,y,z = rng.uniform(-.685,.752),rng.uniform(-.61,.61),rng.uniform(.7,2.05)
        m.jewel('ffcc50',(x,y,z),(.022,.022,.052),4)
    m.save(lambda p,c:c,True)


def banner():
    m=Sculpture('banner')
    m.sweep([DARK,BRASS,GOLD],[(0,0,0,.079),(0,0,3.816,.047),(0,0,3.87,.094),(0,0,4.155,.005)],7)
    def pos(x,z):
        return (x,.154*sin(x*4),z+sin(x*5)*.077)
    for k in range(5):
        z=2.246+k*.283
        rings=[]
        for x in [.017,.39,.8,1.129,1.341+(.26 if k%2==0 else 0)]:
            rings.append([Vector(pos(x,z+h))+Vector((0,d,0)) for d,h in [(0,0),(.032,0),(.032,.284),(0,.284)]])
        m.loft(rings,INK if k in (1,2,3) else '993138')
    m.sweep(GOLD,[(*pos(x,z),.042) for x,z in [(.313,2.954),(.723,2.584),(1.128,2.954),(.723,3.343),(.313,2.954)]],5)
    for s in SIDES:
        m.sweep(GOLD,[(*pos(x,z),.034) for x,z in [(.723,3.227),(.723+s*.201,2.961),(.723,2.71)]],5)
    m.save()


def landscape():
    m=Sculpture('mountain')
    rng=Random(75)
    for i in range(5):
        x,y,h = (0,0,1) if i==0 else (rng.uniform(-.956,.956),rng.uniform(-.7,.7),rng.uniform(.42,.831))
        rings=[]
        for f in [-.06,.299,.61,.829,1]:
            ring=[]
            for j in range(9):
                a=j*tau/9
                r=(1.05-f)*rng.uniform(.57,1.274)
                ring.append((x+r*cos(a)+f*.21,y+r*sin(a),h*(f+rng.uniform(-.058,.035))))
            rings.append(ring)
        m.loft(rings,['1b3052','27426a','375986','5079a0'])
    m.save()
    m=Sculpture('pine')
    m.sweep(DARK,[(0,0,0,.107),(0,0,2.476,.037)],6)
    for i in range(4):
        z=.412+i*.461
        rings=[]
        for w,h in [(1,0),(.66,.31),(.08,.929)]:
            ring=[]
            for j in range(12):
                a=j*tau/12+i
                r=w*(.788-i*.121)*(.73 if j%2 else 1)
                ring.append((r*cos(a),r*sin(a),z+h+(.093 if j%2 else -.023)))
            rings.append(ring)
        m.loft(rings,['102c41',shade('236065',.74+.12*i)])
    m.save()


def courtyard():
    m=Sculpture('courtyard')
    rng=Random(515)
    # The near edge is behind the beacon. Stagger joints and tint corners by distance to fire.
    for j in range(14):
        for i in range(-5,5):
            x = i*1.437+(.716 if j%2 else 0)
            y = j*.901-1.804
            block(m,shade('334763',rng.uniform(.926,1.061)),(x,y,-.067),(1.424,.887,.132),.021)
    for j in range(23):
        y=10+j*1.31
        xr=[-16,-7,-4.34,-3,-1,1,3,4.34,7,16]
        for i in range(len(xr)-1):
            def edge(k,t):
                return xr[k]+.313*sin(k*2.9+t*1.79)+.35*sin(t*.565),10+t*1.31
            col = '53657c' if 3<=i<=5 else '294658' if i in (2,6) else '173343'
            pts=[(*edge(k,t),-.021) for k,t in [(i,j),(i+1,j),(i+1,j+1),(i,j+1)]]
            m.panel(shade(col,rng.uniform(.92,1.065)),pts,(0,0,-.037))
    for i in range(83):
        x,y = rng.uniform(-7.75,7.75),rng.uniform(10.06,31.7)
        r = rng.uniform(.042,.223)*(.57 if abs(x)<2.76 else 1.3)
        m.profile(rng.choice(['25384b','394e5f','44596d']),[(-.036,r*1.5,r,x,y),(.026,r,r*.56,x+.024,y)],5)
    def firelight(p,c):
        d = min(sqrt(p.x**2+p.y**2),sqrt((abs(p.x)-3.47)**2+(p.y-8.87)**2)*1.44)
        vignette = 1-.42*min(1, (abs(p.x)/4.4)**2)
        stone = shade(c, vignette*(1+.11*cos(p.y*1.7)))
        return blend(stone,'ff934b',.79*max(0,1-(d/4.6))**1.65)
    m.save(firelight)


def guardian():
    """Jade-swallow guard. Different pivots for planted feet, aim and loose fabric."""
    m = Sculpture('player')
    def pivot(name, location):
        m.joints.append((len(m.faces), name, Vector(location)))

    def oval(c, p, size, n=12):
        x,y,z = p
        w,d,h = size if isinstance(size,tuple) else (size,)*3
        m.profile(c, [(z+h*sin(a*pi/12),w*cos(a*pi/12),d*cos(a*pi/12),x,y)
                      for a in (-5.75,-4,-2,0,2,4,5.75)], n)

    def ribbon(c, path, widths, flat=.19, n=8):
        m.sweep(c, [(*p,w) for p,w in zip(path,widths)], n, flat, axis=(0,0,1))

    # A slight forward knee bend and a broad toe box let the feet roll in motion.
    for sign,side in [(-1,'L'),(1,'R')]:
        x = sign*.202
        pivot('Stride'+side,(x,0,.909))
        m.profile([INK,IRON,'2e4360',IRON,INK],[(.384,.092,.103,x,.061),(.468,.126,.132,x,.067),
            (.55,.155,.151,x,.067),(.702,.178,.167,x,.013),(.862,.17,.153,x,0),(.998,.114,.124,x,0)],12)
        pivot('Shin'+side,(x,.067,.454))
        m.profile([BOOT,BRASS,IRON,SLATE,IRON,GOLD,INK],[(.075,.102,.107,x,0),(.191,.101,.102,x,0),
            (.213,.114,.115,x,.01),(.326,.132,.136,x,.038),(.39,.131,.134,x,.056),
            (.424,.119,.127,x,.062),(.443,.113,.116,x,.066),(.493,.101,.101,x,.064)],12)
        oval('365377',(x,.151,.426),(.111,.069,.126),10)
        pivot('Foot'+side,(x,0,.112))
        m.profile([INK,'805040',BOOT,'49313a',BOOT],[(0,.113,.188,x,.058),(.034,.126,.206,x,.062),
            (.057,.128,.206,x,.062),(.104,.122,.195,x,.063),(.148,.113,.142,x,.025),(.2,.092,.097,x,0)],12)

    pivot('player',(0,0,.95))
    # Curved robe hem and overlapping scalloped lamellae. Blue piping against ink.
    m.profile([INK,'226575','188d94','12354e',INK],[(.505,.392,.305,0,-.066),(.535,.43,.332,0,-.068),
        (.563,.43,.333,0,-.067),(.596,.43,.334,0,-.064),(.83,.332,.246,0,-.022),(1.01,.257,.197,0,0)],20)
    for i in range(8):
        a=i*pi/4
        rows=[]
        for z,r,fall in [(1,.263,0),(.893,.33,.024),(.73,.414,.042),(.663,.45,.064),(.639,.451,.069)]:
            def point(j,inset):
                angle = a+j*.176
                return sin(angle)*(r-inset),cos(angle)*(r-inset)*.78-.14*(1-z),z-fall*(1-j*j*.25)
            rows.append([point(j,0) for j in range(-2,3)] + [point(j,.024) for j in range(2,-3,-1)])
        m.loft(rows,['243352','354f73','203857',GOLD if i%2==0 else BRASS])
    m.profile([BRASS,BOOT,'98573d',GOLD,INK],[(.914,.3,.24,0,0),(.939,.317,.25,0,0),(.99,.31,.236,0,.004),
        (1.044,.296,.226,0,.008),(1.059,.289,.219,0,.01),(1.101,.276,.21,0,.01)],16)
    for j in range(4):
        w,z=.298+j*.019,1.05+j*.105
        m.profile([INK,'6583a2' if j!=3 else GOLD,'274569','1b2c4b'],[(z,w,.224+j*.008,0,.016),
            (z+.018,w+.013,.234+j*.008,0,.016),(z+.033,w+.017,.24+j*.008,0,.016),
            (z+.087,w+.009,.237+j*.008,0,.018),(z+.143,w-.01,.225+j*.008,0,.019)],16)
        for s in SIDES:
            m.jewel(GOLD,(s*w*.398,.242+j*.006,z+.056),.015,5)
    for f in SIDES:
        oval(GOLD,(0,f*.241,.988),(.1,.037,.08),8)
        oval(JADE,(0,f*.273,.988),(.049,.019,.047),8)
    # Rounded shoulder shells sweep outwards, with gold welt at the rim.
    for s in SIDES:
        for j in range(3):
            x,y,z=s*(.444-.044*j),-.1*s,1.257+.105*j
            w=.163+.019*j
            m.profile([INK,GOLD if j==2 else '728fa6','34547b','263e60','527a97'],[
                (z,w-.009,.18,x,y),(z+.017,w+.003,.196,x,y),(z+.036,w+.004,.2,x,y),
                (z+.091,w*.91,.19,x-.013*s,y),(z+.152,w*.694,.148,x-.038*s,y),
                (z+.192,w*.287,.082,x-.073*s,y)],14)
        oval(GOLD,(s*.487,-.252-.082*s,1.515),(.038,.029,.041),7)
    # Saddle-brown case crosses the back, with turquoise leather ties.
    m.sweep([BRASS,'874436','b7643b',BRASS,'53313a',GOLD,'382535'],[
        (-.211,-.265,.832,.073),(-.175,-.274,.875,.106),(-.12,-.291,.961,.117),
        (.177,-.31,1.337,.136),(.19,-.311,1.358,.14),(.29,-.316,1.49,.143),
        (.319,-.319,1.528,.147),(.332,-.32,1.551,.135)],14,.83)
    for j in range(4):
        x,y,z=.274+.042*j,-.351+.058*(j%2),1.51-.026*j
        m.sweep(['db9644',IVORY,'ec6340',IVORY],[(x,y,z,.014),(x+.118,y,z+.184,.016),
                 (x+.147,y,z+.228,.034),(x+.195,y,z+.314,.036),(x+.21,y,z+.335,.015)],6)
    m.profile(['085660','119d9e','52e3ca','138381'],[(1.471,.304,.256,0,.025),(1.52,.334,.274,0,.023),
                (1.579,.328,.282,0,.013),(1.603,.298,.253,0,.031),(1.667,.236,.208,0,.034)],18)
    pivot('Sleeves',(0,.015,1.443))
    for s in SIDES:
        elbow,hand = ((-.407,.377,1.288),(.104,.798,1.394)) if s<0 else ((.53,-.063,1.288),(.139,.35,1.349))
        e,h=Vector(elbow),Vector(hand)
        m.sweep([IRON,INK,BRASS,'344f70',IRON,GOLD,BOOT],[(s*.348,-s*.101,1.446,.139),
            (*e,.117),(*e.lerp(h,.18),.121),(*e.lerp(h,.23),.124),(*e.lerp(h,.54),.111),
            (*e.lerp(h,.772),.091),(*e.lerp(h,.819),.092),(*h,.073)],10)
        oval('eda471',h,(.087,.108,.083),9)
        oval('ffc28c',h+Vector((s*.051,.025,.039)),(.049,.07,.044),8)
    for k in range(2):
        pivot('Silk'+str(k),(-.156,-.186,1.545))
        coords=[]; widths=[]
        for j in range(14):
            u=j/13
            coords.append((-.152-(.909-.146*k)*u,-.17-.627*u+.088*sin(u*5.2),
                           1.554-(.337-.189*k)*u-.125*sin(u*5.67+k*.42)))
            widths.append((.088+.044*sin(pi*u))*(1-.837*u**5))
        ribbon(['0f7c80','179e9c','22c7b3','3be4c5','15998e','0a7077','0c8490','17b0a5','25c3a7','1dbba7',GOLD,'169b92','46ddc5'],coords,widths)
    pivot('Visage',(0,.045,1.606))
    guardian_head(m, oval)
    m.save()


def guardian_head(m, oval):
    # Cheek volume, short chin and broad brows keep a clear expression at a distance.
    m.profile(['d67c53','e99967','f6ad78','ffbc86','ffbb82','e69960','c56b4c'],[
        (1.581,.077,.093,0,.143),(1.608,.144,.151,0,.115),(1.667,.197,.196,0,.096),
        (1.755,.239,.228,0,.081),(1.854,.243,.231,0,.071),(1.951,.238,.227,0,.058),
        (2.038,.164,.145,0,.06),(2.071,.105,.112,0,.041)],20)
    for s in SIDES:
        oval('ffedd2',(s*.093,.286,1.781),(.064,.023,.047))
        oval('462128',(s*.086,.304,1.783),(.041,.018,.049),10)
        oval('201727',(s*.084,.318,1.791),(.03,.014,.036),10)
        oval('fff6dc',(s*.075,.334,1.81),.011,7)
        m.sweep(HAIR,[(s*.021,.303,1.823,.012),(s*.066,.298,1.844,.022),(s*.125,.279,1.867,.024),
                      (s*.161,.253,1.863,.014),(s*.186,.234,1.84,.003)],7,.7)
        m.sweep('472031',[(s*.033,.3,1.794,.005),(s*.094,.309,1.824,.009),(s*.158,.276,1.813,.009),(s*.172,.264,1.819,.002)],5)
        oval('e58b65',(s*.143,.256,1.718),(.039,.008,.016),8)
        m.sweep(HAIR,[(s*.179,.194,1.918,.063),(s*.188,.209,1.847,.051),(s*.183,.212,1.769,.024),(s*.193,.202,1.722,.002)],8)
        m.sweep([IRON,SLATE,IRON,BRASS],[(s*.219,.113,1.963,.087),(s*.246,.105,1.87,.093),
                (s*.25,.111,1.747,.083),(s*.225,.137,1.627,.063),(s*.207,.151,1.606,.028)],10,1.49)
        oval(GOLD,(s*.248,.225,1.798),(.032,.025,.033),8)
    oval('ffa971',(0,.308,1.732),(.031,.025,.024),10)
    m.sweep('9e483a',[(-.074,.274,1.677,.003),(-.038,.292,1.67,.007),(.002,.297,1.667,.008),(.058,.283,1.68,.004)],6)
    for i in range(3):
        z,r=1.611+i*.099,.315-.015*i
        m.profile([GOLD if i==0 else '57849b','20324c','293f5a'],[(z,r-.005,.216,0,-.067),
            (z+.019,r,.217,0,-.067),(z+.063,r-.013,.205,0,-.055),(z+.156,r-.043,.199,0,-.027)],16)
    m.profile([INK,'de9134','ffe38c','123659','264b6f','3b6482','2a4768','142d49',BRASS],
              [(1.871,.271,.269,0,.059),(1.889,.301,.307,0,.058),(1.921,.304,.304,0,.056),
               (1.935,.296,.302,0,.055),(1.954,.293,.294,0,.054),(2.027,.277,.277,0,.047),
               (2.105,.235,.235,0,.033),(2.173,.162,.161,0,.016),(2.19,.113,.119,0,.011),(2.216,.092,.096,0,0)],24)
    for s in SIDES:
        m.sweep(GOLD,[(s*.243,.225,1.931,.009),(s*.171,.307,1.951,.015),(s*.1,.346,1.973,.019),
                      (s*.051,.362,1.967,.021),(0,.377,1.915,.018)],6)
        m.sweep('c68438',[(s*.258,-.079,1.935,.014),(s*.213,-.134,2.029,.014),
                           (s*.171,-.139,2.103,.011),(s*.103,-.114,2.166,.011),(0,-.057,2.211,.01)],6)
    oval(GOLD,(0,.346,1.997),(.065,.028,.087),8)
    oval(JADE,(0,.371,1.998),(.039,.022,.061),8)
    m.sweep([GOLD,'d08530',HAIR,'312639',HAIR],[(0,0,2.182,.095),(0,-.006,2.243,.105),
            (0,-.021,2.267,.09),(0,-.047,2.31,.141),(0,-.08,2.393,.132),(0,-.084,2.444,.057)],14)
    m.sweep(GOLD,[(-.187,-.018,2.257,.013),(.153,-.018,2.257,.015),(.19,-.018,2.257,.026)],6)
