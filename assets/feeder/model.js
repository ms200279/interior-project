'use strict';
// Millimetres, Y up. Local +Z points from the feeder towards the bowl.
// The numbered bodies are the original STEP solids from the apartment GLB.
// All other meshes are illustrative internals, not manufacturing specifications.
async function makeFeeder(T,scene){
  const layers=[], pieces=[];
  function layer(name,ids,lift,anchor,detail,extra='',bowl=false){
    const group=new T.Group();
    group.name=name;
    scene.add(group);
    layers.push({name,ids,group,lift,anchor,detail,extra,bowl});
    return group;
  }
  const lid=layer('밀폐 덮개',[27,28],676,[0,318,0],
    '뚜껑 아래의 제습제 수납부가 저장통 안쪽으로 들어갑니다.','밀폐 패킹');
  layer('사료 저장통',[26],601,[0,237,0],
    '높이 150 mm의 반투명 저장통입니다. 앞뒤 어느 쪽에서도 사료 잔량을 확인할 수 있습니다.');
  layer('호퍼',[24],536,[0,138,0],
    '저장통 바닥의 경사면이 사료를 가운데 배출구로 모읍니다.');
  layer('배식 챔버',[25],436,[0,129,0],
    '호퍼를 아래에서 받치고 사료가 회전판을 통과하는 공간을 감쌉니다.');
  const drive=layer('회전판과 모터',[22],368,[0,90,-8],
    '중앙의 회전판 아래에 기어와 모터를 배치했습니다. 모터의 회전이 두 기어를 거쳐 회전판으로 전달됩니다.','구동 모터, 감속 기어, 축');
  layer('배출구',[21,23],255,[0,82,50],
    '배식부에서 나온 사료가 경사진 통로를 따라 앞쪽 밥그릇으로 이동합니다.');
  const board=layer('제어 기판',[5,10,11,12,13,14,15,16,17,18,19],195,[0,31,-51],
    '모터를 제어하는 기판과 뒤쪽의 전원 접점입니다. 원본 기판의 빈 면에 전자 부품을 배치했습니다.','제어 칩, 커넥터, 수동 소자');
  const housing=layer('본체 하우징',[0,7,8,9],94,[0,32,0],
    '분리형 밥그릇과 맞닿는 면 안쪽에 자석 한 쌍이 있습니다. 측면에는 상태 표시등이 있습니다.','도킹 자석');
  layer('하부 받침',[1,2,3,4,6,20],0,[0,5,0],
    '본체 아래쪽을 닫는 하판과 네 개의 체결 나사입니다.');
  const bowl=layer('분리형 밥그릇',[38],94,[5,40,0],
    '본체에서 앞으로 분리됩니다. 서로 마주 보는 두 쌍의 자석이 밥그릇의 위치를 잡습니다.','도킹 자석',true);
  layer('밥그릇 하판',[39],0,[5,0,0],
    '밥그릇 하부를 닫는 분리형 받침입니다. 본체와 같은 높이로 바닥에 놓입니다.','',true);

  const bytes=Uint8Array.from(atob(feederData),ch=>ch.charCodeAt(0));
  const raw=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  let cursor=0;
  function read(Type,count){
    const arr=new Type(raw,cursor,count);
    cursor+=(arr.byteLength+3)&~3;
    return arr;
  }
  function add(group,geometry,finish,x=0,y=0,z=0,number=null){
    const mesh=new T.Mesh(geometry,null);
    mesh.position.set(x,y,z);
    mesh.castShadow=finish!=='glass';
    mesh.receiveShadow=true;
    mesh.name=number===null?finish:'CAD '+number;
    mesh.userData={finish,number};
    // Different surface codes let the drawing show seams between coplanar bodies.
    const code=number===26?127:((number??(pieces.length+42))*61)%210+22;
    const codes=new Uint8Array(geometry.attributes.position.count).fill(code);
    geometry.setAttribute('surface',new T.BufferAttribute(codes,1,true));
    group.add(mesh);
    pieces.push(mesh);
    return mesh;
  }
  const looks={
    0:'veneer',5:'pcb',6:'base',7:'lamp',8:'lamp',9:'lamp',10:'socket',16:'socket',
    20:'rubber',21:'veneer',22:'steel',23:'base',24:'crosscut',25:'band',26:'glass',
    27:'crosscut',28:'base',38:'bowl',39:'base'
  };
  for(const [id,z,vertices,count] of feederParts){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(read(Float32Array,3*vertices),3));
    geometry.setAttribute('normal',new T.BufferAttribute(read(Float32Array,3*vertices),3));
    geometry.setIndex(new T.BufferAttribute(read(Uint16Array,count),1));
    geometry.scale(1000,1000,1000);
    const layer=layers.find(l=>l.ids.includes(id));
    const material=looks[id]||(id>10?'brass':'steel');
    add(layer.group,geometry,material,0,7,z,id);
  }
  if(cursor!==raw.byteLength)throw Error('CAD 데이터의 길이가 맞지 않습니다.');

  // New parts are positioned inside the original shell, with the same origin as CAD 0.
  function box(group,m,x,y,z,w,h,d){
    return add(group,new T.BoxGeometry(w,h,d),m,x,7+y,z-95);
  }
  function cyl(group,m,x,y,z,r,h,axis='y'){
    const o=add(group,new T.CylinderGeometry(r,r,h,48),m,x,7+y,z-95);
    if(axis==='z')o.rotation.x=Math.PI/2;
    if(axis==='x')o.rotation.z=Math.PI/2;
    return o;
  }
  // Vertical motor, end caps, and an offset two-gear reduction below CAD 22.
  cyl(drive,'steel',0,69,-34,16,35);
  for(const y of [52,86])cyl(drive,'satin',0,y,-34,16.6,3);
  cyl(drive,'socket',0,89,-34,11,3);
  cyl(drive,'steel',0,95,-34,3,10);
  cyl(drive,'brass',0,100,0,4,14);
  cyl(drive,'satin',0,90,0,8,5);
  for(const x of [-7,7])box(drive,'brass',x,51,-38,3,5,3);
  function gear(z,r,teeth,phase){
    const shape=new T.Shape();
    for(let i=0;i<teeth;i++){
      for(const [t,k] of [[0,-1.05],[.17,-1.05],[.31,1.05],[.65,1.05],[.8,-1.05]]){
        const a=(i+t+phase)*Math.PI*2/teeth;
        const x=(r+k)*Math.cos(a),y=(r+k)*Math.sin(a);
        if(!i&&!t)shape.moveTo(x,y);else shape.lineTo(x,y);
      }
    }
    shape.closePath();
    function bore(x,y,radius){
      const hole=new T.Path();
      hole.absarc(x,y,radius,0,Math.PI*2,true);
      shape.holes.push(hole);
    }
    bore(0,0,r>15?4:3);
    if(r>15)for(let i=0;i<6;i++)bore(13*Math.cos(i*Math.PI/3),13*Math.sin(i*Math.PI/3),4);
    const g=new T.ExtrudeGeometry(shape,{depth:6,bevelSize:.25,bevelThickness:.25,bevelSegments:2,curveSegments:12});
    add(drive,g,'brass',0,100,z-95).rotation.x=-Math.PI/2;
  }
  gear(-34,10,15,0);
  gear(0,24,36,.25);
  // Populate the bare 85 × 60 mm board. Y=26.5 is its upper face.
  box(board,'socket',-8,28.2,-50,21,3.4,19);
  box(board,'chip',-8,30,-50,17,.4,15);
  for(let i=-5;i<=5;i++)for(const s of [-1,1]){
    box(board,'steel',-8+1.55*i,27.2,-50+s*10.7,.75,1.1,3.4);
    box(board,'steel',-8+s*11.5,27.2,-50+1.5*i,3.4,1.1,.75);
  }
  for(const z of [-68,-55,-42]){
    cyl(board,'socket',30,32,z,5,11);
    cyl(board,'steel',30,37.6,z,4.5,.4);
  }
  for(const z of [-64,-34]){
    box(board,'ceramic',-31,30,z,13,7,9);
    for(let i=0;i<4;i++)box(board,'brass',-35.5+i*3,34,z,1,4,1);
  }
  for(let i=0;i<7;i++){
    box(board,'satin',11,27.5,-70+i*6,6,2,3);
    for(const x of [8,14])box(board,'steel',x,27.5,-70+i*6,1,2.1,3);
  }
  for(let i=0;i<5;i++){
    box(board,'trace',-5+i*2,26.59,-33,.55,.15,11-i);
    box(board,'trace',-15+i*2,26.59,-28-i,20,.15,.5);
  }
  // Thin metal discs sit against the inside of each 3 mm front/rear wall.
  for(const x of [-55,55]){
    cyl(housing,'magnet',x,38,89,10,4,'z');
    cyl(bowl,'magnet',x,38,101,10,4,'z');
  }
  const outline=new T.Shape(),w=87,r=37;
  outline.moveTo(-w+r,-w);
  outline.lineTo(w-r,-w);outline.quadraticCurveTo(w,-w,w,-w+r);
  outline.lineTo(w,w-r);outline.quadraticCurveTo(w,w,w-r,w);
  outline.lineTo(-w+r,w);outline.quadraticCurveTo(-w,w,-w,w-r);
  outline.lineTo(-w,-w+r);outline.quadraticCurveTo(-w,-w,-w+r,-w);
  const gasket=new T.CatmullRomCurve3(outline.getPoints(16).slice(0,-1).map(p=>new T.Vector3(p.x,0,p.y)),true);
  add(lid,new T.TubeGeometry(gasket,128,1.1,8,true),'rubber',0,315.2,-95);
  for(const p of pieces){
    const data=p.userData;
    data.startY=p.position.y;
    if(data.finish==='magnet')data.lift=50;
    if(data.number===28)data.lift=-24;
    if(p.parent===lid&&data.finish==='rubber')data.lift=-13;
    if(data.number===22)data.lift=17;
    if(data.number>=1&&data.number<=4)data.lift=32;
  }
  return {layers,pieces};
}

