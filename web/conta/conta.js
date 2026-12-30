import {passwordControls,onEmailConfirmed,shortOrder,rememberEmail,fillEmail,clearEmail} from '/assets/customer.js?v=desk19';
import {customerBar,googleAccess} from '/assets/customer.js?v=desk19';
import {sourceText,t} from '../assets/i18n.js?v=access4';
import {amountTerms,groupFor,matchesOrder,needsAttention,byUrgency,nextStep} from './orders.js?v=desk19';
import {skillDescription,skillSearch,skillKeywords,matchesWords,orderSearch} from '../assets/search.js?v=desk19';
import {label,date,brl,validity,node,domainName,needsConnectionHelp,connectionHelp} from './states.js?v=desk18';
const $ = selector => document.querySelector(selector);
const form = $('#auth');
const status = $('#status');
const resetPasswordView=passwordControls(form.elements.password);
onEmailConfirmed(form.elements.email,()=>{
  if(authenticated || mode!=='login' || $('#submit').disabled)return;
  $('#access-modes').after(status);
  status.replaceChildren(node('strong','E-mail confirmado.'),' ',node('span','Agora entre com seu e-mail e senha.'));
  $('#links [data-mode=resend]').hidden=true;
});
const modes = {
  login: ['Entrar no painel', 'Entrar no meu painel', 'login'],
  register: ['Crie sua conta', 'Cadastrar e confirmar por e-mail', 'register'],
  forgot: ['Recuperar senha', 'Enviar link de recuperação', 'email?kind=reset'],
  resend: ['Confirmar e-mail', 'Reenviar confirmação', 'email?kind=verify'],
  reset: ['Escolha uma nova senha', 'Salvar nova senha', 'reset'],
};
let mode, token, config;
let authenticated = false;
const sessions = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ka-domain-account') : null;
let accountEmail;
const bar=customerBar({
  root:$('#session'),
  open:view=>switchTo(view),
  retry:refreshPurchases,
  logout
});
async function logout(){
  try{
    await api('auth/logout',{});
    changingSession=true;
    try {sessionStorage.removeItem('ka-desk');} catch {}
    sessions?.postMessage('changed');
    location.reload();
  }catch{bar.logoutFailed();}
}
const provider=googleAccess($('#google'),{
  nonce:()=>api('auth/google/nonce',{}),
  active:()=>!authenticated,
  login:async credential=>{
    const user=await api('auth/google',{credential});
    sessions?.postMessage('changed');
    await signedIn(user);
  },
  error:message=>{status.textContent=message;}
});
let changingSession = false;
function refreshSession() {
  if (changingSession || mode==='reset' || (!config && !authenticated)) return;
  changingSession=true;
  $('#session').hidden=true;
  $('.layout').hidden=true;
  location.reload();
}
sessions?.addEventListener('message',refreshSession);
async function checkAccount() {
  if (!authenticated || changingSession) return false;
  try {
    const user=await api('me');
    if (user.email===accountEmail){bar.show(user);return true;}
    refreshSession();
  } catch (error) {
    if ([401,412].includes(error.code)) refreshSession();
    else bar.unavailable();
  }
}
const purchases=typeof BroadcastChannel==='function'?new BroadcastChannel('ka-purchases'):null;
let refreshing=false,refreshQueued=false,deskTouched=false,domainRequest=0;
async function refreshPurchases(){
  if(!authenticated || changingSession)return;
  if(refreshing){refreshQueued=true;return;}
  refreshing=true;
  try{
    // Session expiry must still be detected when the library is unavailable.
    if(!await checkAccount() || !libraryReady)return;
    loadDomains();
    const latest=await api('library');
    if(changingSession)return;
    $('#intro').textContent='';
    if(JSON.stringify(latest)===JSON.stringify(catalog))return;
    const newlyOwned=cards.find(({dataset:{slug}})=>latest[slug]?.owned && !catalog[slug]?.owned);
    catalog=latest;
    for(const card of cards){
      const slug=card.dataset.slug;
      card.querySelector('.offer')?.remove();
      card.querySelector('small').textContent=originalLabels.get(slug);
      if(catalog[slug])renderOffer(card,catalog[slug]);
    }
    // Payment shortcuts belong to the previous state; never leave a stale retry action.
    if(!uncertain && !wrongAccount){status.replaceChildren();approvalCard=null;showCheckedApproval=false;}
    if(newlyOwned && !uncertain && !wrongAccount){
      showApproval(newlyOwned,view==='orders');
      if(!deskTouched && view==='all' && !$('#filter').value && (!selected||selected===newlyOwned))switchTo('paid',{move:false});
      else display();
    }else display();
  }catch{
    if(!changingSession)$('#intro').textContent='Não foi possível atualizar as compras. Recarregue a página.';
  }finally{
    refreshing=false;
    if(refreshQueued){refreshQueued=false;refreshPurchases();}
  }
}
purchases?.addEventListener('message',refreshPurchases);
window.addEventListener('focus',refreshPurchases);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshPurchases();});

const params = new URLSearchParams(location.hash.slice(1));
const query = new URLSearchParams(location.search);
const returnOrder=query.get('pedido');
const cards = [...document.querySelectorAll('article[data-slug]')];
const originalLabels=new Map(cards.map(card=>[card.dataset.slug,sourceText(card.querySelector('small'))]));
let choice = query.get('skill');
const selected = cards.find(card => card.dataset.slug === choice);
const freeChoice=Boolean(selected && query.get('view')==='free' && !returnOrder);
const switchingAccount=Boolean(selected && history.state?.resumeSkill===choice);
let wrongAccount=false;
function purchaseSteps(current,optional=false){
  const list=node('ol','');
  list.className='purchase-steps';
  ['Conta',current===0 || optional?'Pagamento opcional':'Pagamento','Acesso'].forEach((name,i)=>{
    const step=node('li','');
    step.append(node('b',i<current?'✓':String(i+1)),node('span',name));
    if(i===current)step.setAttribute('aria-current','step');
    if(i<current)step.className='done';
    list.append(step);
  });
  return list;
}
if (selected) {
  const chosenName=sourceText(selected.querySelector('h2'));
  $('#chosen').hidden = false;
  $('#chosen').textContent = chosenName + (selected.hasAttribute('data-free') ? ' · Entre para baixar a skill gratuita.' : ' · Entre para comparar as versões.');
  selected.parentNode.prepend(selected);
  if(returnOrder || switchingAccount){
    $('#chosen').replaceChildren(node('strong',chosenName),' · ',
      node('span','Entre com a conta usada na compra para conferir o pagamento. Se já pagou, não pague novamente.'));
  }else if(params.has('reset') && !selected.hasAttribute('data-free')){
    $('#chosen').replaceChildren(node('strong',chosenName),' · ',
      node('span','Depois de entrar, vamos conferir suas compras.'));
  }else if(freeChoice){
    $('#chosen').replaceChildren(node('strong',chosenName),' · ',node('span','Entre para baixar a edição Essencial grátis.'));
  }else if(!selected.hasAttribute('data-free')){
    $('#chosen').after(purchaseSteps(0));
    api('prices').then(prices=>{
      if(Number.isInteger(prices[choice])) $('#chosen').textContent=chosenName+
        ' · Essencial grátis ou Completa por '+brl(prices[choice])+'. Entre ou crie sua conta para escolher.';
    }).catch(()=>{});
  }
}

