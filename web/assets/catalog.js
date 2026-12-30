import {customerBar} from './customer.js?v=desk19';
import {skillSearch,skillKeywords,matchesWords} from './search.js?v=desk19';
const root = document.querySelector('#skills-ia');
const find = selector => root.querySelector(selector);
const cards = [...root.querySelectorAll('.catalog-grid article')];
const search = find('input[type=search]');
const edition=find('#edition');
// The translated label can change while someone is searching. Keep the original searchable too.
const searchInfo=new Map(cards.map(card=>[card,{
  text:card.textContent,
  slug:card.querySelector('[data-price]')?.dataset.price || card.dataset.example,
  hasPaid:!!card.querySelector('.skill-pricing')
}]));
const categories = find('#categories');
const areas = [...new Set(cards.map(card => card.dataset.skillArea))];
const selector = document.createElement('select');
selector.setAttribute('aria-label','Filtrar por área');
const pages = find('#catalog-pages');
const result = find('#catalog-result');
const clear = find('#catalog-clear');
const compact = matchMedia('(max-width:780px)');
const pageSize = () => compact.matches ? 3 : 6;
let area = '', page = 0;
const filters=find('#toggle-filters');
const upgrades=find('#show-upgrades');
filters.onclick=()=>filters.setAttribute('aria-expanded',String(filters.getAttribute('aria-expanded')!=='true'));
upgrades.onclick=()=>{
  search.value=area='';
  edition.value='plus';
  page=0;
  filter();
  result.tabIndex=-1;
  result.focus();
};

// Store filters only on this history entry. A new visit starts with the full catalog.
function rememberCatalog() {
  const catalog={area,edition:edition.value,query:search.value,offset:page*pageSize()};
  try { history.replaceState({...history.state,catalog},''); } catch { /* Navigation still works without history storage. */ }
}
function restoreCatalog() {
  const saved=history.state?.catalog;
  if (!saved || typeof saved.query!=='string' || !Number.isSafeInteger(saved.offset) || saved.offset<0) return;
  area=areas.includes(saved.area) ? saved.area : '';
  edition.value=['free','plus'].includes(saved.edition)?saved.edition:'';
  search.value=saved.query;
  page=Math.floor(saved.offset/pageSize());
}


let offers;
function filter() {
  if(offers && offers.free!==(edition.value==='free')) showOffers();
  const labels = new Map([...categories.querySelectorAll('button,option')].map(item=>[item.value,item.textContent]));
  const words = skillSearch(search.value);
  const relevant = cards.filter(card => {
    if (area && card.dataset.skillArea !== area) return false;
    const {text,slug,hasPaid}=searchInfo.get(card);
    const category=card.dataset.skillArea;
    const content=skillKeywords(slug,hasPaid,[text,card.textContent,category,labels.get(category)].join(' '));
    return matchesWords(content,words);
  });
  // Every current skill has a free edition. A paid upgrade does not exclude it.
  const matches=edition.value==='plus' ? relevant.filter(card=>searchInfo.get(card).hasPaid) : relevant;
  const size = pageSize();
  const count = Math.ceil(matches.length / size);
  page = Math.min(page, Math.max(0, count - 1));
  const visible = matches.slice(page * size, (page + 1) * size);
  for (const card of cards) card.hidden = !visible.includes(card);
  selector.value = area;
  for (const button of categories.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.value === area));
  }
  upgrades.hidden=matches.length!==0 || edition.value==='free';
  if(!upgrades.hidden)upgrades.textContent='Ver todas as versões pagas';
  filters.textContent=area || edition.value?'Filtros ativos':'Filtros';
  clear.hidden = !area && !search.value && !edition.value;
  const first = page*size+1;
  result.textContent = !matches.length ? 'Nenhuma skill encontrada. Tente outra palavra ou categoria.'
    : matches.length===1 ? '1 skill encontrada'
    : count===1 ? matches.length+' skills encontradas'
    : first+'–'+(first+visible.length-1)+' de '+matches.length+' skills';
  pages.hidden = count < 2;
  pages.firstElementChild.disabled = page === 0;
  pages.lastElementChild.disabled = page + 1 >= count;
  pages.querySelector('span').textContent = 'Página ' + (page + 1) + ' de ' + count;
}

