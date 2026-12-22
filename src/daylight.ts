import * as T from 'three'
import { boundary, height, rad, smooth } from './world'

// All materials share the same uniform objects, including the lake reflection
// pass, the cockpit glass and aircraft that were parked before the flight.
export const daylight = {
  sun: { value: new T.Vector3() },
  keyDir: { value: new T.Vector3() },
  keyTint: { value: new T.Color() },
  fillTint: { value: new T.Color() },
  horizon: { value: new T.Color() },
  glow: { value: new T.Color() },
  day: { value: 0 },
  dusk: { value: 0 },
  night: { value: 0 },
  lamps: { value: 0 },
  exposureAtPlane: { value: 1 },
  beamOrigin: { value: new T.Vector3() },
  beamAxis: { value: new T.Vector3() },
  beamPower: { value: 0 },
}

// A repeatable equinox day at 46° N, in local solar time. East is +X,
// south is +Z. A full moon travels opposite the sun. Fade through zero
// direct light at the horizon so changing the shadow caster is seamless.
const latitude = 46 * rad
export function setDaylight(minutes: number, position?: T.Vector3) {
  const angle = (minutes / 720 - 1) * Math.PI
  const south = Math.cos(angle)
  const { sun, keyDir, keyTint, fillTint, horizon, glow, day, dusk, night, lamps } = daylight
  sun.value.set(-Math.sin(angle), south * Math.cos(latitude), south * Math.sin(latitude))
  const h = sun.value.y
  keyDir.value.copy(sun.value).multiplyScalar(h >= 0 ? 1 : -1)
  day.value = smooth(-0.105, 0.25, h)
  night.value = 1 - smooth(-0.21, -0.016, h)
  dusk.value = (1 - smooth(0.025, 0.28, h)) * smooth(-0.16, 0.006, h)
  lamps.value = 1 - smooth(-0.06, 0.15, h)
  const high = smooth(0, 0.36, h)
  if (h >= 0)
    keyTint.value.setRGB(1, 0.39 + 0.61 * high, 0.16 + 0.84 * high).multiplyScalar(smooth(0, 0.077, h))
  else keyTint.value.setRGB(0.2, 0.31, 0.5).multiplyScalar(night.value)
  const fill = smooth(-0.14, 0.28, h)
  fillTint.value.setRGB(0.16 + 0.84 * fill, 0.225 + 0.775 * fill, 0.36 + 0.64 * fill)
  const twilight = smooth(-0.2, 0.035, h)
  horizon.value.setRGB(
    0.083 + 0.49 * twilight + 0.247 * high,
    0.127 + 0.4 * twilight + 0.353 * high,
    0.212 + 0.42 * twilight + 0.323 * high,
  )
  // Cooler pink at first light, amber at sunset.
  const morning = smooth(-0.3, 0.3, sun.value.x)
  glow.value.setRGB(1, 0.395 + 0.09 * morning, 0.135 + 0.23 * morning)
  // A ridge can hide the sun from the valley floor while the peaks stay lit.
  let shadow = 0
  if (position && keyDir.value.y < 0.64) {
    const { x, y, z } = keyDir.value
    for (let t = 90; t < 15500; t *= 1.16) {
      const east = position.x + x * t
      const south = position.z + z * t
      if (boundary(east, south) < 0) break
      const ridge = height(east, south)
      shadow = Math.max(shadow, smooth(-0.012, 0.012, (ridge - position.y) / t - y))
    }
  }
  daylight.exposureAtPlane.value = 1 - shadow * (1 - smooth(0.48, 0.64, keyDir.value.y))
}

export const beamShader = `
  uniform vec3 beamOrigin,beamAxis;
  uniform float beamPower;
  float landingBeam(vec3 p){
    vec3 ray=p-beamOrigin;
    float range=length(ray);
    float cone=dot(ray,beamAxis)/max(.01,range);
    float intensity=.76*smoothstep(.945,1.,cone)+.24*smoothstep(.86,1.,cone);
    return beamPower*intensity*(1.-smoothstep(8.,118.,range));
  }`

export const lightShader = `
  uniform vec3 sun, keyDir, keyTint, fillTint, horizon, glow;
  uniform float day, dusk, night, lamps, exposureAtPlane;

  vec3 distantColor(vec3 d,float dist){
    float toward=max(0.,dot(sun,d));
    vec3 fog=mix(vec3(.44,.59,.78)*fillTint,horizon,smoothstep(3800.,26000.,dist));
    fog+=vec3(.15,.115,.07)*pow(toward,4.)*day;
    return mix(fog,glow*vec3(1.,1.18,1.4),dusk*(.12+.82*pow(toward,4.)));
  }
`

