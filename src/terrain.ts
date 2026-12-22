import * as T from 'three'
import { daylight, lightShader, skyShader, beamShader } from './daylight'
import { cloudShadow, type CloudUniforms } from './clouds'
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

export function environment() {
  const sky = new T.Mesh(
    new T.SphereGeometry(45500, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: daylight,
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
// One fixed mesh for the entire menu orbit. Its height data never replaces
// the simulation's collision grids. See scripts/menu-valley.mjs.
export async function menuValley(clouds: CloudUniforms) {
  const [buffer, image] = await Promise.all([
    fetch('/preview-valley.bin').then((response) => response.arrayBuffer()),
    new T.ImageLoader().loadAsync('/preview-valley.webp'),
  ])
  const heights = new Int16Array(buffer)
  const segments = Math.sqrt(heights.length) - 1
  if (segments !== 240) throw new Error('Invalid menu terrain')
  const geometry = new T.PlaneGeometry(36000, 36000, segments, segments)
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(engadinX + 15, 0, 4515)
  const positions = geometry.attributes.position
  for (let i = 0; i < heights.length; i++) positions.setY(i, heights[i])
  geometry.computeVertexNormals()
  const photo = new T.Texture(image)
  photo.anisotropy = 4
  photo.needsUpdate = true
  const material = new T.ShaderMaterial({
    uniforms: { ...daylight, ...clouds, photo: { value: photo } },
    vertexShader: `
      varying vec3 p;
      varying vec2 st;
      varying float light;
      uniform vec3 keyDir;
      ${cloudShadow}
      void main(){
        p=position;
        st=uv;
        light=max(0.,dot(normal,keyDir))*cloudLight(position);
        gl_Position=projectionMatrix*(viewMatrix*vec4(position,1.));
      }`,
    fragmentShader: `
      ${lightShader}
      uniform sampler2D photo;
      varying vec3 p;
      varying vec2 st;
      varying float light;
      void main(){
        vec3 c=texture2D(photo,st).rgb;
        c=mix(vec3(dot(c,vec3(.3,.58,.12))),c,1.32);
        c*=vec3(.57,.69,.83)*fillTint+vec3(.88,.67,.32)*keyTint*light;
        float dist=distance(cameraPosition,p);
        float haze=1.-exp(-pow(.000079*dist,1.34));
        vec3 fog=distantColor(normalize(p-cameraPosition),dist);
        gl_FragColor=vec4(mix(c,fog,haze),1.);
      }`,
  })
  return {
    mesh: new T.Mesh(geometry, material),
    dispose() {
      geometry.dispose()
      material.dispose()
      photo.dispose()
    },
  }
}

// A coarse copy of the loaded elevation grid lets the vertex shader test
// for intervening ridgelines. No per-frame rebuild of the terrain tiles.
function ridgeMap(swiss: boolean) {
  const rect = bounds(swiss ? 'engadin' : 'region')
  const w = swiss ? 512 : 1024,
    h = swiss ? 512 : 768
  const samples = new Uint8Array(w * h)
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      const y = terrainHeight(rect.x + ((x + 0.5) * rect.z) / w, rect.y + ((z + 0.5) * rect.w) / h)
      samples[z * w + x] = clamp(Math.round(y / 20), 0, 255)
    }
  const map = new T.DataTexture(samples, w, h, T.RedFormat)
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return { ridges: { value: map }, regionBounds: { value: rect } }
}

function groundMaterial(textures: Images, swiss: boolean, clouds: CloudUniforms) {
  const uniforms: Record<string, T.IUniform> = {
    ...T.UniformsUtils.clone(T.UniformsLib.lights),
    ...daylight,
    ...clouds,
    ...ridgeMap(swiss),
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
      uniform vec3 keyDir;
      uniform sampler2D ridges;
      uniform vec4 regionBounds;
      ${cloudShadow}
      // Use longer steps on the far side of the valley and soften the penumbra.
      float exposure(vec3 p){
        if(keyDir.y>.64) return 1.;
        float shade=0., t=220.;
        for(int i=0;i<12;i++){
          vec3 q=p+t*keyDir;
          vec2 uv=(q.xz-regionBounds.xy)/regionBounds.zw;
          float hill=texture2D(ridges,uv).r*5100.;
          shade=max(shade,smoothstep(8.,58.+t*.02,hill-q.y));
          t*=1.46;
        }
        return 1.-shade*(1.-smoothstep(.48,.64,keyDir.y));
      }
      varying float light;
      varying vec3 p;
      void main(){
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*vec4(position,1.);
        #endif
        light=max(0.,dot(normal,keyDir))*exposure(position)*cloudLight(position);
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
      ${lightShader}
      ${beamShader}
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
        vec3 fill=vec3(.57,.69,.83)*fillTint;
        vec3 lit=vec3(.88,.67,.32)*keyTint*light;
        vec3 albedo=c;
        c=c*(fill+lit)+vec3(.006,.017,.03)*fillTint;
        float haze=1.-exp(-pow(.000066*dist,1.34));
        vec3 fog=distantColor(normalize(p-cameraPosition),dist);
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        if(dist<600.){
          DirectionalLightShadow sh=directionalLightShadows[0];
          float shade=getShadow(directionalShadowMap[0],sh.shadowMapSize, sh.shadowIntensity,sh.shadowBias,sh.shadowRadius,vDirectionalShadowCoord[0]);
          c*=shade;
        }
        #endif
        if(beamPower>0. && dist<620.)
          c=mix(c,albedo*vec3(.94,.93,.86),landingBeam(p));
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
    normals = new T.BufferAttribute(new Int8Array(count * 3), 3, true),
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
      const length = Math.sqrt(dx * dx + 4 * eps * eps + dz * dz)
      normals.setXYZ(m, dx / length, (2 * eps) / length, dz / length)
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
      normals.copyAt(m, normals, b)
      if (i < res) quads(b, b + stride, m, m + 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3))
  g.setAttribute('normal', normals)
  g.setIndex(new T.BufferAttribute(idx, 1))
  return g
}
export function landscape(textures: Images, clouds: CloudUniforms) {
  const group = new T.Group()
  let french: T.ShaderMaterial | undefined
  let engadin: T.ShaderMaterial | undefined
  const meshes = new Map<number, { mesh: T.Mesh; lod: number }>()
  const last = new T.Vector3(1e6, 0, 0)
  function update(p: T.Vector3) {
    if (last.distanceToSquared(p) < 400 * 400) return
    last.copy(p)
    const swiss = inEngadin(p.x)
    const mat = swiss
      ? (engadin ??= groundMaterial(textures, true, clouds))
      : (french ??= groundMaterial(textures, false, clouds))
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
  function dispose() {
    for (const material of [french, engadin]) {
      material?.uniforms.ridges.value.dispose()
      material?.dispose()
    }
    for (const { mesh } of meshes.values()) mesh.geometry.dispose()
  }
  return { group, update, dispose }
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
