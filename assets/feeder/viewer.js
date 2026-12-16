'use strict';
(async function(){
const T=THREE,$=q=>document.querySelector(q),all=q=>Array.from(document.querySelectorAll(q));
const canvas=$('#view'),diagram=$('#diagram'),container=$('#viewport');
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),smooth=x=>(x=clamp(x),x*x*(3-2*x));
const mix=(a,b,t)=>a+(b-a)*t,rad=d=>d*Math.PI/180;
const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:false,premultipliedAlpha:false,powerPreference:'high-performance'});
renderer.setClearColor(0,0);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate=false;
const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,1,4000);
const {layers,pieces}=await makeFeeder(T,scene);
const bowlOffset=layers.find(l=>l.bowl).group.position;
const key=makeStudio(T,renderer,scene),finishes=makeFinishes(T);
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const stage=window.saiStage;
let dockStart=null,dockDistance=0;
const v3=(x,y,z)=>new T.Vector3(x,y,z);
const baseViews={iso:[-42,26],front:[0,0],side:[90,0],top:[0,90],rear:[180,0]};
const stageNames=['도면','조립 모델','렌더','분해도','재조립'];
const viewLabel=canvas.getAttribute('aria-label');
const returnHint='왼쪽 방향키, Esc 또는 화면 클릭으로 분해도로 돌아갑니다.';
const maxLift=Math.max(...layers.map(l=>l.lift));
let width,height,zoom=1,panX=0,panY=0;
let step=0,finish='warm',pose='iso',yaw=-42,pitch=26,spread=0,assembly=0,focus=-1;
let mode='draft',wipe=null,movement=null,frameId=0,dirty=true;
let dimensions=true,labels=true,bowlTrack=0;
const layerControls=[];
const mats=$('#materials'),info=$('#info');
const surface=new T.ShaderMaterial({
  vertexShader:`
    attribute float surface;
    varying vec3 eye;
    varying float code;
    void main(){
      eye=normalMatrix*normal;code=surface;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader:`
    varying vec3 eye;
    varying float code;
    void main(){
      vec3 n=normalize(eye);
      gl_FragColor=vec4(.5+.5*n.xy,1.-gl_FragCoord.z,code);
    }`
});
// Technical linework comes from the actual camera-space normals, depth and
// CAD body IDs. No triangle diagonals or disconnected 2D overlays.
const quadScene=new T.Scene(),screenCamera=new T.OrthographicCamera(-1,1,1,-1,0,1);
const half=renderer.extensions.has('EXT_color_buffer_float');
const profile=new T.WebGLRenderTarget(1,1,{minFilter:T.NearestFilter,magFilter:T.NearestFilter});
profile.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
const makeColor=()=>new T.WebGLRenderTarget(1,1,{type:half?T.HalfFloatType:T.UnsignedByteType});
const first=makeColor(),second=makeColor();
let feeding,feedStart=null,mealFrame=0;
const uniform=value=>({value});
const u={
  drawing:uniform(profile.texture),depthMap:uniform(profile.depthTexture),imageA:uniform(first.texture),imageB:uniform(second.texture),
  resolution:uniform(new T.Vector2()),ratio:uniform(1),split:uniform(-1),sweep:uniform(0),
  lineA:uniform(1),lineB:uniform(1),ground:uniform(new T.Vector4()),basis:uniform(new T.Vector4()),
  edge:uniform(1),opening:uniform(0)
};
const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms:u,depthWrite:false,depthTest:false,
  vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:`
  varying vec2 coord;
  uniform sampler2D drawing,depthMap,imageA,imageB;
  uniform vec2 resolution;
  uniform vec4 ground,basis;
  uniform float lineA,lineB,ratio,split,sweep,edge,opening;
  vec2 px;
  vec4 center;
  float contour(vec2 d){
    vec4 b=texture2D(drawing,coord+px*d);
    float body=step(.002,abs(center.a-b.a));
    float bend=smoothstep(.032,.155,length(center.xy-b.xy));
    float jump=smoothstep(.006,.014,abs(center.z-b.z));
    return max(max(body,bend),jump);
  }
  float shadow(vec2 p){
    vec2 local=mat2(basis.xy,basis.zw)*(coord*resolution/ratio-p);
    vec2 diff=abs(local)-vec2(71.);
    float d=length(max(diff,0.))-21.;
    float contact=1.-smoothstep(-10.,16.,d);
    float soft=1.-smoothstep(-20.,64.,d);
    return .32*contact+.12*soft;
  }
  vec4 draft(){
    float a=contour(vec2(.77,0.))+contour(vec2(-.77,0.))
           +contour(vec2(0.,.77))+contour(vec2(0.,-.77));
    float b=contour(vec2(.67,.67))+contour(vec2(-.67,.67))
           +contour(vec2(.67,-.67))+contour(vec2(-.67,-.67));
    float ink=clamp((a*.4+b*.33),0.,1.);
    if(center.a==0.)return vec4(.09,.245,.52,ink);
    vec2 n=center.rg*2.-1.;
    float shade=clamp(.46+.47*n.x-.72*n.y,0.,1.);
    float hatch=smoothstep(.79,.995,sin((gl_FragCoord.x+gl_FragCoord.y)*1.55/ratio));
    float tank=1.-step(.001,abs(center.a-127./255.));
    vec3 paper=mix(vec3(.996,1.,1.),vec3(.735,.837,.984),shade*.78);
    paper-=vec3(.088,.06,.031)*hatch*smoothstep(.45,.89,shade);
    paper+=tank*.036;
    paper=mix(paper,vec3(.085,.237,.505),ink*.97);
    return vec4(paper,mix(1.-tank*.36,1.,ink));
  }
  vec4 finishColor(vec4 color){
    if(color.a<.005)return vec4(0.);
    vec3 c=color.rgb/max(.001,color.a);
    c*=.96;
    c=clamp((c*(1.6*c+.22))/(c*(1.4*c+.61)+.18),0.,1.);
    c=pow(c,vec3(.4545));
    return vec4(c,color.a);
  }
  void main(){
    px=ratio/resolution;
    center=texture2D(drawing,coord);
    float t=sweep>0.?1.-smoothstep(split-.003,split+.003,coord.x):0.;
    float line=mix(lineA,lineB,t);
    vec4 color=vec4(0.);
    if(line<.999){
      vec4 shaded=texture2D(imageA,coord);
      if(sweep>0.)shaded=mix(shaded,texture2D(imageB,coord),t);
      color=finishColor(shaded);
      if(center.a>0.&&color.a>.1){
        float occ=0.;
        float z=texture2D(depthMap,coord).x;
        vec2 n=center.xy*2.-1.;
        vec3 normal=vec3(n,sqrt(max(0.,1.-dot(n,n))));
        for(int j=0;j<12;j++){
          float k=float(j);
          vec2 dir=vec2(cos(k*2.4),sin(k*2.4));
          float len=(3.+k*1.2)*edge;
          float depth=(z-texture2D(depthMap,coord+px*dir*len).x)*3999.;
          vec3 delta=vec3(dir*len/edge,depth);
          float angle=dot(normal,normalize(delta));
          occ+=max(0.,angle-.09)*(1.-smoothstep(14.,62.,length(delta)));
        }
        color.rgb*=1.-occ*.065;
      }
    }
    if(line>.001){
      vec4 printColor=draft();
      ${stage?'printColor.rgb=mix(vec3(.141,.122,.110),vec3(.953,.945,.933),smoothstep(.15,1.,printColor.g));':''}
      color=mix(color,printColor,line);
    }
    if(color.a<.999){
      float s=max(shadow(ground.xy),shadow(ground.zw))*(1.-.78*line)*max(0.,1.-.58*opening);
      float alpha=color.a+s*(1.-color.a);
      color=vec4(mix(vec3(.13,.17,.245),color.rgb,color.a/max(alpha,.001)),alpha);
    }
    gl_FragColor=color;
  }`
}));
quad.frustumCulled=false;
quadScene.add(quad);
let shadowDirty=true;
function paint(target,look){
  if(look==='draft')return;
  const palette=finishes[look];
  for(const mesh of pieces){
    const k=mesh.userData.finish;
    mesh.material=palette[k]||palette.body;
    mesh.renderOrder=k==='glass'?3:0;
  }
  renderer.shadowMap.needsUpdate=shadowDirty;
  renderer.setRenderTarget(target);
  renderer.render(scene,camera);
  shadowDirty=false;
}
function capture(){
  if(!pieces[0].material)for(const mesh of pieces)mesh.material=finishes.clay.body;
  scene.overrideMaterial=surface;
  renderer.setRenderTarget(profile);
  renderer.render(scene,camera);
  scene.overrideMaterial=null;
  const a=wipe?wipe.from:mode,b=wipe?wipe.to:mode;
  paint(first,a);
  if(a!==b)paint(second,b);
  u.lineA.value=+(a==='draft');u.lineB.value=+(b==='draft');
  renderer.setRenderTarget(null);
}
function resize(){
  width=container.clientWidth;height=container.clientHeight;
  const dpr=Math.min(2.25,Math.max(1,Math.sqrt(3600000/(width*height))));
  renderer.setPixelRatio(dpr);renderer.setSize(width,height,false);
  renderer.getDrawingBufferSize(u.resolution.value);
  u.ratio.value=dpr;
  for(const target of [profile,first,second])target.setSize(u.resolution.value.x,u.resolution.value.y);
  diagram.setAttribute('viewBox',`0 0 ${width} ${height}`);
  dirty=true;request();
}
function project(x,y,z){
  const p=v3(x,y,z).project(camera);
  return [(1+p.x)*width*.5,(1-p.y)*height*.5];
}
// Each part only translates after assembly. Cache its local bounds once,
// then project the centre and half extents directly onto the camera axes.
for(const layer of layers){
  layer.bounds=layer.group.children.map(mesh=>{
    mesh.updateMatrix();
    if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
    const box=mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrix);
    return {mesh,center:box.getCenter(v3()),half:box.getSize(v3()).multiplyScalar(.5)};
  });
}
let screenScale,productBounds;
function arrange(){
  const rotation=rad(yaw),tilt=rad(pitch);
  const c=Math.cos(rotation),s=Math.sin(rotation),h=Math.cos(tilt),v=Math.sin(tilt);
  const right=v3(c,0,-s),up=v3(-s*v,h,-c*v),front=v3(s*h,v,c*h);
  const top=stage?height*.07:78,bottom=stage?height*.07:116,area=height-top-bottom;
  const box=new T.Box2(),partBox=new T.Box2();
  const min=new T.Vector2(),max=new T.Vector2(),p=v3();
  const absC=Math.abs(c),absS=Math.abs(s);
  // Keep the ordinary exploded view reversible. During the clean shot, seat
  // the lower groups first, then slide the assembled bowl onto the magnets.
  const closing=smooth(assembly),open=spread*(1-closing);
  const dock=spread*(1-smooth((assembly-.59)/.38));
  for(const l of layers){
    const delay=.04+.23*l.lift/maxLift;
    const separation=spread*(1-smooth((assembly-delay)/.62));
    l.group.position.set(l.bowl?bowlTrack:0,l.lift*separation,l.bowl?dock*262+dockDistance:0);
    for(const {mesh,center,half} of l.bounds){
      p.addVectors(center,l.group.position);
      if(mesh.userData.lift){
        const lift=separation*mesh.userData.lift;
        mesh.position.y=mesh.userData.startY+lift;
        p.y+=lift;
      }
      const x=p.dot(right),y=p.dot(up);
      const dx=absC*half.x+absS*half.z,dy=v*(absS*half.x+absC*half.z)+h*half.y;
      min.set(x-dx,y-dy);max.set(x+dx,y+dy);
      box.expandByPoint(min).expandByPoint(max);
      if(l===layers[focus])partBox.expandByPoint(min).expandByPoint(max);
    }
  }
  const center=box.getCenter(new T.Vector2()),size=box.getSize(new T.Vector2());
  const usableW=Math.max(140,width-208);
  const usableH=Math.max(140,mix(area-62*(1-spread),height*.81,closing));
  screenScale=Math.min(usableW/size.x,usableH/size.y)*zoom;
  let x=width*.5+panX,y=top+area*.5+panY;
  if(stage){
    const side=(1-spread)*(1-closing);
    x+=width*.177*side;
    screenScale=Math.min(screenScale,(width*(1-.51*side)-72)/size.x*zoom);
  }
  const columnShift=clamp((c*bowlTrack-s*(190+bowlOffset.z))*.5*screenScale,-width*.075,width*.075);
  x+=mix(6,columnShift,spread)*(1-closing);
  y=mix(y-9*(1-spread),height*.5,closing);
  if(mealFrame){
    // Pull back from the assembled product and leave room on the right for
    // the animal. Keep the same orthographic projection and ground plane.
    screenScale=mix(screenScale,Math.min(width/902,height/522),mealFrame);
    center.x=mix(center.x,179,mealFrame);
    center.y=mix(center.y,163,mealFrame);
  }
  if(focus!==-1){
    const bounds=partBox.getSize(new T.Vector2());
    const fc=partBox.getCenter(new T.Vector2());
    center.copy(fc);
    screenScale=Math.min(width*.39/bounds.x,area*.60/bounds.y)*zoom;
    x=.38*width+panX;
    y=height*.5+panY;
  }
  const halfW=width/(2*screenScale),halfH=height/(2*screenScale);
  const target=right.clone().multiplyScalar(center.x+(width/2-x)/screenScale)
    .addScaledVector(up,center.y+(y-height/2)/screenScale);
  Object.assign(camera,{left:-halfW,right:halfW,top:halfH,bottom:-halfH});
  camera.up.copy(up);
  camera.position.copy(target).addScaledVector(front,1900);
  camera.lookAt(target);
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
  productBounds={left:x-size.x*.5*screenScale,right:x+size.x*.5*screenScale};
  key.target.position.set(0,160+open*315,0);
  key.position.copy(key.target.position).add(v3(-840,760+open*280,110));
  key.shadow.camera.top=420+open*305;key.shadow.camera.bottom=-key.shadow.camera.top;
  key.shadow.camera.far=2100;key.shadow.camera.updateProjectionMatrix();
  const a=project(0,0,-95),b=project(bowlOffset.x,0,95+bowlOffset.z);
  u.ground.value.set(a[0],height-a[1],b[0],height-b[1]);
  const d=Math.max(.04,v);
  u.basis.value.set(c/screenScale,-s/screenScale,-s/(screenScale*d),-c/(screenScale*d));
  u.opening.value=focus>=0?2:open;u.edge.value=clamp(screenScale,.25,7);
  if(step!==4)showAxis(right,up,front);
}

function showAxis(right,up,front){
  const axes=[['X','x','#da6261'],['Y','y','#459672'],['Z','z','#3367d0']];
  const nodes=axes.sort((a,b)=>front[a[1]]-front[b[1]]).map(([name,i,color])=>{
    const x=right[i],y=-up[i];
    if(Math.hypot(x,y)<.18)return '';
    return `<path stroke="${color}" stroke-width="1.8" d="M0 0 L${x*25} ${y*25}"/><circle cx="${x*25}" cy="${y*25}" r="2" fill="${color}"/><text x="${x*36}" y="${y*36+3.5}" fill="${color}" font-size="11" font-weight="600" text-anchor="middle">${name}</text>`;
  });
  $('#axis').innerHTML=nodes.join('')+'<circle r="3" fill="#535f72"/>';
}
function measure(a,b,normal,distance,caption){
  const [x,y]=a,[x2,y2]=b;
  const len=Math.hypot(x2-x,y2-y);
  if(len<48)return '';
  const dx=(x2-x)/len,dy=(y2-y)/len,nx=-dy*normal,ny=dx*normal;
  const ax=x+nx*distance,ay=y+ny*distance,bx=x2+nx*distance,by=y2+ny*distance;
  const angle=Math.atan2(dy,dx)*180/Math.PI;
  const font=14;
  const arrow=(x,y,s)=>`<path fill="currentColor" stroke="none" d="M${x} ${y}l${dx*s*8+nx*2.15} ${dy*s*8+ny*2.15}l${-nx*4.3} ${-ny*4.3}Z"/>`;
  return `<g color="#3968bb" stroke="currentColor" stroke-width="1" fill="none">
    <path opacity=".74" d="M${x+nx*4} ${y+ny*4}L${ax+nx*6} ${ay+ny*6}M${x2+nx*4} ${y2+ny*4}L${bx+nx*6} ${by+ny*6}"/>
    <path d="M${ax} ${ay}L${bx} ${by}"/>${arrow(ax,ay,1)}${arrow(bx,by,-1)}
    <text transform="translate(${(ax+bx)/2+nx*12} ${(ay+by)/2+ny*12}) rotate(${Math.abs(angle)>90?angle+180:angle})" y="${font*.32}" text-anchor="middle" fill="#2459af" stroke="#f6f9fe" stroke-width="4" paint-order="stroke" font-family="var(--mono)" font-weight="550" font-size="${font}">${caption}</text>
  </g>`;
}
// Hidden outlines are sampled from actual horizontal CAD sections and then
// projected by the same orthographic camera as the visible faces.
function section(id,cut,outer=true){
  const mesh=pieces.find(m=>m.userData.number===id);
  const pos=mesh.geometry.attributes.position,indices=mesh.geometry.index.array;
  const points=[];
  for(let i=0;i<indices.length;i+=3){
    for(let j=0;j<3;j++){
      const a=indices[i+j],b=indices[i+(j+1)%3];
      const y=pos.getY(a),end=pos.getY(b);
      if(y>cut||end<=cut)continue;
      const t=(cut-y)/(end-y);
      points.push([mix(pos.getX(a),pos.getX(b),t),mix(pos.getZ(a),pos.getZ(b),t)]);
    }
  }
  // Preserve the outer convex contour (or inner wall of the tank).
  const ring=outer?points:points.filter(([x,z])=>Math.max(Math.abs(x),Math.abs(z))<92.5);
  ring.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const hull=list=>{
    const out=[];
    for(const p of list){
      while(out.length>1){
        const a=out.at(-2),b=out.at(-1);
        if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>.0001)break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0,-1);
  };
  return hull(ring).concat(hull(ring.reverse()));
}
const reservoir=section(26,224,false),rotor=section(22,109),silica=section(28,298);
const ink=$('#planInk');
function startPlan(){
  if(reduce.matches)return;
  if(!ink.childElementCount){
    const outline=(id,y,offset)=>{
      const ring=section(id,y);
      return 'M'+ring.map(([x,z])=>x.toFixed(2)+' '+(z+offset).toFixed(2)).join('L')+'Z';
    };
    const trace=(path,at,time,style='outline')=>
      `<path class="trace ${style}" pathLength="1" style="--at:${at}s;--time:${time}s" d="${path}"/>`;
    ink.innerHTML=trace(outline(27,320,-95),0,.92)+trace(outline(38,58,95),.39,.95)
      +trace('M0 14a81 81 0 1 1 0 162a81 81 0 1 1 0 -162',.76,.79,'detail')
      +trace('M0 26a69 69 0 1 0 0 138a69 69 0 1 0 0 -138',.99,.72,'detail')
      +`<g class="construction axisLine">
        <path stroke-dasharray="4 3" d="${outline(26,224,-95)}${outline(22,109,-95)}${outline(28,298,-95)}"/>
        <path stroke-dasharray="12 3 2 3" d="M0 -204V204M-105 -95H105M-105 95H105"/>
      </g>`;
  }
  pose='top';yaw=0;pitch=90;panX=panY=0;zoom=1;
  movement=null;
  ink.removeAttribute('hidden');
  container.classList.add('drafting');
  updatePose();invalidate();
}
function stopPlan(tilt=false){
  if(ink.hasAttribute('hidden'))return;
  ink.setAttribute('hidden','');
  container.classList.remove('drafting');
  if(tilt)cameraTo('iso',1600);
}
ink.addEventListener('animationend',e=>{if(e.animationName==='toModel')stopPlan(true)});
function fitPlan(){
  const [x,y]=project(-95,0,-190);
  Object.assign(ink.style,{left:x+'px',top:y+'px',width:190*screenScale+'px',height:380*screenScale+'px'});
}
function construction(){
  const pt=(x,y,z)=>project(x,y,z).map(n=>n.toFixed(2)).join(' ');
  const path=(poly,y)=>'M'+poly.map(([x,z])=>pt(x,y,z-95)).join('L')+'Z';
  const edge=(a,b)=>'M'+pt(...a)+'L'+pt(...b);
  let hidden=path(reservoir,171.1)+path(reservoir,316.1)+path(silica,301.1)+path(rotor,117);
  const cylinder=reservoir.filter(([x,z])=>Math.abs(x)>84||Math.abs(z)>84);
  for(const sign of [-1,1]){
    if(cylinder.length){
      const corner=cylinder.reduce((a,b)=>((b[0]-a[0])*sign-(b[1]-a[1]))>0?b:a);
      hidden+=edge([corner[0],171.1,corner[1]-95],[corner[0],316.1,corner[1]-95]);
    }
    hidden+=edge([sign*89,160,-95],[sign*27,118,-95]);
  }
  let axes=edge([0,62,-95],[0,358,-95]);
  if(pitch>5)axes+=edge([-91,72,95],[91,72,95])+edge([0,72,4],[0,72,186]);
  return '<g fill="none" stroke="#396dc2" stroke-width=".9"><path opacity=".47" stroke-dasharray="4 4" d="'+hidden+'"/><path opacity=".55" stroke-dasharray="12 4 2 4" d="'+axes+'"/></g>';
}
function measurements(){
  const dx=Math.sin(rad(yaw)),dz=Math.cos(rad(yaw));
  const leftX=dz>=0?-95:95,nearX=dx>=0?95:-95,farX=-nearX;
  const front=dz>=0?190:-190,back=-front;
  const distance=32;
  const top=pitch>58;
  const at=(x,z)=>project(x,0,z);
  let lines=construction();
  if(!top){
    const z=dx<0? -190:190;
    lines+=measure(at(leftX,z),project(leftX,331.1,z),-1,distance,'331.1');
  }
  if(!top&&dx<-.28&&dz>.35){
    lines+=measure(project(95,171.1,0),project(95,321.1,0),1,distance,'150');
  }
  const corner=at(nearX,front);
  if(Math.abs(dz)>.19)lines+=measure(corner,at(farX,front),dx<0?1:-1,distance,'190');
  if(Math.abs(dx)>.19||top)lines+=measure(at(nearX,back),corner,dx<0?1:-1,distance,'380');
  return lines;
}
function buildLabels(){
  layers.forEach((l,i)=>{
    const button=document.createElement('button');
    button.className='part';
    button.innerHTML=`<b>${String(i+1).padStart(2,'0')}</b><span>${l.name}</span>${l.extra?'<em>+</em>':''}`;
    button.setAttribute('aria-label',l.name+' 상세'+(l.extra?', 추가 구성 '+l.extra:''));
    button.addEventListener('click',()=>focusPart(i));
    $('#parts').append(button);
    layerControls.push(button);
  });
}
// Alignment guides sit behind the parts so the original silhouettes remain legible.
function guides(){
  const target=$('#guides');
  if(spread<.08||assembly>0||focus!==-1||!labels){target.innerHTML='';return}
  const line=(x,z,h)=>'<path d="M'+project(x,7,z)+'L'+project(x,h,z)+'"/>';
  target.innerHTML='<g stroke="#6388bf" stroke-width="1.25" opacity="'+(.75*spread)+'" stroke-dasharray="5 5">'+
    line(0,-95,321+676*spread)+line(bowlOffset.x,95+bowlOffset.z,42+94*spread)+'</g>';
}
function annotations(){
  guides();
  const visible=step===3&&labels&&spread>.98&&assembly===0&&focus<0;
  const wrap=$('#parts');
  wrap.hidden=!visible;
  let lines=dimensions&&step===0?measurements():'';
  if(visible){
    const tracks=[[],[]];
    const gap=stage?height*.069:45;
    layers.forEach((l,i)=>{
      const [x0,y0,z0]=l.anchor;
      const [x,y]=project(x0+l.group.position.x,y0+7+l.group.position.y,z0+(l.bowl?95:-95)+l.group.position.z);
      let west=[0,2,4,6,7,8].includes(i);
      if(Math.cos(rad(yaw))*bowlOffset.x<Math.sin(rad(yaw))*(190+bowlOffset.z))west=!west;
      tracks[+west].push({x,y,i,west});
    });
    for(const track of tracks){
      track.sort((a,b)=>a.y-b.y);
      let previous=stage?height*.10:89;
      for(const a of track){a.ty=Math.max(previous,a.y);previous=a.ty+gap}
      previous=stage?height*.89:height-113;
      for(const a of track.reverse()){
        a.ty=Math.min(previous,a.ty);previous=a.ty-gap;
        const {x,y,ty,west,i}=a;
        const el=layerControls[i],sign=west?-1:1;
        el.hidden=false;
        const offset=stage?width*.235:Math.min(width*.5-141,Math.max(225,screenScale*405));
        const out=width*.5+sign*offset;
        const tx=west?Math.max(el.offsetWidth+8,out):Math.min(width-el.offsetWidth-8,out);
        el.hidden=y<25||y>height-35||x<10||x>width-10;
        if(el.hidden)continue;
        const end=tx-sign*3;
        const kink=x+sign*Math.min(32,Math.abs(end-x)*.39);
        el.style.left=tx+'px';el.style.top=ty+'px';el.classList.toggle('west',west);
        lines+=`<path d="M${x} ${y} L${kink} ${ty} H${end}" stroke="#6580aa" stroke-width="1" fill="none"/><circle cx="${x}" cy="${y}" r="3" fill="#2c60da" stroke="#fff" stroke-width="1.1"/>`;
      }
    }
  }
  diagram.innerHTML=lines;
}
function request(){
  if(!frameId)frameId=requestAnimationFrame(frame);
}
function invalidate(){
  dirty=true;request();
}
function frame(now){
  frameId=0;
  if(dockStart!==null){
    // Pull the bowl forward and return it to the magnetic stop.
    const t=(now-dockStart)/1000;
    dockDistance=110*(smooth((t-.65)/.86)-smooth((t-2.03)/.63));
    if(t>=2.66)dockStart=null;
    dirty=shadowDirty=true;
  }
  if(movement){
    const m=movement;
    const p=reduce.matches?1:clamp((now-m.time)/m.duration);
    const t=smooth(p);
    yaw=mix(m.startYaw,m.endYaw,t);pitch=mix(m.startPitch,m.endPitch,t);
    panX=mix(m.startX,0,t);panY=mix(m.startY,0,t);
    zoom=mix(m.startZoom,1,t);
    mealFrame=mix(m.startFrame,0,t);
    const opened=mix(m.startSpread,m.endSpread,t);
    const track=mix(m.startTrack,m.endTrack,t);
    const joined=mix(m.startAssembly,m.endAssembly,p);
    if(track!==bowlTrack){bowlTrack=track;shadowDirty=true}
    if(opened!==spread){spread=opened;shadowDirty=true}
    if(joined!==assembly){assembly=joined;shadowDirty=true}
    if(p===1){
      movement=null;
      if(m.thenAssemble)cameraTo('iso',2000);
      else if(step===4)feedStart=now;
    }
    dirty=true;
  }
  if(feedStart!==null){
    const time=reduce.matches?feeding.duration:Math.min((now-feedStart)/1000,feeding.duration);
    const framing=smooth(time/1.15);
    if(framing!==mealFrame){mealFrame=framing;dirty=true}
    yaw=mix(baseViews.iso[0],feeding.yaw,mealFrame);
    pitch=mix(baseViews.iso[1],feeding.pitch,mealFrame);
    if(feeding.update(time))shadowDirty=dirty=true;
    if(time===feeding.duration){
      feedStart=null;
      stage?.notify('meal-end');
    }
  }
  if(dirty){
    arrange();capture();
    if(step!==4){
      if(!ink.hasAttribute('hidden'))fitPlan();
      annotations();
      const z=Math.round(zoom*100);
      $('#scale').textContent=z+'%';
      $('#minusBtn').disabled=z<=60;
      $('#plusBtn').disabled=z>=350;
    }
    dirty=false;
  }
  const p=wipe?(reduce.matches?1:smooth((now-wipe.time)/wipe.duration)):0;
  u.sweep.value=+!!wipe;
  const {left,right}=productBounds;
  u.split.value=mix(Math.max(-8,left-12),Math.min(width+8,right+12),p)/width;
  if(step!==4){
    const drawing=mix(u.lineA.value,u.lineB.value,p);
    $('#paper').style.opacity=drawing;
    diagram.style.opacity=step===0?drawing:1;
  }
  renderer.render(quadScene,screenCamera);
  if(step===4)feeding.draw(renderer,camera);
  if(wipe&&p===1)wipe=null;
  if(wipe||movement||feedStart!==null||dockStart!==null)request();
}
function cameraTo(name,duration=570){
  stopPlan();
  pose=name;
  let [angle,elevation]=baseViews[name];
  const exploded=step===3;
  if(name==='iso'&&exploded){angle=-36;elevation=11}
  // Front and rear projections would otherwise place the bowl over the base.
  const track=exploded&&focus<0 ? ({front:235,rear:-235}[name]||0) : 0;
  const delta=((angle-yaw)%360+540)%360-180;
  movement={time:performance.now(),duration,startYaw:yaw,endYaw:yaw+delta,
    startPitch:pitch,endPitch:elevation,startX:panX,startY:panY,startZoom:zoom,
    startTrack:bowlTrack,endTrack:track,startSpread:spread,endSpread:+(step>=3),
    startAssembly:assembly,endAssembly:+(step===4),startFrame:mealFrame};
  updatePose();request();
}
function updatePose(){
  const active=$('[data-angle="'+pose+'"]');
  $('#preset span').textContent=active?active.textContent:'자유 시점';
  for(const b of all('[data-angle]'))b.setAttribute('aria-pressed',String(active===b));
}
function focusPart(index){
  focus=index;
  info.hidden=index<0;
  if(index>=0){
    pitch=[1,4].includes(index)?18:36;
    yaw=-36;pose='free';updatePose();
    const l=layers[index];
    info.querySelector('small').textContent='PART '+String(index+1).padStart(2,'0');
    info.querySelector('h2').textContent=l.name;
    info.querySelector('p').textContent=l.detail;
    info.querySelector('footer').hidden=!l.extra;
    info.querySelector('footer span').textContent=l.extra;
    $('#closePart').focus({preventScroll:true});
  }
  else if(step===3){pitch=11;yaw=-36;pose='iso';bowlTrack=0;updatePose()}
  layers.forEach((layer,i)=>layer.group.visible=index<0||index===i);
  shadowDirty=true;
  zoom=1;panX=panY=0;
  invalidate();
}
function updateUI(){
  document.body.dataset.step=step;
  document.body.dataset.finish=step>=2?finish:'';
  $('#prev').disabled=step===0;$('#next').disabled=step===4;
  $('#next').setAttribute('aria-label',$('#next').title=step===3?'재조립 장면 보기':'다음 단계');
  canvas.setAttribute('aria-label',step===4?'급식기가 조립되고 고양이가 다가와 사료 위로 고개를 숙입니다. '+returnHint:viewLabel);
  for(const b of all('#steps button')){
    if(+b.dataset.step===step)b.setAttribute('aria-current','step');
    else b.removeAttribute('aria-current');
  }
  mats.hidden=step!==2;
  for(const b of all('#materials button'))b.setAttribute('aria-pressed',String(b.dataset.finish===finish));
  const annotation=$('#annotate');
  annotation.hidden=step!==0&&step!==3;
  annotation.setAttribute('aria-pressed',String(step===0?dimensions:labels));
  annotation.setAttribute('aria-label',annotation.title=step===0?'치수 표시':'부품명 표시');
  annotation.querySelector('use').setAttribute('href',step===0?'#ruler':'#tag');
  $('#units').hidden=step!==0||!dimensions;
  $('#announce').textContent=stageNames[step]+(step===2?' · '+$('#materials [aria-pressed=true]').textContent:'')+(step===4?'. '+returnHint:'');
  $('[data-angle=top]').disabled=step===3;
}
function moveTo(next,choice=finish){
  if(next<0||next>=stageNames.length||(step===next&&choice===finish))return;
  const old=step;
  if(old===4){
    feedStart=null;
    feeding.update(0);shadowDirty=true;
  }
  stopPlan(next===1||next===2);
  if(focus>=0)focusPart(-1);
  step=next;finish=choice;
  if(step===4){
    if(!feeding){
      feeding=makeFeeding(T,scene,feederCoat,profile.depthTexture,u.resolution.value);
      if(!feederCoat.naturalWidth)feederCoat.addEventListener('load',invalidate,{once:true});
    }
    closeMenu();
    drag=null;
    wipe=null;mode=finish;
    if(old!==3){
      // A direct jump to 05 starts from the same complete exploded pose.
      yaw=-36;pitch=11;zoom=1;panX=panY=bowlTrack=assembly=0;
      spread=1;shadowDirty=true;
    }
    if(old===3&&(spread<1||assembly>0)&&movement)movement.thenAssemble=true;
    else cameraTo('iso',2000);
    updateUI();canvas.focus({preventScroll:true});invalidate();
    return;
  }
  const target=step===0?'draft':step===1?'clay':finish;
  const running=wipe;
  if(mode!==target){
    const duration=old===step?850:2000;
    const from=running && performance.now()-running.time<running.duration*.5?running.from:mode;
    wipe=from===target?null:{from,to:target,time:performance.now(),duration};
    mode=target;
  }
  if(old>=3||step===3)cameraTo('iso',2000);
  updateUI();invalidate();
}
function movingParts(){
  return movement&&(movement.startSpread!==movement.endSpread||movement.startAssembly!==movement.endAssembly);
}
function setZoom(n){
  stopPlan();
  if(!movingParts())movement=null;
  zoom=clamp(n,.6,3.5);
  invalidate();
}
function reset(){
  if(focus>=0)focusPart(-1);
  cameraTo('iso');
}
function closeMenu(){
  $('#choices').hidden=true;
  $('#preset').setAttribute('aria-expanded','false');
}
$('#next').onclick=()=>moveTo(step+1);
$('#prev').onclick=()=>moveTo(step-1);
all('#steps button').forEach(b=>b.onclick=()=>{
  if(step===0&&+b.dataset.step===0&&!movement&&!wipe&&ink.hasAttribute('hidden'))startPlan();
  else moveTo(+b.dataset.step);
});
all('#materials button').forEach(b=>b.onclick=()=>moveTo(2,b.dataset.finish));
$('#reset').onclick=reset;
$('#minusBtn').onclick=()=>setZoom(zoom-.2);
$('#plusBtn').onclick=()=>setZoom(zoom+.2);
$('#scale').onclick=()=>{panX=panY=0;setZoom(1)};
$('#closePart').onclick=()=>focusPart(-1);
$('#annotate').onclick=()=>{
  if(step===0)dimensions=!dimensions;
  else {if(focus>=0)focusPart(-1);labels=!labels}
  updateUI();invalidate();
};
$('#preset').onclick=()=>{
  $('#choices').hidden=!$('#choices').hidden;
  $('#preset').setAttribute('aria-expanded',String(!$('#choices').hidden));
};
for(const b of all('[data-angle]'))b.onclick=()=>{
  closeMenu();cameraTo(b.dataset.angle);$('#preset').focus({preventScroll:true});
};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.perspective'))closeMenu()});
const fullscreen=$('#fullscreen');
if(!document.fullscreenEnabled)fullscreen.hidden=true;
fullscreen.onclick=async()=>{
  if(document.fullscreenElement)await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
};
document.addEventListener('fullscreenchange',()=>{
  const active=!!document.fullscreenElement;
  fullscreen.setAttribute('aria-label',fullscreen.title=active?'전체 화면 종료':'전체 화면');
  fullscreen.querySelector('use').setAttribute('href',active?'#shrink':'#expand');
});
window.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey||e.defaultPrevented)return;
  if(step===4){
    if(!e.repeat&&(e.key==='ArrowLeft'||e.key==='Escape')){
      e.preventDefault();moveTo(3);
    }
    return;
  }
  if(e.key==='Escape'){if(!$('#choices').hidden)closeMenu();else if(focus>=0)focusPart(-1);return}
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    e.preventDefault();closeMenu();if(!e.repeat)moveTo(step+(e.key==='ArrowRight'?1:-1));
  }
  if(e.key==='+'||e.key==='=')setZoom(zoom+.2);
  if(e.key==='-')setZoom(zoom-.2);
  if(e.key==='0')reset();
});
let drag=null;
canvas.addEventListener('click',()=>{if(!stage&&step===4)moveTo(3)});
canvas.addEventListener('pointerdown',e=>{
  if(step===4||drag||(e.button!==0&&e.button!==2))return;
  stopPlan();
  canvas.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY};
});
canvas.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  drag.x=e.clientX;drag.y=e.clientY;
  if(movingParts())return;
  movement=null;
  if(e.shiftKey||e.buttons===2){
    panX=clamp(panX+dx,-width*.42,width*.42);
    panY=clamp(panY+dy,-height*.4,height*.4);
  }else{
    yaw+=dx*.35;pitch=clamp(pitch+dy*.31,0,step===3?55:90);
    pose='free';updatePose();
  }
  invalidate();
});
canvas.addEventListener('lostpointercapture',()=>{drag=null});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  if(step!==4)setZoom(zoom*Math.exp(-e.deltaY*(e.deltaMode ? .05 : .0018)));
},{passive:false});
canvas.addEventListener('dblclick',()=>{if(step!==4)reset()});
canvas.addEventListener('webglcontextrestored',()=>{shadowDirty=true;invalidate()});
window.addEventListener('resize',resize);
buildLabels();updateUI();updatePose();resize();
if(stage){
  const stopDock=()=>{
    dockStart=null;
    if(dockDistance){dockDistance=0;shadowDirty=true;invalidate()}
  };
  stage.connect(({feed,mood})=>{
    const next=Number(feed);
    if(!Number.isInteger(next)||next<0||next>4||!['warm','modern','blue'].includes(mood))return;
    stopDock();
    moveTo(next,mood);
    if(next===0)startPlan();
    if(next===1&&!reduce.matches){dockStart=performance.now();request()}
  },()=>{
    stopDock();
    stopPlan();
    if(step===4)moveTo(3);
  });
}else startPlan();
$('#status').hidden=true;
})().catch(error=>{
  console.error(error);
  const status=document.querySelector('#status');
  status.hidden=false;
  status.textContent='모델을 열 수 없습니다. WebGL과 압축 해제를 지원하는 최신 브라우저로 열어 주세요.';
});
