import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import type { Flight } from './flight'
import type { Replay } from './replay'
import { daylight, skyShader } from './daylight'
import { atlantic, islands, islandStencil } from './canaries'
import { clamp, lakes, waves } from './world'

// Periodic wave slopes, with most of the energy along the prevailing wind.
// Mipmaps filter out short ripples before they can shimmer at flight speeds.
function ripples() {
  const size = 256,
    pixels = new Uint8Array(size * size * 4)
  const sums = new Float32Array(pixels.length)
  const sine = Float32Array.from({ length: size }, (_, i) => Math.sin((i * 2 * Math.PI) / size))
  let seed = 871
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < 72; i++) {
    const a = -0.94 + (random() - 0.5) * 2.7
    const k = 3 * 19 ** random()
    const x = Math.round(Math.cos(a) * k),
      z = Math.round(Math.sin(a) * k)
    const phase = Math.floor(random() * size)
    for (let j = 0; j < size; j++)
      for (let l = 0; l < size; l++) {
        const n = 4 * (j * size + l)
        const t = (phase + j * z + l * x) & 255
        sums[n] += (sine[t] * x) / k
        sums[n + 1] += (sine[t] * z) / k
        sums[n + 2] += sine[(t + 64) & 255]
      }
  }
  for (let i = 0; i < pixels.length; i++) pixels[i] = clamp(128 + sums[i] * 10, 0, 255)
  const map = new T.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

// Stamp the recent spray origins into a small moving field. Sampling this
// in the water material keeps broken foam and spreading rings on the waves.
function wake() {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const stamp = document.createElement('canvas')
  stamp.width = stamp.height = 64
  const brush = stamp.getContext('2d')!
  const gradient = brush.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, '#ffffff77')
  gradient.addColorStop(0.51, '#ffffff27')
  gradient.addColorStop(0.76, '#ffffffad')
  gradient.addColorStop(1, '#ffffff00')
  brush.fillStyle = gradient
  brush.fillRect(0, 0, 64, 64)
  const texture = new T.CanvasTexture(canvas)
  texture.flipY = false
  texture.generateMipmaps = false
  texture.minFilter = T.LinearFilter
  const origin = new T.Vector2()
  const live: { x: number; z: number; t: number; power: number }[] = []
  let liveFrame: Flight['frame'] | undefined,
    previous: Flight['frame'] | undefined,
    hasFoam = false,
    lastTime = -1
  function update(f: Flight, replay?: Replay) {
    const reset = f.frame !== previous
    if (!reset && f.elapsed === lastTime) return
    previous = f.frame
    lastTime = f.elapsed
    const trail = replay ? [] : live
    if (replay) {
      for (const { time, events } of replay.effectsSince(f.elapsed - 7))
        for (const e of events)
          if (e.kind === 'spray') trail.push({ x: e.p.x, z: e.p.z, t: time, power: e.power })
    } else {
      if (liveFrame !== f.frame) live.length = 0
      liveFrame = f.frame
      for (const e of f.effects)
        if (e.kind === 'spray') trail.push({ x: e.p.x, z: e.p.z, t: f.elapsed, power: e.power })
    }
    if (!hasFoam && !trail.length) return
    while (trail.length && f.elapsed - trail[0].t > 7) trail.shift()
    hasFoam = trail.length > 0
    origin.set(Math.floor(f.p.x * 2) - size / 2, Math.floor(f.p.z * 2) - size / 2)
    ctx.clearRect(0, 0, size, size)
    for (const dot of trail) {
      const age = f.elapsed - dot.t
      const r = 2 + dot.power * (4 + 3.5 * age)
      ctx.globalAlpha = (clamp(dot.power * 0.82) * (1 - age / 7) ** 2) / (1 + age * 0.5)
      ctx.drawImage(stamp, dot.x * 2 - origin.x - r, dot.z * 2 - origin.y - r, 2 * r, 2 * r)
    }
    texture.needsUpdate = true
  }
  return { texture, origin, update }
}

