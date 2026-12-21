import * as T from 'three'
import {
  B,
  J,
  S,
  engadinX,
  engadinSize,
  inEngadin,
  height,
  tile,
  clamp,
  waterAt,
  terrainHeight,
} from './world'

export type Images = Record<string, T.Texture>
export const photos: Record<string, number[]> = {
  region: [12, 2111, 1459, 16, 12],
  vanoise: [14, 8486, 5860, 16, 16],
  savoie: [14, 8455, 5846, 10, 11],
  courchevel: [16, 33970, 23463, 14, 15],
  lflj: [17, 67949, 46940, 6, 8],
  lflb: [16, 33835, 23406, 6, 8],
}
export function bounds(key: string) {
  if (key === 'engadin')
    return new T.Vector4(engadinX - engadinSize / 2, -engadinSize / 2, engadinSize, engadinSize)
  if (key === 'upperEngadin') return new T.Vector4(engadinX - 8500, -7500, 16000, 16000)
  if (key === 'lszs') return new T.Vector4(engadinX - 4500, -3500, 8000, 8000)
  const [z, x, y, w, h] = photos[key],
    m = tile / 2 ** (z - 12)
  return new T.Vector4(x * m - 2123.5 * tile, y * m - 1467 * tile, w * m, h * m)
}
export const sunlight = new T.Vector3(-0.48, 0.72, 0.5).normalize()
export const skyShader = `
  uniform sampler2D sky;
  uniform vec3 sun;
  vec3 skyColor(vec3 d){
    float y=max(0.,d.y);
    float a=atan(d.z,d.x)*.159155+.5;
    // Keep the panorama seam from selecting a blurry mip level in the
    // windshield or its reflection when adjacent pixels wrap from 1 to 0.
    vec2 uv=vec2(fract(a-.027),.5+asin(clamp(1.-pow(1.-y,1.84),0.,.999))*0.31831);
    vec2 dx=dFdx(uv),dy=dFdy(uv);
    dx.x-=round(dx.x);
    dy.x-=round(dy.x);
    vec3 cloud=textureGrad(sky,uv,dx,dy).rgb;
    float haze=1.-smoothstep(.0,.42,y);
    vec3 c=cloud * vec3(.81,1.04,1.25);
    c=mix(c,vec3(.22,.48,.74),.22);
    c=mix(c,vec3(.82,.89,.98),.39*haze*haze);
    float light=clamp(dot(d,sun),0.,1.);
    return c+vec3(1.,.86,.59)*(.17*pow(light,22.)+.25*pow(light,600.)+1.3*pow(light,8000.));
  }`