function setArea(value) {
  area = value;
  page = 0;
  filter();
}

// A long row of category buttons would push the first result below the fold.
if (areas.length > 5) {
  selector.add(new Option('Todas as áreas',''));
  for (const value of areas) selector.add(new Option(value,value));
  selector.onchange = () => setArea(selector.value);
  categories.append(selector);
} else {
  for (const value of ['', ...areas]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = value;
    button.textContent = value || 'Todas';
    button.onclick = () => setArea(value);
    categories.append(button);
  }
}
edition.onchange = () => {page=0;filter();};
search.oninput = () => { page = 0; filter(); };
clear.onclick = () => { search.value = area = edition.value = ''; page = 0; filter(); search.focus(); };
pages.onclick = event => {
  if (!event.target.matches('button')) return;
  page += event.target === pages.firstElementChild ? -1 : 1;
  filter();
  find('.catalog-grid article:not([hidden]) :is(button:not([hidden]),a)').focus({preventScroll:true});
  find('.catalog-tools').scrollIntoView({block:'start'});
};
compact.addEventListener('change', () => {
  // Keep the first visible item in view when the number of cards per page changes.
  page = compact.matches ? page * 2 : Math.floor(page / 2);
  filter();
});
window.addEventListener('portfolio-language',filter);
root.addEventListener('click', event => {
  const link=event.target.closest('a[href]');
  if(!link) return;
  rememberCatalog();
  if(link.pathname==='/demos/studio/'){
    const key=link.closest('article')?.dataset.example;
    try { sessionStorage.setItem('ka-editor',JSON.stringify({catalog:history.state.catalog,key})); } catch {}
  }
},true);
window.addEventListener('pagehide',rememberCatalog);
window.addEventListener('pageshow',event=>{
  if (!event.persisted && history.state?.catalog) {
    restoreCatalog();
    filter();
  }
});
// Only the editor's explicit return link may restore a previous visit.
let resumeKey;
if(location.hash==='#voltar-skills'){
  try {
    const saved=JSON.parse(sessionStorage.getItem('ka-editor'));
    sessionStorage.removeItem('ka-editor');
    resumeKey=saved?.key;
    history.replaceState({...history.state,catalog:saved?.catalog},'',location.search+'#skills-ia');
  } catch {}
  window.addEventListener('load',()=>{
    const item=cards.find(card=>card.dataset.example===resumeKey && !card.hidden);
    const target=item?.querySelector('.edit-link') || search;
    target.focus({preventScroll:true});
    (item || root).scrollIntoView({block:'center',behavior:'instant'});
  },{once:true});
}
restoreCatalog();
find('.catalog-tools').hidden = false;
filter();

const dialog = find('#skill-demo');
const money = new Intl.NumberFormat('pt-BR',{style:'currency', currency:'BRL'});
// BRL, calculated in cents. A single group of three digits after a dot is a thousands group.
function priceInCents(raw){
  const value=raw.trim().replace(/^R\$\s*/i,'');
  const grouped=/^\d{1,3}\.\d{3}(?:,\d{1,2})?$/.test(value);
  const clean=grouped?value.replace('.',''):value;
  if(!/^\d{1,6}(?:[.,]\d{1,2})?$/.test(clean))return null;
  const [whole,part='']=clean.split(/[.,]/);
  return Number(whole)*100+Number(part.padEnd(2,'0'));
}

