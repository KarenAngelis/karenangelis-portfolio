import {logoControl,saveControl} from '../../web/demos/studio/logo.js';
import {studio} from './scene.js';
const canvas=document.querySelector('canvas');
const stage=canvas.parentElement;
const toggle=document.querySelector('#motion');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
function init() {
  const model=studio(canvas);
  let running=!reduce.matches, visible=false, frame, last=0, t=0, angle=0, drag=null;
  function draw(now) {
    if (last) t+=Math.min(.05,(now-last)/1000);
    last=now;
    model.paint(t,angle);
    frame=requestAnimationFrame(draw);
  }
  function schedule() {
    toggle.textContent=running?'Pausar':'Animar';
    cancelAnimationFrame(frame);
    last=0;
    if (visible && running && !document.hidden) frame=requestAnimationFrame(draw);
    else model.paint(t,angle);
  }
  new ResizeObserver(()=>{
    const ratio=Math.min(devicePixelRatio,1.5);
    model.resize(Math.round(canvas.clientWidth*ratio),Math.round(canvas.clientHeight*ratio));
    model.paint(t,angle);
  }).observe(canvas);
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;schedule();}).observe(stage);
  document.addEventListener('visibilitychange',schedule);
  reduce.onchange=()=>{running=!reduce.matches;schedule();};
  toggle.onclick=()=>{running=!running;schedule();};
  canvas.onpointerdown=e=>{drag=e.clientX;canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{
    if (drag===null) return;
    angle+=(e.clientX-drag)*.015;
    drag=e.clientX;
    model.paint(t,angle);
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.onkeydown=e=>{
    if (['ArrowLeft','ArrowRight'].includes(e.key)) {
      e.preventDefault();angle+=e.key==='ArrowLeft'?-.3:.3;model.paint(t,angle);
    }
  };
  document.querySelector('#spin').onclick=()=>{angle+=Math.PI/2;model.paint(t,angle);};
  canvas.addEventListener('webglcontextlost',()=>{
    cancelAnimationFrame(frame);
    running=false;
    visible=false;
    stage.classList.remove('ready');
    canvas.hidden=true;
  });
  const host=document.querySelector('#logo');
  logoControl(host,image=>{
    model.setLogo(image);
    angle=0;
    model.paint(t,angle);
  });
  saveControl(host,canvas,()=>model.paint(t,angle),'sola');
  stage.classList.add('ready');
  schedule();
}
try {
  init();
} catch {
  stage.classList.remove('ready');
  canvas.hidden=true;
}
