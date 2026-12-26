import {frame,play,stop} from './film.js?v=3';
import {logoControl} from './logo.js';
const models={
  caneca:['Caneca','Caneca 3D','Duna','Café da manhã','',3,'caneca-3d'],
  marca:['Vinheta','Vinheta com voz','Duna','Café de origem','Descubra o sabor',1,'vinheta-com-voz'],
  perfume:['Perfume','Perfumaria 3D','Néroli','Coleção botânica','',0,'perfumaria-3d'],
  convite:['Convite','Convite animado','Lua & Theo','12 de maio · Jardim das Artes','Reserve a data',0,'convite-animado'],
  fones:['Fones','Fones em 3D','Flux','Som em movimento','',1,'fones-3d'],
  oferta:['Oferta','Oferta animada','30% OFF','Coleção de verão','Conheça a coleção',2,'oferta-animada']
};
const palettes={
  Rosa:['#471634','#c95970','#fda891','#fff0d6'],
  Azul:['#141d48','#669eff','#b7b2ff','#e5fcff'],
  Lima:['#162923','#c2fd55','#61c59b','#f8ffdb'],
  Mel:['#361805','#ffa424','#fdce70','#fff2db']
};
const query=new URLSearchParams(location.search).get('modelo');
const key=Object.hasOwn(models,query)?query:'perfume';
const [,title,name,info,cta,initial,slug]=models[key];
const film=Boolean(cta);
const $=s=>document.querySelector(s);
const canvas=$('canvas');
const form=$('form');
const {titleText,subtitle,ending,angle,song,time}=form.elements;
const status=$('[role=status]');
const save=$('#save');
const preview=$('#play');
const invite=key==='convite';
const reveal=key==='marca';
const {speech}=form.elements;
let logo=null;
const perfume=key==='perfume';
const swatches=Object.keys(palettes);
let selected=initial, render, active=false;
document.title=title+' · Karen Angelis';
for(const [id,[label]] of Object.entries(models)) {
  const a=document.createElement('a');
  a.href='?modelo='+id;
  a.textContent=label;
  if(id===key) a.setAttribute('aria-current','page');
  $('nav').append(a);
}
document.body.className=film?'film':perfume?'scent':'audio';
$('#account').href='/conta/?skill='+slug;
$('#kind').textContent=film?'Vídeo vertical · 8 segundos':'Site de produto · 3D';
$('h2').textContent=title;
$('#what').textContent=reveal?'Nome da marca':film?(invite?'Nome do evento ou do casal':'Destaque da oferta'):'Nome da marca';
$('#detail').textContent=reveal?'Assinatura':invite?'Data e local':film?'Produto ou condição':'Frase da coleção';
titleText.defaultValue=name;
subtitle.defaultValue=info;
ending.defaultValue=cta;
angle.defaultValue=key==='caneca'?-12:perfume?-19:38;
if(reveal) speech.defaultValue='Duna. Café de origem. Descubra o sabor.';
$('#logo').hidden=film&&!reveal;
const clearLogo=logoControl($('#logo'),image=>{logo=image;update()});
song.options[invite?1:0].defaultSelected=true;
time.defaultValue=3;
$('#turn').hidden=$('#brand').hidden=film;
$('#movie').hidden=preview.hidden=!film;
$('#hint').textContent=film?'':'Arraste para girar';
save.textContent=film?'Gerar vídeo':'Salvar imagem';
for(const [index,label] of swatches.entries()) {
  const btn=document.createElement('button');
  btn.type='button';
  btn.title=label;
  btn.setAttribute('aria-label',label);
  const [,a,b]=palettes[label];
  btn.style.setProperty('--a',a);
  btn.style.setProperty('--b',b);
  btn.onclick=()=>{selected=index;update()};
  $('#colors').append(btn);
}
const words=()=>[titleText,subtitle,ending].map(el=>el.value.trim()||el.defaultValue);
const colors=()=>palettes[swatches[selected]];
function update() {
  if(active) stop();
  status.replaceChildren();
  const [ink,,bg,light]=colors();
  const [brand,detail]=words();
  $('#colors').querySelectorAll('button').forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===selected)));
  const style=$('.stage').style;
  style.setProperty('--light',light);
  style.setProperty('--bg',bg);
  style.setProperty('--ink',ink);
  canvas.setAttribute('aria-label',title+' · '+words().join(' '));
  if(film) {
    frame(canvas,key,colors(),words(),+time.value,logo);
  } else {
    $('h1').textContent=brand;
    $('h1').style.fontSize='min('+Math.min(10,125/brand.length)+'cqw,64px)';
    $('#line').textContent=detail;
    render?.(brand,colors(),+angle.value,logo);
  }
}
form.onsubmit=e=>e.preventDefault();
form.oninput=update;
form.onreset=()=>{selected=initial;clearLogo();requestAnimationFrame(update)};
let url;
function download(blob,ext) {
  if(url) URL.revokeObjectURL(url);
  url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download=key+'.'+ext;
  a.textContent='Baixar '+ext.toUpperCase();
  status.replaceChildren(a);
  a.click();
}
function lock(busy,record) {
  active=busy;
  for(const control of form.querySelectorAll('input,button,select,textarea')) control.disabled=busy && control!==preview;
  preview.textContent=busy?(record?'Cancelar':'Parar'):'Reproduzir';
}
function start(record) {
  if(active) return stop();
  lock(true,record);
  status.textContent=record?'Gerando vídeo com a trilha escolhida. Mantenha esta aba aberta.':'Reproduzindo';
  const text=words(),palette=colors();
  const narration=speech.value.trim();
  if(narration) status.textContent='Preparando a narração…';
  play(canvas,song.selectedIndex,record,narration,t=>{
    if(t===0) status.textContent=record?'Gerando vídeo. Mantenha esta aba aberta.':'Reproduzindo';
    time.value=t;
    frame(canvas,key,palette,text,t,logo);
  },blob=>{
    lock(false);
    status.textContent='';
    if(blob) download(blob,blob.type.split('/')[1]);
  },message=>{
    lock(false);
    if(message) { status.textContent=message; return; }
    status.textContent=record?'Geração interrompida. Tente novamente mantendo a aba aberta ou use o Chrome atualizado.':'Reprodução interrompida.';
  });
}
if(film) {
  canvas.width=540;
  canvas.height=960;
  preview.onclick=()=>start(false);
  save.onclick=()=>start(true);
  if(!window.MediaRecorder||!canvas.captureStream) {
    save.textContent='Exportação indisponível';
    save.hidden=true;
    $('#hint').textContent='Para exportar, use o Chrome atualizado.';
  }
} else {
  let drag;
  canvas.onpointerdown=e=>{
    drag=[e.clientX,+angle.value];
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(!drag) return;
    angle.value=((drag[1]+(e.clientX-drag[0])*.65+540)%360+360)%360-180;
    update();
  };
  canvas.onlostpointercapture=()=>{drag=null};
  save.disabled=true;
  save.onclick=()=>{
    const out=document.createElement('canvas');
    out.width=canvas.width;
    out.height=canvas.height;
    const c=out.getContext('2d');
    const [ink,,bg,light]=colors();
    const [brand,detail]=words();
    const gradient=c.createRadialGradient(out.width*.4,out.height*.38,0,out.width*.4,out.height*.38,Math.max(out.width,out.height)*.75);
    gradient.addColorStop(0,light);
    gradient.addColorStop(1,bg);
    c.fillStyle=gradient;
    c.fillRect(0,0,out.width,out.height);
    c.fillStyle=ink;
    c.textAlign='center';
    c.font='bold '+Math.round(out.height*.028)+'px Arial';
    c.fillText(detail,out.width/2,out.height*.092,out.width*.9);
    c.font=(perfume?'italic ':'bold ')+Math.round(out.height*.126)+(perfume?'px Georgia':'px Arial');
    c.fillText(brand,out.width/2,out.height*.22,out.width*.85);
    c.drawImage(canvas,0,0);
    out.toBlob(blob=>download(blob,'png'));
  };
  try {
    const {product}=await import('./product.js?v=3');
    render=product(canvas,key);
    new ResizeObserver(update).observe(canvas);
    save.disabled=false;
  } catch (error) {
    console.warn("Não foi possível iniciar a cena",error);
    canvas.hidden=true;
    $('#brand').hidden=true;
    form.hidden=true;
    $('.stage').style.background='center / contain no-repeat url('+key+'.webp)';
    $('#hint').textContent='';
    status.textContent='Prévia estática. Ative a aceleração gráfica para editar em 3D.';

  }
}

if(!form.hidden) update();