export function environment(textures: Images) {
  const sky = new T.Mesh(
    new T.SphereGeometry(45500, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { sky: { value: textures.sky }, sun: { value: sunlight } },
      vertexShader: `
      varying vec3 v;
      void main(){
        v=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;
      }`,
      fragmentShader: `
      ${skyShader}
      varying vec3 v;
      void main(){
        gl_FragColor=vec4(skyColor(normalize(v)),1.);
      }`,
    }),
  )
  sky.renderOrder = -100
  return sky
}
function groundMaterial(textures: Images, swiss: boolean) {
  const uniforms: Record<string, T.IUniform> = {
    ...T.UniformsUtils.clone(T.UniformsLib.lights),
    sun: { value: sunlight },
  }
  const layers = swiss ? ['engadin', 'upperEngadin', 'lszs'] : Object.keys(photos)
  for (const key of layers) {
    uniforms[key] = { value: textures[key] }
    uniforms[key + 'Box'] = { value: bounds(key) }
    textures[key].anisotropy = 4
  }
  if (swiss) {
    uniforms.south = { value: textures['lszs-south'] }
    uniforms.north = { value: textures['lszs-north'] }
    uniforms.strip = { value: new T.Vector4(S.x, S.z, S.s, S.c) }
    textures['lszs-south'].anisotropy = textures['lszs-north'].anisotropy = 8
  }
  return new T.ShaderMaterial({
    uniforms,
    defines: swiss ? { ENGADIN: 1 } : {},
    lights: true,
    vertexShader: `
      #include <shadowmap_pars_vertex>
      attribute float shade;
      varying float light;
      varying vec3 p;
      void main(){
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*vec4(position,1.);
        #endif
        light=shade;
        p=position;
        // Transform into camera space before projection. At Chambéry the
        // world offset is ~60 km, large enough to lose runway depth precision.
        vec4 viewPosition=viewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*viewPosition;
      }`,
    fragmentShader: `
      #include <common>
      #include <shadowmap_pars_fragment>
      varying vec3 p;
      varying float light;
      uniform vec3 sun;
      #ifdef ENGADIN
      uniform sampler2D south, north;
      uniform vec4 strip;
      #endif
      ${layers.map((k) => 'uniform sampler2D ' + k + '; uniform vec4 ' + k + 'Box;').join('\n')}
      vec3 sampleGrid(sampler2D img,vec4 rect,vec3 base){
        vec2 uv=(p.xz-rect.xy)/rect.zw;
        vec2 edge=abs(uv-.5);
        #ifdef ENGADIN
        float blend=1.-smoothstep(.38,.498,max(edge.x,edge.y));
        #else
        float blend=1.-smoothstep(.445,.498,max(edge.x,edge.y));
        #endif
        vec3 c=base;
        vec2 st=vec2(uv.x,1.-uv.y);
        vec2 dx=dFdx(st),dy=dFdy(st);
        if(blend>0.)c=mix(base,textureGrad(img,st,dx,dy).rgb,blend);
        return c;
      }
      void main(){
        #ifdef ENGADIN
        vec2 uv=(p.xz-engadinBox.xy)/engadinBox.zw;
        vec3 c=texture2D(engadin,vec2(uv.x,1.-uv.y)).rgb;
        c=sampleGrid(upperEngadin,upperEngadinBox,c);
        c=sampleGrid(lszs,lszsBox,c);
        // Orthophoto strips use runway coordinates, including the actual
        // displaced threshold and taxi markings. No pavement or grain overlay.
        vec2 delta=p.xz-strip.xy;
        float d=dot(delta,vec2(strip.z,-strip.w));
        float r=dot(delta,strip.wz);
        vec2 st=vec2((r+216.)/384.,(d+80.)/1024.);
        vec2 dx=dFdx(st),dy=dFdy(st);
        float edge=min(min(r+216.,168.-r),min(d+80.,1920.-d));
        if(edge>0.){
          vec3 pavement=mix(textureGrad(south,st,dx,dy).rgb,
            textureGrad(north,st-vec2(0.,976./1024.),dx,dy).rgb,smoothstep(900.,940.,d));
          c=mix(c,pavement,smoothstep(0.,32.,edge));
        }
        float dist=distance(cameraPosition,p);
        #else
        vec3 c=sampleGrid(region,regionBox,vec3(.28,.32,.26));
        c=sampleGrid(vanoise,vanoiseBox,c);
        c=sampleGrid(savoie,savoieBox,c);
        c=sampleGrid(courchevel,courchevelBox,c);
        c=sampleGrid(lflj,lfljBox,c);
        c=sampleGrid(lflb,lflbBox,c);
        float dist=distance(cameraPosition,p);
        if(dist<420.){
          // Aerial imagery supplies the color. Sample extra ground detail at metre scale.
          vec2 uv=fract(p.xz/145.);
          vec3 grain=texture2D(lflj,vec2(.16,.65)+uv*vec2(.068,.057)).rgb;
          c*=1.+(1.-smoothstep(65.,420.,dist))*(grain.g-.59)*.84;
        }
        #endif
        float gray=dot(c,vec3(.3,.58,.12));
        c=mix(vec3(gray),c,1.32);
        c*=mix(vec3(.57,.69,.83),vec3(1.45,1.36,1.15),light);
        c+=vec3(.006,.017,.03);
        float haze=1.-exp(-pow(.000066*dist,1.34));
        vec3 fog=mix(vec3(.44,.59,.78),vec3(.82,.88,.955),smoothstep(3800.,26000.,dist));
        fog+=vec3(.15,.115,.07)*pow(max(0.,dot(sun,normalize(p-cameraPosition))),4.);
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        if(dist<600.){
          DirectionalLightShadow sh=directionalLightShadows[0];
          float shade=getShadow(directionalShadowMap[0],sh.shadowMapSize, .53,sh.shadowBias,sh.shadowRadius,vDirectionalShadowCoord[0]);
          c*=shade;
        }
        #endif
        c=mix(c,fog,haze);
        gl_FragColor=vec4(c,1.);
      }`,
  })
}
// Tiles switch resolution independently. A skirt hides T junctions at LOD seams.
function grid(x: number, z: number, w: number, res: number) {
  const n = res + 1,
    count = n * n + 4 * n
  const pos = new Float32Array(count * 3),
    light = new Float32Array(count),
    idx = new Uint32Array((res * res + 4 * res) * 6)
  const step = w / res,
    eps = clamp(step * 0.65, 7, 62)
  let k = 0
  const quads = (a: number, b: number, c: number, d: number) => {
    idx[k++] = a
    idx[k++] = c
    idx[k++] = b
    idx[k++] = b
    idx[k++] = c
    idx[k++] = d
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = x + i * step,
        v = z + j * step,
        m = j * n + i
      pos[m * 3] = u
      // Leave room below the free surface for the wave troughs. The flight
      // model still reads the lake datum, independent of mesh resolution.
      const lake = waterAt(u, v)
      pos[m * 3 + 1] = lake
        ? lake.level - (inEngadin(u) ? 0 : Math.min(16, step * 0.24))
        : terrainHeight(u, v)
      pos[m * 3 + 2] = v
      const dx = height(u - eps, v) - height(u + eps, v),
        dz = height(u, v - eps) - height(u, v + eps)
      light[m] = clamp(
        (dx * sunlight.x + 2 * eps * sunlight.y + dz * sunlight.z) /
          Math.sqrt(dx * dx + 4 * eps * eps + dz * dz),
      )
      if (i < res && j < res) quads(m, m + 1, m + n, m + n + 1)
    }
  for (let a = 0; a < 4; a++) {
    const offset = n * n + a * n,
      start = [0, res, res * n, n * n - 1][a],
      stride = [1, n, -n, -1][a]
    for (let i = 0; i < n; i++) {
      const m = offset + i,
        b = start + i * stride
      pos[m * 3] = pos[b * 3]
      pos[m * 3 + 1] = pos[b * 3 + 1] - step * 2.4
      pos[m * 3 + 2] = pos[b * 3 + 2]
      light[m] = light[b]
      if (i < res) quads(b, b + stride, m, m + 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3))
  g.setAttribute('shade', new T.BufferAttribute(light, 1))
  g.setIndex(new T.BufferAttribute(idx, 1))
  return g
}
export function landscape(textures: Images) {
  const group = new T.Group()
  let french: T.ShaderMaterial | undefined
  let engadin: T.ShaderMaterial | undefined
  const meshes = new Map<number, { mesh: T.Mesh; lod: number }>()
  const last = new T.Vector3(1e6, 0, 0)
  function update(p: T.Vector3) {
    if (last.distanceToSquared(p) < 400 * 400) return
    last.copy(p)
    const swiss = inEngadin(p.x)
    const mat = swiss ? (engadin ??= groundMaterial(textures, true)) : (french ??= groundMaterial(textures, false))
    const size = swiss ? engadinSize / 8 : tile
    const cols = swiss ? 8 : 16
    const rows = swiss ? 8 : 12
    const seen = new Set<number>()
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const x = swiss ? engadinX + (i - 4) * size : (i - 12.5) * size,
          z = (j - (swiss ? 4 : 8)) * size
        const d = Math.hypot(x + size * 0.5 - p.x, z + size * 0.5 - p.z)
        if (d > 36800) continue
        const cuts = d < 10500 ? 4 : 1,
          w = size / cuts
        for (let a = 0; a < cuts; a++)
          for (let b = 0; b < cuts; b++) {
            const u = x + w * a,
              v = z + w * b,
              cx = u + w * 0.5,
              cz = v + w * 0.5
            const id = ((swiss ? 16 * 12 : 0) + j * cols + i) * 20 + (cuts === 1 ? 19 : a * 4 + b)
            seen.add(id)
            const range = Math.hypot(cx - p.x, cz - p.z)
            const near = swiss
              ? Math.hypot(cx - engadinX, cz) < 1550
              : Math.hypot(cx, cz) < 1550 || (Math.abs(cx - B.x) < 1300 && Math.abs(cz - B.z - 980) < 2400)
            const lod =
              cuts === 4 ? (near && range < 5400 ? 256 : range < 5100 ? 64 : 32) : d < 16500 ? 64 : 32
            const old = meshes.get(id)
            if (old?.lod === lod) continue
            if (old) {
              group.remove(old.mesh)
              old.mesh.geometry.dispose()
            }
            const mesh = new T.Mesh(grid(u, v, w, lod), mat)
            meshes.set(id, { mesh, lod })
            group.add(mesh)
          }
      }
    for (const [id, { mesh }] of meshes)
      if (!seen.has(id)) {
        group.remove(mesh)
        mesh.geometry.dispose()
        meshes.delete(id)
      }
  }
  return { group, update }
}
export function woods(textures: Images) {
  const group = new T.Group()
  let seed = 2172
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  for (const key of ['lflj', 'lflb']) {
    const img = textures[key].image as HTMLImageElement
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const pixels = ctx.getImageData(0, 0, img.width, img.height).data,
      rect = bounds(key)
    const field = key === 'lflj' ? J : B
    const profile = [
      [0, 0.51],
      [0.63, 0.04],
      [0.37, 0.085],
      [0.91, -0.159],
      [0.58, -0.14],
      [1, -0.37],
    ]
    const geo = new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      5,
    )
    const colors = []
    for (let j = 0; j < geo.attributes.position.count; j++) {
      const v = [1.4, 0.85, 1.12, 0.66, 0.88, 0.53][j % 6]
      colors.push(v, v, v)
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    const mesh = new T.InstancedMesh(
      geo,
      new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
      13000,
    )
    const matrix = new T.Matrix4()
    let n = 0
    for (let i = 0; i < 65000 && n < 13000; i++) {
      const u = random(),
        v = random(),
        k = (Math.floor(u * img.width) + Math.floor(v * img.height) * img.width) * 4
      if (pixels[k + 1] > 84 || pixels[k + 1] < pixels[k] || pixels[k + 2] > pixels[k + 1] + 8) continue
      const x = rect.x + u * rect.z,
        z = rect.y + v * rect.w,
        d = field.along(x, z),
        r = field.across(x, z)
      if (field.weight(d, r) > 0.05 || (Math.abs(r) < 55 && d < 0) || waterAt(x, z)) continue
      const h = 6 + random() * 10,
        sz = h * (0.17 + random() * 0.13)
      matrix.makeScale(sz, h, sz).setPosition(x, height(x, z) + h * 0.39, z)
      mesh.setMatrixAt(n, matrix)
      mesh.setColorAt(n++, new T.Color(0x354937).multiplyScalar(0.48 + random() * 0.85))
    }
    mesh.count = n
    group.add(mesh)
  }
  return group
}