async function api(path, body, file = false) {
  let response;
  const timeout=new AbortController();
  const timer=setTimeout(()=>timeout.abort(),body?30000:path==='me'?7000:15000);
  try {
    const headers=authenticated ? {'X-Account-Email':encodeURIComponent(accountEmail)} : {};
    if (selected && path.startsWith('auth/')) headers['X-Return-To']='/conta/?skill='+choice;
    const options={headers,cache:'no-store',signal:timeout.signal};
    if (body) {
      headers['Content-Type']='application/json';
      options.method='POST';
      options.body=JSON.stringify(body);
    }
    response=await fetch('/api/domains/'+path,options);
  } catch {
    throw new Error('Sem conexão com o servidor. Verifique a internet e tente novamente.');
  } finally { clearTimeout(timer); }
  if (authenticated && [401,412].includes(response.status)) {
    refreshSession();
    throw new Error('Sua sessão mudou. Atualizando a biblioteca…');
  }
  if (file && response.ok) return response.blob();
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const error = new Error(data?.detail || 'Serviço indisponível. Tente novamente.');
    error.code = response.status;
    throw error;
  }
  return data;
}

function show(next, message = '') {
  clearAccessError();
  mode = next;
  $('#session-check').hidden=true;
  $('#connection').hidden=next==='reset';
  $('#title').hidden=false;
  if (next!=='reset') token=undefined;
  $('#title').textContent = modes[next][0];
  $('#submit').textContent = modes[next][1];
  form.hidden=false;
  $('#mail').hidden = form.elements.email.disabled = next === 'reset';
  $('#pass').hidden = form.elements.password.disabled = ['forgot','resend'].includes(next);
  form.elements.password.autocomplete = next === 'login' ? 'current-password' : 'new-password';
  form.elements.password.value = '';
  resetPasswordView();
  const entry=next==='login' || next==='register';
  $('#access-modes').hidden=false;
  $('[data-mode=login]').textContent=entry?'Entrar':'Voltar para o login';
  for(const button of document.querySelectorAll('#access-modes button')){
    button.hidden=!entry && button.dataset.mode!=='login';
    if(entry)button.setAttribute('aria-pressed',String(button.dataset.mode===next));
    else button.removeAttribute('aria-pressed');
  }
  $('#links').hidden=next!=='login';
  $('#links [data-mode=resend]').hidden=false;
  $('#social').hidden=!entry;
  $('#hint').hidden = next !== 'login';
  if (config && !config.email_ready && ['login','register'].includes(next)) {
    $('#hint').hidden = false;
    $('#hint').textContent = 'Envio de e-mails temporariamente indisponível. Use Google ou uma conta já confirmada.';
  }
  $('#access-modes').after(status);
  status.textContent = message;
}

$('#access').addEventListener('click', event => {
  const next=event.target.dataset.mode;
  if(!next || next===mode || $('#submit').disabled)return;
  show(next);
  $('#access-modes').scrollIntoView({block:'nearest'});
});

function clearAccessError(){
  if(!status.classList.contains('access-error'))return;
  status.classList.remove('access-error');
  status.textContent='';
  for(const field of [form.elements.email,form.elements.password]){
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-errormessage');
  }
}
form.addEventListener('input',clearAccessError);
function accessError(error){
  const field=form.elements.password.disabled?form.elements.email:form.elements.password;
  field.closest('label').after(status);
  status.classList.add('access-error');
  status.textContent=error.message;
  if(error.code===401){
    field.setAttribute('aria-invalid','true');
    field.setAttribute('aria-errormessage','status');
  }
  status.scrollIntoView({block:'center',behavior:'instant'});
}

async function busy(button, action) {
  button.disabled = true;
  if(button===$('#submit')){
    clearAccessError();
    $('#access-modes').inert=$('#links').inert=true;
  }
  const card=button.closest('article');
  const group=button.closest('.actions,.payment-actions,.order-tools,.offer');
  const output=group?.querySelector('output') || status;
  const pending=document.createTextNode('Aguarde…');
  output.replaceChildren(pending);
  try { await action(); }
  catch (error) {
    if(error.code===401 && authenticated)location.reload();
    else if(button===$('#submit') && !authenticated)accessError(error);
    else output.textContent=error.message;
  }
  finally {
    if(output.firstChild===pending) output.textContent='';
    else if(card && output.textContent) output.scrollIntoView({block:'nearest'});
    button.disabled = false;
    if(button===$('#submit'))$('#access-modes').inert=$('#links').inert=false;
  }
}

form.onsubmit = event => {
  event.preventDefault();
  const action = mode;
  const body = Object.fromEntries(new FormData(form));
  if (action === 'reset') body.token = token;
  busy($('#submit'), async () => {
    const data = await api('auth/' + modes[action][2], body);
    if (action === 'login' || action === 'reset') sessions?.postMessage('changed');
    if (action === 'login') return signedIn(data);
    show('login', data.message);
    if (action==='register' || action==='resend') {
      rememberEmail(body.email);
      $('#title').before(status);
      $('#links [data-mode=resend]').hidden=true;
      const resend=node('button','Reenviar confirmação');
      resend.type='button';
      resend.onclick=()=>{show('resend');form.elements.email.focus();};
      status.replaceChildren(node('strong','Confira seu e-mail'),node('p',data.message),resend);
      status.scrollIntoView({block:'center'});
    }
  });
};

// Only the signed-in account's orders can be checked. Do not put order or payment IDs in reset emails.
async function recoverPurchase(){
  const product=catalog[choice];
  if(!selected || !product || (!switchingAccount && !params.has('reset')))return;
  if(product.owned)return product.orders.find(o=>o.status==='approved')?.id;
  if(!product.started && !product.pending && !product.needsCheck)return;
  status.textContent='Conferindo seu pagamento…';
  try{
    await api('library/'+choice+'/refresh',{});
    catalog=await api('library');
    const orders=catalog[choice].orders;
    status.textContent='';
    return (orders.find(o=>o.status==='approved') || orders[0])?.id;
  }catch{
    confirmationUnavailable();
  }
}
function confirmationUnavailable(){
  uncertain=true;
  const retry=node('button','Tentar confirmar novamente');
  retry.onclick=()=>location.reload();
  status.replaceChildren(node('span','Confirmação indisponível. Se já pagou, não compre novamente.'),' ',retry);
}
function switchAccountButton(){
  const swap=node('button','Trocar de conta');
  swap.type='button';
  swap.className='switch-account';
  swap.onclick=logout;
  return swap;
}
const accountAdvice='Se já pagou, não pague novamente. Entre com a conta usada na compra.';
function accountNotice(){
  status.replaceChildren(node('strong','Pedido não encontrado nesta conta.'),
    node('p',accountAdvice),switchAccountButton());
}
async function loadPurchase(){
  catalog = await api('library');
  const receiptId=returnOrder || await recoverPurchase();
  if(changingSession)return {};
  const returned=receiptId && cards.find(card=>catalog[card.dataset.slug]?.orders?.some(o=>o.id===receiptId));
  const product=returned && catalog[returned.dataset.slug];
  const order=product && product.orders.find(o=>o.id===receiptId);
  wrongAccount=Boolean(selected && !uncertain && !order &&
    (returnOrder || (switchingAccount && !catalog[choice]?.orders?.length)));
  if(wrongAccount)accountNotice();
  // A retry remembers only the skill, never an email, a payment identifier or an entitlement.
  if(!uncertain && (returnOrder || switchingAccount)){
    const url=new URL(location.pathname,location.origin);
    if(selected)url.searchParams.set('skill',choice);
    if(query.get('lang'))url.searchParams.set('lang',query.get('lang'));
    history.replaceState(wrongAccount?{resumeSkill:choice}:null,'',url);
  }else if(uncertain && !returnOrder && selected){
    history.replaceState({resumeSkill:choice},'');
  }
  return {returned,product,order};
}
async function signedIn(user) {
  if (authenticated) return;
  authenticated = true;
  clearEmail();
  $('#session-check').hidden=true;
  accountEmail=user.email;
  provider.stop();
  bar.show(user);
  $('#desk').hidden=false;
  $('#desk').classList.add('is-overview');
  $('#tools').hidden=true;
  if(!selected)view=routeView(query);
  const domainsReady=loadDomains();
  form.reset();
  $('#access').hidden = true;

  $('#intro').textContent='';
  if(view==='domains')display();
  $('#session').after(status);
  status.textContent = '';
  for (const card of cards) {
    const free=node('details','');
    free.className='free-download';
    free.append(node('summary',card.hasAttribute('data-free')?'Baixar skill grátis':'Baixar Essencial grátis'),
      downloads(card,false));
    card.lastElementChild.append(free);
  }
  try {
    const payment = query.get('payment_id') || query.get('collection_id');
    const order = query.get('pedido');
    if (order && payment && payment !== 'null') {
      const params = new URLSearchParams({payment_id:payment, reference:order});
      const result = await api('library/confirm?' + params, {});
      status.textContent = result.status === 'approved' ? 'Pagamento aprovado. Sua versão completa está disponível.'
        : label(result.status)+'.';
    }
  } catch (error) {
    if([400,404].includes(error.code))status.textContent=error.message;
    else confirmationUnavailable();
  }
  try {
    const {returned,product,order}=await loadPurchase();
    if(changingSession)return;
    libraryReady=true;
    for (const card of cards) {
      if (catalog[card.dataset.slug]) renderOffer(card, catalog[card.dataset.slug]);
    }
    // Resolve the return from this account's library before display decides which notices to hide.
    if(order && !uncertain)showPaymentResult(returned,product,order);

    const saved=(order || wrongAccount || uncertain) ? null : restoreDesk();
    let opening=freeChoice?'free':selected ? (catalog[choice]?.owned?'paid':'all') : routeView(query);
    if(order && !uncertain && (product.pending || product.needsCheck))opening='orders';
    if(!deskTouched) switchTo(saved?.view || opening,{...saved,move:false});
    else display();
    if(saved){
      if(!deskTouched && showCheckedApproval){
        status.scrollIntoView({block:'center',behavior:'instant'});
      }else domainsReady.then(()=>{
        if(!deskTouched && !changingSession)restorePosition(saved);
      });
    }
    if(wrongAccount || (uncertain && !order))status.scrollIntoView({block:'nearest'});
    if(order){
      if(!uncertain)purchases?.postMessage('updated');
      if(uncertain || !(product.pending || product.needsCheck)){
        const receipt=node('button','Ver pedido');
        receipt.className='receipt';
        receipt.onclick=()=>openOrder(order.id);
        status.append(' ',receipt);
      }
      if(!deskTouched)status.scrollIntoView({block:'nearest'});
    }
    if (selected && !saved && !deskTouched) {
      selectSkill(selected);
      if(view==='free')selected.querySelector('.free-download').open=true;
      selected.setAttribute('tabindex','-1');
      if (!status.textContent) focusResult(selected);
    }
  } catch {
    $('#intro').textContent = 'Não foi possível consultar as versões completas. Atualize a página.';
    libraryFailed=true;
    display();
    $('#intro').append(node('button','Recarregar'));
    $('#intro button').onclick=()=>location.reload();
  }
}

