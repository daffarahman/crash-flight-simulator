// Surface numbers come from scripts/airbus.py. Coordinates here are in the
// undeformed airframe so panel legends and seams stay put through a breakup.
export const airbusDeformation = `
      if(surface==7. || surface==8.){
        if(x>2.9 && x<13.3)deflect(a,norm,1.97-.27*min(x,6.4),.27*side,-flap*drive);
        if(x>=13.3)deflect(a,norm,.87,.26*side,side*ailerons*.39*drive);
        a.y+=bend;
      }else if(surface==14.)deflect(a,norm,17.28,.4*side,pitch*.4*drive);
      else if(surface==13.)deflect(a.yxz,norm.yxz,16.64,.32,rudder*.48*drive);
      else if(surface==24. || surface==25.){
        float angle=bay*1.571;
        a.x-=side*norm.x*cos(angle);
        a.y+=norm.x*(1.-sin(angle));
        norm=vec3(side*sin(angle),-cos(angle),0.);
      }
      else if(surface==51.){
        float angle=.47-throttle*.98;
        float c=cos(angle),s=sin(angle);
        a.yz=mat2(c,s,-s,c)*(a.yz-vec2(.04,-14.025))+vec2(.04,-14.025);
      }
      else if(x>4.5 && a.z<5.)a.y+=bend;
`

export const airbusFinish = `
        bool painted = m==1 || m==3 || m==4 || m==8 || m==13 || m==14 || m==24 || m==25;
        if(m==24 || m==25)c*=.96;
        if(m>=34 || (inside && m==1 && z< -12.)){
          vec3 blue=vec3(.265,.34,.419);
          vec3 trim=blue;
          if(m==1)trim=vec3(.36,.425,.48);
          if(m==34)trim=y>.72 ? vec3(.37,.43,.49) : vec3(.135,.16,.198);
          if(m==36)trim=vec3(.14,.165,.204);
          if(m==37)trim=vec3(.18,.23,.285);
          if(m==38)trim=mix(vec3(.16,.218,.269),vec3(.26,.308,.368),noiseAt(p*250.));
          if(m==51)trim=vec3(.08,.09,.105);
          if(m==47 || m==50)trim=y>.565 ? vec3(.55,.6,.65) : vec3(.115,.126,.143);
          if(m==48){
            trim=vec3(.32,.39,.48);
            if(y<1.213 && x<.213){
              trim=vec3(.095,.12,.15);
              if(y<1.203)trim=vec3(.69,.72,.69);
              if(y<1.195)trim=vec3(.64,.15,.085);
            }
          }
          vec2 pixel=vec2(-1.);
          if(m>=40 && m<=45){
            // The deep glareshield hides the very top of the CRTs. Fit the
            // artwork to the visible glass, keeping the mesh untouched.
            float cx=m==42?-.44745:m==43?-.69435:m==44?.6783:m==45?.41665:-.0088;
            float cy=m==40?.2254:m==41?.427:.408;
            vec2 uv=(p.xy-vec2(cx,cy))/vec2(.154,m==40?.16:m==41?.124:.138);
            trim=abs(z+14.4342)<.0004 ? vec3(.014,.032,.052) : vec3(.105,.13,.158);
            if(max(abs(uv.x),abs(uv.y))<.5 && abs(z+14.4342)<.0004){
              float slot=m==40?3.:m==41?2.:m==42||m==45?1.:0.;
              pixel=vec2(120.+240.*slot,120.)+vec2(uv.x,-uv.y)*236.;
            }
          }else if((m==49 || (m==37 && z> -14.32 && x>.49 && x<.8 && y>.55) || m==53)
              && y>=.09 && y<.72 && cabinFacing>.68){
            pixel=vec2(800.+1000.*p.x,960.-1000.*y);
          }else if((m==52 || m==47) && cabinFacing>.9 && x>.15 && x<.34 && z> -14.423 && z< -14.132 && y>.07){
            pixel=vec2(1300.+1000.*(p.x-sign(p.x)*.245),452.+1000.*(z+14.42));
          }
          // Keep the selector caps distinct from the face behind them.
          if(m==49 && z> -14.254 && y>.60 && y<.66 && x>.265 && x<.48){
            pixel.x=-1.;
            trim=vec3(.55,.59,.62);
            if(cabinFacing>.85 && y>.63 && min(abs(x-(p.x<0.?.436:.444)),abs(x-(p.x<0.?.294:.339)))<.002)trim=vec3(.1);
          }
          if(pixel.x>=0. && textureSize(panel,0).x>1){
            vec3 image=texture2D(panel,vec2(pixel.x/1600.,1.-pixel.y/896.)).rgb;
            gl_FragColor=vec4(pow(image,vec3(.4545))+.024*max(N.y,0.),1.);
            return;
          }
          float ao=.68+.16*N.y+.21*max(0.,dot(N,keyDir))+.14*abs(dot(N,eye));
          float speck=(grain(floor(p*750.))-.5)*.03;
          gl_FragColor=vec4(cabinLight*(trim*ao+speck)+keyTint*.035*pow(max(dot(R,keyDir),0.),22.),1.);
          return;
        }
        if(m==2){c=vec3(.027,.072,.119);metal=.36;}
        if(m==1){
          c*=1.-.054*line(z,1.61,.009);
          if(x>1.7)c*=1.-.05*line(y,1.55,.009);
          if(z< -12.95 && y>.48 && y<1.16 && y>.46+.15*max(0.,1.35-x)){
            // Narrow rubber seals where the pillars meet the glass.
            if(x<.036 || (y<1.13 && y>.65 && abs(x-.49-y*.205)<.035))c=vec3(.15,.183,.215);
          }
        }
        if(m==4){
          float door=abs(z+11.23)<1.?abs(z+11.23):abs(z-13.40);
          vec2 d=vec2(door-.39,abs(y-.72)-.875);
          if(z< -8.||z>12.)c*=1.-.54*(1.-smoothstep(.009,.024,abs(length(max(d,0.))+min(max(d.x,d.y),0.)-.077)));
        }
        if(m==6){c=vec3(.042,.047,.055);metal=.01;}
        if(m==7 || m==9){c=vec3(.578,.62,.66);metal=.51;}
        if(m==7 || m==8){
          float seam=z-.29*max(x-6.4,0.);
          c*=.955-.085*line(x,1.62,.011)-.1*line(z-.47*x,1.35,.013);
          if(x>2.78)c*=1.-.28*(1.-smoothstep(.01,.026,abs(seam-1.99)));
        }
        if(m==12 || m==16){c=vec3(.089,.106,.124);metal=.20;}
        if(m==16){
          vec2 v=vec2(x-5.775,y+2.025);
          float a=atan(v.y,v.x)+length(v)*.63;
          float blades=.5+.5*cos(a*22.-propAngle);
          c+=vec3(.18,.195,.21)*blades;
        }
`