function quote(form) {
  const {quantity,price,extra} = form.elements;
  const cents=priceInCents(price.value);
  const n=quantity.valueAsNumber;
  const validUnits=quantity.validity.valid && Number.isInteger(n);
  quantity.setAttribute('aria-invalid',String(!validUnits));
  price.setAttribute('aria-invalid',String(!cents));
  find('#quantity-error').textContent=validUnits?'':'Use um número inteiro de 1 a 99.';
  find('#price-error').textContent=cents?'':'Informe um preço de R$ 0,01 a R$ 999.999,99. Exemplo: 1.250,00.';
  const service = n === 1 ? '1 aparelho' : n + ' aparelhos';
  find('#demo-order').textContent = validUnits
    ? '“Quanto fica instalar ' + service + '?' + (extra.checked ? ' Também preciso de limpeza.' : '') + '”' : 'Informe a quantidade.';
  if (!cents || !validUnits) {
    find('#demo-total').textContent = '';
    updateQuoteMessage('');
    return;
  }
  const amount = money.format(cents * n / 100);
  find('#demo-total').textContent = (extra.checked ? 'Subtotal de instalação · ' : 'Total · ') + amount;
  updateQuoteMessage('Olá! A instalação de ' + service + ' fica em ' + amount +
    (extra.checked ? '. A limpeza ainda não está incluída. Quantos aparelhos precisam desse serviço?' : '. Posso confirmar o endereço e verificar uma data para você?'));
}

let quoteMessage='';
function updateQuoteMessage(message){
  if(quoteMessage!==message){
    quoteMessage=message;
    find('#demo-message').textContent=message;
    find('#copy-quote-status').textContent='';
    const fallback=find('#copy-quote-fallback');
    fallback.hidden=true;
    fallback.value='';
  }
  find('#copy-quote').disabled=!message;
}
function percentPoints(raw){
  const value=raw.trim();
  return /^\d{1,3}(?:[.,]\d{1,2})?$/.test(value) ? priceInCents(value) : null;
}
const percentage=new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:2});
function previewMargin(form){
  const {preview_price,preview_cost,preview_rate,preview_margin}=form.elements;
  const price=priceInCents(preview_price.value);
  const cost=priceInCents(preview_cost.value);
  const rate=percentPoints(preview_rate.value);
  const minimum=percentPoints(preview_margin.value);
  const validPrice=price>0;
  const validCost=cost!==null;
  const validRate=rate!==null && rate<=10000;
  const validMinimum=minimum!==null && minimum<=10000;
  for(const [field,valid] of [[preview_price,validPrice],[preview_cost,validCost],[preview_rate,validRate],[preview_margin,validMinimum]]){
    field.setAttribute('aria-invalid',String(!valid));
  }
  const divisor=10000-rate-minimum;
  const error=!validPrice || !validCost?'Informe um preço positivo e um custo válido.':
    !validRate || !validMinimum?'Use percentuais de 0 a 100, com até duas casas decimais.':
    divisor<=0?'A soma da taxa e da margem mínima precisa ser menor que 100%.':'';
  const feedback=find('#preview-error');
  feedback.hidden=!error;
  feedback.textContent=error;
  find('#preview-result').hidden=Boolean(error);
  if(error)return;
  // Keep all prices in cents and round the minimum price up before computing the discount.
  const floor=Math.ceil(cost*10000/divisor);
  const discount=price-floor;
  find('#preview-current').textContent=percentage.format((price*(10000-rate)-cost*10000)/(price*10000));
  find('#preview-floor').textContent=money.format(floor/100);
  find('#preview-adjustment-label').textContent=discount<0?'Reajuste mínimo':'Desconto máximo';
  find('#preview-adjustment').textContent=money.format(Math.abs(discount)/100);
}
find('#copy-quote').onclick=async()=>{
  const output=find('#demo-message');
  const message=output.textContent;
  if(!message)return;
  const feedback=find('#copy-quote-status');
  const fallback=find('#copy-quote-fallback');
  try{
    await navigator.clipboard.writeText(message);
    if(message!==output.textContent)return;
    fallback.hidden=true;
    feedback.textContent='Mensagem copiada. Cole no WhatsApp.';
  }catch{
    if(message!==output.textContent)return;
    fallback.hidden=false;
    fallback.value=message;
    fallback.focus();
    fallback.select();
    feedback.textContent='Mensagem selecionada. Use Copiar no seu dispositivo.';
  }
};

