// Baked surface IDs and swept hinge lines from scripts/ambus.py.
// Rotate both the local chord and its normal before the section follows
// the damage solver. Positive angles raise the trailing edge.
export const ambusDeformation = `
      if(surface==24. || surface==25.){
        float signX=surface==24. ? -1. : 1.;
        float angle=signX*bay*1.53;
        mat2 rotation=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
        vec2 mount=vec2(signX*.673,-2.335-.173*(a.z+20.194));
        a.xy=mount+rotation*(a.xy-mount);
        norm.xy=rotation*norm.xy;
      }else if(surface==16.){
        vec2 hub=vec2(side*9.335,-2.31);
        float c=cos(propAngle),s=sin(propAngle);
        mat2 fan=mat2(c,s,-s,c);
        a.xy=hub+fan*(a.xy-hub);
        norm.xy=fan*norm.xy;
      }else if(surface==10.)hinge(a,norm,1.9,.108*side,-flap*drive);
      else if(surface==11.)hinge(a,norm,-.64,.385*side,-flap*drive);
      else if(surface==12.)hinge(a,norm,-1.922,.463*side,side*ailerons*.41*drive);
      else if(surface==13.)hinge(a.yxz,norm.yxz,24.51,.568,rudder*.48*drive);
      else if(surface==14.){
        // Both elevators turn about the swept, rising tailplane hinge.
        vec3 axis=normalize(vec3(1.,.1126*side,.423*side));
        vec3 pivot=vec3(0.,1.66,27.265);
        vec3 arm=a-pivot;
        float angle=-pitch*.44*drive;
        float c=cos(angle),s=sin(angle);
        a=pivot+c*arm+s*cross(axis,arm)+(1.-c)*axis*dot(axis,arm);
        norm=c*norm+s*cross(axis,norm)+(1.-c)*axis*dot(axis,norm);
      }
      else if(surface==15.)hinge(a,norm,-.831,.392*side,min(.92,spoilers*.92+max(0.,side*ailerons)*.48)*drive);
      else if(surface==17.)hinge(a,norm,-7.99,.635*side,flap*.57*drive);
      if(x>3.37 && a.z<15.)a.y+=bend;
`

// The two Ambus fuselages share the same trim. Each deck supplies its own
// height, window spacing, range of seat rows and nearest exit.
export const ambusCabin = `
          float dz=mod(z+.5*spacing,spacing)-.5*spacing;
          float station=z-dz;
          float aa=clamp(.52*max(fwidth(z),fwidth(y)),.003,.21);
          float door=abs(z-exitZ);
          if(door<.8){
            vec2 d=vec2(door-.373,abs(dy+.12)-.883);
            float edge=length(max(d,0.))+min(max(d.x,d.y),0.)-.132;
            float seam=smoothstep(-aa,aa,edge+.016)-smoothstep(-aa,aa,edge-.016);
            float handle=length(vec2(max(0.,door-.084),dy+.25));
            c*=1.-.58*seam-.54*(1.-smoothstep(.024-aa,.024+aa,handle))*min(1.,.034/aa);
          }
          // Reject whole windows at exits. One lighting sample per pane
          // keeps the brightness constant across the glass at night.
          bool cabin=station>=rows.x && station<=rows.y && abs(station-exitZ)>.84;
          bool port=door<.22;
          if(cabin || port){
            vec2 q=port ? vec2(door,dy-.17)*1.48 : vec2(dz,dy);
            float edge=length(max(abs(q)-vec2(.032,.086),0.))-.102;
            float pane=1.-smoothstep(-aa,aa,edge);
            c=mix(c,vec3(.47,.53,.61),1.-smoothstep(-aa,aa,edge-.021));
            c=mix(c,mix(vec3(.033,.066,.105),vec3(.12,.20,.28),smoothstep(-.15,.17,q.y)),pane);
            glazing=pane>0.;
            windowCoverage=pane;
            windowId=floor((port ? exitZ : station)/spacing+.5)+(upper ? 100. : 0.);
          }
          c*=1.-.042*line(z,3.*spacing,.006);
`