const waveShader = `
  uniform float time;
  uniform vec4 wave[${waves.length}];
  vec3 swell(vec2 p) {
    vec3 h=vec3(0.);
    for(int i=0;i<${waves.length};i++){
      vec4 w=wave[i];
      float phase=dot(w.xy,p)-time*w.w;
      h+=vec3(w.xy*cos(phase),sin(phase))*w.z;
    }
    return h;
  }`

const vertexShader = `
  #include <shadowmap_pars_vertex>
  ${waveShader}
  uniform vec4 lake;
  uniform bool ocean;
  uniform mat4 textureMatrix;
  varying vec3 p;
  varying vec4 reflected;
  varying vec2 shoreUV;
  void main(){
    // Concentrate vertices around the eye and spread the outer rows
    // to the bounds of this lake. Far lakes need just a single quad.
    vec2 s=vec2(position.x,-position.y)*2.;
    vec2 anchor=clamp(cameraPosition.xz-lake.xy,vec2(0.),lake.zw);
    vec2 span=mix(anchor,lake.zw-anchor,step(vec2(0.),s));
    if(ocean) span=min(span,vec2(50000.));
    vec2 inner=min(span,vec2(110.));
    float exponent=ocean && cameraPosition.y>=250. ? 3. : 10.;
    vec2 offset=s*(inner+(span-inner)*pow(abs(s),vec2(exponent)));
    shoreUV=(anchor+offset)/lake.zw;
    p=vec3(lake.x+anchor.x+offset.x,modelMatrix[3].y,lake.y+anchor.y+offset.y);
    float nearWave=1.-smoothstep(85.,210.,distance(cameraPosition,p));
    p.y+=swell(p.xz).z*nearWave;
    vec4 flatPoint=vec4(shoreUV.x-.5,.5-shoreUV.y,0.,1.);
    reflected=textureMatrix*flatPoint;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*vec4(p,1.);
    #endif
    vec4 eye=viewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*eye;
  }`

