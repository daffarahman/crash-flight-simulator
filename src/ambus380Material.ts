import { ambusCabin } from './ambusMaterial'

// Hinge lines in the rest frame of scripts/ambus380.py. Positive deflections
// lift the trailing edge. Spoilers assist roll on the rising-aileron side.
export const doubleDeckDeformation = `
      if(surface==16.){
        vec2 hub=x>20. ? vec2(25.7185,-2.5529) : vec2(14.8306,-3.641);
        hub.x*=side;
        float c=cos(propAngle),s=sin(propAngle);
        mat2 spin=mat2(c,s,-s,c);
        a.xy=hub+spin*(a.xy-hub);
        norm.xy=spin*norm.xy;
      }else if(surface==10.)hinge(a,norm,5.25,.266*side,-flap*drive);
      else if(surface==11.)hinge(a,norm,2.8,.476*side,-flap*drive);
      else if(surface==12.)hinge(a,norm,1.83,.48*side,side*ailerons*.43*drive);
      else if(surface==13.)hinge(a.yxz,norm.yxz,32.05,.59,rudder*.49*drive);
      else if(surface==14.)hinge(a,norm,35.7,.46*side,pitch*.45*drive);
      else if(surface==15.)hinge(a,norm,1.59,.476*side,min(.94,spoilers*.94+max(0.,side*ailerons)*.5)*drive);
      else if(surface==18.)hinge(a,norm,4.05,.266*side,spoilers*.94*drive);
      else if(surface==17.)hinge(a,norm,-10.15,.72*side,flap*.62*drive);
      if(a.z<24. && x>4.3)a.y+=bend;
`

export const doubleDeckFinish = `
        bool painted=m==1 || m==3 || m==8 || (m>=10 && m<=15) || m==18;
        bool glazing=false;
        if(m==1 && x>1.65 && z> -23.4 && z<26.3){
          // Five main-deck and three upper-deck doors per side.
          bool upper=y>1.68;
          const float spacing=.64;
          vec2 rows=upper ? vec2(-15.6,23.9) : vec2(-21.1,24.4);
          float dy=y-(upper ? 3.08 : .27);
          float exitZ=upper ? -7.74 : -22.39;
          if(upper){
            if(z>0.)exitZ=z<16.3 ? 11.75 : 20.83;
          }else{
            if(z> -17.26)exitZ=z< -3.98 ? -12.13 : 4.16;
            if(z>10.19)exitZ=z<20.76 ? 16.22 : 25.29;
          }
          ${ambusCabin}
        }
        if(m==2){c=vec3(.028,.068,.105);metal=.55;}
        if(m==3 || m==16){
          bool outer=x>20.;
          vec2 hub=outer ? vec2(25.7185,-2.5529) : vec2(14.8306,-3.641);
          vec2 d=vec2(x,y)-hub;
          float r=length(d),aft=z-(outer ? 1.84 : -5.90);
          if(m==16){
            // Each nacelle contains 24 actual blades and a separate spinner.
            float angle=atan(d.y,d.x);
            float sheen=.16+.27*fract(angle*3.81972+.15*r);
            c=vec3(.77,.84,.93)*sheen;
            if(r<.55){
              float stripe=smoothstep(.76,.96,sin(angle-16.*r))*(1.-smoothstep(.35,.45,r));
              c=mix(vec3(.105,.12,.15),white,stripe);
            }
            metal=.35;
          }else if(aft<.36 && r>1.45){
            c=vec3(.77,.81,.84);metal=.71;painted=false;
          }else if(aft<1.96 && r<1.72){
            c=mix(vec3(.59,.64,.7),vec3(.049,.065,.085),smoothstep(.16,1.64,aft));
            metal=.34;painted=false;
          }else if(aft>5.48 && r<1.56){
            c=mix(vec3(.46,.49,.52),vec3(.13,.15,.18),smoothstep(5.72,7.8,aft));
            c*=1.-.18*line(aft,.92,.018);
            metal=.54;painted=false;
          }else c*=1.-.145*line(aft-.48,1.26,.012);
        }
        if(m==6){
          bool nose=z< -10.;
          float axle=nose ? -23.981 : x>4. ? (z<.53 ? -.374 : 1.44) : (z<4.94 ? 4.129 : z<6.57 ? 5.751 : 7.401);
          vec2 d=vec2(y+(nose ? 5.752 : 5.685),z-axle);
          float r=length(d);
          if(r<.39 && !nose){
            float holes=smoothstep(.25,.48,cos(atan(d.y,d.x)*12.));
            c=vec3(.62,.66,.7);
            if(r<.11 || (r>.205 && r<.304 && holes>.5))c*=.31;
            metal=.46;
          }else{
            c=vec3(.059,.064,.073)*(1.-.27*line(x,.088,.01));
            metal=.014;
          }
        }
        if(m==7 || m==9){c=vec3(.57,.61,.67);metal=.47;}
        if(m==8 || (m>=10 && m<=15) || m==17 || m==18){
          c*=.98-.064*line(x,1.82,.01)-.054*line(z-.5*x,1.48,.008);
          if(m!=8)c*=.94;
          if(m==17){c=vec3(.72,.77,.83);metal=.46;}
          if(m==15 || m==18)c*=1.-.35*line(x-5.8,2.24,.023);
          if(m==12)c*=1.-.32*line(x-26.44,2.82,.018);
          float hingeZ=m==13 ? 32.05+.59*y : m==14 ? 35.7+.46*x : m==12 ? 1.83+.48*x :
                       m==15 ? 1.59+.476*x : m==18 ? 4.05+.266*x : x<11.71 ? 5.25+.266*x : 2.8+.476*x;
          if(m!=8)c*=1.-.38*(1.-smoothstep(.012,.058,abs(z-hingeZ)));
        }
`