function makeStudio(T,renderer,scene){
  const studio=new T.Scene();
  studio.background=new T.Color(0x707885);
  const plane=new T.PlaneGeometry(1,1);
  function softbox(x,y,z,w,h,strength,color=0xffffff){
    const m=new T.MeshBasicMaterial({side:T.DoubleSide,color});
    m.color.multiplyScalar(strength);
    const p=new T.Mesh(plane,m);
    p.position.set(x,y,z);p.scale.set(w,h,1);p.lookAt(0,0,0);studio.add(p);
  }
  softbox(-3,4,4,3,6,2.9,0xfff6ec);
  softbox(4,2,1,1.4,6,3.2);
  softbox(-2,1,-4,2,6,4.3,0xe2f2ff);
  softbox(1,-3,2,8,6,.65,0xfff4e3);
  softbox(0,6,0,7,5,2.2);
  softbox(-3,1,-1,.66,6,.06);
  const pmrem=new T.PMREMGenerator(renderer);
  scene.environment=pmrem.fromScene(studio,0,0.1,20).texture;
  pmrem.dispose();plane.dispose();
  studio.children.forEach(p=>p.material.dispose());
  const key=new T.DirectionalLight(0xfff9f1,2.75);
  key.position.set(-420,680,360);
  key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);
  key.shadow.normalBias=.48;key.shadow.bias=-.00012;key.shadow.radius=3;
  Object.assign(key.shadow.camera,{left:-360,right:360,bottom:-430,top:430,near:10,far:1600});
  scene.add(key,key.target);
  const fill=new T.DirectionalLight(0xe6f1ff,.36);
  fill.position.set(2,1.5,-3);
  scene.add(fill);
  return key;
}