function tender(form) {
  const {lot,units} = form.elements;
  const gap = Number(lot.value) - units.valueAsNumber;
  if (!units.validity.valid) {
    find('#demo-check').textContent = 'Informe uma quantidade inteira entre 0 e 99.999.';
    find('#demo-gap').textContent = '';
    return;
  }
  find('#demo-check').textContent = gap > 0 ? '2 de 3 conferidos · 1 pendência' : '3 de 3 conferidos no exemplo';
  find('#demo-gap').textContent = 'Atestado · ' + units.valueAsNumber + ' de ' + lot.value + ' unidades exigidas (item 7). ' +
    (gap > 0 ? 'Falta comprovar ' + gap + (gap === 1 ? ' unidade.' : ' unidades.') : 'Quantidade suficiente para este lote.');
}

const examples = {orcamento(form){quote(form);previewMargin(form);}, edital:tender};
const disclosure = find('#demo-disclosure');
const originalDisclosure = disclosure.textContent;
const account = find('#demo-account');
const reset = find('#demo-reset');

for (const card of cards) {
  const key = card.dataset.example;
  const panel = document.getElementById(key);
  if (!panel || !dialog.contains(panel)) continue;
  const video = panel.querySelector('video');
  const creative = panel.classList.contains('creative-demo');
  if (!creative && !Object.hasOwn(examples,key)) continue;
  const input = panel.querySelector('textarea');
  const feedback = panel.querySelector('.copy-state');
  const resetArt = panel.querySelector('canvas') ? setupArt(panel,card,input) : null;
  function restore() {
    if (creative) {
      input.value = input.defaultValue;
      resetArt?.();
      feedback.textContent = '';
    } else {
      panel.reset();
      if(key==='orcamento'){
        updateQuoteMessage('');
        find('#quote-preview').open=false;
      }
      examples[key](panel);
    }
  }
  if (creative) {
    input.oninput = () => { feedback.textContent = ''; };
    panel.querySelector('.copy-prompt').onclick = async () => {
      if (!input.value.trim()) {
        feedback.textContent = 'Escreva um prompt para copiar.';
        return;
      }
      try {
        await navigator.clipboard.writeText(input.value);
        feedback.textContent = 'Prompt copiado!';
      } catch {
        input.focus();
        input.select();
        feedback.textContent = 'Texto selecionado. Use Copiar no seu dispositivo.';
      }
    };
  } else {
    panel.onsubmit = event => event.preventDefault();
    panel.oninput = event => {
      if(key==='orcamento'){
        if(event.target.closest('#quote-preview'))previewMargin(panel);
        else quote(panel);
      }else examples[key](panel);
    };
  }
  function openExample() {
    dialog.dataset.activeExample=key;
    for(const img of panel.querySelectorAll('img[data-preview]')){
      img.src=img.dataset.preview;
      delete img.dataset.preview;
    }
    if(video?.dataset.poster){
      video.poster=video.dataset.poster;
      delete video.dataset.poster;
    }
    for (const other of dialog.querySelectorAll('form,.creative-demo')) other.hidden = other !== panel;
    find('#demo-title').textContent = card.querySelector('h3').textContent;
    account.href = card.querySelector('.skill-footer a:not(.edit-link)').href;
    account.textContent = card.dataset.action || (creative ? 'Entrar para baixar' : 'Entrar para escolher');
    disclosure.textContent = card.querySelector('.edit-link')
      ? 'Abra o editor pela imagem ou adapte o prompt para usar na sua IA.'
      : resetArt
      ? 'Personalize o nome e as cores para atualizar a imagem e o prompt. A edição do texto é livre.'
      : creative
      ? 'Exemplo fictício. Edite e copie o prompt para usar na sua IA. A prévia é fixa.'
      : originalDisclosure;
    reset.onclick = restore;
    if (!creative) examples[key](panel);
    dialog.classList.toggle('film',Boolean(video));
    dialog.showModal();
    dialog.scrollTop = 0;
    if (video) {
      video.currentTime = 0;
      video.play().catch(()=>{
        if (dialog.open && !panel.hidden) disclosure.textContent = 'Use os controles do vídeo para iniciar. Se não carregar, abra o MP4 abaixo.';
      });
    }
  }
  for (const [index,button] of card.querySelectorAll('button').entries()) {
    button.hidden = false;
    button.setAttribute('aria-haspopup','dialog');
    if (!button.hasAttribute('aria-label')) {
      const heading = card.querySelector('h3');
      heading.id='skill-name-'+key;
      button.id='skill-action-'+key+'-'+index;
      button.setAttribute('aria-labelledby',button.id+' '+heading.id);
    }
    button.onclick = openExample;
  }
}
// Save only the ID on the originating entry, never the contents of an editable prompt.
for(const link of [account,find('#preview-buy')]){
  link.addEventListener('click',()=>{
    if(!dialog.open)return;
    try { history.replaceState({...history.state,example:dialog.dataset.activeExample},''); } catch {}
  });
}
window.addEventListener('pageshow',()=>{
  const key=history.state?.example;
  if(!key)return;
  history.replaceState({...history.state,example:null},'');
  const card=cards.find(item=>item.dataset.example===key);
  if(!dialog.open) card?.querySelector('.skill-footer button')?.click();
  else if(Object.hasOwn(examples,key)) examples[key](document.getElementById(key));
});
dialog.addEventListener('close',()=>dialog.querySelectorAll('video').forEach(clip=>clip.pause()));
find('#demo-close').onclick = () => dialog.close();
dialog.addEventListener('click', event => {
  const box = dialog.getBoundingClientRect();
  if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom)) dialog.close();
});
function drawArt(canvas, vinyl, name, colors) {
  const ctx = canvas.getContext('2d');
  const [paper, ink, accent, sky] = colors;
  const rect = (x,y,w,h,color) => {
    ctx.fillStyle=color;
    ctx.fillRect(x,y,w,h);
  };
  const disc = (x,y,r,color) => {
    ctx.beginPath();
    ctx.arc(x,y,r,0,2*Math.PI);
    ctx.fillStyle=color;
    ctx.fill();
  };
  function type(text,y,font,color) {
    ctx.textAlign='center';
    ctx.fillStyle=color;
    ctx.font=font;
    ctx.fillText(text,0,y,vinyl?438:327);
  }
  ctx.save();
  rect(0,0,1200,650,paper);
  ctx.translate(600,vinyl?325:347);
  ctx.rotate(vinyl?-.12:.065);
  ctx.shadowColor='#140d3560';
  ctx.shadowBlur=40;
  ctx.shadowOffsetY=28;
  if (vinyl) {
    const sheen=ctx.createConicGradient(0,162,0);
    ['#0d0b16','#545267','#100e19','#0a0810','#57556b','#111019','#0d0b16']
      .forEach((color,i)=>sheen.addColorStop(i/6,color));
    disc(162,0,241,sheen);
    ctx.shadowColor='transparent';
    ctx.strokeStyle='#ffffff24';
    for(let r=90;r<237;r+=4) {
      ctx.beginPath();
      ctx.arc(162,0,r,0,2*Math.PI);
      ctx.stroke();
    }
    disc(162,0,82,accent);
    disc(162,0,10,paper);
    ctx.translate(-151,0);
    ctx.shadowColor='#120e25aa';
    rect(-250,-250,500,500,ink);
    ctx.shadowColor='transparent';
    type(name.toUpperCase(),-132,'900 104px Arial',sky);
    for(let i=0;i<38;i++) {
      ctx.beginPath();
      ctx.ellipse(0,49,224-i*2,94-i,Math.sin(i*.1)*.72,0,2*Math.PI);
      ctx.strokeStyle=i<19?accent:paper;
      ctx.lineWidth=3;
      ctx.stroke();
    }
    type('L A D O   A     /     3 3   R P M',226,'bold 14px Arial',sky);
  } else {
    ctx.transform(1,.08,0,1,-42,0);
    rect(-188,-258,376,516,sky);
    ctx.shadowColor='transparent';
    ctx.save();
    ctx.translate(188,0);
    ctx.transform(1,-.55,0,1,0,0);
    rect(0,-258,95,516,ink);
    for(let i=16;i<85;i+=8) rect(i,-210,3,128,sky);
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(-188,-258);
    ctx.lineTo(-93,-310);
    ctx.lineTo(283,-310);
    ctx.lineTo(188,-258);
    ctx.fillStyle=accent;
    ctx.fill();
    type('C A F É    /    0 1',-198,'bold 19px Arial',ink);
    type(name,-86,'bold 112px Georgia',ink);
    disc(40,42,90,accent);
    for(let i=0;i<5;i++) {
      ctx.beginPath();
      ctx.moveTo(-188,258);
      for(let x=-188;x<=188;x++) ctx.lineTo(x,65+37*i+38*Math.sin(x*.011+i*1.5));
      ctx.lineTo(188,258);
      ctx.fillStyle=[ink,paper,accent,sky,ink][i];
      ctx.fill();
    }
  }
  ctx.restore();
}

