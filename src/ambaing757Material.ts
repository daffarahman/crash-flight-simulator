// Swept cuts and surface IDs match scripts/ambaing757.py.
export const narrowBodyDeformation = `
      if(surface==16.){
        vec2 hub=vec2(side*6.735,-2.14);
        float c=cos(propAngle),s=sin(propAngle);
        mat2 fan=mat2(c,s,-s,c);
        a.xy=hub+fan*(a.xy-hub);
        norm.xy=fan*norm.xy;
      }else if(surface==10.)hinge(a,norm,1.42,.103*side,-flap*drive);
      else if(surface==11.)hinge(a,norm,.22,.284*side,-flap*drive);
      else if(surface==12.)hinge(a,norm,.22,.284*side,side*ailerons*.42*drive);
      else if(surface==13.)hinge(a.yxz,norm.yxz,19.08,.458,rudder*.48*drive);
      else if(surface==14.)hinge(a,norm,20.06,.363*side,pitch*.45*drive);
      else if(surface==15.)hinge(a,norm,-.42,.284*side,min(.94,spoilers*.94+max(0.,side*ailerons)*.44)*drive);
      else if(surface==17.)hinge(a,norm,-5.28,.544*side,flap*.57*drive);
      if(x>2.15 && a.z<9.)a.y+=bend;
`

// Both the cockpit panes and passenger windows are actual mesh openings.
export const narrowBodyFinish = `
        bool painted=m==1 || m==3 || m==8 || (m>=10 && m<=15) || m==17;
        bool glazing=m==4;
        if(m==1 && x>1.16 && x<1.91 && y>-.6 && y<1.8){
          // Match the three door windows and two smaller overwing exits
          // on each side of the supplied fuselage, in metres.
          bool overwing=z> -5. && z<6.;
          float center=overwing ? (z< -1.725 ? -2.176 : -1.274)
                                : (z< -13.385 ? -17.884 : z<6. ? -8.887 : 15.458);
          vec2 uv=vec2(z-center,y-(overwing ? .552 : .628));
          vec2 halfSize=overwing ? vec2(.268,.53) : vec2(.446,.96);
          float radius=overwing ? .085 : .142;
          vec2 q=abs(uv)-halfSize+radius;
          float d=length(max(q,0.))+min(max(q.x,q.y),0.)-radius;
          float aa=clamp(.52*max(fwidth(z),fwidth(y)),.003,.2);
          float width=clamp(.49*aa,.014,.036);
          float edge=smoothstep(-aa,aa,d+width)-smoothstep(-aa,aa,d-width);
          float handle=length(vec2(max(0.,abs(uv.x)-.078),uv.y+(overwing ? .27 : .105)));
          c*=1.-.76*edge-.62*(1.-smoothstep(.026-aa,.026+aa,handle))*min(1.,.04/aa);
        }
        if(m==2 || glazing){
          c=mix(vec3(.028,.059,.09),vec3(.12,.19,.26),smoothstep(.27,.9,y));
          metal=.48;
        }
        if(m==6){c=vec3(.059,.065,.074);metal=.02;}
        if(m==7 || m==9){c=vec3(.57,.61,.66);metal=.45;}
        // The entire nacelle including the tapered rear casing uses the
        // fuselage paint. Only the fan assembly has a dark finish.
        if(m==5){c=vec3(.044,.053,.069);metal=.08;}
        if(m==16){
          float r=length(vec2(x-6.735,y+2.14));
          c=r<.34 ? vec3(.13,.15,.18) : vec3(.26,.3,.35);
          metal=.36;
        }
        if(m==8 && z<8.){
          float edge=x<6.65 ? 1.42+.103*x : .22+.284*x;
          if(x>2.6 && x<18.45)c*=1.-.25*(1.-smoothstep(.008,.034,abs(z-edge)));
        }
`