function makeFinishes(T){
  const mat=(color,roughness=.53,metalness=0,envMapIntensity=.6)=>new T.MeshStandardMaterial({color,roughness,metalness,envMapIntensity});
  const common={
    steel:mat(0xb0bbc4,.27,.88,1.15),brass:mat(0xc79347,.32,.79,1.15),socket:mat(0x292e35,.42),
    pcb:mat(0x165858,.44,.2),trace:mat(0x96b78e,.43,.5),ceramic:mat(0xeae8e0),chip:mat(0x434c53,.68),
    rubber:mat(0x32363a,.85),satin:mat(0x525d68,.34,.6),magnet:mat(0xb8c1c8,.21,.9,1.2),
    lamp:new T.MeshStandardMaterial({color:0xf4faff,emissive:0x6ecaff,emissiveIntensity:.8})
  };
  function resin(tint,opacity){
    const m=new T.MeshPhysicalMaterial({color:tint,transparent:true,opacity,roughness:.24,metalness:.06,
      depthWrite:false,side:T.DoubleSide,clearcoat:1,clearcoatRoughness:.14,envMapIntensity:.87});
    m.onBeforeCompile=s=>{
      s.vertexShader='varying vec3 shell;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nshell=position;');
      s.fragmentShader='varying vec3 shell;\n'+s.fragmentShader;
      s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
        float grazing=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
        float panel=1.-smoothstep(.02,.23,abs(normal.x+.37));
        float rim=smoothstep(.67,.84,abs(normal.x));
        float height=clamp((shell.y-164.)/150.,0.,1.);
        outgoingLight*=.74+.29*height;
        outgoingLight+=vec3(1.,.98,.95)*(.58*panel+.55*rim+.28*grazing);
        diffuseColor.a=mix(diffuseColor.a,.89,grazing)+.065*panel;
        #include <opaque_fragment>`);
    };
    return m;
  }
  // Use model-space grain so end grain and face grain meet continuously around the fillets.
  function timber(a,b,vertical){
    const m=mat(0xffffff,.48,0,.52);
    m.customProgramCacheKey=()=>vertical?'oakV':'oakH';
    m.onBeforeCompile=s=>{
      s.uniforms.dark={value:new T.Color(a)};
      s.uniforms.light={value:new T.Color(b)};
      s.vertexShader='varying vec3 pos;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npos=position;');
      s.fragmentShader=`varying vec3 pos;
      uniform vec3 dark,light;
      float hash2(vec2 p){vec3 p3=fract(p.xyx*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
      float nv(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash2(i),hash2(i+vec2(1.,0.)),f.x),mix(hash2(i+vec2(0.,1.)),hash2(i+1.),f.x),f.y);}\n`+s.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 q=${vertical?'pos.xyz':'pos.yxz'};
        vec2 uv=vec2(q.x+q.z*.74,q.y);
        float arc=length(q.xz-vec2(-183.,-227.));
        float knots=nv(uv*vec2(.052,.014));
        float grain=arc+1.8*knots+.58*nv(uv*.044);
        float fine=nv(vec2(grain*2.2,q.y*.05));
        float rings=sin(2.3*grain+3.8*nv(uv*.051))*(1.-smoothstep(.8,2.5,fwidth(grain)));
        float pigment=.26+.071*rings+.46*nv(vec2(grain*.37,q.y*.009))+.29*(fine-.5)-.31*pow(fine,5.);
        pigment+=.09*(nv(uv*vec2(2.9,.35))-.5);
        float baseShade=.73+.27*smoothstep(.0,33.,pos.y);
        diffuseColor.rgb*=mix(dark,light,clamp(pigment,0.,1.))*baseShade;`);
    };
    return m;
  }
  const clay=mat(0xd6d8da,.69,0,.46), chalk=mat(0xd7dcdd,.45), porcelain=mat(0xf1f0e9,.27);
  return {
    clay:{body:clay,glass:resin(0xc3cdd4,.46)},
    warm:{...common,veneer:timber(0x98623a,0xeab983,true),crosscut:timber(0x9e683a,0xeab57e,false),
      bowl:timber(0xa26c3d,0xeac395,false),glass:resin(0xb0a390,.29),band:mat(0x704e3b,.6),base:mat(0x4d352b,.54)},
    modern:{...common,veneer:timber(0x302827,0x5a504c,true),crosscut:timber(0x332c2b,0x524640,false),
      bowl:timber(0x383130,0x544d49,false),glass:resin(0x625d5f,.34),band:mat(0x272627,.42,.22),base:mat(0x1e1f22,.64)},
    blue:{...common,veneer:chalk,crosscut:mat(0xebece9,.42),bowl:porcelain,
      glass:resin(0x9ab8ce,.25),band:mat(0x25579b,.48),base:mat(0x193968,.42)}
  };
}