const fragmentShader = `
  #include <common>
  #include <shadowmap_pars_fragment>
  ${waveShader}
  ${skyShader}
  uniform sampler2D shore, ripple, tDiffuse, foam;
  uniform float mirror;
  uniform bool ocean;
  uniform vec2 wakeOrigin;
  varying vec3 p;
  varying vec4 reflected;
  varying vec2 shoreUV;
  void main(){
    float wet=textureLod(shore,shoreUV,0.).r;
    if(!ocean && wet<.5) discard;
    vec3 eye=cameraPosition-p;
    float dist=length(eye);
    vec3 V=eye/dist;
    // Several wavelengths and directions break up the specular streak.
    vec2 q=p.xz;
    vec3 wind=texture2D(ripple,q/198.+time*vec2(-.003,.005)).rgb-.5;
    vec3 a=texture2D(ripple,q/31.+time*vec2(-.024,.034)).rgb-.5;
    vec3 b=texture2D(ripple,q.yx/12.1+time*vec2(.044,.019)+a.xy*.038).grb-.5;
    vec3 c=texture2D(ripple,q/4.7+time*vec2(-.043,.092)+b.xy*.026).rgb-.5;
    vec3 waveShape=swell(q);
    float resolved=1.-smoothstep(.85,5.,length(fwidth(q)));
    vec2 slope=waveShape.xy*resolved;
    slope+=wind.xy*.13+(a.xy*.295+b.xy*.21+c.xy*.16)*(.84+wind.b*.53);
    vec3 N=normalize(vec3(-slope.x,1.,-slope.y));
    vec3 R=reflect(-V,N);
    float facing=clamp(dot(N,V),0.,1.);
    float fresnel=.115+.81*pow(1.-facing,4.3);
    vec3 env=skyColor(R);
    if(mirror>0.){
      vec2 uv=reflected.xy/reflected.w;
      vec3 warp=mat3(viewMatrix)*vec3(slope.x,0.,slope.y);
      uv+=vec2(warp.x,warp.y*.55-warp.z*.78)*vec2(.077,.145);
      vec2 edge=min(uv,1.-uv);
      float inside=smoothstep(.0,.048,min(edge.x,edge.y));
      env=mix(env,texture2D(tDiffuse,uv).rgb,inside*mirror);
    }
    // Coarser mask levels measure proximity to shore without tinting
    // the whole lake or sampling ground imagery through the surface.
    float coast=textureLod(shore,shoreUV,2.).r;
    float shallows=1.-smoothstep(.46,1.,mix(wet,coast,.76)+.07*wind.b);
    vec3 body=mix(vec3(.027,.22,.264),vec3(.115,.43,.407),shallows);
    if(ocean){
      // The DEM cuts the shore at sea level. Use its downsampled mask only
      // to colour the shelf, keeping every bay open to the animated surface.
      float reef=1.-smoothstep(.38,1.,mix(wet,coast,.57)+wind.b*.08);
      body=mix(vec3(.018,.157,.276),vec3(.02,.49,.52),reef);
      float surf=(1.-smoothstep(.4,.76,wet)) * smoothstep(.06,.54,a.b+b.b+wind.r);
      body=mix(body,vec3(.74,.89,.91),surf*.62);
    }
    body+=vec3(.024,.096,.108)*(wind.b+.5*waveShape.z+.7*slope.y);
    vec3 color=mix(body*fillTint,env*vec3(.84,.957,1.),fresnel);
    float spec=max(0.,dot(R,keyDir));
    float sparkle=pow(spec,650.)*2.3+pow(spec,32.)*.16;
    color+=vec3(1.,.91,.74)*keyTint*sparkle;
    vec2 wakeUV=(q*2.-wakeOrigin)/512.;
    if(all(lessThan(abs(wakeUV-.5),vec2(.5)))){
      float froth=texture2D(foam,wakeUV+slope*.018).a;
      float bubbles=clamp(.6+a.b*.4+b.b*.75+c.b*.65,0.,1.);
      color=mix(color,vec3(.86,.964,.98)*fillTint,smoothstep(.0,.85,froth)*bubbles);
    }
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    if(dist<600.){
      DirectionalLightShadow sh=directionalLightShadows[0];
      color*=getShadow(directionalShadowMap[0],sh.shadowMapSize,sh.shadowIntensity,sh.shadowBias,sh.shadowRadius,vDirectionalShadowCoord[0]);
    }
    #endif
    float haze=1.-exp(-pow(.000066*dist,1.34));
    vec3 fog=distantColor(-V,dist);
    gl_FragColor=vec4(mix(color,fog,haze),1.);
  }`

function oceanSurface() {
  const cols = atlantic.width / 160,
    rows = atlantic.depth / 160
  const mask = new Uint8Array(cols * rows).fill(255)
  for (const { x, z, heights, cols: w, rows: h } of islands)
    for (let j = 0; j < h; j += 4)
      for (let i = 0; i < w; i += 4)
        if (heights[j * w + i] > 0)
          mask[
            Math.floor((z - atlantic.z + j * 40) / 160) * cols + Math.floor((x - atlantic.x + i * 40) / 160)
          ] = 0
  return { ...atlantic, cols, rows, mask }
}