export const skyShader = `
  ${lightShader}
  uniform sampler2D sky;

  vec3 skyColor(vec3 d){
    float y=max(0.,d.y);
    float a=atan(d.z,d.x)*.159155+.5;
    vec2 uv=vec2(fract(a-.027),.5+asin(clamp(1.-pow(1.-y,1.84),0.,.999))*0.31831);
    // Wrap the derivatives too, so the panorama has no visible mip seam.
    vec2 dx=dFdx(uv),dy=dFdy(uv);
    dx.x-=round(dx.x);
    dy.x-=round(dy.x);
    vec3 cloud=textureGrad(sky,uv,dx,dy).rgb;
    float haze=1.-smoothstep(.0,.42,y);
    vec3 blue=mix(cloud*vec3(.81,1.04,1.25),vec3(.22,.48,.74),.22);
    blue=mix(blue,vec3(.82,.89,.98),.39*haze*haze);
    float toward=clamp(dot(d,sun),0.,1.);
    float back=clamp(dot(d,-sun),0.,1.);
    float cover=smoothstep(.32,.86,cloud.r);
    vec3 dark=mix(vec3(.009,.018,.052),vec3(.072,.096,.19),1.-night);
    dark+=vec3(.039,.045,.064)*cover;
    vec3 c=mix(dark,blue,day);
    c=mix(c,horizon,(1.-day)*exp(-6.5*y));
    // The horizon stays illuminated after the valley falls into shadow.
    float band=exp(-6.*abs(y-.045));
    float forward=pow(toward,3.);
    float scatter=(.26+.74*forward)*band;
    c=mix(c,glow,dusk*scatter*.91);
    c+=glow*dusk*(.43*forward*exp(-2.6*y)+(.16+.45*forward)*cover);
    c+=vec3(.23,.06,.032)*dusk*back*band;
    float radius=length(d-sun);
    vec3 solar=mix(vec3(1.,.94,.75),vec3(1.,.64,.27),dusk);
    float disc=1.-smoothstep(.008,.010,radius);
    c+=solar*smoothstep(-.026,.045,sun.y)*(.145*pow(toward,22.)+
      .26*pow(toward,600.)+.5*exp(-radius*62.)+1.25*disc);
    // A soft aureole and a mottled lunar disc with a shaded limb.
    float r=length(d+sun)/.014;
    c+=vec3(.47,.64,1.)*night*(.11*pow(back,58.)+.32*exp(-r*.56));
    if(r<1.1 && night>0.){
      vec3 p=(d+sun)*560.;
      float maria=.5+.22*sin(p.x+sin(p.z*1.8))+.18*cos(p.y+p.x*.61)+.1*sin(4.*p.z+p.y);
      float disk=(.78+.26*maria)*(.76+.24*sqrt(max(0.,1.-r*r)));
      c=mix(c,vec3(.91,.96,1.)*disk,night*(1.-smoothstep(.94,1.06,r)));
    }
    return c;
  }`

// A fixed celestial sphere rotating around the north celestial pole.
// Point sprites keep stars crisp even when the render resolution drops.
export function starField() {
  const positions = []
  let seed = 81355
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < 6200; i++) {
    const a = random() * 2 * Math.PI
    const y = 2 * random() - 1
    const r = Math.sqrt(1 - y * y)
    positions.push(r * Math.cos(a), y, r * Math.sin(a))
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const material = new T.ShaderMaterial({
    uniforms: daylight,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      varying float brightness;
      uniform float night;
      uniform vec3 sun;
      void main(){
        vec3 dir=mat3(modelMatrix)*position;
        float power=pow(fract(53.18*position.y),5.);
        brightness=night*smoothstep(.035,.27,dir.y)*(.25+.72*power)*smoothstep(.015,.15,length(dir+sun));
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*dir,1.);
        gl_Position.z=gl_Position.w;
        gl_PointSize=1.35+1.85*power;
      }`,
    fragmentShader: `
      varying float brightness;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(.84,.9,1.,brightness*(1.-smoothstep(0.,.5,r)));
      }`,
  })
  const stars = new T.Points(geometry, material)
  const axis = new T.Vector3(0, Math.sin(latitude), -Math.cos(latitude))
  stars.frustumCulled = false
  stars.renderOrder = -95
  return {
    stars,
    update(minutes: number) {
      stars.visible = daylight.night.value > 0
      stars.quaternion.setFromAxisAngle(axis, (-minutes * Math.PI) / 720)
    },
  }
}