// Use the server's order and entitlement, never a status supplied in the return URL.
function showPaymentResult(card,product,order){
  const box=card.querySelector('.offer');
  const refresh=box.querySelector('.recheck');
  const checkout=box.querySelector('.primary');
  const actions=node('div','');
  actions.className='payment-actions';
  const shortcut=(text,target)=>{
    if(!target)return;
    const button=node('button',text);
    button.onclick=()=>{
      if(view!=='all'||card.hidden) switchTo('all');
      target.scrollIntoView({block:'center'});
      target.focus({preventScroll:true});
    };
    actions.append(button);
  };
  let message=label(order.status);
  if(order.status==='approved' && product.owned){
    approvalCard=card;
    message='Pagamento aprovado. Sua versão completa está disponível.';
  }else if(product.pending || product.needsCheck){
    message=label(product.state)+' · Aguarde a confirmação. Não pague novamente.';
  }else if(order.status==='open'){
    message='Pagamento ainda não confirmado. Se já pagou, confira antes de retomar.';
    if(product.started) shortcut('Retomar pagamento',checkout);
  }else if(['rejected','cancelled','failed','expired'].includes(order.status) && checkout){
    message=label(order.status)+' · Confira os dados e tente novamente no Mercado Pago.';
    shortcut('Tentar novamente',checkout);
  }
  if(refresh && !product.pending && !product.needsCheck){
    const check=node('button','Conferir pagamento');
    check.onclick=()=>{
      if(refresh.disabled)return;
      busy(check,()=>refreshPayment(card.dataset.slug));
    };
    if(product.started)actions.prepend(check);
    else actions.append(check);
    actions.append(node('output',''));
  }
  status.replaceChildren(node('strong',sourceText(card.querySelector('h2'))),node('p',message));
  if(product.started)actions.classList.add('resume-choices');
  if(actions.childElementCount)status.append(actions);
}

const examples={
  "orcamento-inteligente": "Prepare um orçamento para instalar 2 aparelhos a R$ 350 cada. Mostre o total e pergunte quais materiais estão incluídos.",
  "analista-de-editais": "Leia o edital que vou anexar. Liste prazos e documentos obrigatórios, cite a página de cada requisito e sinalize o que falta confirmar.",
  "caneca-3d": "Crie uma caneca 3D azul com minha logo, rotação por toque e opção de salvar a imagem.",
  "vinheta-com-voz": "Crie uma vinheta de oito segundos com minha marca e a fala “Sua ideia começa aqui”.",
  "perfumaria-3d": "Modele um frasco de perfume âmbar com tampa dourada e iluminação suave.",
  "convite-animado": "Crie um convite animado para uma festa no jardim em 15 de maio às 16h.",
  "fones-3d": "Crie fones 3D com acabamento fosco, minha logo e três opções de cor.",
  "oferta-animada": "Monte um anúncio vertical de 10 segundos para um café especial com 15% de desconto.",
  "capa-de-disco": "Crie uma capa de álbum quadrada para Noite Azul com fotografia urbana e tipografia discreta.",
  "rotulo-de-cafe": "Crie um rótulo para o café Serra Alta com ilustração de montanhas e espaço para a origem.",
  "configurador-3d": "Faça uma luminária 3D com acabamento em cobre e controle da intensidade da luz.",
  "vinheta-musical": "Sincronize uma escultura digital com uma batida eletrônica em uma vinheta curta.",
  "arquitetura-editorial": "Planeje cinco fotos de uma sala minimalista com luz natural, indicando ângulo e horário.",
  "foto-de-produto": "Crie uma foto de catálogo de uma garrafa verde sobre fundo claro com sombra suave.",
  "site-de-produto": "Monte uma página de venda de uma mochila com galeria, benefícios e botão de compra.",
  "video-de-produto": "Crie um vídeo vertical de 12 segundos mostrando uma garrafa térmica em uso."
};
function firstPrompt(card){
  const box=node('div','');
  box.className='example-prompt';
  const example=node('p',examples[card.dataset.slug]);
  const copy=node('button','Copiar comando');
  const result=node('span','');
  result.setAttribute('role','status');
  copy.type='button';
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(example.textContent);
      result.textContent='Comando copiado';
    }catch{
      window.getSelection()?.selectAllChildren(example);
      result.textContent='Selecione e copie o texto acima.';
    }
  };
  box.append(node('strong','Primeiro comando'),example,copy,result);
  return box;
}
function usageGuide(){
  const guide=node('details','');
  guide.className='usage-guide';
  guide.append(node('summary','Como usar minha skill'));
  for(const [name,instruction] of [
    ['Claude','Baixe o ZIP. Na área de skills do Claude, envie o arquivo sem descompactar, ative a skill e peça para usá-la em uma conversa.'],
    ['ChatGPT','Baixe o TXT, abra o arquivo e cole as instruções em uma nova conversa. Depois descreva sua tarefa e forneça os dados necessários.'],
    ['Codex','Extraia o ZIP na pasta .agents/skills do projeto. Mantenha o arquivo SKILL.md dentro da pasta da skill. No Codex, digite $ e selecione a skill.']
  ]){
    guide.append(node('strong',name),node('p',instruction));
  }
  return guide;
}
function downloads(card, paid, compact=false) {
  const group = document.createElement('div');
  group.className = 'actions';
  for (const format of ['zip','txt']) {
    const button = document.createElement('button');
    button.textContent = 'Baixar ' + format.toUpperCase() + (compact ? '' : paid ? ' · Completa' : card.hasAttribute('data-free') ? '' : ' · Essencial');
    button.setAttribute('aria-label', button.textContent + ' · ' + sourceText(card.querySelector('h2')) + (paid ? ' completa' : ' essencial'));
    button.onclick = () => busy(button, () => download(card.dataset.slug, format, paid));
    group.append(button);
  }
  const guide=node('p','ZIP para instalar no Claude ou Codex. TXT para copiar as instruções e colar em outra IA.');
  guide.className='format-guide';
  group.append(guide);
  group.append(firstPrompt(card));
  if(paid)group.append(usageGuide());
  group.append(node('output',''));
  return group;
}