function setupArt(panel,card,prompt) {
  const palettes={
    Ultravioleta:['#aaa0ff','#20104a','#ff704a','#fff9ce'],
    Sol:['#f3b479','#44201c','#ef461e','#fff1cb'],
    Bosque:['#8fcab4','#073e37','#ec6c95','#effaa7']
  };
  const canvas=panel.querySelector('canvas');
  const name=panel.querySelector('input');
  const palette=panel.querySelector('select');
  const vinyl=panel.id==='capa-de-disco';
  let prefix='';
  function refresh() {
    const title=name.value.trim()||name.defaultValue;
    const colors=palettes[palette.value];
    drawArt(canvas,vinyl,title,colors);
    canvas.setAttribute('aria-label',card.querySelector('h3').textContent+' · '+title+' · '+palette.value);
    const body=prompt.value.startsWith(prefix)?prompt.value.slice(prefix.length):prompt.value;
    prefix='Nome da arte — '+title+'. Paleta '+palette.value+' ('+colors.join(', ')+').\n';
    prompt.value=prefix+body;
    panel.querySelector('.copy-state').textContent='';
  }
  name.oninput=palette.onchange=refresh;
  panel.querySelector('.save-art').onclick=()=>{
    const link=document.createElement('a');
    link.href=canvas.toDataURL();
    link.download=panel.id+'.png';
    link.click();
  };
  refresh();
  card.querySelector('canvas').getContext('2d').drawImage(canvas,0,0);
  return ()=>{
    name.value=name.defaultValue;
    palette.selectedIndex=0;
    refresh();
  };
}

