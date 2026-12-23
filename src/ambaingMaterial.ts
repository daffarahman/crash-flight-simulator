// Model-space hinges and rotor centres in the neutral mesh from ambaing.py.
export const ambaingDeformation = `
      if(surface>=24. && surface<=26.){
        float door=surface==24. ? .69 : surface==25. ? .34 : 5.93;
        float h=surface==24. ? -2.78-.14*(a.z+24.1) : surface==25. ? -3.38 : -2.19;
        float dir=a.x<0. ? -1. : 1.;
        float angle=dir*bay*(surface==25. ? -1.52 : 1.52);
        // The wide door pairs fold against their shorter inner leaves.
        if(surface!=24.)a.x=mix(a.x,dir*door,bay*.47);
        vec2 pivot=vec2(dir*door,h);
        mat2 rotation=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
        a.xy=pivot+rotation*(a.xy-pivot);
        norm.xy=rotation*norm.xy;
      }else if(surface==16.){
        vec2 hub=x>16. ? vec2(21.04,-1.86) : side<0. ? vec2(11.86,-2.86) : vec2(11.94,-2.94);
        hub.x*=side;
        float c=cos(propAngle),s=sin(propAngle);
        mat2 fan=mat2(c,s,-s,c);
        a.xy=hub+fan*(a.xy-hub);
        norm.xy=fan*norm.xy;
      }else if(surface==10.)hinge(a,norm,1.82,.26*side,-flap*drive);
      else if(surface==11.)hinge(a,norm,-2.46,.62*side,-flap*drive);
      else if(surface==12.)hinge(a,norm,-1.66,.624*side,side*ailerons*.42*drive);
      else if(surface==13.)hinge(a.yxz,norm.yxz,30.1,.635,rudder*.48*drive);
      else if(surface==14.)hinge(a,norm,32.43,.52*side,pitch*.45*drive);
      else if(surface==15.){
        float angle=min(.94,spoilers*.94+max(0.,side*ailerons)*.44)*drive;
        if(x<12.)hinge(a,norm,1.51,.286*side,angle);
        else hinge(a,norm,-2.33,.62*side,angle);
      }
      if(x>3.5 && a.z<21.)a.y+=bend;
`

export const ambaingFinish = `
        bool painted=m==1 || m==3 || m==8 || (m>=10 && m<=15) || (m>=24 && m<=26);
        bool glazing=false;
        if(m==1 && x>1.25 && z> -29. && z<26.){
          // Cabin stations in metres, taken from the supplied 747-100 texture.
          // Measure from the centre of each opening so a door never clips a pane.
          bool upper=y>2.;
          float aa=clamp(.55*max(fwidth(y),fwidth(z)),.003,.18);
          float door=min(min(abs(z+21.1),abs(z+12.1)),min(abs(z-9.9),abs(z-24.4)));
          door=min(door,abs(z+.1));
          if(!upper && door<.65){
            vec2 d=vec2(door-.29,abs(y-.34)-.73);
            float edge=length(max(d,0.))+min(max(d.x,d.y),0.)-.105;
            float seam=smoothstep(-aa,aa,edge+.013)-smoothstep(-aa,aa,edge-.013);
            float handle=length(vec2(max(0.,door-.057),y-.18));
            c*=1.-.56*seam-.47*(1.-smoothstep(.012-aa,.012+aa,handle))*min(1.,.024/aa);
          }
          // Three widely spaced lounge windows on each side of the hump.
          float lounge=min(abs(z+17.),abs(abs(z+17.)-1.47));
          float row=mod(z+.35,.5)-.25;
          float dy=y-(upper ? 3.08 : .46);
          float station=z-row;
          if(upper ? lounge<.35 : station> -28.85 && station<24. && door>.75){
            vec2 halfSize=upper ? vec2(.088,.112) : vec2(.106,.146);
            vec2 q=vec2(upper ? lounge : abs(row),abs(dy))-halfSize;
            float radius=halfSize.x*.78;
            float dist=length(max(q+radius,0.))-radius;
            float pane=1.-smoothstep(-aa,aa,dist);
            float rim=1.-smoothstep(-aa,aa,dist-.014);
            c=mix(c,vec3(.52,.57,.63),rim);
            c=mix(c,mix(vec3(.043,.078,.116),vec3(.112,.18,.24),smoothstep(-.14,.14,dy)),pane);
            // Keep the whole pane at one brightness, including at oblique angles.
            glazing=pane>0.;
            windowCoverage=pane;
            windowId=upper ? 100.+floor((z+17.)/1.47+.5) : floor(station*2.+.5);
          }
          c*=1.-.038*line(z,2.,.006);
        }
        if(m==2){
          c=vec3(.035,.076,.118);
          metal=.51;
        }
        if(m==3 || m==16){
          bool outer=x>16.;
          vec2 hub=outer ? vec2(21.04,-1.86) : p.x<0. ? vec2(11.86,-2.86) : vec2(11.94,-2.94);
          vec2 d=vec2(x,y)-hub;
          float r=length(d),aft=z-(outer ? 2.02 : -6.63);
          if(m==16){
            float a=atan(d.y,d.x);
            float blade=smoothstep(.06,.96,fract(a*5.093+.28*r));
            c=vec3(.64,.71,.8)*(.14+.34*blade);
            if(r<.29)c=mix(vec3(.16,.19,.22),white,smoothstep(.76,.95,sin(a-22.*r)));
            metal=.36;
          }else if(aft<.24 && r>1.03){
            c=vec3(.76,.81,.85);metal=.73;painted=false;
          }else if(r<1.08 && aft<2.1){
            c=mix(vec3(.5,.56,.63),vec3(.074,.09,.12),smoothstep(.1,1.2,aft));
            metal=.33;painted=false;
          }else if(aft>2.75 && r<1.17){
            float exhaust=smoothstep(5.4,6.2,aft)*(1.-smoothstep(.69,.88,r));
            c=mix(vec3(.48,.51,.55),vec3(.14,.16,.18),exhaust);
            metal=.54;painted=false;
          }else c*=1.-.13*line(aft,1.27,.012);
        }
        if(m==6){c=vec3(.058,.064,.071)*(1.-.23*line(x,.082,.009));metal=.014;}
        if(m==7 || m==9){c=vec3(.57,.62,.68);metal=.47;}
        if(m==8 || (m>=10 && m<=12) || m==15){
          c*=.975-.083*line(x,1.5,.012)-.074*line(z-.65*x,1.2,.011);
          if(m!=8)c*=.94;
          float edge=z+13.08-.922*x;
          if(x>3.5 && edge<.39){c=vec3(.72,.77,.84);metal=.45;painted=false;}
        }
`