function showApproval(card,highlight){
  approvalCard=card;
  showCheckedApproval=highlight;
  status.replaceChildren(node('strong',sourceText(card.querySelector('h2'))),
    node('p','Pagamento aprovado. Sua versão completa está disponível.'));
  if(!highlight)return;
  const access=node('button','Acessar minha skill');
  access.className='open-skill primary';
  access.onclick=()=>{
    access.remove();
    openSkill('paid',card);
  };
  status.append(access);
  const approved=catalog[card.dataset.slug].orders?.find(order=>order.status==='approved');
  if(approved){
    const receipt=node('button','Ver pedido aprovado');
    receipt.className='receipt';
    receipt.onclick=()=>openOrder(approved.id);
    status.append(receipt);
  }
}
async function refreshPayment(slug){
  const result=await api('library/' + slug + '/refresh', {});
  if(result.owned && ['orders','paid','all'].includes(view)){
    checkedSkill=slug;
    rememberDesk();
  }
  try{
    for(const order of catalog[slug].orders){
      if(groupFor(order)==='waiting')sessionStorage.setItem('ka-checked-'+order.id,String(Date.now()));
    }
  }catch{ /* The server timestamp is still available without browser storage. */ }
  location.reload();
}

function renderOffer(card, product) {
  const slug = card.dataset.slug;
  const title = sourceText(card.querySelector('h2'));
  const returnedSlug=Object.keys(catalog).find(key=>catalog[key].orders?.some(o=>o.id===query.get('pedido')));
  const waiting=uncertain && slug===(returnedSlug || choice);
  const box = document.createElement('div');
  box.className = 'offer';
  const heading = document.createElement('h3');
  heading.textContent = product.owned ? 'Versão completa · Liberada' : 'Versão completa';
  const description = document.createElement('p');
  description.textContent = slug === 'orcamento-inteligente'
    ? 'Compare até três propostas, calcule margem e desconto máximo, e prepare mensagens de acompanhamento.'
    : 'Compare lotes, confira documentos da empresa, compare o prazo original com o corrigido e identifique o impacto por lote e monte uma matriz de riscos com responsáveis.';
  box.append(heading, description);
  if(product.orders?.some(o=>o.duplicate)) box.append(node('p','Possível cobrança duplicada. Confira Meus pedidos e fale com o suporte.'));
  if (product.owned) box.append(downloads(card, true));
  else if(wrongAccount && card===selected){
    box.replaceChildren(node('p',accountAdvice),switchAccountButton());
  }else if (waiting || product.pending || product.needsCheck || !product.available) {
    const note = document.createElement('p');
    note.textContent = waiting ? 'Confirme o pagamento no aviso acima.' : product.needsCheck ? 'Confira o pedido anterior antes de comprar de novo.' : product.pending ? label(product.state)+' · Aguarde a confirmação. Não pague novamente.' : 'Compra temporariamente indisponível.';
    box.append(note);
  } else {
    const price = (product.price / 100).toLocaleString('pt-BR', {style:'currency',currency:'BRL'});
    const terms = document.createElement('p');
    terms.textContent = price + ' · Compra única. Baixe o ZIP e o TXT aqui após a aprovação. Não inclui assinatura de IA.';
    const button = document.createElement('button');
    button.className = 'primary';
    const retry=product.orders?.some(o=>['cancelled','failed','rejected','expired'].includes(o.status));
    button.textContent=product.started?'Retomar no Mercado Pago · '+price
      :retry?'Tentar novamente · '+price+' · Mercado Pago':'Comprar Completa por '+price+' · Mercado Pago';
    button.setAttribute('aria-label', button.textContent + ' · ' + title);
    button.onclick = () => busy(button, async () => {
      const {url} = await api('library/' + slug + '/buy', {});
      const target = new URL(url);
      if (target.origin !== 'https://www.mercadopago.com.br') throw new Error('Checkout indisponível.');
      if (!await checkAccount() || changingSession) {
        throw new Error('Não foi possível confirmar a conta. Confira sua biblioteca antes de tentar novamente.');
      }
      location.assign(target.href);
    });
    if(product.orders?.length)box.append(terms,button);
    else {
      box.prepend(button);
      box.append(terms);
    }
  }
  if (!product.owned && (product.started || product.pending || product.needsCheck || product.orders?.some(o=>o.status==='expired'))) {
    const refresh = document.createElement('button');
    refresh.textContent = 'Já paguei · Conferir pagamento';
    refresh.className = 'recheck';
    refresh.onclick = () => busy(refresh, () => refreshPayment(slug));
    const resume=product.started && box.querySelector('button.primary');
    if(resume){
      const choices=node('div','');
      choices.className='resume-choices';
      choices.append(refresh,resume);
      box.append(choices);
    }else box.append(refresh);
  }
  if (product.state && !product.owned && !product.pending)
    box.prepend(node('p',product.started?'Pagamento ainda não confirmado. Se já pagou, confira antes de retomar.':label(product.state)));
  const firstChoice=!product.owned && !product.orders?.length && !waiting && !wrongAccount;
  if(!wrongAccount || card!==selected)box.prepend(purchaseSteps(product.owned?2:1,firstChoice));
  const checkout=box.querySelector('.resume-choices,.primary,.recheck');
  if(checkout)checkout.after(node('output',''));
  const free=card.querySelector('.free-download');
  free.classList.toggle('edition-choice',firstChoice);
  if(firstChoice)free.after(box);
  else free.before(box);
  if(product.owned) card.querySelector('small').textContent='Comprada · Completa';
  if(product.state==='in_mediation') box.append(help(product.orders.find(o=>o.status==='in_mediation').id));
}
async function download(slug, format, paid) {
  try {
    const path = paid ? 'library/' + slug + '/download/' : 'skills/' + slug + '/';
    const blob = await api(path + format, null, true);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = slug + (paid ? '-completa.' : '.') + format;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } catch (error) {
    if (error.code === 401) return location.reload();
    throw error;
  }
}

