import * as T from 'three'
import { skyShader } from '../daylight'

// All ten panes slope up and aft. A plan projection lets us paint the
// seal along the actual boundaries, without building window trim.
export function seals(panes: T.BufferGeometry) {
  const el = document.createElement('canvas')
  el.width = 1920
  el.height = 1200
  const c = el.getContext('2d')!
  const outline = new T.EdgesGeometry(panes, 180)
  const p = outline.attributes.position
  c.translate(el.width / 2, el.height)
  c.scale(640, -640)
  c.lineCap = 'round'
  for (let i = 0; i < p.count; i += 2) {
    c.moveTo(p.getX(i), p.getZ(i) + 19.75)
    c.lineTo(p.getX(i + 1), p.getZ(i + 1) + 19.75)
  }
  function stroke(width: number, color: string) {
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  stroke(0.032, '#10202944')
  stroke(0.022, '#76868b')
  stroke(0.018, '#12171b')
  stroke(0.006, '#33383e')
  outline.dispose()
  return new T.CanvasTexture(el)
}

export const glassShader = `
  ${skyShader}
  varying vec3 p,n,viewDir;
  uniform bool inside;
  uniform sampler2D seal;
  void main(){
    vec3 N=normalize(n),eye=normalize(viewDir);
    vec3 R=reflect(-eye,N);
    float edge=pow(1.-clamp(abs(dot(N,eye)),0.,1.),3.);
    vec3 skyLight=skyColor(R);
    vec3 env=mix(vec3(.11,.16,.19)*fillTint,skyLight,smoothstep(-.22,.08,R.y));
    float sheen=.23+.56*edge+.16*smoothstep(.55,.91,p.y);
    vec3 color=mix(vec3(.035,.093,.13),env,sheen);
    float opacity=inside ? .06+.13*edge : .72+.23*edge;
    vec4 rim=texture2D(seal,vec2(.5+p.x/3.,(p.z+19.75)/1.875));
    gl_FragColor=mix(vec4(color,opacity),vec4(rim.rgb,1.),rim.a);
  }`
