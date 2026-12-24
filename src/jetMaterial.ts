import geometry from './jetGeometry.json'
import { aircraft, type FleetJet } from './aircraft'

const number = (v: number) => v.toFixed(5)
const vec = (p: number[]) => `vec${p.length}(${p.map(number).join(',')})`

// Rotate the complete section, including its thickness, about a swept,
// dihedral hinge. Both sides are specified in the right wing's frame.
export const rotateSurface = `
    uniform vec3 fanAngles;
    void swing(inout vec3 p, inout vec3 normal, vec3 start, vec3 end, float angle, float side) {
      vec3 mirror=vec3(side,1.,1.);
      vec3 axis=normalize(end-start);
      vec3 d=p*mirror-start;
      float c=cos(angle),s=sin(angle);
      p=mirror*(start+d*c+cross(axis,d)*s+axis*dot(axis,d)*(1.-c));
      vec3 n=normal*mirror;
      normal=mirror*(n*c+cross(axis,n)*s+axis*dot(axis,n)*(1.-c));
    }
`

export function jetMaterial(model: FleetJet) {
  const { trailing, slat, spoiler, elevator, rudder, engines, doors, windowY, wing, planform } =
    geometry[model]
  const [engine, tail] = engines
  const [inner, outer, aileron, tip] = trailing
  const maxFlap = number((aircraft[model].maxFlaps * Math.PI) / 180)
  const pivot = (points: number[][], angle: string, sign = 'side') =>
    `swing(a,norm,${vec(points[0])},${vec(points[1])},${angle}*drive,${sign});`
  const spoilerAxis = [outer, aileron].map(([x, y, z]) => [x, y + spoiler * 0.11, z - spoiler])
  const hub = tail ? `a.y>3. ? ${vec(tail.slice(0, 2))} : ` : ''
  const deformation = `
    float extension=clamp(flap/${maxFlap},0.,1.);
    if(surface==16.){
      vec2 center=${hub}vec2(side*${number(engine[0])},${number(engine[1])});
      float angle=a.y>3. ? fanAngles.z : (side<0. ? fanAngles.x : fanAngles.y);
      mat2 rotor=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
      a.xy=center+rotor*(a.xy-center);
      norm.xy=rotor*norm.xy;
    }else if(surface==10. || surface==11.){
      // Fowler motion starts with aft travel, then adds more camber.
      if(surface==10.) {
        ${pivot([inner, outer], 'flap')}
      }else{
        ${pivot([outer, aileron], '(flap*.94)')}
      }
      a.yz+=vec2(-.066,.216)*unitScale*drive*sqrt(extension);
    }else if(surface==12.){
      ${pivot([aileron, tip], '(-side*ailerons*.44)')}
    }else if(surface==13.){
      ${pivot(rudder, '(rudder*.51)', '1.')}
    }else if(surface==14.){
      ${pivot(elevator, '(-pitch*.46)')}
    }else if(surface==15.){
      ${pivot(spoilerAxis, '(-min(1.05,spoilers*.97+max(0.,side*ailerons)*.52))')}
    }else if(surface==17.){
      ${pivot(slat, '(-.37*sqrt(extension))')}
      a.yz-=vec2(.034,.108)*unitScale*drive*sqrt(extension);
    }
    if(x>${number(wing[0])} && position.z<${number(planform.at(-1)![3] + 1)})a.y+=bend;
  `
  const hingeLine = (a: number[], b: number[]) =>
    `(${number(a[2])}+${number((b[2] - a[2]) / (b[0] - a[0]))}*(x-${number(a[0])}))`
  const fanCenter = (e: number[]) => vec([e[0], e[1], e[2] - e[4], e[3]])
  const finish = `
    bool glazing=m==4;
    bool painted=m==1 || m==3 || m==8 || (m>=10 && m<=15);
    if(m==1){
      c*=1.-.045*line(z,1.1,.007);
      float dy=y-${number(windowY)};
      float dz=100.;
      ${doors.map((z) => `if(abs(z-(${number(z)}))<abs(dz)) dz=z-(${number(z)});`).join('\n')}
      if(x>${number(geometry[model].profile[4][2] * 0.62)} && abs(dy)<1.52 && abs(dz)<.79){
        bool exit=${model === '320' ? 'abs(z+1.67)<.84' : 'false'};
        vec2 uv=vec2(dz,dy+(exit ? .085 : .19));
        vec2 q=abs(uv)-(exit ? vec2(.284,.54) : vec2(.462,.965))+.134;
        float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.134;
        float aa=clamp(.55*max(fwidth(y),fwidth(z)),.002,.18);
        float edge=smoothstep(-aa,aa,d+.019)-smoothstep(-aa,aa,d-.019);
        float latch=length(vec2(max(abs(dz)-.095,0.),dy+.31));
        c*=1.-.72*edge-.58*(1.-smoothstep(.026-aa,.026+aa,latch))*min(1.,.04/aa);
      }
    }
    if(m==2 || glazing){
      float gradient=smoothstep(-.18,.24,y-${number(windowY)});
      c=mix(vec3(.019,.042,.068),vec3(.102,.173,.235),gradient);
      metal=m==2 ? .61 : .45;
      windowId=floor(z*1.73)+sign(p.x)*17.;
    }
    if(m==3 || m==16){
      vec4 nacelle=${tail ? `y>3. ? ${fanCenter(tail)} : ` : ''}${fanCenter(engine)};
      vec2 d=vec2(x,y)-nacelle.xy;
      float r=length(d)/nacelle.w;
      float aft=(z-nacelle.z)/nacelle.w;
      if(m==16){
        float theta=atan(d.y,d.x);
        float stripe=smoothstep(.7,.96,sin(theta-r*34.));
        c=r<.24 ? mix(vec3(.094,.104,.125),white,stripe) :
          vec3(.192,.228,.27)*(.81+.36*cos(22.*theta-5.*r));
        metal=.39;
      }else if(aft<.16 && r>.73){
        c=vec3(.73,.78,.81);metal=.69;painted=false;
      }else if(aft<1.48 && r<.82 && y<nacelle.y+nacelle.w*.65){
        c=mix(vec3(.29,.32,.35),vec3(.04,.056,.073),smoothstep(.11,.57,aft));metal=.27;painted=false;
      }else if(aft>2.48 && r<.75 && y<nacelle.y+nacelle.w*.55){
        c=vec3(.21,.23,.25)*(1.-.23*line(aft,.6,.02));metal=.48;painted=false;
      }else c*=1.-.14*line(aft-.29,.93,.01);
    }
    if(m==5){ c=vec3(.063,.074,.091);metal=.13; }
    if(m==6){ c=vec3(.054,.059,.067)*(1.-.24*line(x,.076,.009));metal=.014; }
    if(m==7 || m==9){c=vec3(.56,.61,.66);metal=.51;}
    if(m==8 || (m>=10 && m<=15) || m==17){
      c*=.978-.064*line(x,1.42,.008)-.055*line(z-.46*x,1.24,.008);
      if(m!=8)c*=.946;
      if(m==17){c=vec3(.76,.8,.84);metal=.38;}
      if(m==15)c*=1.-.32*line(x,1.59,.017);
      if(x>=${number(inner[0])} && x<=${number(tip[0])} && z<${number(tip[2] + 2)}){
        float hingeZ=x<${number(outer[0])} ? ${hingeLine(inner, outer)} :
          x<${number(aileron[0])} ? ${hingeLine(outer, aileron)} : ${hingeLine(aileron, tip)};
        float dist=min(abs(z-hingeZ),abs(z-${hingeLine(slat[0], slat[1])}));
        if(x>${number(outer[0])} && x<${number(aileron[0])}) dist=min(dist,abs(z-hingeZ+${number(spoiler)}));
        c*=1.-.44*(1.-smoothstep(.008,.037,dist));
      }
    }
  `
  return { deformation, finish }
}