const originalHash=location.hash;
if (originalHash) history.replaceState(null, '', location.pathname + location.search);
async function start() {
  config={email_ready:true};
  const settings=api('config').catch(()=>null);
  if (params.has('reset')) {
    token = params.get('reset');
    show('reset');
  } else if (params.has('verify')) {
    try {
      await api('auth/verify', {token:params.get('verify')});
      show('login', 'E-mail confirmado. ');
      fillEmail(form.elements.email);
      status.append(node('strong','Agora entre com seu e-mail e senha.'));
    } catch (error) { show('login', error.message); }
  } else {
    try { return signedIn(await api('me')); }
    catch (error) { if (error.code !== 401) throw error; }
    show('login');
  }
  const loaded=await settings;
  if(authenticated)return;
  if(loaded){
    config=loaded;
    if(!config.email_ready && ['login','register'].includes(mode)){
      $('#hint').hidden=false;
      $('#hint').textContent='Envio de e-mails temporariamente indisponível. Use Google ou uma conta já confirmada.';
    }
    provider.start(config.google_client_id);
  }else{
    provider.start(null);
  }
}
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
async function connect() {
  status.replaceChildren();
  $('#session-check').hidden=false;
  $('#title').hidden=true;
  try { await start(); }
  catch (error) {
    $('#session-check').hidden=true;
    $('#title').hidden=false;
    $('#title').textContent='Não foi possível verificar sua sessão';
    status.textContent=error.message+' ';
    const retry=document.createElement('button');
    retry.type='button';
    retry.textContent='Tentar novamente';
    retry.onclick=connect;
    status.append(retry);
  }
}
window.addEventListener('hashchange',()=>{
  if (/^#(verify|reset)=/.test(location.hash)) location.reload();
});
if (location.hostname==='www.karenangelis.com') {
  location.replace('https://karenangelis.com'+location.pathname+location.search+originalHash);
} else queueMicrotask(connect);

let domainOrders=null, domainFailed=false, libraryFailed=false;
let approvalCard=null, showCheckedApproval=false;
let checkedSkill;
let catalog={}, libraryReady=false, uncertain=false, view='overview', detailId='';
function help(id) {
  const a=node('a','Falar com suporte');
  a.href='https://wa.me/5547997336808?text='+encodeURIComponent('Preciso de ajuda com o pedido '+id);
  return a;
}
async function loadDomains(){
  const request=++domainRequest;
  try {
    const list=[];
    let more=true;
    while(more){
      const page=await api(list.length?'orders?offset='+list.length:'orders');
      list.push(...page.orders);
      more=page.more && page.orders.length;
    }
    if(request!==domainRequest || changingSession)return;
    if(!domainFailed && libraryReady && $('#domain-info a') && JSON.stringify(domainOrders)===JSON.stringify(list))return;
    domainFailed=false;
    domainOrders=list;
    const active=list.filter(o=>o.status==='active' && o.expires*1000>Date.now()).length;
    const requests=list.filter(o=>['requested','paid','registering','registration_pending'].includes(o.status)).length;
    $('#registered').textContent=active;
    $('#requested').textContent=requests;
    const showRequests=!active && requests>0;
    $('#domains-tab').classList.toggle('show-requests',showRequests);
    $('#domains-tab strong').textContent=showRequests?requests:active;
    $('#request-summary').replaceChildren(node('span',showRequests?'Domínios ativos':'Solicitações'), ' · '+(showRequests?active:requests));
    $('#domain-info').replaceChildren(node('a','Consultar domínio'),node('a','Gerenciar domínios'));
    $('#domain-info a').href='/dominios/';
    $('#domain-info a:last-child').href='/dominios/#my-domains';
    if(libraryReady || libraryFailed || view==='domains')display();
  } catch {
    if(request!==domainRequest || changingSession)return;
    domainFailed=true;
    const retry=retryDomains();
    $('#domain-info').hidden=false;
    $('#domain-info').replaceChildren(node('span','Não foi possível atualizar os domínios.'),retry);
    display();
  }
}
function retryDomains(){
  const retry=node('button','Tentar novamente');
  retry.onclick=()=>{retry.disabled=true;loadDomains();};
  return retry;
}
function domainUrl(o){return '/dominios/?pedido='+encodeURIComponent(o.id)+'#my-domains';}
function domainStatus(o){
  if(o.status==='awaiting_payment' && o.attempt) return 'Última tentativa · '+label(o.attempt);
  return validity(o) || label(o.status);
}
function updateCount(hits,filtered){
  const total=Object.values(catalog).reduce((n,p)=>n+(p.orders?.length||0),0);
  const count=libraryReady && domainOrders && !domainFailed ? total+domainOrders.length : '—';
  $('#history strong').textContent=count;
  const domainSearch=view==='domains' && filtered;
  $('#order-count').hidden=!!detailId || (view!=='orders' && !domainSearch);
  const totalLabel=filtered?hits+' / '+count:count;
  const summary=domainSearch ? hits+' / '+(domainOrders?.length ?? '—') : totalLabel;
  $('#total').replaceChildren(node('strong',domainSearch?'Meus domínios':'Meus pedidos'),document.createTextNode(' · '+summary));
  $('#clear-orders').hidden=!filtered;
}
function domainContact(row){
  const renew=row.status==='active';
  const contact=node('a',renew?'Solicitar renovação':'Continuar no WhatsApp');
  const message=renew?'Quero renovar o domínio ':'Quero acompanhar o registro de ';
  contact.href='https://wa.me/5547997336808?text='+encodeURIComponent(message+row.domain+'. Pedido '+row.id);
  contact.target='_blank';
  contact.rel='noopener noreferrer';
  return contact;
}
function renderDomains(words){
  const container=$('#domain-list');
  container.replaceChildren();
  let count=0;
  for(const row of [...domainOrders||[]].sort(byUrgency)){
    const state=domainStatus(row);
    if(view==='domains' && !matchesOrder({...row,title:row.domain},words))continue;
    const entry=node('section','');
    const title=domainName('h2',row.domain);
    entry.append(title,node('strong',state));
    if(row.expires)entry.append(node('p','Validade informada · '+new Date(row.expires*1000).toLocaleDateString('pt-BR',{timeZone:'UTC'})));
    if(nextStep(row))entry.append(node('p',nextStep(row)));
    const actions=node('div','');
    const connect=row.status==='active' && row.nameservers?.length;
    const details=node('a',connect?'Conectar ao site':'Ver pedido');
    details.href=domainUrl(row);
    actions.append(details);
    if(row.status==='active'|| row.status==='requested'){
      const contact=domainContact(row);
      if(needsConnectionHelp(row)){
        const connectHelp=connectionHelp(row);
        connectHelp.className='connect';
        actions.append(connectHelp);
        contact.className='secondary';
      }
      actions.append(contact);
    }
    entry.append(actions);
    container.append(entry);
    count++;
  }
  return count;
}
const paymentDetails=$('#pending-payments');
paymentDetails.ontoggle=()=>{
  if(paymentDetails.open)paymentDetails.scrollIntoView({block:'nearest'});
};
function renderAttention(recentIds,matchingSkills,hasPurchases){
  const box=$('#attention');
  box.replaceChildren();
  const domains=(view==='overview' ? domainOrders||[] : []).filter(o=>needsAttention(o) && !recentIds.has(o.id)).sort(byUrgency);
  const pending=cards.filter(card=>{
    if(view!=='overview' && view!=='paid')return false;
    if(view==='paid' && !matchingSkills.has(card))return false;
    const item=catalog[card.dataset.slug];
    if(item?.orders?.some(o=>recentIds.has(o.id) && groupFor(o)==='waiting'))return false;
    if(!status.hidden && status.querySelector('.payment-actions') && item?.orders?.some(o=>o.id===query.get('pedido')))return false;
    return item && !item.owned && (item.pending || item.started || item.needsCheck);
  });
  const total=domains.length+pending.length;
  // When a download is available, keep it ahead of unrelated payment notices.
  const compact=view==='paid' && hasPurchases && pending.length>0;
  paymentDetails.hidden=!compact;
  if(compact){
    paymentDetails.querySelector('strong').textContent=pending.length;
    if(box.parentElement!==paymentDetails)paymentDetails.append(box);
  }else if(box.parentElement===paymentDetails){
    paymentDetails.open=false;
    $('#overview').before(box);
  }
  box.hidden=!total;
  if(!total)return;
  if(total>1 && !compact)box.append(node('strong','Pendências'),document.createTextNode(' · '+total));
  for(const domain of domains.slice(0,2)){
    const link=node('a','Ver pedido');
    link.href=domainUrl(domain);
    const row=node('div','');
    row.append(domainName('strong',domain.domain),node('span',domainStatus(domain)));
    if(validity(domain) && domain.expires) row.append(node('span',new Date(domain.expires*1000).toLocaleDateString('pt-BR',{timeZone:'UTC'})));
    row.append(link);
    box.append(row);
  }
  if(domains.length>2){
    const more=node('button','Ver todos os domínios');
    more.onclick=()=>switchTo('domains');
    box.append(more);
  }
  for(const card of pending){
    const button=node('button','Ver pagamento');
    button.onclick=()=>openSkill('all',card);
    const row=node('div','');
    const item=catalog[card.dataset.slug];
    row.append(node('strong',sourceText(card.querySelector('h2'))),node('span',label(item.state)));
    if(view==='paid'){
      const waiting=item.pending && !item.needsCheck && !['checking','in_mediation'].includes(item.state);
      row.append(node('p',waiting
        ? 'A skill ficará disponível aqui após a confirmação do pagamento. Não pague novamente.'
        : 'Confira o pagamento deste pedido antes de continuar.'));
    }
    row.append(button);
    box.append(row);
  }

}
function orderTools(row){
  const tools=node('div','');
  tools.className='order-tools';
  const copy=node('button','Copiar código completo');
  const result=node('output','');
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(row.id);
      result.textContent='Código copiado';
    }catch{
      const code=node('input','');
      code.readOnly=true;
      code.value=row.id;
      code.setAttribute('aria-label',copy.textContent);
      result.replaceChildren(code);
      code.select();
    }
  };
  if(row.card && (groupFor(row)==='waiting' || row.status==='expired') && !catalog[row.card.dataset.slug].owned){
    const check=node('button','Conferir pagamento');
    check.className='primary';
    check.onclick=()=>busy(check,()=>refreshPayment(row.card.dataset.slug));
    tools.append(check);
  }
  tools.append(copy,result);
  return tools;
}

