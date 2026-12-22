import * as T from 'three'
import { daylight, lightShader } from './daylight'
import { smooth } from './world'

// Metres above sea level. The layer sits above the approaches but intersects
// the higher ridges and the cruise corridor.
const base = 3000,
  thickness = 2000,
  span = 24000
const width = 256,
  levels = 32,
  range = 24000

function volume(data: Uint8Array, size: number, depth: number) {
  const map = new T.Data3DTexture(data, size, size, depth)
  map.format = T.RedFormat
  map.minFilter = map.magFilter = T.LinearFilter
  map.wrapS = map.wrapT = map.wrapR = T.RepeatWrapping
  map.needsUpdate = true
  return map
}

// Bake overlapping lobes into a seamless density field once. Coordinates in
// the texture are east, south, altitude. Only the small turbulent detail
// needs to be evaluated along the view ray.
function cloudField() {
  let seed = 7331
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const data = new Uint8Array(width * width * levels)
  function puff(cx: number, cz: number, cy: number, rx: number, rz: number, ry: number) {
    for (let y = 0; y < levels; y++) {
      const dy = (y + 0.5 - cy) / ry
      if (Math.abs(dy) >= 1) continue
      for (let z = Math.floor(cz - rz); z < cz + rz; z++) {
        const dz = (z + 0.5 - cz) / rz
        const row = (y * width + (z & (width - 1))) * width
        const center = 1 - dy * dy - dz * dz
        if (center <= 0) continue
        for (let x = Math.floor(cx - rx); x < cx + rx; x++) {
          const dx = (x + 0.5 - cx) / rx
          const i = row + (x & (width - 1))
          data[i] = Math.max(data[i], 255 * (center - dx * dx))
        }
      }
    }
  }
  for (let i = 0; i < 54; i++) {
    const x = random() * width - 13,
      z = random() * width - 7
    const size = 5 + random() ** 2 * 15
    const bottom = 1 + random() * 4
    for (let j = 0; j < 13; j++) {
      const dx = random() * 2 - 1,
        dz = random() * 2 - 1
      const r = size * (0.25 + 0.35 * random())
      const h = (0.46 + 0.54 * random()) * (0.42 + 0.58 * (1 - Math.abs(dx))) * size
      puff(x + dx * size, z + dz * size * 0.64, bottom + h * 0.58, r * 1.4, r, h * 0.78)
    }
  }
  const field = volume(data, width, levels)
  field.wrapR = T.ClampToEdgeWrapping
  const detail = volume(
    Uint8Array.from({ length: 32 ** 3 }, () => random() * 256),
    32,
    32,
  )
  return { field, data, detail }
}

const fieldShader = `
  uniform sampler3D field;
  uniform vec2 drift;
  const float cloudBase=${base}., cloudTop=${base + thickness}.;
  const vec3 cloudScale=vec3(1./${span}.,1./${span}.,1./${thickness}.);
  float shape(vec3 p){
    vec3 uv=(p.xzy-vec3(drift,cloudBase))*cloudScale;
    float body=textureLod(field,uv,0.).r;
    return body*smoothstep(0.,.09,uv.z)*(1.-smoothstep(.86,1.,uv.z));
  }`

export type CloudUniforms = ReturnType<typeof clouds>['uniforms']
// Project the larger cloud shapes along the light direction. Three samples
// per terrain vertex keep the shadows soft.
export const cloudShadow = `
  ${fieldShader}
  float cloudLight(vec3 p){
    if(keyDir.y<.10 || p.y>=cloudTop) return 1.;
    vec3 slope=keyDir/keyDir.y;
    float h=max(cloudBase,p.y);
    vec3 q=p+slope*(h-p.y);
    float cover=shape(q+slope*330.)+shape(q+slope*710.)+shape(q+slope*1100.);
    return 1.-.46*smoothstep(.28,1.48,cover)*smoothstep(.10,.28,keyDir.y);
  }`

