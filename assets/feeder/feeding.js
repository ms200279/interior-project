'use strict';
// All product and food positions are in mm. The cat rig is authored in the
// reference texture's units, then scaled to a 230 mm shoulder height.
function makeFeeding(T,scene,textureImage,depth,resolution){
  const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>a+(b-a)*t;
  const ease=x=>(x=clamp(x),x*x*(3-2*x));
  const between=(a,b,x)=>ease((x-a)/(b-a));
  const {sin,cos,PI}=Math;
  const yaw=-62,pitch=14,angle=yaw*PI/180,tilt=pitch*PI/180;
  const k=.367,ground=985;
  const stage=new T.Scene(),cat=new T.Group();
  stage.visible=false;
  stage.add(cat);
  cat.rotation.y=angle;
  cat.scale.setScalar(k);
  const bones=[];
  function joint(name){
    const b=new T.Bone();
    b.name=name;b.matrixAutoUpdate=false;
    bones.push(b);
    return bones.length-1;
  }
  const skull=joint('skull'),neck=joint('neck'),chest=joint('shoulders'),hips=joint('pelvis');
  const shoulder=joint('fore near upper');
  const positions=[],texcoords=[],indices=[],joints=[],weights=[];
  function vertex(x,y,z,rig,shoulderWeight=0){
    positions.push(x,y,z);
    texcoords.push(x/1536,1-(ground-y*cos(tilt)+z*sin(tilt))/1024);
    const [a,b=a,w=0,c=a,v=0]=rig;
    const rest=1-shoulderWeight;
    joints.push(a,b,c,shoulder);weights.push((1-w-v)*rest,w*rest,v*rest,shoulderWeight);
  }
  // Closed elliptical sections along a smooth centreline. UVs are projected
  // in the rest pose only. All subsequent motion is skeletal in world space.
  function loft(rows,build,sides=32){
    const start=positions.length/3,steps=4*(rows.length-1);
    for(let i=0;i<=steps;i++){
      const j=Math.min(rows.length-2,Math.floor(i/4)),f=i/4-j;
      const row=rows[j].map((b,n)=>{
        const a=rows[Math.max(0,j-1)][n],c=rows[j+1][n],d=rows[Math.min(j+2,rows.length-1)][n];
        return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)));
      });
      for(let m=0;m<sides;m++){
        const u=2*PI*m/sides;
        build(row,cos(u),sin(u),i/steps);
        if(i){
          const a=start+(i-1)*sides+m,b=a+(m+1===sides?1-sides:1);
          indices.push(a,b,b+sides,b+sides,a+sides,a);
        }
      }
    }
  }
  // Head, neck, ribcage and haunch. The ears are separate tapered volumes.
  function trunk(rows,offset=0){
    loft(rows,([x,top,bottom,r],s,c)=>{
      const z=offset+r*c,y=(ground-mix(top,bottom,(s+1)/2)+offset*sin(tilt))/cos(tilt);
      // Rigid face and ears, then a continuous blend down the cervical spine.
      const t=between(277,527,x);
      const rig=offset?[skull]:x<527?[skull,neck,2*t*(1-t),chest,t*t]
        :[chest,hips,between(527,1060,x)];
      // Let the adjacent coat travel with the upper foreleg as it slides
      // over the ribcage instead of cutting across its stripes.
      const shoulderWeight=between(340,510,x)*between(762,610,x)*
        between(570,355,y)*between(-60,65,z);
      vertex(x,y,z,rig,shoulderWeight);
    },48);
  }
  trunk([[108,448,448,0],[118,382,513,28],[130,356,528,48],[152,323,537,69],
    [189,306,536,100],[222,292,524,120],[267,263,513,130],[304,266,539,130],
    [356,290,639,137],[406,330,685,146],[468,340,700,153],[545,363,703,150],
    [650,344,695,157],[763,327,688,160],[880,310,682,160],[974,303,666,159],
    [1068,310,627,152],[1141,326,571,125],[1190,349,528,83],[1211,390,495,45],[1219,442,442,0]]);
  trunk([[113,208,208,0],[139,213,269,8],[174,232,344,18],[213,247,373,24],[253,317,317,0]],-53);
  trunk([[179,323,323,0],[205,243,374,17],[225,230,390,26],[257,241,389,34],
    [296,274,366,29],[318,336,336,0]],73);
  // Distance from the bowl, with a continuous velocity and acceleration
  // through the deceleration into the last two short steps.
  function travel(time){
    const remaining=Math.max(0,2.92-time),brake=1.05;
    const u=remaining/brake;
    return 936*(u>=1?remaining-brake*.5:brake*u*u*u*(1-u*.5));
  }
  function footprints(last,goal,front){
    // Plan in ground coordinates, not relative to the moving body. A hind
    // paw lands close to where the forepaw on that side has just lifted.
    const contacts=[];
    for(let i=4;i>=0;i--){
      const land=last-i*.82;
      const x=i===0?goal:travel(land+.26)+(front?490:1070);
      const length=contacts.length?contacts.at(-1).x-x:0;
      const size=clamp(length/760);
      const duration=(front ? .288 : .325)+.034*(1-size);
      contacts.push({land,x,lift:land-duration,size,length});
    }
    return contacts;
  }
  const legs=[];
  function leg(name,side,front,rest,land,goal,sole,sections){
    const upper=side>0&&front?shoulder:joint(name+' upper'),lower=joint(name+' lower');
    const foot=joint(name+(front?' wrist':' hock')),paw=joint(name+' paw');
    const parent=front?chest:hips,z=side*(front?61:69);
    const [root,bend,heel,ankle]=rest.map(([x,py])=>[x,(ground-py+z*sin(tilt))/cos(tilt)]);
    legs.push({upper,lower,foot,paw,z,front,root,bend,heel,ankle,sole,steps:footprints(land,goal,front)});
    loft(sections,([py,left,right,r],s,c)=>{
      const x=mix(left,right,(s+1)/2),y=(ground-py+z*sin(tilt))/cos(tilt);
      const rig=y>bend[1]+57?[parent,upper,between(root[1]+38,bend[1]+57,y)]
        :y>bend[1]-57?[upper,lower,between(bend[1]+57,bend[1]-57,y)]
        :y>ankle[1]+32?[lower,foot,between(heel[1]+32,heel[1]-29,y)]
        :[foot,paw,between(ankle[1]+32,ankle[1]-7,y)];
      vertex(x,y,z+r*c,rig);
    });
  }
  // Rest landmarks in texture coordinates, last touchdown (s), planted
  // ankle X and sole Y. The stance is staggered in the source photograph.
  leg('fore far',-1,true,[[435,542],[446,713],[414,861],[398,924]],2.23,640,-11,[
    [491,449,449,0],[562,365,540,60],[649,361,510,62],[721,373,504,58],[794,368,486,53],
    [890,359,447,40],[916,353,436,38],[939,313,430,42],[961,303,420,43],[980,321,404,33],[987,365,365,0]]);
  leg('hind far',-1,false,[[1002,505],[942,660],[1026,792],[974,921]],2.85,1010,-1,[
    [475,977,977,0],[552,865,1019,83],[670,884,1002,69],[723,912,1030,58],[799,955,1083,54],
    [852,943,1062,48],[897,920,1033,39],[921,878,1013,41],[951,865,987,43],[971,903,958,25],[976,919,919,0]]);
  leg('fore near',1,true,[[506,530],[586,703],[580,887],[573,953]],2.64,553,2,[
    [443,523,523,0],[502,454,598,59],[582,469,636,81],[665,497,657,76],[726,508,647,70],
    [793,517,639,57],[884,524,622,47],[928,524,616,43],[958,497,610,46],
    [983,493,599,46],[1001,516,585,28],[1006,551,551,0]]);
  leg('hind near',1,false,[[1060,485],[1016,640],[1195,791],[1196,955]],2.44,1165,3,[
    [388,1085,1085,0],[475,981,1202,75],[566,932,1204,87],[634,956,1201,91],
    [712,1025,1220,82],[788,1091,1253,67],[853,1143,1247,48],[920,1151,1233,42],
    [943,1120,1228,41],[968,1104,1225,46],[997,1122,1205,39],[1004,1165,1165,0]]);
  const tailPath=[[1092,419,64],[1189,369,66],[1282,318,64],[1360,245,61],[1399,163,57],
    [1393,103,53],[1357,62,48],[1307,51,44],[1261,60,41],[1231,76,25],[1212,84,0]];
  const tail=tailPath.map((_,i)=>joint('tail '+i));
  loft(tailPath,([x,y,r],s,c,f)=>{
    const t=f*(tail.length-1),i=Math.min(tail.length-2,Math.floor(t));
    const a=tailPath[Math.max(i-1,0)],b=tailPath[Math.min(i+1,tail.length-1)];
    const u=Math.atan2(b[1]-a[1],b[0]-a[0]);
    vertex(x-r*s*sin(u),(ground-y-r*s*cos(u))/cos(tilt),r*c,[tail[i],tail[i+1],t-i]);
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(texcoords,2));
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  g.setIndex(indices);g.computeVertexNormals();
  const fur=new T.Texture(textureImage);
  fur.colorSpace=T.SRGBColorSpace;
  fur.anisotropy=4;
  if(textureImage.naturalWidth)fur.needsUpdate=true;
  else textureImage.addEventListener('load',()=>{fur.needsUpdate=true},{once:true});
  const coat=new T.MeshBasicMaterial({map:fur,alphaTest:.52,side:T.DoubleSide});
  coat.onBeforeCompile=s=>{
    s.uniforms.cadDepth={value:depth};
    s.uniforms.screenSize={value:resolution};
    s.fragmentShader='uniform sampler2D cadDepth;uniform vec2 screenSize;\n'+s.fragmentShader
      .replace('#include <alphatest_fragment>',`
        #include <alphatest_fragment>
        if(gl_FragCoord.z>texture2D(cadDepth,gl_FragCoord.xy/screenSize).r+.0001)discard;
        diffuseColor.a=1.;`);
  };
  const model=new T.SkinnedMesh(g,coat);
  model.name='Silver tabby';model.frustumCulled=false;
  model.add(...bones);model.bind(new T.Skeleton(bones));
  cat.add(model);
  const bristles=[];
  for(let i=0;i<9;i++){
    const x=168+14*sin(i*3.3),y=524+i*2;
    const curve=new T.QuadraticBezierCurve3(new T.Vector3(x,y,69),
      new T.Vector3(180+i*7,y+11,133),new T.Vector3(195+13*i,y-55+10*i,182+21*sin(i)));
    const path=curve.getPoints(12);
    for(let j=1;j<path.length;j++)bristles.push(path[j-1],path[j]);
  }
  const whiskers=new T.LineSegments(new T.BufferGeometry().setFromPoints(bristles),
    new T.LineBasicMaterial({color:0xb7aea1,transparent:true,opacity:.27,depthWrite:false}));
  bones[skull].add(whiskers);

  // Transform from each rest joint to its current joint. Rotate the cranium
  // as a unit so the eye, muzzle and ears keep their proportions.
  function pose(id,x,y,dx,dy,angle=0,dz=0){
    const m=bones[id].matrix;
    m.makeRotationZ(angle);
    m.setPosition(x+dx-x*cos(angle)+y*sin(angle),y+dy-x*sin(angle)-y*cos(angle),dz);
    bones[id].matrixWorldNeedsUpdate=true;
  }
  function segment(id,x,y,ex,ey,X,Y,EX,EY){
    const a=Math.atan2(ey-y,ex-x),b=Math.atan2(EY-Y,EX-X);
    const length=Math.hypot(EX-X,EY-Y)/Math.hypot(ex-x,ey-y);
    const m=bones[id].matrix;
    const xx=cos(b)*length*cos(a)+sin(b)*sin(a),xy=cos(b)*length*sin(a)-sin(b)*cos(a);
    const yx=sin(b)*length*cos(a)-cos(b)*sin(a),yy=sin(b)*length*sin(a)+cos(b)*cos(a);
    m.set(xx,xy,0,X-xx*x-xy*y,yx,yy,0,Y-yx*x-yy*y,0,0,1,0,0,0,0,1);
    bones[id].matrixWorldNeedsUpdate=true;
  }
  function shadow(rx,rz,amount){
    const material=new T.ShaderMaterial({transparent:true,depthTest:true,depthWrite:false,
      uniforms:{amount:{value:amount}},
      vertexShader:'varying vec2 p; void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'varying vec2 p;uniform float amount;void main(){float a=max(0.,1.-length(p));gl_FragColor=vec4(.16,.145,.13,amount*a*a);}'});
    const plane=new T.Mesh(new T.PlaneGeometry(rx*2,rz*2),material);
    plane.rotation.x=-PI/2;plane.renderOrder=-1;
    cat.add(plane);
    return plane;
  }
  const shade=shadow(820,375,.21);
  for(const leg of legs)leg.shade=shadow(133,98,.52);
  // The planted toe is the pivot at push-off. The wrist follows the toe
  // through the swing and straightens just before the pad takes weight.
  function stepLeg(l,time,remaining,bodyX,bodyY){
    let contact=l.steps[0],p=1;
    for(const next of l.steps){
      if(time<next.lift)break;
      contact=next;
      p=clamp((time-next.lift)/(next.land-next.lift));
    }
    const {x,size,land,length:stride}=contact;
    const {front,z,root,bend,heel,ankle,sole}=l;
    const pad=x+stride*(1-ease(p-.16*p*(1-p)))-remaining;
    const arc=16*p*p*(1-p)*(1-p)*(1+.65*(.5-p));
    const rise=(front?52:48)*arc*Math.sqrt(size);
    const roll=(front ? .50 : .32)*Math.sqrt(size)*
      (between(0,.32,p)-between(.32,.86,p))-.045*sin(PI*between(.71,1,p));
    const px=ankle[0]-62,py=sole+2;
    pose(l.paw,px,py,pad-ankle[0],rise-sole,roll);
    const footX=pad-62+62*cos(roll)-(ankle[1]-py)*sin(roll);
    const footY=rise+2+62*sin(roll)+(ankle[1]-py)*cos(roll);

    // Cats flex the fore wrist and carry the hock behind the hind knee.
    // Solve shoulder–elbow–wrist and hip–stifle–hock as two-link chains.
    const reach=pad-(front?490:1070);
    const length=front?67:162;
    const heelOffset=front?12-.08*reach-32*roll:39-.31*reach+12*arc;
    const wx=footX+heelOffset;
    const wy=footY+Math.sqrt(Math.max(0,length*length-heelOffset*heelOffset));
    const load=sin(PI*clamp((time-land)/.20))**2*size;
    const ax=(front?483:1063)+bodyX+(front ? .30 : .10)*reach;
    const upper=front?182:188,lower=front?205:220;
    // The shoulder blade slides over the rib cage as the paw reaches. Keep
    // a little bend at full extension to avoid a straight-leg snap.
    const dx=wx-ax;
    const maxY=wy+Math.sqrt(Math.max(0,(upper+lower-5)**2-dx*dx));
    const naturalY=(front?466:518)+bodyY-8*load+5*arc;
    const ay=.5*(naturalY+maxY-Math.hypot(naturalY-maxY,14));
    const dy=wy-ay,d=Math.hypot(dx,dy);
    const along=(upper*upper-lower*lower+d*d)/(2*d);
    const across=(front?1:-1)*Math.sqrt(Math.max(0,upper*upper-along*along));
    const bx=ax+(along*dx-across*dy)/d;
    const by=ay+(along*dy+across*dx)/d;
    segment(l.upper,...root,...bend,ax,ay,bx,by);
    segment(l.lower,...bend,...heel,bx,by,wx,wy);
    segment(l.foot,...heel,...ankle,wx,wy,footX,footY);
    l.shade.position.set(pad-32,0,z);
    l.shade.material.uniforms.amount.value=.52/(1+rise*.055);
  }
  function animateCat(time){
    const remaining=travel(time);
    const walking=1-between(2.06,2.9,time);
    const phase=(time-1.82)*2*PI/.82;
    const look=between(2.25,2.95,time),track=between(3.07,3.58,time);
    const lean=between(3.59,4.53,time),lower=between(3.78,4.85,time);
    const settle=between(4.58,5.05,time);
    const lift=sin(phase*2-.92)*walking,sway=cos(phase-1.45)*walking;
    const breath=sin(4.2*time)*(1-walking)*(1-settle);
    const sx=-4*lift-10*look-28*lean,sy=8*lift-8*look-46*lean+2*breath;
    const hx=-5*lean+2*lift,hy=7*walking*sin(phase*2+1.98)-7*lower;
    pose(chest,515,466,sx,sy,.02*lift+.107*lean,10*sway);
    pose(hips,1063,477,hx,hy,-.015*lift+.032*lean,-8*sway);

    // The nose tracks the chute first. Transfer weight over the forepaws,
    // then reach in an arc, slowing above the food without starting a bite.
    const watch=look*.12+track*.18;
    const headAngle=.048+watch+.53*lower-.018*settle+.018*walking*sin(2*phase-1.6);
    const reach=sin(PI*lower)**2;
    const noseX=-4*look-11*track-18*lean+37*lower-5*settle-28*reach;
    // Leave 4 mm of clearance between the chin and the top layer of pellets.
    const noseY=3.8*walking*sin(2*phase-1.9)+breath-18*look-43*track-95*lean-151*lower+3*settle;
    pose(skull,141,517,noseX,noseY,headAngle,4*sway);
    pose(neck,377,532,sx-14*track-22*lean-15*reach,sy*.74-14*look-19*track-37*lean-59*lower,
      .014*lift+.09*look+.09*track+.15*lean+.17*lower,7*sway);
    cat.position.set(0,0,95).addScaledVector(direction,(remaining-147)*k);
    shade.position.set(780+sx*.5,0,sway);
    for(const l of legs)stepLeg(l,time,remaining,l.front?sx:hx,l.front?sy:hy);
    const tailTime=time-.5*clamp(time-4.08)**2;
    let tx=tailPath[0][0]+hx,ty=(ground-tailPath[0][1])/cos(tilt)+hy,tz=0;
    tailPath.forEach(([x,py],i)=>{
      const y=(ground-py)/cos(tilt),f=i/(tail.length-1);
      const bend=f*((.15+.06*walking)*sin(3.35*tailTime-f*2.6)-lean*.24);
      pose(tail[i],x,y,tx-x,ty-y,bend,tz);
      if(i+1<tail.length){
        const nx=tailPath[i+1][0]-x,ny=(py-tailPath[i+1][1])/cos(tilt);
        tx+=nx*cos(bend)-ny*sin(bend);ty+=nx*sin(bend)+ny*cos(bend);
        tz+=13*f*sin(4*tailTime-2*f);
      }
    });
  }
  const direction=new T.Vector3(cos(angle),0,-sin(angle));
  // Pellet centres follow the opening of CAD 21 and the inner bottom of CAD
  // 38 (42 mm above the datum). Space them on staggered rings, in two layers.
  const food=new T.Group();
  food.name='Dry food';food.visible=false;
  scene.add(food);
  const pellet=new T.IcosahedronGeometry(1,1);
  pellet.setAttribute('surface',new T.BufferAttribute(new Uint8Array(pellet.attributes.position.count).fill(233),1,true));
  const colors=[0x643820,0x8d4b29,0x784529,0x9b5b2f].map(color=>new T.MeshStandardMaterial({color,roughness:.87}));
  const release=3.03;
  const pellets=[];
  for(const [layer,radius,count] of [[0,0,1],[0,12,6],[0,24,12],[0,36,18],[1,6,3],[1,18,9],[1,30,15]]){
    for(let i=0;i<count;i++){
      const n=pellets.length,a=2*PI*i/count+layer*.46+(radius===24?.2:0);
      const mesh=new T.Mesh(pellet,colors[n%colors.length]);
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.scale.set(5.15+.37*sin(7*n),4.1+.18*sin(4*n),5.2);
      food.add(mesh);
      pellets.push({mesh,x:radius*cos(a),z:91+radius*sin(a),y:46.5+layer*8,
        delay:release+.015*n,x0:16*sin(14*n),spin:3.7*n});
    }
  }
  let landed=false;
  function dispense(time){
    landed=true;
    for(const {mesh,delay,x,y,z,x0,spin} of pellets){
      const t=time-delay;
      mesh.visible=t>=0;
      if(t<0)continue;
      const drop=Math.sqrt(2*(89-y)/9810);
      const f=clamp(t/drop),bounce=clamp((t-drop)/.079);
      if(bounce<1)landed=false;
      const distance=f*.81+bounce*.19;
      mesh.position.set(mix(x0,x,distance),89-(89-y)*f*f+7.6*4*bounce*(1-bounce),mix(-4,z,distance));
      mesh.rotation.set(4.5*(1-distance)+.19*sin(spin),spin+6*distance,.23*cos(spin));
    }
    if(time<pellets.at(-1).delay)landed=false;
  }
  return {
    yaw,pitch,duration:5.08,
    update(time){
      stage.visible=time>0;food.visible=time>=release;
      if(stage.visible)animateCat(time);
      if(!food.visible)landed=false;
      if(!food.visible||landed)return false;
      dispense(time);
      return true;
    },
    draw(renderer,camera){
      if(!stage.visible||!textureImage.naturalWidth)return;
      renderer.autoClear=false;
      renderer.clearDepth();
      renderer.render(stage,camera);
      renderer.autoClear=true;
    }
  };
}
