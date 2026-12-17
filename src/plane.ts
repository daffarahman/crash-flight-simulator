import * as T from 'three'
import { Flight } from './flight'
import { buildStructure, type Seam, type Section } from './structure'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, smooth } from './world'
import { sunlight } from './terrain'

export type PlaneData = Record<string, T.BufferGeometry>
export function parseParts(meta: Record<string, number[]>, bin: ArrayBuffer) {
  const geometries: PlaneData = {}
  for (const [name, [offset, count, n]] of Object.entries(meta)) {
    const raw = new Float32Array(bin, offset, count * 7),
      g = new T.BufferGeometry()
    const xyz = new Float32Array(count * 3),
      norm = new Float32Array(count * 3),
      surface = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      for (let j = 0; j < 3; j++) {
        xyz[i * 3 + j] = raw[7 * i + j]
        norm[i * 3 + j] = raw[7 * i + 3 + j]
      }
      surface[i] = raw[7 * i + 6]
    }
    g.setAttribute('position', new T.BufferAttribute(xyz, 3))
    g.setAttribute('normal', new T.BufferAttribute(norm, 3))
    g.setAttribute('surface', new T.BufferAttribute(surface, 1))
    g.setIndex(new T.BufferAttribute(new Uint32Array(bin, offset + count * 28, n), 1))
    geometries[name] = g
  }
  return geometries
}
function paint() {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 512
  const g = c.getContext('2d')!
  g.fillStyle = '#f3f5f7'
  g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = '#112d52'
  g.font = 'italic 800 215px Arial'
  g.fillText('ALPINE', 42, 220)
  g.fillStyle = '#ea4d15'
  g.fillText('707', 858, 220)
  g.fillStyle = '#122643'
  g.font = '700 110px Arial'
  g.fillText('F-BJTR', 1435, 220)
  const t = new T.CanvasTexture(c)
  t.anisotropy = 8
  return t
}
// Each skin vertex follows its local frame and, near a seam, the adjacent
// frame. The two sides of the exact cut receive identical weights until the
// last load path fails. After that each lip moves with its own fragment.
const layout = buildStructure()
const byId = new Map(layout.parts.map((s) => [s.id, s]))
const count = layout.parts.length
function skin(id: string, g: T.BufferGeometry) {
  const name = id.startsWith('root') ? 'hull4' : id
  const self = byId.get(name)
  const p = g.getAttribute('position')
  const weights = new T.BufferAttribute(new Float32Array(p.count * 4), 4)
  const seamDistance = new T.BufferAttribute(new Float32Array(p.count), 1)
  g.setAttribute('frame', weights)
  g.setAttribute('edgeDistance', seamDistance)
  if (!self) {
    for (let i = 0; i < p.count; i++) weights.setX(i, -1)
    return
  }
  const links = layout.seams.filter((s) => s.a === self || s.b === self)
  const xJoint = (s: Seam) => s.b.kind === 'wing' || s.b.id.startsWith('stab')
  const cut = (s: Seam, x: number, y: number, z: number) =>
    s.b.id === 'fin' ? y - s.center.y : xJoint(s) ? x - s.center.x : z - s.center.z
  for (let i = 0; i < p.count; i++) {
    let neighbor = self.index,
      child = self.index,
      distance = 50
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    for (const s of links) {
      if (s.b.kind === 'engine') continue
      if (s.b.kind === 'wing' && self.kind !== 'wing' && !id.startsWith('root')) continue
      if (id.startsWith('root') && s.b.kind !== 'wing') continue
      if (s.b.kind === 'tail' && self.kind === 'hull' && s.b.id !== 'fin' && z < 18) continue
      const d = Math.abs(cut(s, x, y, z))
      if (d < distance) {
        distance = d
        neighbor = (s.a === self ? s.b : s.a).index
        child = s.b.index
      }
    }
    const radius = self.kind === 'hull' && !id.startsWith('root') ? 1.6 : 1.05
    weights.setXYZW(i, self.index, neighbor, 0.5 * (1 - smooth(0, radius, distance)), child)
    seamDistance.setX(i, distance)
  }
}