const vertexShader = `
  varying vec3 ray;
  varying vec2 st, depthTerms;
  void main(){
    st=uv;
    gl_Position=vec4(position.xy,0.,1.);
    // Include the off-axis menu framing and the lake's oblique near plane.
    vec3 v=(inverse(projectionMatrix)*gl_Position).xyz;
    ray=v*mat3(viewMatrix);
    depthTerms=vec2((projectionMatrix*vec4(v,0.)).z,projectionMatrix[3].z);
  }`

const march = `
  ${lightShader}
  ${fieldShader}
  varying vec3 ray;
  uniform sampler3D detail;
  uniform float spacing, clearRadius;
  float density(vec3 p,float body){
    vec3 q=vec3(p.xz-drift,p.y);
    float erosion=.74*textureLod(detail,q/6500.,0.).r+
      .47*textureLod(detail,q/2440.,0.).r+.31*textureLod(detail,q/920.,0.).r;
    return smoothstep(-.015,.34,body+.24-erosion)*smoothstep(0.,.28,body);
  }
  void main(){
    vec3 d=normalize(ray);
    float slope=abs(d.y)<.00001 ? .00001 : d.y;
    vec2 hit=(vec2(cloudBase,cloudTop)-cameraPosition.y)/slope;
    float start=max(clearRadius,min(hit.x,hit.y));
    float end=min(${range}.,max(hit.x,hit.y));
    vec4 sum=vec4(0.);
    if(start<end){
      // Interleaved gradient noise breaks up bands without sparkling on pause.
      float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      float t=start+45.*jitter;
      // Take long steps through empty air and resolve the nearest wisps first.
      for(int i=0;i<112;i++){
        if(t>=end) break;
        vec3 p=cameraPosition+t*d;
        float body=shape(p);
        float stride=(48.+t*.005)*spacing;
        if(body<.015){
          t+=stride*4.;
          continue;
        }
        float mass=density(p,body)*smoothstep(clearRadius,clearRadius*1.65,t);
        if(mass>0.){
          vec3 probe=p+keyDir*120.;
          float shade=density(probe,shape(probe))*.87+
            max(0.,shape(p+keyDir*360.)-.36)*1.95+
            max(0.,shape(p+keyDir*830.)-.4)*1.6;
          float light=exp(-shade-.32*mass);
          float weight=(1.-sum.a)*(1.-exp(-mass*stride*.006));
          // Premultiply height, sunlight and distance for filtered upsampling.
          sum+=vec4((p.y-cloudBase)/(cloudTop-cloudBase),light,t/${range}.,1.)*weight;
          if(sum.a>.994) break;
        }
        t+=stride;
      }
    }
    gl_FragColor=sum;
  }`

const composite = `
  ${lightShader}
  uniform sampler2D clouds;
  varying vec3 ray;
  varying vec2 st, depthTerms;
  void main(){
    vec2 texel=.36/vec2(textureSize(clouds,0));
    vec4 cloud=.25*(texture2D(clouds,st+texel)+texture2D(clouds,st-texel)+
      texture2D(clouds,st+texel*vec2(1,-1))+texture2D(clouds,st+texel*vec2(-1,1)));
    if(cloud.a<.01) discard;
    vec3 data=cloud.rgb/cloud.a;
    float dist=max(120.,data.b*${range}.);
    // Depth test at the opacity-weighted distance, so nearby ridges and the
    // aircraft keep their full-resolution silhouettes.
    gl_FragDepth=.5+.5*(depthTerms.x+depthTerms.y*length(ray)/dist);
    vec3 d=normalize(ray);
    float forward=pow(max(0.,dot(keyDir,d)),9.);
    vec3 ambient=mix(vec3(.48,.54,.64),vec3(.82,.86,.91),data.r);
    ambient*=mix(vec3(.055,.072,.12),vec3(1.),day);
    ambient+=dusk*vec3(.21,.117,.13);
    vec3 direct=mix(keyTint,glow,dusk)*(.52+.27*forward);
    direct*=1.-night*.73;
    vec3 color=ambient+direct*data.g;
    float haze=1.-exp(-dist*.000046);
    color=mix(color,distantColor(d,dist),haze);
    gl_FragColor=vec4(color,cloud.a*(1.-smoothstep(14000.,${range}.,dist)));
  }`

