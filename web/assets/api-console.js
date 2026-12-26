// Console de API: monta a requisição, envia para as APIs reais e mostra status, tempo, cabeçalhos e corpo.
import {endpoints,buildUrl,request} from './api.js';
import {highlight} from './code-viewer.js';
const form=document.querySelector('#console-form'),fields=document.querySelector('#console-params'),method=document.querySelector('#console-method');
const preview=document.querySelector('#console-url'),curl=document.querySelector('#console-curl'),copy=document.querySelector('#console-copy'),code=document.querySelector('#console-code');
const status=document.querySelector('#console-status'),facts=document.querySelector('#console-facts'),body=document.querySelector('#console-body code'),send=form.querySelector('[type=submit]');
const presets={limit:['news',{limit:'99'}],geo:['news',{geo:'XX'}],blank:['news',{q:' '}],post:['profile',{},'POST']};
const sheet=document.querySelector('#api-sheet');
const cards=document.querySelectorAll('.api-card-link');
const idleMessage=status.textContent;
let active='news',revision=0;
function resetResult(){
  revision++;
  send.disabled=false;
  status.className='console-status';
  status.textContent=idleMessage;
  facts.hidden=body.parentElement.hidden=true;
  body.replaceChildren();
}
const values=()=>Object.fromEntries([...fields.querySelectorAll('input')].map(input=>[input.name,input.value]));
async function update(){
  const url=await buildUrl(active,values());
  preview.textContent=url;curl.textContent=`curl -i${method.value==='GET'?'':' -X '+method.value} '${url}'`;
}
function choose(key,overrides={},verb='GET'){
  active=key;const endpoint=endpoints[key];
  resetResult();
  sheet.querySelector('h3').textContent=document.querySelector('.api-card-link[data-endpoint="'+key+'"] strong').textContent;
  form.querySelector('.console-hint').hidden=key!=='news';
  fields.replaceChildren(...endpoint.params.map(param=>{
    const label=document.createElement('label'),name=document.createElement('span'),input=document.createElement('input');
    name.textContent=param.name;name.dataset.noTranslate='';input.name=param.name;input.value=overrides[param.name]??param.value;input.autocomplete='off';input.spellcheck=false;
    if(param.options){const list=document.createElement('datalist');list.id='console-'+param.name;list.append(...param.options.map(value=>new Option(value)));input.setAttribute('list',list.id);label.append(name,input,list);}else label.append(name,input);
    return label;
  }));
  fields.hidden=!endpoint.params.length;
  method.replaceChildren(...endpoint.methods.map(value=>new Option(value)));method.value=verb;method.disabled=endpoint.methods.length<2;
  code.dataset.code=endpoint.code;update();
}
function fact(label,value,className=''){
  const term=document.createElement('dt'),detail=document.createElement('dd');term.textContent=label;detail.textContent=value;detail.dataset.noTranslate='';if(className)detail.className=className;return [term,detail];
}
function size(bytes){return bytes<1024?bytes+' B':(bytes/1024).toFixed(1).replace('.',',')+' kB';}
async function run(){
  if(send.disabled)return;resetResult();const ticket=revision;send.disabled=true;status.className='console-status';status.textContent='Enviando…';
  try{
    const result=await request(active,values(),method.value);
    if(ticket!==revision)return;
    const level=result.status<300?'ok':result.status<500?'warn':'fail';
    status.replaceChildren(result.status<300?'Resposta recebida.':result.status<500?'A API recusou a requisição e explicou o motivo.':'A API respondeu com erro.',...(result.remote?[' ',Object.assign(document.createElement('span'),{textContent:'API local desligada: esta resposta veio da API publicada.'})]:[]));
    facts.replaceChildren(...fact('Status',`${result.status} ${result.statusText}`.trim(),'status-'+level),...fact('Tempo',result.ms+' ms'),...fact('Tamanho',size(result.bytes)),...fact('Serviço',result.service),...fact('Content-Type',result.type),...(result.cache?fact('Cache-Control',result.cache):[]),...(typeof result.json?.cached==='boolean'?fact('Cache da API',String(result.json.cached)):[]));
    facts.hidden=body.parentElement.hidden=false;
    body.replaceChildren(result.json===undefined?result.text:highlight(JSON.stringify(result.json,null,2),'json'));
  }catch(error){
    if(ticket!==revision)return;
    status.className='console-status error';facts.hidden=true;body.replaceChildren();
    status.textContent=error.name==='TimeoutError'?'A API demorou mais que o esperado. Tente novamente.':'Não foi possível falar com a API agora.';
  }finally{if(ticket===revision){
    send.disabled=false;
    body.parentElement.scrollTo(0,0);
    if(sheet.open)status.scrollIntoView({block:'nearest'});
  }}
}
cards.forEach(card=>card.addEventListener('click',()=>{
  form.querySelector('details').open=false;
  choose(card.dataset.endpoint);
  sheet.showModal();
  sheet.querySelector('.api-scroll').scrollTop=0;
}));
sheet.querySelector('.api-bar button').addEventListener('click',()=>sheet.close());
sheet.addEventListener('close',resetResult);
sheet.addEventListener('click',event=>{
  if(event.target===sheet)sheet.close();
});
form.querySelectorAll('[data-preset]').forEach(button=>button.addEventListener('click',()=>{choose(...presets[button.dataset.preset]);run();}));
function edit(){resetResult();update();}
fields.addEventListener('input',edit);
method.addEventListener('change',edit);
form.addEventListener('submit',event=>{event.preventDefault();run();});
copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(curl.textContent);copy.textContent='Copiado';}catch{copy.textContent='Selecione o comando para copiar';}setTimeout(()=>copy.textContent='Copiar curl',1800);});
choose(active);