// Recessed bulkheads with radial ribs are exposed only at a torn seam.
function bulkhead(seam: Seam, part: Section) {
  const xyz: number[] = [],
    normals: number[] = [],
    surfaces: number[] = []
  const wing = seam.b.kind === 'wing',
    fin = seam.b.id === 'fin',
    hull = seam.b.kind === 'hull'
  const center = seam.center.clone(),
    dir = part === seam.a ? 1 : -1
  const normal = fin ? new T.Vector3(0, 1, 0) : hull ? new T.Vector3(0, 0, 1) : new T.Vector3(1, 0, 0)
  normal.multiplyScalar(Math.sign(normal.dot(seam.axis)) * dir)
  const extent = seam.links[3].a.clone().sub(seam.links[0].a).multiplyScalar(0.5)
  const u = fin || hull ? new T.Vector3(extent.x, 0, 0) : new T.Vector3(0, 0, extent.z)
  const v = fin ? new T.Vector3(0, 0, extent.z) : new T.Vector3(0, extent.y, 0)
  const n = hull ? 32 : 16
  const inset = center.clone().addScaledVector(normal, -0.2)
  function ring(i: number, scale: number) {
    const a = (i / n) * Math.PI * 2
    return center
      .clone()
      .addScaledVector(u, Math.cos(a) * scale * (wing ? 1.45 : 1.38))
      .addScaledVector(v, Math.sin(a) * scale * (wing ? 0.98 : 1.32))
      .addScaledVector(normal, -0.04 + scale * 0.095 * Math.sin(i * 2.3))
  }
  const add = (point: T.Vector3, s: number) => {
    xyz.push(...point.toArray())
    normals.push(...normal.toArray())
    surfaces.push(s)
  }
  for (let i = 0; i < n; i++) {
    for (const a of [inset, ring(i, 0.92), ring(i + 1, 0.92)]) add(a, i % 5 ? 31 : 32)
    for (const a of [
      ring(i, 0.88),
      ring(i, 1),
      ring(i + 1, 1),
      ring(i + 1, 1),
      ring(i + 1, 0.88),
      ring(i, 0.88),
    ])
      add(a, 33)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geo.setAttribute('surface', new T.Float32BufferAttribute(surfaces, 1))
  const attr = new T.BufferAttribute(new Float32Array(surfaces.length * 4), 4)
  for (let i = 0; i < attr.count; i++) attr.setXYZW(i, part.index, part.index, 0, seam.b.index)
  geo.setAttribute('frame', attr)
  geo.setAttribute('edgeDistance', new T.Float32BufferAttribute(new Float32Array(attr.count).fill(20), 1))
  return geo
}

const deformation = `
    attribute vec4 frame;
    attribute float surface,edgeDistance;
    uniform mat4 pose[${count}];
    // Pack seam strain and scorching into the two unused position components.
    uniform vec4 dent[${count * 2}],pressure[${count * 2}];
    float failure(int id){return dent[id*2].w;}
    uniform float flap,ailerons,pitch,rudder,flex;
    mat4 skinTransform(){
      float blend=frame.z*(1.-step(.999,failure(int(frame.w))));
      return pose[int(frame.x)]*(1.-blend)+pose[int(frame.y)]*blend;
    }
    vec3 deform(vec3 a,mat4 skin){
      if(frame.x<0.)return a;
      int id=int(frame.x);
      float x=abs(a.x);
      float torn=failure(int(frame.w));
      float span=max(0.,x-2.45);
      if(x>2.14 && a.z<13. && a.y>-2.1 && (surface==1.||surface==20.||surface==3.)){
        float edge=a.z-(.48*x+1.65);
        a.y-=(x<12.?flap:sign(a.x)*ailerons*.35)*clamp(edge,0.,1.);
        a.y+=span*span*flex;
      }else if(a.z>14.){
        if(a.z>19.&&x>1.)a.y-=pitch*.22*clamp(a.z-22.,0.,1.);
        if(a.y>3.)a.x+=rudder*.45*clamp(a.z-21.-a.y*.22,0.,1.);
      }else if(x>6.)a.y+=span*span*flex;
      float crease=dot(a,vec3(5.1,2.8,3.7))+1.6*sin(a.z*2.+a.x);
      float edge=1.-smoothstep(.02,.64,edgeDistance);
      for(int i=0;i<2;i++){
        int site=id*2+i;
        if(pressure[site].w<=0.)continue;
        vec3 delta=a-dent[site].xyz;
        vec3 axis=pressure[site].xyz;
        float crush=pressure[site].w*(1.-smoothstep(.12,3.1,length(delta)));
        a+=axis*crush*(1.-smoothstep(.1,1.4,dot(delta,axis)))*(1.-edge*(1.-step(.999,torn)))*(1.+.22*cos(crease));
      }
      if(torn>.12 && surface<30.){
        float fold=edge*torn*step(.999,torn);
        a+=vec3(.115*cos(crease),.17*sin(crease*1.74),.14*cos(crease*.74))*fold;
      }
      return (skin*vec4(a,1.)).xyz;
    }
`

const labels = () => paint()
function finish(sky: T.Texture) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      sun: { value: sunlight },
      sky: { value: sky },
      decal: { value: labels() },
      pose: { value: Array.from({ length: count }, () => new T.Matrix4()) },
      dent: { value: Array.from({ length: count * 2 }, () => new T.Vector4()) },
      pressure: { value: Array.from({ length: count * 2 }, () => new T.Vector4()) },
      flex: { value: 0 },
      flap: { value: 0 },
      ailerons: { value: 0 },
      pitch: { value: 0 },
      rudder: { value: 0 },
    },
    vertexShader: `
      ${deformation}
      varying float mat,damage,soot;
      varying vec3 p,n,viewDir;
      void main(){
        p=position;mat=surface;
        mat4 skin=mat4(1.);
        damage=0.;soot=0.;
        if(frame.x>=0.){
          skin=skinTransform();
          int base=int(frame.x)*2;
          for(int i=0;i<2;i++){
            float d=distance(position,dent[base+i].xyz);
            damage=max(damage,pressure[base+i].w*(1.-smoothstep(.2,3.5,d)));
          }
          soot=dent[base+1].w;
          damage=max(damage,step(.999,failure(int(frame.w)))*(1.-smoothstep(.05,.88,edgeDistance)));
        }
        vec3 a=deform(position,skin);
        n=normalize(mat3(modelMatrix)*mat3(skin)*normal);
        vec4 world=modelMatrix*vec4(a,1.);
        viewDir=cameraPosition-world.xyz;
        vec4 viewPosition=modelViewMatrix*vec4(a,1.);
        gl_Position=projectionMatrix*viewPosition;
      }`,
    fragmentShader: `
      varying vec3 p,n,viewDir;
      varying float mat;
      uniform vec3 sun;
      uniform sampler2D sky,decal;
      varying float damage,soot;
      float grain(vec3 p){
        vec3 h=fract(p*.1031);
        h+=dot(h,h.yzx+33.33);
        return fract((h.x+h.y)*h.z);
      }
      float noiseAt(vec3 p){
        vec3 b=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(mix(grain(b),grain(b+vec3(1,0,0)),f.x),
                       mix(grain(b+vec3(0,1,0)),grain(b+vec3(1,1,0)),f.x),f.y),
                   mix(mix(grain(b+vec3(0,0,1)),grain(b+vec3(1,0,1)),f.x),
                       mix(grain(b+vec3(0,1,1)),grain(b+vec3(1,1,1)),f.x),f.y),f.z);
      }
      float line(float x,float stepSize,float width){
        float a=max(fwidth(x)*.7,.001);
        return 1.-smoothstep(width-a,width+a,abs(fract(x/stepSize+.5)-.5)*stepSize);
      }
      void main(){
        float x=abs(p.x),y=p.y,z=p.z;
        int m=int(mat+.5);
        vec3 N=normalize(n),eye=normalize(viewDir);
        if(dot(N,eye)<0.)N=-N;
        vec3 R=reflect(-eye,N);
        vec3 navy=vec3(.045,.135,.25),orange=vec3(1.,.315,.053),white=vec3(.93,.95,.98);
        vec3 c=vec3(.65,.68,.71);
        float metal=.24;
        if(x<2.14 && y>-2.2 && z<23.8){
          c=white;metal=.085;
          if(y<-.42)c=vec3(.65,.69,.75);
          if(y>-.49&&y<.69)c=navy;
          if(y>-.42&&y<-.23)c=orange;
          if(m==10||(z< -16.&&y>.52&&y<1.38&&m==16)){c=vec3(.033,.08,.12);metal=.48;}
          if(y>.79&&y<1.73&&abs(z+10.3)<5.6 && x>1.){
            float a=(z+15.9)/11.2;
            c=texture2D(decal,vec2((p.x>0.?1.-a:a)*.635,.505+(y-.79)*.48)).rgb;
          }
          if(y>.81&&y<1.48&&abs(z-12.)<1.65&&x>1.){
            float a=(z-10.35)/3.3;
            c=texture2D(decal,vec2(.69+(p.x>0.?1.-a:a)*.31,.505+(y-.81)*.48)).rgb;
          }
          c*=1.-.08*line(z,2.2,.008);
        }
        if(abs(y-.39)<.29&&x>1.85&&z<15.01&&z>-15.9 && abs(z+1.4)>1. && abs(z-10.6)>.65){
            vec2 pane=vec2(mod(z+.4,.79)-.395,y-.389);
            float glass=length(max(abs(pane)-vec2(.072,.128),0.));
            c=mix(c,vec3(.62,.7,.77),1.-smoothstep(.092,.137,glass));
            c=mix(c,vec3(.038,.063,.095),1.-smoothstep(.063,.09,glass));
        }
        if(z>10.&&y>1.85&&x<.6){
          float s=z-.54*y;
          c=navy;metal=.08;
          if(s<15.14)c=orange;
          if(s<14.42)c=white; if(y>8.5&&s<13.5)discard;
          float u=z-19.82;
          float peak=max(6.7-abs(u)*1.3,5.91-abs(u-1.5)*1.1);
          if(y>4.25&&y<peak)c=white;
          if(y>4.25&&y<peak-.92)c=navy;
          if(y>7.98+.09*u)c=orange;
          if(y>8.57+.07*u)c=vec3(.55,.61,.65);
        }
        if(x>2.13&&z>14.||x>2.13&&z<13.&&(m==1||m==3||m==20)){
          float sweep=z-x*.72;
          c=vec3(.673,.705,.744);metal=.32;

          if(sweep< -4.8){c=vec3(.56,.63,.68);metal=.55;}
          c*=1.-.13*line(x,2.1,.017)-.12*line(sweep,1.18,.015);
          if(x>19.9)c=navy;
          if(x>20.44)c=orange;
        }
        if(x>6.9&&z<8.&&(m!=1&&m!=3&&m!=20)){
          float inlet=z+(x<11.?5.19:.53);
          c=vec3(.74,.78,.83);metal=.44;
          if(inlet>.24&&inlet<3.95)c=white;
          if(inlet>.63&&inlet<.92)c=orange;
          if(inlet>.92&&inlet<1.52)c=navy;
          if(m==16||m==23||m==2){c=vec3(.105,.12,.15);metal=.13;}
        }
        if(y< -2.23&&x<4.4){
          c=vec3(.48,.51,.55);
          if(m==6||m==9){c=vec3(.06,.066,.072);metal=.01;}
        }
        if(m>=30){c=m==31?vec3(.064,.07,.08):m==32?vec3(.18,.20,.22):vec3(.39,.34,.28);metal=.2;}
        float direct=max(dot(N,sun),0.);
        vec3 light=mix(vec3(.43,.413,.45),vec3(.76,.85,.99),N.y*.5+.5);
        vec3 rgb=c*(light+direct*vec3(.48,.414,.312));
        vec3 env=texture2D(sky,vec2(fract(atan(R.z,R.x)*.159155+.229),.5+asin(clamp(R.y,-1.,1.))*.31831)).rgb;
        if(R.y<0.)env=mix(vec3(.19,.235,.275),env,smoothstep(-.4,0.,R.y));
        rgb=mix(rgb,env,metal*(.24+.76*pow(1.-abs(dot(eye,N)),2.)));
        rgb+=pow(max(dot(R,sun),0.),86.)*(.33+metal)*vec3(1.,.93,.81);
        if(damage+soot>0.){
          float ash=.68*noiseAt(p*1.45)+.32*noiseAt(p*4.7);
          float scrape=smoothstep(.34,.85,damage+.65*ash);
          rgb=mix(rgb,vec3(.45,.46,.47)*light,damage*scrape*.76);
          rgb*=1.-.72*soot*smoothstep(.17,.85,ash+.44*damage);
        }
        gl_FragColor=vec4(mix(rgb,vec3(.63,.74,.84),smoothstep(700.,7300.,length(viewDir))),1.);
      }`,
  })
}
export function makePlane(geos: PlaneData, sky: T.Texture) {
  const group = new T.Group(),
    mat = finish(sky),
    parts: Record<string, T.Mesh> = {}
  for (const [name, geo] of Object.entries(geos)) {
    skin(name, geo)
    const mesh = new T.Mesh(geo, mat)
    mesh.castShadow = true
    mesh.frustumCulled = false
    parts[name] = mesh
    group.add(mesh)
  }
  const caps = layout.seams.map((s) => {
    if (s.b.kind === 'engine') return
    const mesh = new T.Mesh(mergeGeometries([bulkhead(s, s.a), bulkhead(s, s.b)]), mat)
    mesh.visible = false
    mesh.frustumCulled = false
    group.add(mesh)
    return mesh
  })
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, mat.uniforms)
    shader.vertexShader =
      deformation +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        'mat4 skin=mat4(1.); if(frame.x>=0.)skin=skinTransform(); vec3 transformed=deform(position,skin);',
      )
  }
  for (const mesh of Object.values(parts)) mesh.customDepthMaterial = depth
  const legs = ['N', 'L', 'R'].map((id, i) => {
    const pivot = new T.Group(),
      x = i === 0 ? 0 : i === 1 ? -3.43 : 3.43
    const joint = new T.Vector3(x, -1.4, i ? 1.65 : -15.82)
    group.add(pivot)
    const strut = parts['gear' + id]
    pivot.add(strut)
    strut.position.copy(joint).negate()
    const tyres = ['A', 'B'].flatMap((s, j) => {
      const mesh = parts['gear' + id + 'tyre' + s]
      if (!mesh) return []
      const axle = new T.Group(),
        center = new T.Vector3(x, i ? -3.205 : -3.365, i ? (j ? 2.375 : 0.937) : -15.82)
      axle.position.copy(center).sub(joint)
      axle.add(mesh)
      mesh.position.copy(center).negate()
      pivot.add(axle)
      return [axle]
    })
    return { pivot, tyres, joint }
  })
  function update(f: Flight) {
    group.position.copy(f.p)
    group.quaternion.copy(f.q)
    const u = mat.uniforms
    u.flap.value = f.flaps / 65
    u.ailerons.value = f.rollInput
    u.pitch.value = f.pitchInput
    u.rudder.value = f.yawInput
    u.flex.value = f.frame.active ? 0 : clamp(f.load, -2, 3) * 0.0011
    const inverse = f.q.clone().invert()
    f.frame.rig.parts.forEach((s) => {
      const transform = u.pose.value[s.index] as T.Matrix4
      if (f.frame.active) {
        const q = inverse.clone().multiply(s.q)
        transform.makeRotationFromQuaternion(q)
        transform.setPosition(
          s.p.clone().sub(f.p).applyQuaternion(inverse).sub(s.center.clone().applyQuaternion(q)),
        )
      } else transform.identity()
      const strain = s.parent?.broken ? 1 : Math.min(0.98, s.parent?.strain ?? 0)
      s.dents.forEach(({ at, axis, depth }, i) => {
        const j = s.index * 2 + i
        u.dent.value[j].set(
          at.x + s.center.x,
          at.y + s.center.y,
          at.z + s.center.z,
          i === 0 ? strain : +s.scorched,
        )
        u.pressure.value[j].set(axis.x, axis.y, axis.z, depth)
      })
    })
    caps.forEach((m, i) => {
      if (m) m.visible = f.frame.rig.seams[i].broken
    })
    legs.forEach(({ pivot, tyres, joint }, i) => {
      const w = f.wheels[i],
        retract = w.busted ? 0 : 1 - f.gear
      pivot.visible = retract < 0.97
      pivot.position.copy(joint)
      pivot.position.y += w.stroke + retract * 0.86 + w.fold * 0.23
      pivot.rotation.set(
        w.busted ? -1.47 * w.fold : i ? 0 : -1.57 * retract,
        i ? 0 : -f.steer,
        w.busted ? w.skew * w.fold : i ? (i === 1 ? 1 : -1) * 1.53 * retract : 0,
      )
      const mount = i ? f.frame.rig.wings[i - 1][0] : f.frame.rig.hull[1]
      const m = u.pose.value[mount.index]
      pivot.position.applyMatrix4(m)
      pivot.quaternion.premultiply(new T.Quaternion().setFromRotationMatrix(m))
      for (const a of tyres) a.rotation.x = -w.angle
    })
  }
  return { group, update }
}
