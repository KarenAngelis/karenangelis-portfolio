import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

export function product(canvas, model) {
  const perfume=model==='perfume', mug=model==='caneca';
  const renderer = new T.WebGLRenderer({canvas, alpha:true, antialias:true, preserveDrawingBuffer:true});
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(32,1,.1,60);
  const environment = new RoomEnvironment();
  const generator = new T.PMREMGenerator(renderer);
  scene.environment = generator.fromScene(environment,.05).texture;
  generator.dispose();
  environment.dispose();
  const group = new T.Group();
  scene.add(group);
  const material = (color,metalness,roughness) => new T.MeshStandardMaterial({color,metalness,roughness});
  const paint = material(0xffffff,.36,.23);
  const metal = material(0xffdfac,.93,.18);
  const dark = material(0x211c28,.08,.59);
  const inset = material(0xffffff,.65,.26);
  function add(geometry,finish,x,y,z,parent=group) {
    const object = new T.Mesh(geometry,finish);
    object.position.set(x,y,z);
    parent.add(object);
    return object;
  }
  const box = (x,y,z,r)=>new RoundedBoxGeometry(x,y,z,5,r);
  const cylinder = (radius,height)=>new T.CylinderGeometry(radius,radius,height,96);
  const label = document.createElement('canvas');
  label.width=1024;
  label.height=512;
  const texture = new T.CanvasTexture(label);
  texture.colorSpace=T.SRGBColorSpace;
  const lettering = new T.MeshBasicMaterial({map:texture,transparent:true});
  if (mug) {
    const profile=[[0,-1.61],[1.18,-1.61],[1.32,-1.57],[1.39,-1.44],[1.39,1.46],[1.37,1.52],[1.32,1.54],[1.27,1.52],[1.25,1.46],[1.25,-1.24],[1.16,-1.36],[0,-1.36]];
    add(new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),128),paint,0,0,0);
    const handle=new T.TorusGeometry(.88,.17,24,64,Math.PI);
    const grip=add(handle,paint,1.31,0,0);
    grip.rotation.z=-Math.PI/2;
    grip.scale.y=1.15;
    add(new T.CylinderGeometry(1.397,1.397,1.12,64,1,true,-.8,1.6),lettering,0,.02,0);
    group.position.x=-.31;
  } else if (perfume) {
    add(box(2.45,2.7,1.34,.27),paint,0,-.45,0);
    add(box(2.27,.13,1.2,.06),metal,0,-1.76,0);
    add(cylinder(.46,.35),metal,0,1,0);
    add(cylinder(.58,.12),dark,0,1.2,0);
    add(cylinder(.66,.72),inset,0,1.61,0);
    for(let i=0;i<60;i++) {
      const t=i*Math.PI/30;
      add(cylinder(.022,.7),metal,.657*Math.cos(t),1.61,.657*Math.sin(t));
    }
    add(cylinder(.671,.046),metal,0,1.985,0);
    add(box(1.89,1.4,.044,.02),metal,0,-.41,.681);
    add(box(1.83,1.34,.044,.02),dark,0,-.41,.71);
    add(new T.PlaneGeometry(1.78,.89),lettering,0,-.41,.735);
  } else {
    const arc=(radius,width,mat)=>add(new T.TorusGeometry(radius,width,24,100,Math.PI),mat,0,.32,0);
    arc(1.59,.175,paint);
    arc(1.40,.125,dark);
    arc(1.75,.023,metal);
    for(const side of [-1,1]) {
      add(box(.32,1,.36,.11),paint,side*1.59,-.09,0);
      const cup=new T.Group();
      group.add(cup);
      cup.position.set(side*1.47,-.98,0);
      cup.rotation.z=-side*.14;
      add(box(.53,1.92,1.65,.25),paint,0,0,0,cup);
      add(box(.46,1.85,1.6,.22),dark,-side*.39,0,0,cup);
      const ring=add(cylinder(.72,.09),metal,side*.27,0,0,cup);
      ring.rotation.z=Math.PI/2;
      const plate=add(cylinder(.68,.1),inset,side*.28,0,0,cup);
      plate.rotation.z=Math.PI/2;
      const logo=add(new T.PlaneGeometry(1.12,.56),lettering,side*.335,0,0,cup);
      logo.rotation.y=side*Math.PI/2;
    }
  }
  const key=new T.DirectionalLight(0xffedd9,2);
  key.position.set(4,6,4);
  scene.add(key);
  const glow=new T.DirectionalLight(0xffffff,2);
  glow.position.set(-3,1,-3);
  scene.add(glow);
  const shadow=document.createElement('canvas');
  shadow.width=shadow.height=256;
  const ctx=shadow.getContext('2d');
  const gradient=ctx.createRadialGradient(128,128,0,128,128,128);
  gradient.addColorStop(0,'#240d2670');
  gradient.addColorStop(1,'#240d2600');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,256,256);
  add(new T.PlaneGeometry(5,.66),new T.MeshBasicMaterial({map:new T.CanvasTexture(shadow),transparent:true,depthWrite:false}),0,-2.18,-.4,scene);
  let previous,previousLogo;
  return (title,colors,angle,logo)=>{
    const [ink,accent]=colors;
    const width=canvas.clientWidth, height=canvas.clientHeight;
    if (!height || !width) return;
    const ratio=Math.min(2,devicePixelRatio);
    if(canvas.width!==Math.floor(width*ratio)||canvas.height!==Math.floor(height*ratio))
      renderer.setSize(width*ratio,height*ratio,false);
    camera.aspect=width/height;
    camera.position.set(0,.82,Math.max(12.9,9/camera.aspect));
    camera.updateProjectionMatrix();
    group.rotation.set(.14,angle*Math.PI/180,mug?-.055:perfume?-.09:-.22,'ZXY');
    paint.color.set(accent);
    inset.color.set(ink);
    if (previous!==title || previousLogo!==logo || mug) {
      const c=label.getContext('2d');
      c.clearRect(0,0,1024,512);
      if(logo) c.drawImage(logo,0,0);
      else {
      c.textAlign='center';
      c.fillStyle=mug?ink:'#fff3cf';
      c.font=perfume?'italic 210px Georgia':'bold 182px Arial';
      c.fillText(title,512,289,940);
      c.font='bold 45px Arial';
      c.fillText(perfume?'E A U   D E   P A R F U M':mug?'C A F É':'S T E R E O',512,425);
      }
      previousLogo=logo;
      texture.needsUpdate=true;
      previous=title;
    }
    renderer.render(scene,camera);
  };
}