export function clouds() {
  const { field, data, detail } = cloudField()
  const geometry = new T.PlaneGeometry(2, 2)
  const buffer = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const drift = new T.Vector2()
  const uniforms = { field: { value: field }, drift: { value: drift } }
  const size = new T.Vector2()
  const spacing = { value: 1 }
  const clearRadius = { value: 40 }
  const pass = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { ...daylight, ...uniforms, detail: { value: detail }, spacing, clearRadius },
      vertexShader,
      fragmentShader: march,
      depthTest: false,
      depthWrite: false,
    }),
  )
  const mesh = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { ...daylight, clouds: { value: buffer.texture } },
      vertexShader,
      fragmentShader: composite,
      transparent: true,
      depthWrite: false,
    }),
  )
  pass.frustumCulled = mesh.frustumCulled = false
  mesh.renderOrder = -90
  // Render from the active camera, including the reflected view over lakes.
  mesh.onBeforeRender = (gl, _, camera) => {
    const target = gl.getRenderTarget()
    const quality = gl.getPixelRatio()
    const { x, y } = gl.getSize(size)
    const ratio = Math.min(0.4, 560 / Math.max(x, y)) * quality
    buffer.setSize(Math.max(1, Math.round(x * ratio)), Math.max(1, Math.round(y * ratio)))
    spacing.value = 1 / Math.sqrt(quality)
    try {
      gl.setRenderTarget(buffer)
      gl.render(pass, camera)
    } finally {
      gl.setRenderTarget(target)
    }
  }
  function update(seconds: number, preview: boolean) {
    drift.set(seconds * 8, seconds * -3)
    // Keep the aircraft and valley visible throughout the menu's orbit.
    clearRadius.value = preview ? 2500 : 40
  }
  // Match the texture's linear filtering across cell boundaries and tile seams.
  function sample(x: number, z: number, y: number) {
    const u = Math.floor(x),
      v = Math.floor(z)
    const a = u & (width - 1),
      b = (u + 1) & (width - 1)
    const row = y * width
    const j = (row + (v & (width - 1))) * width
    const k = (row + ((v + 1) & (width - 1))) * width
    const top = data[j + a] + (data[j + b] - data[j + a]) * (x - u)
    const bottom = data[k + a] + (data[k + b] - data[k + a]) * (x - u)
    return top + (bottom - top) * (z - v)
  }
  // Trace just the light ray on the CPU so the plane and lens flare respond
  // to cloud cover without a synchronous readback from the GPU.
  function sunlight(p: T.Vector3) {
    const d = daylight.keyDir.value
    const slope = Math.max(d.y, 0.00001)
    const start = Math.max(clearRadius.value, (base - p.y) / slope)
    const end = Math.min(range, (base + thickness - p.y) / slope)
    let depth = 0
    for (let t = start + 50; t < end; t += 100) {
      const x = ((p.x + d.x * t - drift.x) * width) / span - 0.5
      const z = ((p.z + d.z * t - drift.y) * width) / span - 0.5
      const h = (p.y + d.y * t - base) / thickness
      const y = T.MathUtils.clamp(h * levels - 0.5, 0, levels - 1)
      const i = Math.floor(y)
      const body = T.MathUtils.lerp(sample(x, z, i), sample(x, z, Math.min(levels - 1, i + 1)), y - i) / 255
      depth +=
        smooth(0.28, 0.88, body) *
        smooth(0, 0.09, h) *
        (1 - smooth(0.86, 1, h)) *
        smooth(clearRadius.value, clearRadius.value * 1.65, t) *
        (1 - smooth(14000, range, t))
    }
    return Math.exp(-depth * 0.52)
  }
  function dispose() {
    geometry.dispose()
    mesh.material.dispose()
    pass.material.dispose()
    buffer.dispose()
    field.dispose()
    detail.dispose()
  }
  return { mesh, uniforms, update, sunlight, dispose }
}