export const ambusFinish = `
        bool painted = m==1 || m==3 || m==8 || (m>=10 && m<=15) || m==17 || m==24 || m==25;
        bool glazing=false;
        if(m==1 && x>1.38 && z> -22. && z<21.1){
          const bool upper=false;
          const float spacing=.58;
          const vec2 rows=vec2(-19.9,19.35);
          float dy=y-.77;
          float exitZ=z<.52 ? (z< -14.33 ? -21. : -7.66) : (z<14.475 ? 8.7 : 20.25);
          ${ambusCabin}
        }
        if(m==2){
          // White posts between panes only. Glass meets the hull at both edges.
          float post=min(x-.055,min(abs(x-.824)-.035,abs(z+23.84)-.032));
          float aa=clamp(.5*fwidth(post),.001,.035);
          float frame=1.-smoothstep(-aa,aa,post);
          c=mix(vec3(.046,.093,.137),white,frame);
          metal=mix(.52,.085,frame);
          painted=frame>.5;
        }
        if(m==3 || m==16){
          vec2 hub=vec2(x-9.335,y+2.31);
          float r=length(hub);
          if(m==16){
            // Existing rotor blades, spinner and its painted spiral rotate
            // together. Shade in rotor coordinates so the edges stay legible.
            float angle=atan(hub.y,hub.x);
            float phase=fract(angle*5.41127+.22*r);
            float blade=.19+.34*smoothstep(.06,.95,phase);
            c=vec3(.86,.94,1.)*blade;metal=.41;painted=false;
            if(r<.43 && z< -6.94){
              float turn=sin(angle-18.*r);
              float stripe=smoothstep(.78,.94,turn)*smoothstep(.017,.045,r)*(1.-smoothstep(.24,.32,r));
              c=mix(vec3(.16,.18,.21),vec3(.94,.96,.98),stripe);
              metal=.19;
            }
          }else if(z< -8.395 && r>1.235){
            c=vec3(.77,.81,.85);metal=.68;painted=false;
          }else if(r<1.31 && z< -5.55){
            float depth=smoothstep(-8.45,-6.93,z);
            c=mix(vec3(.63,.68,.72),vec3(.185,.21,.245),depth);
            c*=1.-.15*line(z,.36,.009);
            metal=.34;painted=false;
          }else if(r<1.06 && z> -3.95){
            c=vec3(.245,.265,.29);metal=.36;painted=false;
          }else if(z> -3.86 && y< -1.16){
            c=vec3(.57,.61,.65);metal=.56;painted=false;
          }
        }
        if(m==6){
          bool nose=z< -10.;
          float axle=nose ? -19.8 : z<2.17 ? 1.322 : 3.018;
          vec2 tyre=vec2(y+(nose ? 4.618 : 4.383), z-axle)/(nose ? .522 : .757);
          float r=length(tyre);
          float slots=smoothstep(.42,.52,cos(atan(tyre.y,tyre.x)*12.));
          if(r<.52){
            c=vec3(.57,.61,.66);
            if(r<.17 || (r<.42 && r>.28 && slots>.5))c*=.42;
            metal=.43;
          }else{
            c=vec3(.068,.073,.079)*(1.-.23*line(x,.079,.009));metal=.01;
          }
        }
        if(m==9){c=vec3(.55,.59,.64);metal=.44;}
        if(m==8 || m==10 || m==11 || m==12 || m==15 || m==17){
          c*=.977-.085*line(x,1.68,.011)-.07*line(z-.48*x,1.32,.012);
          if(m!=8)c*=.94;
          if(m==17){c=vec3(.73,.77,.81);metal=.42;painted=false;}
          float hingeZ=x<9.16 ? 1.9+.108*x : x<19.5 ? -.64+.385*x : -1.922+.463*x;
          if(x>3.38 && x<27.76)c*=1.-.36*(1.-smoothstep(.01,.04,abs(z-hingeZ)));
        }
`
