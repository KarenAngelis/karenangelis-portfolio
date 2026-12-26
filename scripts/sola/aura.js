import {logoControl,saveControl} from '../../web/demos/studio/logo.js';
import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
const $ = s => document.querySelector(s);
const canvas = $('canvas');
const stage = $('.stage');
const level = $('#intensity');
const swatches = [...document.querySelectorAll('.finishes button')];
let day = false, finish = 0, angle = .55;
function fallback() {
  for(const el of [canvas,$('.stage span'),$('#controls')]) el.hidden=true;
  $('.stage img').hidden=$('#fallback').hidden=false;
}

function init(){
  // Only redraw when the user changes a material, the camera or the lighting.
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  const camera=new T.PerspectiveCamera(34,1,.1,60);
  const scene=new T.Scene();
  const room=new RoomEnvironment();
  const pmrem=new T.PMREMGenerator(renderer);
  scene.environment=pmrem.fromScene(room,.04).texture;
  room.dispose(); pmrem.dispose();
  const glaze=new T.MeshStandardMaterial({roughness:.23,metalness:.22});
  const clay=new T.MeshStandardMaterial({roughness:.61});
  const brass=new T.MeshStandardMaterial({color:0xfad690,metalness:.86,roughness:.25});
  const diffuser=new T.MeshStandardMaterial({color:0xffe3bb,emissive:0xffac4e});
  const plaster=new T.MeshStandardMaterial({color:0x947463,roughness:.94});
  const wood=new T.MeshStandardMaterial({color:0x94542d,roughness:.59});
  const lamp=new T.Group();
  scene.add(lamp);
  function part(geo,mat,y,parent=lamp){
    const obj=new T.Mesh(geo,mat);
    obj.position.y=y;
    parent.add(obj);
    return obj;
  }
  function cylinder(a,b,h){return new T.CylinderGeometry(a,b,h,96);}
  part(cylinder(.67,.66,.09),brass,.055);
  part(cylinder(.435,.65,1.36),clay,.78);
  const ribs=new T.InstancedMesh(new T.CylinderGeometry(.039,.056,1.37,12),clay,56);
  const dummy=new T.Object3D();
  for(let i=0;i<56;i++){
    const a=2*Math.PI*i/56;
    dummy.position.set(.534*Math.sin(a),.78,.534*Math.cos(a));
    dummy.rotation.order='YXZ';
    dummy.rotation.set(-.157,a,0);
    dummy.updateMatrix();ribs.setMatrixAt(i,dummy.matrix);
  }
  lamp.add(ribs);
  part(cylinder(.45,.45,.06),brass,1.48);
  part(cylinder(.1,.1,1.4),brass,2.17);
  const orb=part(new T.SphereGeometry(.685,64,40),diffuser,2.49);
  orb.scale.y=.84;
  const profile=[[1.6,2.48],[1.615,2.49],[1.61,2.6]];
  for(let i=1;i<=48;i++){
    const a=i/48*Math.PI/2;
    profile.push([1.61*Math.cos(a),2.6+1.23*Math.sin(a)]);
  }
  glaze.side=T.DoubleSide;
  part(new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),128),glaze,0);
  part(new T.TorusGeometry(1.59,.025,12,112),brass,2.48).rotation.x=Math.PI/2;
  const chain=part(cylinder(.009,.009,.88),brass,2.06);
  chain.position.x=1.06;
  part(new T.SphereGeometry(.071,24,18),brass,1.6).position.x=1.06;
  part(cylinder(.085,.085,.08),brass,3.84);
  part(cylinder(3.14,3.14,.29),wood,-.15,scene);
  part(cylinder(2.2,2.2,3),wood,-1.8,scene);
  const wall=part(new T.PlaneGeometry(40,30),plaster,2,scene);
  wall.position.z=-3.6;
  const sun=new T.DirectionalLight(0xfff0d9,1);
  sun.position.set(-4,7,4);scene.add(sun);
  const bulb=new T.PointLight(0xffae54,12);
  bulb.position.set(0,2.03,0);scene.add(bulb);
  const bounce=new T.PointLight(0xffac4e,5);
  bounce.position.set(0,1.93,-1.55);scene.add(bounce);
  const rim=new T.DirectionalLight(0xffc684,1.4);
  rim.position.set(3,3,-2);scene.add(rim);
  const shadow=new T.MeshBasicMaterial({color:0x30130c,transparent:true,opacity:.11,depthWrite:false});
  for(let j=0;j<12;j++) part(cylinder(.68+j*.034,.68+j*.034,.001),shadow,.0004*j,scene);
  function draw(){
    const value=Number(level.value)/100;
    const shade=swatches[finish];
    for(const s of swatches)s.setAttribute('aria-pressed',String(s===shade));
    $('#finish').textContent=shade.getAttribute('aria-label');
    $('#amount').textContent=level.value+'%';
    $('#day').setAttribute('aria-pressed',String(day));
    $('#night').setAttribute('aria-pressed',String(!day));
    glaze.color.set(shade.style.getPropertyValue('--paint'));
    clay.color.copy(glaze.color);
    lamp.rotation.y=angle;
    scene.environmentIntensity=day?1.18:.38;
    sun.intensity=day?2.1:.34;
    rim.intensity=day?1.2:.68;
    bulb.intensity=value*13;
    bounce.intensity=value*14;
    diffuser.emissiveIntensity=value*4;
    camera.position.set(0,2.88,8.4);
    camera.lookAt(0,1.95,0);
    renderer.render(scene,camera);
  }
  const decal=new T.MeshBasicMaterial({transparent:true,depthWrite:false});
  const patch=part(new T.CylinderGeometry(.55,.67,.66,64,1,true,-1.02,2.04),decal,.76);
  patch.visible=false;
  const resetLogo=logoControl($('#logo'),image=>{
    decal.map?.dispose();
    decal.map=image ? new T.CanvasTexture(image) : null;
    if(decal.map) decal.map.colorSpace=T.SRGBColorSpace;
    decal.needsUpdate=true;
    patch.visible=Boolean(image);
    angle=0;
    draw();
  });
  saveControl($('#logo'),canvas,draw,'aura');
  level.oninput=draw;
  swatches.forEach((button,i)=>button.onclick=()=>{finish=i;draw();});
  $('#day').onclick=()=>{day=true;draw();};
  $('#night').onclick=()=>{day=false;draw();};
  $('#reset').onclick=()=>{resetLogo();finish=0;day=false;level.value='75';angle=.55;draw();};
  let x=null;
  canvas.onpointerdown=e=>{x=e.clientX;canvas.setPointerCapture(e.pointerId);};
  canvas.onlostpointercapture=()=>{x=null;};
  canvas.onpointermove=e=>{
    if(x===null)return;
    angle+=(e.clientX-x)*.014;x=e.clientX;draw();
  };
  canvas.onkeydown=e=>{
    if(['ArrowRight','ArrowLeft'].includes(e.key)){
      e.preventDefault(); angle+=e.key==='ArrowLeft'?-.25:.25; draw();
    }
  };
  function resize(){
    const ratio=Math.min(devicePixelRatio,1.7);
    renderer.setSize(stage.clientWidth*ratio,stage.clientHeight*ratio,false);
    camera.aspect=stage.clientWidth/stage.clientHeight;
    camera.updateProjectionMatrix();draw();
  }
  const observer = new ResizeObserver(resize);
  canvas.addEventListener('webglcontextlost',()=>{
    observer.disconnect();
    fallback();
  });
  canvas.hidden=$('.stage span').hidden=$('#controls').hidden=false;
  $('.stage img').hidden=$('#fallback').hidden=true;
  observer.observe(stage);
  resize();
}
try{init();}catch{fallback();}
