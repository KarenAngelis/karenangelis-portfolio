// The image stays on the device. Reuse the same bounded texture in every preview.
export function logoControl(host, onChange) {
  const box=document.createElement('div');
  box.className='logo-control';
  box.innerHTML=`<label>Minha logo<input type="file" accept="image/png,image/jpeg,image/webp"></label>
    <div aria-live="polite">PNG, JPG ou WebP · até 5 MB · só neste aparelho</div>
    <div hidden><label>Tamanho da logo<input type="range" min="40" max="100" value="92"></label>
    <button type="button">Remover logo</button></div>`;
  host.append(box);
  const [file,size]=box.querySelectorAll('input');
  const message=box.querySelector('[aria-live]');
  const options=box.lastElementChild;
  const help=message.textContent;
  let source,revision=0;
  function draw() {
    if(!source) return;
    const logo=document.createElement('canvas');
    logo.width=1024;
    logo.height=512;
    const ratio=Math.min(1024/source.width,512/source.height)*size.valueAsNumber/100;
    const w=source.width*ratio,h=source.height*ratio;
    logo.getContext('2d').drawImage(source,(1024-w)/2,(512-h)/2,w,h);
    onChange(logo);
  }
  function clear() {
    revision++;
    source=undefined;
    file.value='';
    size.value=92;
    options.hidden=true;
    message.textContent=help;
    onChange(null);
  }
  file.onchange=async()=>{
    const image=file.files[0];
    if(!image) return;
    const id=++revision;
    try {
      if(!['image/png','image/jpeg','image/webp'].includes(image.type)||image.size>5*1024*1024) throw Error();
      const url=URL.createObjectURL(image);
      const img=new Image();
      try {
        img.src=url;
        await img.decode();
      } finally { URL.revokeObjectURL(url); }
      if(id!==revision) return;
      if(!img.naturalWidth||img.naturalWidth*img.naturalHeight>24000000) throw Error();
      source=img;
      message.textContent='Logo aplicada neste aparelho.';
      options.hidden=false;
      draw();
    } catch {
      if(id!==revision) return;
      clear();
      message.textContent='Escolha uma imagem PNG, JPG ou WebP de até 5 MB e 24 megapixels.';
    }
  };
  size.oninput=draw;
  box.querySelector('button').onclick=clear;
  return clear;
}
export function saveControl(host,canvas,paint,name) {
  const button=document.createElement('button');
  button.type='button';
  button.textContent='Salvar imagem';
  button.onclick=()=>{
    paint();
    const a=document.createElement('a');
    a.download=name+'.png';
    a.href=canvas.toDataURL();
    a.click();
  };
  host.append(button);
}