function paymentTime(row){
  const changed=Math.max(0,...(row.payments||[]).map(p=>(p.updated||0)*1000));
  let checked=0;
  try{checked=Number(sessionStorage.getItem('ka-checked-'+row.id));}catch{}
  const when=Math.max(changed,checked);
  if(!Number.isFinite(when) || !when || when>8640000000000000)return null;
  const stamp=node('time',new Date(when).toLocaleString(document.documentElement.lang));
  stamp.dateTime=new Date(when).toISOString();
  const line=node('p','');
  line.className='payment-time';
  line.append(node('span',checked>changed?'Última consulta':'Última atualização'),' · ',stamp);
  return line;
}

function addStartActions(container){
  const explore=node('button','Ver skills gratuitas');
  explore.className=view==='domains'?'secondary':'primary';
  explore.onclick=()=>switchTo('free');
  const domain=node('a','Consultar domínio');
  domain.href='/dominios/';
  if(view==='domains'){
    domain.className='primary';
    container.append(domain,explore);
  }else container.append(explore,domain);
}
// The same priority applies to filtered results and recent orders.
const stages=['Sua ação é necessária','Aguardando confirmação','Concluídos','Encerrados'];
function stage(row){
  if(row.domain && validity(row))return 0;
  if(row.duplicate || ['requested','review_required','awaiting_payment'].includes(row.status))return 0;
  if(row.status==='open')return row.card && catalog[row.card.dataset.slug]?.owned ? 3 : 0;
  if(['approved','active'].includes(row.status))return 2;
  if(['cancelled','refunded','charged_back','expired','failed','checkout_failed','rejected'].includes(row.status))return 3;
  return 1;
}
// The quick filters and detailed select share a value for back/forward restoration.
const stageBar=$('#stage-filters');
const situationSelect=$('#situation');
const stageButtons=stages.map((title,index)=>{
  const key='stage'+index;
  const option=node('option',title);
  option.value=key;
  option.hidden=true;
  situationSelect.append(option);
  const button=node('button','');
  button.type='button';
  button.value=key;
  button.append(node('span',title),node('strong','0'));
  button.onclick=()=>{
    situationSelect.value=situationSelect.value===key?'':key;
    situationSelect.dispatchEvent(new Event('change'));
  };
  stageBar.append(button);
  return button;
});
function orderResults(orders,words){
  const selected=situationSelect.value;
  const counts=stages.map(()=>0);
  const results=orders.filter(row=>{
    const index=stage(row);
    const title=stages[index];
    if(!matchesOrder({...row,title:[row.title,title,t(title)].join(' ')},words))return false;
    counts[index]++;
    if(selected.startsWith('stage'))return selected==='stage'+index;
    return !selected || groupFor(row)===selected || (selected==='refund' && row.payments?.some(p=>p.refunded));
  });
  stageButtons.forEach((button,index)=>{
    const active=button.value===selected;
    button.hidden=!active && !counts[index];
    button.setAttribute('aria-pressed',String(active));
    button.querySelector('strong').textContent=counts[index];
  });
  if(selected && !results.length && counts.some(Boolean)){
    const other=node('button','Mostrar resultados de outras etapas');
    other.type='button';
    other.className='other-stages';
    other.onclick=()=>{
      situationSelect.value='';
      situationSelect.dispatchEvent(new Event('change'));
      $('#filter').focus({preventScroll:true});
    };
    $('#empty').replaceChildren(node('p','Há resultados fora do filtro atual.'),other);
  }
  stageBar.hidden=!orders.length || (!results.length && !selected);
  return results.sort(byStage);
}
function byStage(a,b){return stage(a)-stage(b) || b.created-a.created;}
function overviewPriority(row){
  return stage(row)===0 || (row.card && groupFor(row)==='waiting' && !catalog[row.card.dataset.slug]?.owned);
}
function renderOverview(orders){
  const recent=$('#recent');
  recent.replaceChildren();

  $('#all-orders').hidden=orders.length===0;
  if(!orders.length){
    const start=node('div','');
    start.className='start-here';
    if(domainFailed || libraryFailed)return;
    if(!libraryReady || !domainOrders){
      start.append(node('p',!libraryReady?'Carregando compras…':'Consultando domínios…'));
    }else{
      start.append(node('h2','Você ainda não tem pedidos'),node('p','Suas compras e solicitações de domínio aparecerão aqui.'));
      addStartActions(start);
    }
    recent.append(start);
    return;
  }
  const priority=orders.filter(overviewPriority);
  const others=orders.filter(row=>!overviewPriority(row));
  for(const [heading,rows] of [['Precisa da sua atenção',priority],['Pedidos recentes',others]]){
    if(!rows.length)continue;
    recent.append(node('h2',heading));
    for(const row of rows)recent.append(overviewItem(row,rows===priority));
  }
}
function overviewItem(row,priority){
  const item=node('div','');
  item.className=priority?'recent-item priority-order':'recent-item';
  const description=node('div','');
  description.append(row.domain?domainName('strong',row.domain):node('strong',t(row.title)),
    node('p',row.domain?domainStatus(row):label(row.status)));
  if(priority){
    const tip=row.duplicate?'Confira o pedido com o suporte antes de pagar.':
      row.domain?nextStep(row):'Confira o pagamento antes de continuar.';
    if(tip)description.append(node('p',tip));
  }
  const action=row.domain && row.status==='requested'?domainContact(row):node('button','Ver pedido');
  if(row.domain && row.status!=='requested'){
    if(['paid','registering','registration_pending'].includes(row.status))action.textContent='Acompanhar registro';
    action.onclick=()=>{location.href=domainUrl(row);};
  }else if(row.card && row.status==='approved' && catalog[row.card.dataset.slug].owned){
    action.textContent='Acessar skill';
    action.onclick=()=>openSkill('paid',row.card);
  }else if(row.card){
    if(priority)action.textContent='Conferir pagamento';
    action.onclick=()=>openOrder(row.id);
  }
  item.append(description,node('time',date(row.created)),action);
  return item;
}
$('#action-count').onclick=()=>switchTo('orders',{situation:'stage0'});
$('#all-orders').onclick=$('#all-from-detail').onclick=()=>switchTo('orders');
function openOrder(id){
  switchTo('orders',{detailId:id});
}