export function water(ocean = false) {
  const group = new T.Group()
  const trail = wake()
  const shared = {
    ...daylight,
    ripple: { value: ripples() },
    wave: { value: waves.map((w) => new T.Vector4(w.kx, w.kz, w.amplitude, w.omega)) },
    time: { value: 0 },
    foam: { value: trail.texture },
    wakeOrigin: { value: trail.origin },
  }
  // Subdivide the 600 km ocean even from altitude. A single clipped
  // triangle spanning the entire map loses precision near the camera.
  const flat = ocean ? new T.PlaneGeometry(1, 1, 32, 32) : new T.PlaneGeometry()
  const dense = new T.PlaneGeometry(1, 1, 256, 256)
  const coarse = new T.PlaneGeometry(1, 1, 128, 128)
  const shader = {
    uniforms: {
      tDiffuse: { value: null },
      textureMatrix: { value: new T.Matrix4() },
      color: { value: null },
    },
    vertexShader,
    fragmentShader,
  }
  // Share one planar reflection target between all lakes. In performance
  // mode and at distance the clear sky still reflects off the ripples.
  const mirror = new Reflector(dense, {
    textureWidth: ocean ? 512 : 768,
    textureHeight: ocean ? 288 : 432,
    multisample: 0,
    shader,
  })
  const mat = mirror.material as T.ShaderMaterial
  function setup(m: T.ShaderMaterial) {
    Object.assign(m.uniforms, T.UniformsUtils.clone(T.UniformsLib.lights), shared, {
      ocean: { value: ocean },
      mirror: { value: 0 },
      lake: { value: new T.Vector4() },
      shore: { value: null },
    })
    m.lights = true
    if (ocean) {
      // Both the reflection and the cheaper sky-only material must respect
      // the same coastline, including when graphics quality changes.
      m.stencilWrite = true
      m.stencilWriteMask = 0
      m.stencilFunc = T.EqualStencilFunc
      m.stencilFuncMask = islandStencil
    } else {
      m.polygonOffset = true
      m.polygonOffsetUnits = -2
    }
  }
  setup(mat)
  group.add(mirror)
  const surfaces = (ocean ? [oceanSurface()] : lakes).map((lake) => {
    const { mask, cols, rows, x, z, width, depth, level } = lake
    const shore = new T.DataTexture(mask, cols, rows, T.RedFormat)
    shore.generateMipmaps = true
    shore.minFilter = T.LinearMipmapLinearFilter
    shore.magFilter = T.LinearFilter
    shore.needsUpdate = true
    const m = new T.ShaderMaterial({ ...shader, uniforms: T.UniformsUtils.clone(shader.uniforms) })
    setup(m)
    m.uniforms.shore.value = shore
    m.uniforms.lake.value.set(x, z, width, depth)
    const mesh = new T.Mesh(flat, m)
    mesh.position.set(x + width / 2, level, z + depth / 2)
    mesh.rotation.x = -Math.PI / 2
    mesh.scale.set(width, depth, 1)
    group.add(mesh)
    const bounds = new T.Box3(new T.Vector3(x, level, z), new T.Vector3(x + width, level, z + depth))
    return { mesh, bounds }
  })
  const frustum = new T.Frustum()
  const viewProjection = new T.Matrix4()
  function update(f: Flight, camera: T.Camera, quality: number, replay?: Replay) {
    shared.time.value = f.elapsed
    trail.update(f, replay)
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    // At altitude the moving sky reflection is enough. Avoid rendering
    // the entire island a second time through the reflection camera.
    const reach = ocean && quality <= 1 ? 950 : 3400
    let closest,
      distance = reach
    for (const surface of surfaces) {
      const { mesh, bounds } = surface
      const d = bounds.distanceToPoint(camera.position)
      mesh.visible = d < 35500 && frustum.intersectsBox(bounds)
      if (!mesh.visible) continue
      mesh.geometry = d < 250 ? (quality >= 1 ? dense : coarse) : flat
      if (d < distance && camera.position.y > mesh.position.y) {
        distance = d
        closest = mesh
      }
    }
    mirror.visible = !!closest && quality >= 1
    if (closest && mirror.visible) {
      closest.visible = false
      mirror.geometry = closest.geometry
      mirror.position.copy(closest.position)
      mirror.rotation.copy(closest.rotation)
      mirror.scale.copy(closest.scale)
      mat.uniforms.shore.value = closest.material.uniforms.shore.value
      mat.uniforms.lake.value.copy(closest.material.uniforms.lake.value)
      mat.uniforms.mirror.value = clamp((reach - distance) / (reach === 950 ? 400 : 1100))
    }
  }
  function dispose() {
    for (const { mesh } of surfaces) {
      mesh.material.uniforms.shore.value.dispose()
      mesh.material.dispose()
    }
    mirror.dispose()
    flat.dispose()
    dense.dispose()
    coarse.dispose()
    shared.ripple.value.dispose()
    trail.texture.dispose()
  }
  return { group, update, dispose }
}
