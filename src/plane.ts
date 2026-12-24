import * as T from 'three'
import geometry from './jetGeometry.json'
import { jetMaterial, rotateSurface } from './jetMaterial'
import { Flight } from './flight'
import { aircraft, type FleetJet, type Model } from './aircraft'
import { buildStructure, type Seam, type Section } from './structure'
import { prepareSkin, tornSkin } from './tornSkin'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { smooth } from './world'
import { skyShader, daylight } from './daylight'
import { beaconPulse, fixtures } from './lights'
import { ambusDeformation, ambusFinish } from './ambusMaterial'
import { doubleDeckDeformation, doubleDeckFinish } from './ambus380Material'
import { narrowBodyDeformation, narrowBodyFinish } from './ambaing757Material'
import { ambaingDeformation, ambaingFinish } from './ambaingMaterial'

const jetShaders = {
  '777': jetMaterial('777'),
  '787': jetMaterial('787'),
  '320': jetMaterial('320'),
  '175': jetMaterial('175'),
  '10': jetMaterial('10'),
  '330': { deformation: ambusDeformation, finish: ambusFinish },
  '380': { deformation: doubleDeckDeformation, finish: doubleDeckFinish },
  '747': { deformation: ambaingDeformation, finish: ambaingFinish },
  '757': { deformation: narrowBodyDeformation, finish: narrowBodyFinish },
}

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
// Each skin vertex follows its local frame and, near a seam, the adjacent
// frame. Undamaged cuts receive matching weights. A torn hull can unblend
// one side of a joint before the opposite connections give way.
type Layout = ReturnType<typeof buildStructure>
function skin(id: string, g: T.BufferGeometry, layout: Layout) {
  const self = id.startsWith('root') ? layout.core : layout.parts.find((s) => s.id === id)
  const p = g.getAttribute('position')
  const weights = new T.BufferAttribute(new Float32Array(p.count * 4), 4)
  const seamDistance = new T.BufferAttribute(new Float32Array(p.count), 1)
  g.setAttribute('frame', weights)
  g.setAttribute('edgeDistance', seamDistance)
  g.setAttribute('crumple', new T.BufferAttribute(new Float32Array(p.count * 4), 4))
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
      if (s.b.kind === 'engine' && s.b.id !== 'engine') continue
      if (s.b.kind === 'wing' && self.kind !== 'wing' && !id.startsWith('root')) continue
      if (id.startsWith('root') && s.b.kind !== 'wing') continue
      if (s.b.kind === 'tail' && self.kind === 'hull' && s.b.id !== 'fin' && z < s.center.z - 3 * self.scale)
        continue
      const d = Math.abs(cut(s, x, y, z))
      if (d < distance) {
        distance = d
        neighbor = (s.a === self ? s.b : s.a).index
        child = s.b.index
      }
    }
    const radius = self.kind === 'hull' && !id.startsWith('root') ? 1.6 * self.scale : 1.05 * self.scale
    weights.setXYZW(i, self.index, neighbor, 0.5 * (1 - smooth(0, radius, distance)), child)
    seamDistance.setX(i, distance)
  }
}

