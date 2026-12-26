// Build from this directory with the pinned versions in package.json.
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const tau = 2 * Math.PI;
function surface(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'));
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function printLabel(ctx,logo) {
  ctx.fillStyle = '#fff0cf';
  ctx.fillRect(0,0,2048,1536);
  ctx.textAlign = 'center';
  ctx.translate(1024,0);
  ctx.fillStyle = '#043e34';
  ctx.font = 'bold 375px Arial';
  ctx.letterSpacing = '-26px';
  if (logo) ctx.drawImage(logo,-416,204,832,416);
  else ctx.fillText('sola',-10,570,760);
  ctx.letterSpacing = '3px';
  ctx.font = 'bold 36px Arial';
  ctx.fillText('LARANJA  +  TORANJA',0,1290);
  ctx.font = 'bold 29px Arial';
  ctx.fillText('330 ml',0,1350);
  ctx.beginPath();
  ctx.arc(0,940,240,0,tau);
  const sun = ctx.createLinearGradient(0,700,0,1180);
  sun.addColorStop(0,'#ffb10a');
  sun.addColorStop(1,'#ff4615');
  ctx.fillStyle = sun;
  ctx.fill();
  ctx.fillStyle = '#196733';
  ctx.beginPath();
  ctx.moveTo(0,695);
  ctx.quadraticCurveTo(32,570,213,617);
  ctx.quadraticCurveTo(125,740,0,695);
  ctx.fill();
  ctx.fillStyle = '#074838';
  ctx.font = 'bold 61px Arial';
  for (const edge of [-1024,1024]) {
    ctx.fillText('ABRA O VERÃO.',edge,790);
    for(let n=0;n<9;n++) ctx.fillRect(edge-150+n*35,920,12+n%4*3,120);
  }
}

function fruit(ctx) {
  ctx.fillStyle='#ff9c16';
  ctx.fillRect(0,0,512,512);
  ctx.translate(256,256);
  ctx.fillStyle='#fff4bd';
  ctx.beginPath(); ctx.arc(0,0,243,0,tau); ctx.fill();
  for(let i=0;i<10;i++) {
    ctx.rotate(tau/10);
    ctx.fillStyle=i%2?'#ff6032':'#ff7643';
    ctx.beginPath(); ctx.moveTo(18,6); ctx.arc(0,0,224,.018,tau/10-.018); ctx.closePath(); ctx.fill();
    for(let j=0;j<24;j++) {
      ctx.save(); ctx.rotate(.06+(j%8)*.07);
      ctx.fillStyle='#fff4aa50'; ctx.beginPath();
      ctx.ellipse(65+60*Math.floor(j/8)+Math.sin(j)*12,0,24,3,0,0,tau);
      ctx.fill(); ctx.restore();
    }
  }
}

export function studio(canvas) {
  const renderer = new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:false});
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(32,1,.1,50);
  camera.position.set(0,0,10);
  const pmrem = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room,.04).texture;
  room.dispose(); pmrem.dispose();
  scene.environmentIntensity = .57;
  const key = new T.DirectionalLight(0xfff4da,1.84);
  key.position.set(-4,6,5);
  scene.add(key);
  const rim = new T.DirectionalLight(0xffcb9d,2.25);
  rim.position.set(4,3,-3);
  scene.add(rim);
  const can = new T.Group();
  scene.add(can);
  function mesh(parent,geometry,material) {
    const item = new T.Mesh(geometry,material);
    parent.add(item);
    return item;
  }
  const metal = new T.MeshStandardMaterial({color:0xd9d9d9,metalness:.88,roughness:.24});
  const body = new T.MeshStandardMaterial({map:surface(2048,1536,printLabel),roughness:.32,metalness:.28});
  const shape = [[.82,-1.94],[.87,-1.88],[.965,-1.8],[1,-1.71],[1,1.61],[.986,1.69],[.91,1.8],[.875,1.86],[.875,1.93]];
  const shell = new T.LatheGeometry(shape.map(v=>new T.Vector2(...v)),96);
  const {position,uv} = shell.attributes;
  for(let i=0;i<uv.count;i++) uv.setY(i,(position.getY(i)+1.94)/3.87);
  mesh(can,shell,body).rotation.y=Math.PI;
  for(const sign of [-1,1]) {
    const radius = sign>0?.89:.82;
    const ring=mesh(can,new T.TorusGeometry(radius,.045,10,96),metal);
    ring.rotation.x=Math.PI/2;
    ring.position.y=sign*1.949;
    mesh(can,new T.CylinderGeometry(radius,radius,.044,80),metal).position.y=sign*1.93;
  }
  const tab=mesh(can,new T.TorusGeometry(.16,.058,10,36),metal);
  tab.rotation.x=Math.PI/2;
  tab.scale.y=1.7;
  tab.position.set(0,1.99,-.09);
  const dark = new T.MeshStandardMaterial({color:0x383933});
  const hole=mesh(can,new T.CylinderGeometry(.21,.21,.01,32),dark);
  hole.scale.z=1.2; hole.position.set(0,1.96,.4);
  const pulp = new T.MeshStandardMaterial({map:surface(512,512,fruit),roughness:.53});
  const peel = new T.MeshStandardMaterial({color:0xff8c0b});
  const sliceGeometry = new T.CylinderGeometry(1,1,.2,64);
  const tiltAxis = new T.Vector3(0,0,1);
  const slices = [-1,1].map(sign=>{
    const slice=mesh(scene,sliceGeometry,[peel,pulp,pulp]);
    slice.scale.setScalar(sign>0?.59:.69);
    return slice;
  });
  const bubble = new T.SphereGeometry(1,16,12);
  const glass = new T.MeshPhysicalMaterial({color:0xffdb9f,metalness:.42,roughness:.12,transparent:true,opacity:.74});
  const beads = Array.from({length:22},(_,i)=>{
    const item = mesh(scene,bubble,glass);
    item.scale.setScalar(.022+(i*17%13)*.008);
    return item;
  });
  const shadow = mesh(scene,new T.PlaneGeometry(4.2,.54),new T.MeshBasicMaterial({
    transparent:true,depthWrite:false,map:surface(256,64,c=>{
      c.scale(4,1);
      const grad=c.createRadialGradient(32,32,0,32,32,32);
      grad.addColorStop(0,'#69210175'); grad.addColorStop(1,'#69210100');
      c.fillStyle=grad;c.fillRect(0,0,64,64);
    })
  }));
  shadow.position.set(0,-2.36,-.7);
  function resize(w,h) {
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
  }
  function paint(t,angle=0,zoom=1) {
    const fit=Math.min(1,camera.aspect/.9);
    camera.position.z=10/(fit*zoom);
    can.position.y=Math.sin(t*1.9)*.095;
    can.rotation.order='ZXY';
    can.rotation.set(.22+Math.sin(t*.98)*.11,angle+Math.sin(t*.95)*.32,-.23+Math.cos(t*1.4)*.06);
    shadow.scale.x=1-can.position.y*.95;
    slices.forEach((s,i)=>{
      const sign=i?1:-1;
      // The can spins inside a radius of 1 in its tilted frame.
      // Keep each slice's entire bounding sphere outside that cylinder.
      const clearance=.24+.06*Math.sin(t*1.4+i);
      const offset=1+Math.hypot(1,.1)*s.scale.x+clearance;
      s.position.set(sign*offset,-sign*1.19+Math.cos(t*1.6+i)*.28,.33*Math.sin(t*1.35+i*3));
      s.position.applyAxisAngle(tiltAxis,can.rotation.z).add(can.position);
      s.rotation.set(1.16+.34*Math.sin(t+i),t*.7,sign*.42+Math.cos(t*.84)*.31);
    });
    beads.forEach((b,i)=>{
      const a=t*.47+i*2.4;
      const r=1.55+(i%7)*.14;
      b.position.set(Math.cos(a)*r,((i*1.43+t*.54)%5.1)-2.55,Math.sin(a)*r*.75);
    });
    renderer.render(scene,camera);
  }
  function setLogo(logo) {
    const c=body.map.image.getContext('2d');
    c.resetTransform();
    printLabel(c,logo);
    body.map.needsUpdate=true;
  }
  return {paint,resize,setLogo};
}