async function loadPrices(){
  const prices=await fetch('/api/domains/prices',{signal:AbortSignal.timeout(7000)})
    .then(r=>r.ok?r.json():null).catch(()=>null);
  const preview=prices?.['orcamento-inteligente'];
  if(Number.isInteger(preview) && preview>0){
    find('#preview-price').textContent=money.format(preview/100);
    find('#preview-price').hidden=false;
  }
  for(const el of document.querySelectorAll('[data-price]')){
    const cents=prices?.[el.dataset.price];
    if(Number.isInteger(cents) && cents>0){
      el.textContent=money.format(cents/100);
    }else{
      const link=document.createElement('a');
      link.href=el.closest('article').querySelector('.skill-footer a:not(.edit-link)').href;
      link.textContent='Consultar preço na conta';
      link.style.textDecoration='underline';
      el.closest('.skill-pricing > span').replaceChildren(link);
    }
  }
}
loadPrices();

// Never infer access from a checkout return or cached browser data.
let requestVersion=0;
const storefront=cards.filter(card=>card.querySelector('.skill-pricing')).map(card=>{
  const link=card.querySelector('.skill-footer a');
  const note=card.querySelector('.purchase-note');
  const purchaseUrl=new URL(link.href);
  const freeUrl=new URL(purchaseUrl);
  freeUrl.searchParams.set('view','free');
  const paymentLink=document.createElement('a');
  paymentLink.href=purchaseUrl.href;
  paymentLink.textContent='Ver pagamento';
  paymentLink.className='pending-link';
  return {card,link,note,purchaseUrl,freeUrl,paymentLink,slug:purchaseUrl.searchParams.get('skill')};
});
function updateOffers(library,user,unavailable=false){
  offers={library,user,unavailable};
  showOffers();
}
function showOffers(){
  const {library,user,unavailable}=offers;
  offers.free=edition.value==='free';
  for(const {card,link,note,slug,purchaseUrl,freeUrl,paymentLink} of storefront){
    const product=library?.[slug];
    const lang=new URLSearchParams(location.search).get('lang');
    if(lang){
      purchaseUrl.searchParams.set('lang',lang);
      freeUrl.searchParams.set('lang',lang);
      paymentLink.href=purchaseUrl.href;
    }
    const owned=Boolean(product?.owned);
    const checking=product?.pending || product?.needsCheck || product?.started;
    card.dataset.owned=owned?'yes':'';
    if(slug==='orcamento-inteligente'){
      const previewBuy=find('#preview-buy');
      previewBuy.href=purchaseUrl.href;
      previewBuy.textContent=owned?'Acessar minha skill':checking?'Ver pagamento':'Ver edição Completa';
    }
    if(!offers.free && (unavailable || (user && !product))){
      link.href=purchaseUrl.href;
      paymentLink.remove();
      card.dataset.action='Verificar minhas compras';
      link.textContent=card.dataset.action;
      link.setAttribute('aria-label',link.textContent+' · '+card.querySelector('h3').textContent);
      note.textContent='Não foi possível conferir seu acesso. Consulte o painel antes de pagar.';
      if(dialog.open && dialog.dataset.activeExample===card.dataset.example){
        account.href=link.href;
        account.textContent=card.dataset.action;
      }
      continue;
    }
    const action=offers.free?'Acessar Essencial grátis':owned?'Acessar minha skill':checking?'Ver pagamento':'Comprar versão completa';
    card.dataset.action=offers.free||owned||checking?action:user?'Escolher versão':'Entrar para escolher';
    link.href=offers.free?freeUrl.href:purchaseUrl.href;
    link.textContent=action;
    link.setAttribute('aria-label',action+' · '+card.querySelector('h3').textContent);
    if(offers.free && checking)link.after(paymentLink);
    else paymentLink.remove();
    note.textContent=offers.free?'A versão completa é opcional.':owned?'Versão completa · Liberada':checking?'Confira seu pedido antes de pagar novamente.':
      user?'Pagamento único pelo Mercado Pago.':'Pagamento único pelo Mercado Pago. Entre para continuar.';
    if(dialog.open && dialog.dataset.activeExample===card.dataset.example){
      account.href=link.href;
      account.textContent=card.dataset.action;
    }
  }
}
const accountLink=document.querySelector('#main-nav .account-link');
let currentEmail='';
const bar=customerBar({retry:refreshOffers,logout:async()=>{
  try{
    const response=await fetch('/api/domains/auth/logout',{method:'POST',headers:{'Content-Type':'application/json','X-Account-Email':encodeURIComponent(currentEmail)},body:'{}',signal:AbortSignal.timeout(10000)});
    if(!response.ok && response.status!==401)throw new Error();
    sessions?.postMessage('changed');
    await refreshOffers();
  }catch{bar.logoutFailed();}
}});
async function refreshOffers(){
  const version=++requestVersion;
  const options={cache:'no-store',signal:AbortSignal.timeout(8500)};
  let user;
  try{
    const session=await fetch('/api/domains/me',options);
    if(session.ok)user=await session.json();
    if(version!==requestVersion)return;
    if(session.status===401){
      currentEmail='';
      bar.hide();
      if(accountLink)accountLink.textContent='Minha conta';
    }else if(user?.email){
      currentEmail=user.email;
      bar.show(user);
      if(accountLink)accountLink.textContent='Meu painel';
    }else bar.unavailable();
    if(!user?.email){updateOffers(null,false,session.status!==401);return;}
    const response=await fetch('/api/domains/library',{...options,headers:{'X-Account-Email':encodeURIComponent(user.email)}});
    const library=response.ok?await response.json():null;
    if(version===requestVersion) updateOffers(library,true);
  }catch{
    if(version!==requestVersion)return;
    if(!user)bar.unavailable();
    updateOffers(null,false,true);
  }
}
window.addEventListener('pageshow',refreshOffers);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshOffers();});
const sessions=typeof BroadcastChannel==='function'?new BroadcastChannel('ka-domain-account'):null;
sessions?.addEventListener('message',refreshOffers);