function purchaseTerms(product){
  if(!product?.owned)return '';
  const amounts=product.orders.filter(order=>order.status==='approved' && order.amount)
    .map(order=>amountTerms(order.amount));
  return ['comprada compradas',t('Skills compradas'),...amounts].join(' ');
}

function display(){
  $('#filter').placeholder=view==='orders'?'Pedido, pagamento ou data':view==='domains'?'Nome ou pedido':'Buscar skill';
  $('#filter').setAttribute('aria-label',$('#filter').placeholder);
  for(const b of document.querySelectorAll('[data-view]'))
    b.setAttribute('aria-pressed',b.dataset.view===view || (view==='free' && b.dataset.view==='all'));
  const home=view==='overview';
  $('#intro').hidden=view==='domains';
  const warning=$('#order-warning');
  warning.hidden=!domainFailed || !(home || view==='orders');
  if(!warning.hidden)warning.replaceChildren(node('span','Lista incompleta. Não foi possível atualizar os pedidos de domínio.'),retryDomains());
  status.hidden=view==='domains' || view==='free' || (home && !uncertain);
  $('#desk').classList.toggle('is-overview',home);
  $('#overview').hidden=!home;

  $('#history strong').hidden=$('#domains-tab strong').hidden=!home;
  $('#request-summary').hidden=!home || !domainOrders;
  const domainLabel=$('#domains-tab').classList.contains('show-requests')?'Solicitações':'Domínios ativos';
  $('#domains-tab span').textContent=home?domainLabel:'Meus domínios';
  const input=$('#filter').value;
  const isOrder=view==='orders' || view==='domains';
  const term=isOrder ? orderSearch(input) : input.trim();
  const words=isOrder ? term.split(/\s+/) : skillSearch(term);
  const count=renderDomains(words);
  $('#tools').hidden=home || (view==='domains' && !term && !domainFailed && domainOrders?.length===0);
  let hits=view==='domains'?count:0;
  $('#domains-pane').hidden=view!=='domains';
  $('#domain-info').hidden=false;
  $('#skill-help').hidden=home || view==='domains';
  $('#situation').hidden=view!=='orders';
  $('[data-view=free]').hidden=!['all','free'].includes(view);
  const orders=(domainOrders||[]).map(o=>({...o,title:o.domain}));
  const matchingSkills=new Set();
  const owned=card=>!!catalog[card.dataset.slug]?.owned;
  const rank=card=>card===selected && view==='all' ? -1 : owned(card) ? 0 : catalog[card.dataset.slug]?.pending ? 1 : 2;
  for(const card of [...cards].sort((a,b)=>rank(a)-rank(b))){
    const slug=card.dataset.slug;
    const title=sourceText(card.querySelector('h2'));
    const product=catalog[slug];
    const category=originalLabels.get(slug).split(' · ')[0];
    const description=sourceText(card.querySelector('p'));
    const price=view==='paid' ? purchaseTerms(product) : product?.price ? amountTerms(product.price) : '';
    const keywords=skillKeywords(slug,!card.hasAttribute('data-free'),
      [title,t(title),category,t(category),description,t(description),price].join(' '));
    // History describes the actual transaction, not the free edition or checkout offer.
    for(const o of product?.orders||[]) orders.push({...o,title,card,keywords:skillDescription(slug,[title,t(title),category,t(category)].join(' '))});
    const matches=matchesWords(keywords,words);
    if(matches)matchingSkills.add(card);
    card.hidden=home || ['orders','domains'].includes(view)||(view==='paid'&&!owned(card))||!matches;
    const box=card.querySelector('.offer');
    if(box) box.hidden=view==='free';
    if(!card.hasAttribute('data-free')){
      const text=view==='free'?'Essencial grátis':owned(card)?'Comprada · Completa':originalLabels.get(slug);
      card.querySelector('small').textContent=t(text);
    }
    $('.cards').append(card);
    if(!card.hidden) hits++;
  }
  const countAction=$('#action-count');
  const actions=home ? orders.filter(row=>stage(row)===0).length : 0;
  countAction.hidden=!actions || !libraryReady || domainFailed || !domainOrders;
  countAction.querySelector('strong').textContent=actions;
  $('#purchased strong').textContent=libraryReady?cards.filter(owned).length:'—';
  const records=$('#records');
  records.hidden=view!=='orders';
  records.replaceChildren();
  let lastStage=-1;
  $('#empty').querySelector('.other-stages')?.remove();
  stageBar.hidden=true;
  const detail=detailId && orders.find(row=>row.card && row.id===detailId);
  if(!detail)detailId='';
  $('#all-from-detail').hidden=!detail;
  if(detail)$('#tools').hidden=true;
  const matchesInHistory=detail ? [detail] : view==='orders' ? orderResults(orders,words) : [];
  if(approvalCard && !uncertain){
    const active=$('.cards article.selected:not([hidden])');
    const inPurchases=view==='paid' && !approvalCard.hidden && (!active || active===approvalCard);
    status.hidden=!showCheckedApproval && !inPurchases;
  }else if(!uncertain && query.has('pedido')){
    const returned=orders.find(row=>row.id===query.get('pedido') && row.card);
    if(returned){
      const filteredOut=view==='orders' && !matchesInHistory.includes(returned);
      if(filteredOut || view==='paid' || (view==='all' && returned.card.hidden))status.hidden=true;
    }
  }
  for(const row of matchesInHistory){
    const payments=row.payments||[];
    if(!detail && stage(row)!==lastStage){
      lastStage=stage(row);
      records.append(node('h2',stages[lastStage]));
    }
    hits++;
    const record=node('article','');
    const info=node('div','');
    if(row.domain){
      info.append(node('small',domainStatus(row)),domainName('h2',row.domain),
        node('p',date(row.created)+' · Pedido '+shortOrder(row.id)));
      if(row.amount)info.append(node('p',(row.assisted?'Total recebido · ':'Valor do pedido · ')+brl(row.amount)));
      if(row.expires)info.append(node('p','Validade informada · '+new Date(row.expires*1000).toLocaleDateString('pt-BR',{timeZone:'UTC'})));
      if(nextStep(row))info.append(node('p',nextStep(row)));
      const link=node('a','Ver detalhes do domínio');
      link.href=domainUrl(row);
      info.append(link);
      if(row.status==='requested'){
        const contact=domainContact(row);
        contact.className='continue-chat';
        info.append(contact);
      }
      if(needsConnectionHelp(row))info.append(connectionHelp(row));
      info.append(orderTools(row));
      record.append(info);
      records.append(record);
      continue;
    }
    info.append(node('small',label(row.status)),node('h2',row.title+' · Completa'),
      node('p',date(row.created)+' · '+brl(row.amount)+' · Pedido '+shortOrder(row.id)));
    if(row.duplicate) info.append(node('strong','Possível cobrança duplicada. Há uma única licença. Fale com o suporte.'));
    if(!payments.length) info.append(node('p',row.payment_id?'Pagamento '+row.payment_id:'Sem pagamento confirmado'));
    for(const p of payments){
      info.append(node('p','Pagamento '+p.payment_id+' · '+label(p.status)));
      if(p.refunded) info.append(node('p','Devolvido '+brl(p.refunded)+' · Saldo '+brl(row.amount-p.refunded)));
    }
    const stamp=paymentTime(row);
    if(stamp)info.append(stamp);
    if(row.status==='approved' && owned(row.card)){
      info.append(downloads(row.card,true,true));
    } else {
      const jump=node('button','Ver skill e pagamento');
      jump.onclick=()=>openSkill('all',row.card);
      info.append(jump);
    }
    info.append(orderTools(row),help(row.id));
    record.append(info);
    records.append(record);
  }
  updateCount(hits,Boolean(term || $('#situation').value));
  const recent=home?orders.filter(o=>!o.domain || !validity(o)).sort(byStage).slice(0,4):[];
  renderAttention(new Set(recent.map(o=>o.id)),matchingSkills,hits>0);
  if(home){
    $('#overview').hidden=!recent.length && (orders.length>0 || domainFailed || libraryFailed);
    renderOverview(recent);
  }
  $('#empty').hidden=home || (view==='paid' && !$('#attention').hidden) || (domainFailed && ['domains','orders'].includes(view)) || hits!==0 || (!libraryReady && ['paid','orders'].includes(view)) || (['orders','domains'].includes(view) && !domainOrders);
  const empty=$('#empty');
  if(empty.hidden)return;
  empty.classList.remove('start-here');
  if(empty.querySelector('.other-stages'))return;
  if(view==='paid' && term){
    const orderWords=orderSearch(input).split(/\s+/);
    const pending=orders.some(row=>row.card && groupFor(row)==='waiting' && matchesOrder(row,orderWords));
    if(pending){
      const show=node('button','Ver pagamento em Meus pedidos');
      show.type='button';
      show.className='secondary';
      show.onclick=()=>{
        switchTo('orders',{term:input,situation:'waiting'});
        focusResult($('#records article'),$('#filter'));
      };
      empty.classList.add('start-here');
      empty.replaceChildren(node('p','Há um pagamento em andamento para esta busca.'),show);
      return;
    }
  }
  if(!term && view==='domains') $('#empty').textContent='Você ainda não tem domínios ou solicitações.';
  else if(!hits && !term && view==='orders' && !$('#situation').value) $('#empty').textContent='Você ainda não tem pedidos';
  else if(!hits && !term && view==='paid') $('#empty').textContent='Você ainda não comprou uma edição completa. As versões gratuitas já estão disponíveis.';
  else if(view==='domains') $('#empty').textContent='Nenhum domínio encontrado. Busque pelo nome ou pelo número do pedido.';
  else if(view==='orders') $('#empty').textContent='Nenhum pedido corresponde aos filtros.';
  else $('#empty').textContent='Nenhum resultado nesta seção. Confira a biblioteca ou ajuste a busca.';
  if(!term && !$('#situation').value){
    empty.classList.add('start-here');
    empty.replaceChildren(node('p',empty.textContent));
    addStartActions(empty);
    if(view==='domains' && !$('#domain-info button'))$('#domain-info').hidden=true;
  }
}
// Bind the return to this history entry and this account, never to a public URL.
function rememberDesk(){
  if(!authenticated || (!libraryReady && !libraryFailed) || changingSession)return;
  try {
    const key=history.state?.desk || crypto.randomUUID();
    const skill=$('.cards article.selected:not([hidden])')?.dataset.slug;
    const approval=checkedSkill || (showCheckedApproval ? approvalCard?.dataset.slug : undefined);
    const entry={key,owner:accountEmail,view,detailId,checkedSkill:approval,skill,
      term:$('#filter').value,situation:$('#situation').value,scroll:scrollY};
    deskEntries.set(key,entry);
    if(deskEntries.size>50)deskEntries.delete(deskEntries.keys().next().value);
    sessionStorage.setItem('ka-desk',JSON.stringify([...deskEntries.values()]));
    if(!history.state?.desk)history.replaceState({...history.state,desk:key},'');
  } catch { /* Storage is optional. */ }
}
window.addEventListener('pagehide',rememberDesk);
function restoreDesk(){
  if(!history.state?.desk || new URLSearchParams(location.search).has('pedido')) return;
  try {
    const saved=deskEntries.get(history.state.desk);
    if(saved?.key===history.state.desk && saved.owner===accountEmail &&
      ['overview','all','orders','paid','free','domains'].includes(saved.view)) return saved;
  } catch { /* A fresh visit starts in the library. */ }
}
function selectSkill(card){
  for(const item of cards)item.classList.toggle('selected',item===card);
}
function openSkill(section,card){
  switchTo(section,{skill:card.dataset.slug});
}
function focusResult(target,anchor=target){
  if(!target)return;
  target.tabIndex=-1;
  target.focus({preventScroll:true});
  anchor.scrollIntoView({block:'start'});
}
// Restore the history of this tab across reloads, keeping the same 50-entry limit.
const deskEntries=new Map();
try{
  const saved=JSON.parse(sessionStorage.getItem('ka-desk'));
  for(const entry of (Array.isArray(saved)?saved.slice(-50):[saved])){
    if(entry?.key)deskEntries.set(entry.key,entry);
  }
}catch{ /* Navigation also works without storage. */ }
function routeView(params){
  const name=params.get('view');
  if(['domains','paid','orders','all','free'].includes(name))return name;
  return params.has('pedido')?'orders':'overview';
}
function restorePosition(saved){
  window.scrollTo({top:saved?.scroll || 0,behavior:'instant'});
  if(!saved?.skill || saved.view!=='paid')return;
  const card=cards.find(c=>c.dataset.slug===saved.skill && !c.hidden);
  const actions=card?.querySelector('.offer .actions');
  if(!actions)return;
  const last=actions.querySelectorAll('button')[1];
  if(last && last.getBoundingClientRect().bottom>innerHeight)focusResult(card);
}
window.addEventListener('popstate',()=>{
  if(!authenticated || (!libraryReady && !libraryFailed))return;
  deskTouched=true;
  const saved=restoreDesk();
  switchTo(saved?.view || routeView(new URLSearchParams(location.search)),{...saved,move:false});
  requestAnimationFrame(()=>restorePosition(saved));
});
function switchTo(next,{term='',move=true,situation='',detailId:orderId='',skill,checkedSkill:checked}={}){
  if(move){
    deskTouched=true;
    if(next!==view || detailId!==orderId){
      rememberDesk();
      // Keep search terms, payment references and customer details out of shared links.
      const url=new URL(location.pathname,location.origin);
      if(next!=='overview')url.searchParams.set('view',next);
      const lang=new URLSearchParams(location.search).get('lang');
      if(lang)url.searchParams.set('lang',lang);
      history.pushState(null,'',url);
    }
  }
  showCheckedApproval=false;
  view=next;
  detailId=next==='orders'?orderId:'';
  $('#filter').value=term;
  $('#situation').value=situation;
  const target=skill && cards.find(card=>card.dataset.slug===skill);
  if(target){
    selectSkill(target);
    if(approvalCard && target!==approvalCard){
      approvalCard=null;
      status.replaceChildren();
    }
  }
  // Back can restore the shortcut, but only the current account's library can authorize it.
  if(!move && checked && catalog[checked]?.owned && !uncertain && !wrongAccount){
    const card=cards.find(item=>item.dataset.slug===checked);
    if(card)showApproval(card,true);
  }
  display();
  if(move){
    if(!libraryReady && !libraryFailed && ['paid','orders'].includes(next)) $('#intro').scrollIntoView({block:'center'});
    else if(target && !target.hidden)focusResult(target);
    else if(detailId)focusResult($('#records article'),$('#all-from-detail'));
    else if(next==='paid') focusResult($('.cards article:not([hidden])') || $('#attention:not([hidden])') || $('#empty'));
    else window.scrollTo({top:0,behavior:'instant'});
  }
  rememberDesk();
}
for(const b of document.querySelectorAll('[data-view]')) b.onclick=()=>{
  if(b.dataset.view==='free')switchTo(view==='free'?'all':'free',{term:$('#filter').value});
  else switchTo(b.dataset.view);
};
$('#filter').oninput=$('#situation').onchange=()=>{
  deskTouched=true;
  showCheckedApproval=false;
  display();
  rememberDesk();
};

$('#clear-orders').onclick=()=>{switchTo(view);$('#filter').focus({preventScroll:true});};
window.addEventListener('portfolio-language',()=>{if(libraryReady)display();});