const deformationFor = (count: number, model: Model, { hull, wingGeometry: { root, tip } }: Layout) => `
    const float unitScale = ${aircraft[model].scale.toFixed(3)};
    attribute vec4 frame,crumple;
    attribute float surface,edgeDistance;
    uniform mat4 pose[${count}];
    uniform float spoilers;
    // Pack seam strain and scorching into the two unused position components.
    uniform vec4 dent[${count * 2}],pressure[${count * 2}];
    float failure(int id){return dent[id*2].w;}
    uniform float flap,ailerons,pitch,rudder,propAngle,throttle,bay;
    ${rotateSurface}
    uniform vec2 flex,bogie,bodyBogie;
    uniform vec4 travel[${Math.ceil(count / 4)}];
    mat4 skinTransform(){
      if(crumple.w<0.)return mat4(1.);
      float blend=frame.z*(1.-step(.999,failure(int(frame.w))));
      mat4 skin=pose[int(frame.x)]*(1.-blend)+pose[int(frame.y)]*blend;
      #if LIGHT_PLANE
      // This slice of the original 172 interior contains just the two
      // yokes and the pilot ends of their pushrods. Leave the sockets fixed.
      if(surface==2. && position.z>-.58 && position.z<-.50 && position.y>.05 && position.y<.215){
        vec2 hub=position.x<0. ? vec2(-.21635,.1039) : vec2(.21145,.1072);
        vec2 offset=position.xy-hub;
        // Slide the shaft end without twisting the cylinder.
        float roll=dot(offset,offset)<.000225 ? 0. : -1.22*ailerons;
        float c=cos(roll),s=sin(roll);
        mat2 wheel=mat2(c,s,-s,c);
        vec2 shift=hub-wheel*hub;
        return skin*mat4(c,s,0.,0.,-s,c,0.,0.,0.,0.,1.,0.,shift,.059*pitch,1.);
      }
      if(surface==11.){
        float c=cos(propAngle),s=sin(propAngle);
        return skin*mat4(c,s,0.,0.,-s,c,0.,0.,0.,0.,1.,0.,-.045*s,.045*(c-1.),0.,1.);
      }
      #endif
      return skin;
    }
    // Keep highlights on a moving control aligned with its slope. The
    // rudder uses the same swept hinge with the X and Y axes exchanged.
    void deflect(inout vec3 a,inout vec3 n,float hinge,float sweep,float slope){
      float arm=a.z-hinge-sweep*a.x;
      if(arm<=0.)return;
      a.y+=slope*min(arm,1.);
      n.xz+=n.y*slope*vec2(sweep,-1.);
    }
    void hinge(inout vec3 a,inout vec3 n,float z,float sweep,float angle){
      float arm=a.z-z-sweep*a.x;
      float c=cos(angle),s=sin(angle);
      a.y+=s*arm;
      a.z+=(c-1.)*arm;
      n.yz=mat2(c,-s,s,c)*n.yz;
    }
    vec3 deform(vec3 a,mat4 skin,inout vec3 norm){
      if(crumple.w<0.)return a+crumple.xyz;
      a+=crumple.xyz;
      if(frame.x<0.){
        #if ${+(model === '330' || model === '747')}
        // The brake housings and axle beam share the strut mesh. Rotate
        // them around the truck pivot and taper into the fixed upper leg.
        ${
          model === '747'
            ? `
        if(surface==9. && a.z> -5. && a.y< -4.15){
          bool inner=abs(a.x)<3.;
          vec2 pivot=vec2(-4.971,inner ? 4.53 : 1.422);
          vec2 tiltAngles=inner ? bodyBogie : bogie;
          float angle=(a.x<0. ? tiltAngles.x : tiltAngles.y)*(1.-smoothstep(-4.73,-4.15,a.y));
        `
            : `
        if(surface==9. && abs(a.x)>4. && a.y< -3.58){
          vec2 pivot=vec2(${(aircraft[model].wheels[1].y + aircraft[model].radii[1]).toFixed(3)},${aircraft[model].wheels[1].z.toFixed(3)});
          float angle=(a.x<0. ? bogie.x : bogie.y)*(1.-smoothstep(-4.02,-3.58,a.y));
        `
        }
          float c=cos(angle),s=sin(angle);
          mat2 tilt=mat2(c,s,-s,c);
          a.yz=pivot+tilt*(a.yz-pivot);
          norm.yz=tilt*norm.yz;
        }
        #endif
        return a;
      }
      int id=int(frame.x);
      float x=abs(a.x);
      float side=sign(a.x);
      float torn=failure(int(frame.w));
      float drive=travel[id/4][id%4];
      float span=clamp((x-${root.toFixed(3)})/${(tip - root).toFixed(3)},0.,1.);
      float bend=span*span*(side<0. ? flex.x : flex.y);
      // +Y is up. Pull raises both elevators, right roll raises the
      // right aileron and lowers the left. Flaps always travel down.
      #if LIGHT_PLANE
      // The left push-pull knob and its stem are already in the 172 mesh.
      if(surface==2. && abs(a.x+.0033)<.017 && abs(a.y-.0067)<.018 && a.z>-.679)
        a.z+=.036*(1.-throttle)*smoothstep(-.679,-.665,a.z);
      if(surface==14.)deflect(a,norm,.83,0.,-flap*drive);
      if(surface==15.)deflect(a,norm,1.04,-.10*side,side*ailerons*.36*drive);
      if(surface==12.)deflect(a,norm,4.78,0.,pitch*.36*drive);
      if(surface==13.)deflect(a.yxz,norm.yxz,4.76,.39,rudder*.48*drive);
      if(a.y>.45 && a.z<1.2)a.y+=bend;
      #else
      ${model === '172' ? '' : jetShaders[model].deformation}
      #endif
      float crease=dot(a/unitScale,vec3(5.1,2.8,3.7))+1.6*sin((a.z*2.+a.x)/unitScale);
      float edge=1.-smoothstep(.02,.64,edgeDistance/unitScale);
      // The rig puts hulls first. They already receive the shell displacement.
      if(id>=${hull.length})for(int i=0;i<2;i++){
        int site=id*2+i;
        if(pressure[site].w<=0.)continue;
        vec3 delta=(a-dent[site].xyz)/unitScale;
        vec3 axis=pressure[site].xyz;
        float crush=pressure[site].w*(1.-smoothstep(.12,3.1,length(delta)));
        a+=unitScale*axis*crush*(1.-smoothstep(.1,1.4,dot(delta,axis)))*(1.-edge*(1.-step(.999,torn)))*(1.+.22*cos(crease));
      }
      if(torn>.12 && surface<30.){
        float fold=edge*torn*step(.999,torn);
        a+=vec3(.115*cos(crease),.17*sin(crease*1.74),.14*cos(crease*.74))*fold*unitScale;
      }
      return (skin*vec4(a,1.)).xyz;
    }
`

function finish(count: number, deformation: string, model: Model) {
  return new T.ShaderMaterial({
    defines: { LIGHT_PLANE: +(model === '172') },
    side: T.DoubleSide,
    uniforms: {
      ...daylight,
      propAngle: { value: 0 },
      fanAngles: { value: new T.Vector3() },
      previewTime: { value: -1 },
      throttle: { value: 0 },
      powered: { value: false },
      beacon: { value: 0 },
      beaconPos: { value: new T.Vector3().fromArray(fixtures[model].beacon) },
      tipPos: { value: new T.Vector3().fromArray(fixtures[model].tip) },
      bay: { value: 1 },
      panel: { value: null as T.Texture | null },
      inside: { value: false },
      pose: { value: Array.from({ length: count }, () => new T.Matrix4()) },
      spoilers: { value: 0 },
      // Parked meshes never receive a flight update. Explicitly zero W,
      // which otherwise starts at 1 (full scorch, strain and dent depth).
      dent: { value: Array.from({ length: count * 2 }, () => new T.Vector4(0, 0, 0, 0)) },
      pressure: { value: Array.from({ length: count * 2 }, () => new T.Vector4(0, 0, 0, 0)) },
      flex: { value: new T.Vector2() },
      bogie: { value: new T.Vector2() },
      bodyBogie: { value: new T.Vector2() },
      travel: { value: new Float32Array(Math.ceil(count / 4) * 4) },
      flap: { value: 0 },
      ailerons: { value: 0 },
      pitch: { value: 0 },
      rudder: { value: 0 },
    },
    vertexShader: `
      ${deformation}
      varying float mat,damage,soot,cabinFacing,fold;
      varying vec3 p,n,viewDir;
      void main(){
        p=position;mat=surface;
        // The panel faces aft and the lining faces the cabin centre.
        cabinFacing=surface==2. ? normal.z : -dot(position.xy,normal.xy);
        mat4 skin=mat4(1.);
        fold=abs(crumple.w);
        damage=fold;soot=0.;
        if(frame.x>=0.){
          skin=skinTransform();
          int base=int(frame.x)*2;
          for(int i=0;i<2;i++){
            float d=distance(position,dent[base+i].xyz);
            damage=max(damage,pressure[base+i].w*(1.-smoothstep(.2,3.5,d/unitScale)));
          }
          soot=dent[base+1].w;
          damage=max(damage,step(.999,failure(int(frame.w)))*(1.-smoothstep(.05,.88,edgeDistance/unitScale)));
        }
        vec3 norm=normal;
        vec3 a=deform(position,skin,norm);
        n=normalize(mat3(modelMatrix)*mat3(skin)*norm);
        vec4 world=modelMatrix*vec4(a,1.);
        viewDir=cameraPosition-world.xyz;
        vec4 viewPosition=modelViewMatrix*vec4(a,1.);
        gl_Position=projectionMatrix*viewPosition;
      }`,
    fragmentShader: `
      varying vec3 p,n,viewDir;
      varying float mat,cabinFacing;
      ${skyShader}
      uniform sampler2D panel;
      uniform bool inside, powered;
      uniform float beacon;
      uniform vec3 beaconPos,tipPos;
      uniform float previewTime,propAngle;
      varying float damage,soot,fold;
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
        vec3 face=normalize(cross(dFdx(viewDir),dFdy(viewDir)));
        if(dot(face,N)<0.)face=-face;
        N=normalize(mix(N,face,smoothstep(.025,.48,fold)));
        vec3 cabinLight=mix(vec3(.52,.5,.51),vec3(1.),day);
        if(dot(N,eye)<0.)N=-N;
        vec3 R=reflect(-eye,N);
        vec3 white=vec3(.955,.965,.98);
        vec3 c=white;
        float metal=.085;
        #if LIGHT_PLANE
        bool painted=m==0 || (m>=12 && m<=15);
        if(m==11 && (inside || previewTime>0.))discard;
        if(m==2){
          // Project the artwork directly onto the moulded face, recessed
          // dial bottoms and raised radio stack in the supplied model.
          if(cabinFacing>.7 && z>-.683 && z<-.6665 && y>-.069 && y<.3761 && textureSize(panel,0).x>1){
            vec2 uv=vec2(.5+p.x/.94,1.-(.38-y)/.45);
            vec3 ink=texture2D(panel,uv).rgb;
            float light=.64+.36*abs(dot(N,eye));
            gl_FragColor=vec4(pow(ink,vec3(.4545))*light,1.);
            return;
          }
          vec3 trim=vec3(.135,.146,.16);
          if(z>-.3)trim=vec3(.34,.30,.265);
          if(z<-.62&&z>-.678&&abs(y-.0067)<.018&&abs(p.x-.047)<.018)trim=vec3(.69,.12,.07);
          float shade=.61+.28*N.y+.28*max(0.,dot(N,keyDir));
          gl_FragColor=vec4(cabinLight*trim*shade+keyTint*.085*pow(max(dot(R,keyDir),0.),12.),1.);
          return;
        }
        // The cabin lining and white outer shell share one material.
        if(m==0 && (inside || (cabinFacing>.1 && y>-.51)) && z>-.99&&z<1.45&&x<.52&&y<.635){
          gl_FragColor=vec4(cabinLight*mix(vec3(.145,.14,.13),vec3(.66,.62,.55),smoothstep(-.46,.37,y))*(.91+.18*N.y),1.);
          return;
        }
        if(m==3){c=vec3(.59,.64,.68);metal=.52;}
        if(m==6){c=vec3(.048,.054,.062);metal=.02;}
        if(m==11){c=vec3(.075,.081,.09);metal=.24;}
        if(m==14||m==15||m==12||m==13)c*=.95;
        if(x>.72&&y>.59&&z<1.2)c*=1.-.09*line(x,.66,.004);
        if(x<.56&&z>1.4&&y<.33)c*=1.-.06*line(z,.55,.003);
        #else
        float windowCoverage=1.,windowId=floor(z*1.8);
        ${model === '172' ? '' : jetShaders[model].finish}
        // The inner face exposed through a tear has no exterior paint.
        if(m==1 && dot(n,eye)<0.){
          c=mix(vec3(.24,.25,.26),vec3(.34,.35,.36),noiseAt(p*3.5));
          c*=1.-.30*line(z,.58,.018);
          if(glazing)c*=.38;
          painted=false;
          metal=.24;
        }
        #endif
        if(m==31){c=vec3(.064,.07,.08);metal=.2;}
        if(m==32){c=vec3(.155,.165,.18)*(1.-.32*line(z,1.1,.045));metal=.14;}
        if(m==33){c=vec3(.49,.51,.5);metal=.4;}
        float direct=max(dot(N,keyDir),0.);
        vec3 light=mix(vec3(.43,.413,.45),vec3(.76,.85,.99),N.y*.5+.5)*fillTint;
        vec3 rgb=c*(light+direct*keyTint*exposureAtPlane*vec3(.48,.414,.312));
        float grazing=1.-clamp(dot(eye,N),0.,1.);
        if(painted){
          // Keep the white paint opaque. Its clear coat reflects the same
          // sky as the windshield, most visibly at shallow angles.
          vec3 ground=mix(vec3(.16,.19,.22),vec3(.26,.30,.33),smoothstep(-.55,0.,R.y));
          vec3 env=mix(ground*fillTint,1.18*skyColor(R),smoothstep(-.035,.05,R.y));
          rgb=mix(min(rgb,vec3(1.02)),env,.20+.24*grazing*grazing*grazing);
        }else{
          vec3 env=mix(vec3(.19,.235,.275)*fillTint,skyColor(R),smoothstep(-.4,.07,R.y));
          rgb=mix(rgb,env,metal*(.24+.76*grazing*grazing));
        }
        rgb+=pow(max(dot(R,keyDir),0.),86.)*(.33+metal)*keyTint*exposureAtPlane*vec3(1.,.93,.81);
        if(powered && lamps>0.){
          // Reflected red beacon, navigation lights and the jet's tail floodlights.
          float scale=tipPos.x*.05;
          vec3 nav=p.x<0. ? vec3(.91,.018,.006) : vec3(.008,.65,.25);
          rgb+=lamps*(.61*nav*exp(-2.1*distance(vec3(x,y,z),tipPos)/scale)
                +beacon*vec3(.62,.018,.006)*exp(-1.26*distance(p,beaconPos)/scale));
          #if !LIGHT_PLANE
          if(y>2.1 && z>10.)rgb+=c*vec3(.32,.33,.34)*lamps*smoothstep(2.1,4.,y)*(1.-smoothstep(5.,10.,y));
          #endif
        }
        #if !LIGHT_PLANE
        // Only the passenger glazing catches the cabin lights.
        if(powered && glazing)
          rgb+=lamps*windowCoverage*vec3(.78,.56,.31)*(.48+.52*grain(vec3(windowId)));
        #endif
        if(damage+soot>0.){
          float ash=.68*noiseAt(p*1.45)+.32*noiseAt(p*4.7);
          float scrape=smoothstep(.34,.85,damage+.65*ash);
          rgb=mix(rgb,vec3(.45,.46,.47)*light,damage*scrape*.76);
          rgb*=1.-.72*soot*smoothstep(.17,.85,ash+.44*damage);
        }
        gl_FragColor=vec4(mix(rgb,horizon,smoothstep(700.,7300.,length(viewDir))),1.);
      }`,
  })
}
export function makePlane(geos: PlaneData, model: Model = '330') {
  const layout = buildStructure(model)
  const count = layout.parts.length
  const deformation = deformationFor(count, model, layout)
  const light = model === '172'
  const damaged = new Map<string, ReturnType<typeof tornSkin>>()
  let warming = false
  const group = new T.Group(),
    mat = finish(count, deformation, model),
    parts: Record<string, T.Mesh> = {}
  // Only visible fragments of the player's airframe mask the exterior instruments.
  // The depth test includes scenery and parked aircraft drawn before this group.
  group.renderOrder = 1
  mat.stencilWrite = true
  mat.stencilRef = 1
  mat.stencilZPass = T.ReplaceStencilOp
  for (const [name, geo] of Object.entries(geos)) {
    // Instances share the rest mesh and skin weights, never damage uniforms.
    if (!geo.hasAttribute('frame')) skin(name, geo, layout)
    const mesh = new T.Mesh(geo, mat)
    mesh.castShadow = true
    mesh.frustumCulled = false
    parts[name] = mesh
    group.add(mesh)
  }
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  depth.customProgramCacheKey = () => model
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, mat.uniforms)
    shader.vertexShader =
      `#define LIGHT_PLANE ${+light}\n` +
      deformation +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        'mat4 skin=mat4(1.); if(frame.x>=0.)skin=skinTransform(); vec3 norm=normal; vec3 transformed=deform(position,skin,norm);',
      )
  }
  for (const mesh of Object.values(parts)) mesh.customDepthMaterial = depth
  const legs = aircraft[model].wheels.map(({ x, z }, i) => {
    const id = ['N', 'L', 'R', 'BL', 'BR'][i]
    const pivot = new T.Group()
    const joint =
      model in geometry
        ? new T.Vector3(x, geometry[model as FleetJet].joints[i ? 1 : 0], z)
        : model === '380'
          ? new T.Vector3(x, i === 0 ? -2.94 : i > 2 ? -1.85 : -2.14, z)
          : model === '747'
            ? new T.Vector3(x, i === 0 ? -2.74 : i > 2 ? -2.98 : -1.45, z)
            : model === '757'
              ? new T.Vector3(x, i ? -0.91 : -1.76, z)
              : light
                ? new T.Vector3(i ? x * 0.42 : 0, i ? -0.74 : -0.65, z)
                : new T.Vector3(x, i ? -0.9 : -2.32, z)
    group.add(pivot)
    const strut = parts['gear' + id]
    pivot.add(strut)
    strut.position.copy(joint).negate()
    // A common pivot pitches the whole truck, including the axle beams
    // on the 380. Each tyre pair still spins about its own shaft.
    const center = new T.Vector3(x, aircraft[model].wheels[i].y + aircraft[model].radii[i], z)
    const truck = new T.Group()
    truck.position.copy(center).sub(joint)
    pivot.add(truck)
    const beam = parts['gear' + id + 'truck']
    if (beam) {
      truck.add(beam)
      beam.position.copy(center).negate()
    }
    const tyres = aircraft[model].axles[i].map((dz, j) => {
      const mesh = parts['gear' + id + 'tyre' + 'ABC'[j]]
      const axle = new T.Group()
      axle.position.z = dz
      axle.add(mesh)
      mesh.position.copy(center).negate().sub(axle.position)
      truck.add(axle)
      return axle
    })
    return { pivot, truck, tyres, joint, strut, height: truck.position.y }
  })
  function update(f: Flight, inside = false, previewTime = -1) {
    // Spread refinement across idle frames so the first hit doesn't
    // have to subdivide an entire airliner in a single render.
    if (!warming && !f.frame.active && typeof window !== 'undefined') {
      warming = true
      const queue = [...f.frame.rig.hull]
      const warm = () => {
        const s = queue.pop()!
        prepareSkin(geos[s.id], s.shell!, (g) => skin(s.id, g, layout))
        if (queue.length) schedule()
      }
      const schedule = () =>
        window.requestIdleCallback
          ? window.requestIdleCallback(warm, { timeout: 700 })
          : window.setTimeout(warm, 100)
      schedule()
    }
    group.position.copy(f.p)
    group.quaternion.copy(f.q)
    const u = mat.uniforms
    u.inside.value = inside
    u.powered.value = !f.crashed && !f.parked
    u.beacon.value = beaconPulse(previewTime >= 0 ? previewTime : f.elapsed)
    u.throttle.value = f.throttle
    u.bay.value = f.wheels[0].busted ? 1 : smooth(0, 0.21, f.gear)
    u.previewTime.value = previewTime
    u.propAngle.value = !light && previewTime >= 0 ? previewTime * 19 : f.propAngle
    if (previewTime >= 0) u.fanAngles.value.setScalar(u.propAngle.value)
    else u.fanAngles.value.set(f.fanAngles[0], f.fanAngles[1] ?? 0, f.fanAngles[2] ?? 0)
    u.flap.value = light ? f.flaps / 49 : (f.flaps * Math.PI) / 180
    u.spoilers.value = f.spoilerTravel
    u.ailerons.value = f.fbw?.aileron ?? f.rollInput
    u.pitch.value = f.fbw?.elevator ?? f.pitchInput
    u.rudder.value = f.yawInput
    u.flex.value.fromArray(f.wingFlex)
    u.bogie.value.set(f.wheels[1].bogie, f.wheels[2].bogie)
    if (model === '747') u.bodyBogie.value.set(f.wheels[3].bogie, f.wheels[4].bogie)
    const inverse = f.q.clone().invert()
    function pose(s: Section, transform = new T.Matrix4()) {
      const q = inverse.clone().multiply(s.q)
      return transform
        .makeRotationFromQuaternion(q)
        .setPosition(s.p.clone().sub(f.p).applyQuaternion(inverse).sub(s.center.clone().applyQuaternion(q)))
    }
    f.frame.rig.parts.forEach((s) => {
      u.travel.value[s.index] = s.attached && !f.crashed ? s.control : 0
      const transform = u.pose.value[s.index] as T.Matrix4
      if (f.frame.active) pose(s, transform)
      else transform.identity()
      if (s.shell) {
        const id = s.id
        let skinMesh = damaged.get(id)
        if (skinMesh && skinMesh.shell !== s.shell) {
          skinMesh.geometry.dispose()
          parts[id].geometry = geos[id]
          damaged.delete(id)
          skinMesh = undefined
        }
        if (!skinMesh && (s.shell.revision || s.shell.joints.some((j) => j.strain > 0.16))) {
          skinMesh = tornSkin(geos[id], s.shell, (g) => skin(id, g, layout))
          parts[id].geometry = skinMesh.geometry
          damaged.set(id, skinMesh)
        }
        skinMesh?.update(pose)
      }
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
    legs.forEach(({ pivot, truck, tyres, joint, strut, height }, i) => {
      const w = f.wheels[i],
        nose = !light && i === 0,
        retract = w.busted ? 0 : 1 - (nose ? smooth(0.23, 0.95, f.gear) : smooth(0.08, 0.9, f.gear))
      // Centre the steering, shorten the oleo and tuck the tyres inside
      // the tapered nose before the doors start closing. Keep tyres round.
      const compression = nose ? 1 - 0.3 * smooth(0.1, 0.86, retract) : 1
      if (nose) {
        strut.scale.y = compression
        strut.position.y = -joint.y * compression
      }
      pivot.visible = nose ? f.gear > 0 || w.busted : retract < 1
      pivot.position.copy(joint)
      pivot.position.y += w.stroke + retract * (nose ? 0.8 : 0.26) + w.fold * (light ? 0.05 : 0.23)
      pivot.rotation.set(
        w.busted ? -1.47 * w.fold : i > 2 ? -1.56 * retract : i ? 0 : 1.68 * retract,
        i ? 0 : -f.steer * smooth(0.93, 1, f.gear),
        w.busted ? w.skew * w.fold : i === 1 ? 1.53 * retract : i === 2 ? -1.53 * retract : 0,
      )
      const mount = f.frame.rig.gear[i]
      const m = u.pose.value[mount.index]
      pivot.position.applyMatrix4(m)
      pivot.quaternion.premultiply(new T.Quaternion().setFromRotationMatrix(m))
      truck.rotation.x = w.bogie
      truck.position.y = height * compression
      for (const axle of tyres) axle.rotation.x = -w.angle
    })
  }
  // One draw per parked aircraft. Reuse the exact cut meshes and finish,
  // with independent uniforms so flying, retracting and crashing stay local.
  function parkedMesh() {
    const material = finish(count, deformation, model)
    const mesh = new T.Mesh(mergeGeometries(Object.values(geos)), material)
    mesh.castShadow = true
    return mesh
  }
  return { group, update, parkedMesh, panel: mat.uniforms.panel }
}
