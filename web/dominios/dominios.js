import {domainHost,orderSearch} from '/assets/search.js?v=desk19';
import {passwordControls,onEmailConfirmed,shortOrder,rememberEmail,fillEmail,clearEmail} from '/assets/customer.js?v=desk19';
import {customerBar,googleAccess} from '/assets/customer.js?v=desk19';
import {label,validity,date,domainName,needsConnectionHelp,connectionHelp} from '/conta/states.js?v=desk18';
const returned=new URLSearchParams(location.search);
let wanted=returned.get('pedido');
let requested='', focusedOrder=false;
const $ = (selector) => document.querySelector(selector);
const money = (cents) => new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'}).format(cents / 100);
const state = {config: null, user: null, selected: null, items: [], suggestions: [], requestKey: null, resetToken: null};
const statuses = {creating_checkout:'Preparando pagamento', awaiting_payment:'Aguardando pagamento', paid:'Pagamento recebido', registering:'Registrando domínio', registration_pending:'Aguardando confirmação do registro', active:'Domínio registrado', review_required:'Pedido em conferência', refund_pending:'Reembolso solicitado', refunded:'Reembolso confirmado', expired:'Pagamento expirado', checkout_failed:'Pagamento não iniciado', cancelled:'Pedido cancelado'};

const sessionEvents=typeof BroadcastChannel==='function' ? new BroadcastChannel('ka-domain-account') : null;
let sessionVersion=0;
const bar=customerBar({retry:()=>syncAccount(),logout:logoutAccount});
const provider=googleAccess($('#google-button'),{
  nonce:()=>post('/auth/google/nonce'),
  active:()=>$('#auth-dialog').open && !state.user && !state.resetToken,
  login:async credential=>signedIn(await post('/auth/google',{credential})),
  error:message=>feedback('#auth-status',message,true)
});
const resetPasswordView=passwordControls($('#auth-form').elements.password);
passwordControls($('#reset-form').elements.password);
onEmailConfirmed($('#auth-form').elements.email,()=>{
  if(state.user || !$('#auth-dialog').open || state.resetToken || $('#auth-form [type=submit]').value!=='login')return;
  feedback('#auth-status','E-mail confirmado.');
  $('#auth-status').append(' ',element('strong','Agora entre com seu e-mail e senha.'));
});
function setAccessMode(register){
  const form=$('#auth-form');
  const submit=form.querySelector('[type=submit]');
  submit.value=register?'register':'login';
  // Persist the step only. Never put credentials in the URL or in history.
  if(authDialog.open && history.state?.domainAccess){
    history.replaceState({...history.state,domainAccess:submit.value},'');
  }
  submit.textContent=register?'Cadastrar e confirmar por e-mail':requested?'Entrar e continuar':'Entrar em Meus domínios';
  $('#auth-title').textContent=state.resetToken?'Criar nova senha':register?'Crie sua conta':requested?'Entrar para continuar':'Entrar em Meus domínios';
  $('#domain-mode').textContent=register?'Voltar para o login':'Criar conta gratuita';
  form.elements.password.autocomplete=register?'new-password':'current-password';
  form.elements.password.value='';
  resetPasswordView();
}
$('#domain-mode').onclick=()=>{
  setAccessMode($('#auth-form [type=submit]').value==='login');
  feedback('#auth-status','');
  $('#auth-dialog').scrollTop=0;
  $('#auth-form input[name=email]').focus({preventScroll:true});
};
function accountHeaders() {
  return {'X-Account-Email':encodeURIComponent(state.user.email)};
}
async function timedGet(path,headers={}) {
  const timerController=new AbortController();
  const timeout=setTimeout(()=>timerController.abort(),12000);
  try { return await api(path,{signal:timerController.signal,headers}); }
  finally { clearTimeout(timeout); }
}
async function api(path, options = {}) {
  const response = await fetch('/api/domains' + path, {credentials: 'same-origin', ...options,
    headers: {'Content-Type': 'application/json',
      ...(path.startsWith('/auth/')?{'X-Return-To':'/dominios/'+(requested?'?buscar='+encodeURIComponent(requested):'')}:{}),
      ...options.headers}});
  let data;
  try { data = await response.json(); } catch { throw new Error('A loja está temporariamente indisponível. Tente novamente ou fale com Karen.'); }
  if (!response.ok) {
    const error = new Error(typeof data.detail === 'string' ? data.detail : 'Confira os dados e tente novamente.');
    error.status = response.status;
    throw error;
  }
  return data;
}
const post = (path, data = {}, headers = {}) => api(path, {method:'POST', body:JSON.stringify(data), headers});
function feedback(selector, message, error = false) {
  const node = $(selector);
  node.textContent = message;
  node.classList.toggle('error',error);
  node.classList.toggle('success',!error);
  // Keep the live region below the sticky heading, even after using a link at the bottom.
  if(selector==='#auth-status' && message && $('#auth-dialog').open){
    $('#auth-dialog').scrollTop=0;
  }
}
function element(tag, text, className) {
  const node = document.createElement(tag); if (text) node.textContent = text; if (className) node.className = className; return node;
}
function busy(form, value) { form.querySelectorAll('button').forEach(button => { button.disabled = value; }); }
function showDomainContext(){
  const context=$('#auth-context');
  context.replaceChildren();
  const description=$('#auth-description');
  description.replaceChildren();
  if(!requested)return;
  context.append(domainName('strong',requested));
  if(state.resetToken)return;
  description.append(element('span',state.selected && state.config.sales_ready
    ? 'Depois de entrar, preencha os dados do titular.'
    : 'Depois de entrar, salve a solicitação. Isso não reserva o domínio nem gera cobrança.'));
}
const authDialog=$('#auth-dialog');
let registerFor=null;
let authTrigger;
function openAccount(fromHistory=false) {
  if (state.user) { $('#my-domains').scrollIntoView({behavior:'smooth'}); return; }
  showDomainContext();
  const register=fromHistory ? history.state?.domainAccess==='register' : requested && requested===registerFor;
  setAccessMode(Boolean(register));
  if(!authDialog.open){
    if(!fromHistory)authTrigger=document.activeElement;
    if(!fromHistory && !history.state?.domainAccess){
      history.pushState({...history.state,domainAccess:register?'register':'login'},'');
    }
    authDialog.showModal();
  }
  authDialog.scrollTop=0;
  googleSetup();
}
const query = $('#domain-query');
let storeLoading=false;
let queuedSearch=null;
let typingTimer;
let typedBeforeConfig=false;
const results = $('#results');
const summary = $('#summary');
const workspace = $('#escolha');
const mobile = matchMedia('(max-width:800px)');
function positionSummary() {
  const row = results.querySelector('.result-row.selected');
  if (mobile.matches && state.selected && row && !state.config.sales_ready) row.append(summary);
  else if (summary.parentNode!==workspace) workspace.append(summary);
}
mobile.addEventListener('change',positionSummary);
let searchId = 0;
let expiry;
let controller;
const validLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
function normalizeQuery(raw) {
  let name=domainHost(raw);
  if (!name.includes('.')) name = name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,'');
  return name;
}
// Reconcile search results and the signed-in customer's assisted orders in either load order.
const savedDomains=new Map();
const savedNotice='Pedido salvo. A lista ainda não foi atualizada.';
function unlistedOrders(){
  return [...savedDomains.entries()].filter(([,order])=>order.awaitingList);
}
let ordersUnavailable=false;
function syncRequests(){
  for(const group of document.querySelectorAll('.request-help'))group.dispatchEvent(new Event('orders-updated'));
}
function contact(domain, title) {
  const link = element('a', title, 'button lime');
  link.href = 'https://wa.me/5547997336808?text=' + encodeURIComponent('Olá, Karen! Pode me ajudar a verificar o registro de ' + domain + '?');
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  if (!/^[a-z0-9-]+\.(com|net|org|com\.br)$/.test(domain)) return link;
  const wrap=element('div','','request-help');
  const save=element('button','Entrar para salvar solicitação','button');
  save.type='button';
  const send=element('button','','button lime');
  send.type='button';
  const contactUrl=link.href;
  function showSaved(result){
    const title=result.status==='requested'?'Solicitação salva em Meus domínios.':label(result.status);
    note.replaceChildren(element('span',title),' ',element('span','Pedido '+shortOrder(result.id)));
    const details=element('a','Ver solicitação');
    details.href='/dominios/?pedido='+encodeURIComponent(result.id)+'#my-domains';
    const panel=element('a','Meu painel');
    panel.href='/conta/';
    const actions=element('span','','saved-links');
    actions.append(details,panel);
    if(result.status==='requested')note.append('. ',element('span','Combine o registro pelo WhatsApp.'));
    const warning=element('span','','filtered-request');
    warning.dataset.search=orderText(domain,result.id);
    const showAll=element('button','Ver todos os domínios','text-button');
    showAll.type='button';
    showAll.onclick=clearDomainFilter;
    warning.append(element('span','O filtro em Meus domínios está ocultando esta solicitação.'),showAll);
    warning.hidden=matchesFilter(warning,orderSearch($('#domain-filter').value));
    note.append(actions,warning);
    if(result.awaitingList && ordersUnavailable){
      const notice=element('span','','list-retry');
      const retry=element('button','Atualizar pedidos','text-button');
      retry.type='button';
      retry.onclick=()=>retryFromResult(retry);
      notice.append(element('span',savedNotice),retry);
      note.append(notice);
    }
    link.href=contactUrl+encodeURIComponent(' Referência '+result.id);
    link.textContent=result.status==='requested'?'Continuar no WhatsApp':'Falar sobre este pedido';
    link.classList.add('lime');
    save.hidden=send.hidden=true;
  }
  function renderActions(){
    const saved=state.user && savedDomains.get(domain);
    if(saved)return showSaved(saved);
    link.href=contactUrl;
    link.classList.remove('lime');
    link.textContent='Só consultar no WhatsApp';
    if(state.user && lastOrders===undefined){
      save.hidden=true;
      send.hidden=false;
      send.disabled=!ordersUnavailable;
      send.textContent=ordersUnavailable?'Atualizar pedidos':'Consultando domínios…';
      note.textContent=ordersUnavailable?'Não foi possível atualizar os domínios.':'';
      return;
    }
    save.disabled=send.disabled=false;
    send.textContent=state.user?'Salvar e continuar no WhatsApp':'Entrar ou criar conta';
    send.hidden=false;
    save.hidden=!state.user;
    if(state.user)note.textContent='Salvar não reserva o domínio nem gera cobrança.';
    save.textContent=state.user?'Salvar solicitação na conta':'Entrar para salvar solicitação';
  }
  async function retryFromResult(button){
    const hadFocus=document.activeElement===button;
    await loadOrders();
    if(!hadFocus || !wrap.isConnected || document.activeElement!==document.body)return;
    const next=wrap.querySelector('.list-retry button') || (send.hidden?link:send);
    next.focus({preventScroll:true});
  }
  const note=element('p',state.user?'Salvar não reserva o domínio nem gera cobrança.':'Entre ou crie uma conta para salvar a solicitação. A consulta avulsa não reserva o domínio.','hint');
  renderActions();
  note.setAttribute('role','status');
  async function saveRequest(continueToChat){
    if(!state.user){requested=domain;openAccount();return;}
    if(lastOrders===undefined)return retryFromResult(send);
    const owner=state.user;
    save.disabled=send.disabled=true;
    // Open while the click is active. A blocked popup leaves the normal link available.
    const chat=continueToChat ? window.open('about:blank','_blank') : null;
    if(chat) chat.opener=null;
    try {
      const result=await post('/assisted?domain='+encodeURIComponent(domain),{},accountHeaders());
      if(state.user!==owner){chat?.close();return;}
      const saved={id:result.id,status:'requested',awaitingList:true};
      savedDomains.set(domain,saved);
      showSaved(saved);
      loadOrders();
      if(typeof BroadcastChannel==='function'){
        const sync=new BroadcastChannel('ka-purchases');
        sync.postMessage('updated');
        sync.close();
      }
      if(chat && !chat.closed){
        try { chat.location.replace(link.href); }
        catch { chat.close(); link.focus(); }
      } else link.focus();
    } catch(error){
      chat?.close();
      note.textContent=error.message;
      save.disabled=send.disabled=false;
    }
  }
  save.onclick=()=>saveRequest(false);
  send.onclick=()=>saveRequest(true);
  wrap.append(send,link,save,note);
  wrap.addEventListener('orders-updated',renderActions);
  return wrap;
}
function clearSelection() {
  requested='';
  state.selected = null;
  state.requestKey = null;
  $('#auth-context').textContent = '';
  $('#registrant-form').elements.accepted_terms.checked = false;
  updateSelection();
}
function updateSelection() {
  const item = state.selected;
  summary.hidden = !item;
  $('#assisted').replaceChildren();
  const sales = Boolean(state.config?.sales_ready);
  $('#registrant-section').hidden = !(item && state.user && sales);
  $('#buyer-email').textContent = state.user && sales ? 'E-mail da conta e do registro: ' + state.user.email : '';
  if (!item) { positionSummary(); return; }
  $('#chosen-domain').replaceChildren(domainName('span',item.domain));
  $('#chosen-price').textContent = money(item.annual_cents);
  $('#price-period').textContent=sales?'/ primeiro ano':'estimativa anual';
  $('#renewal-price').textContent = 'Renovação pelo preço atual de ' + money(item.renewal_cents) + '/ano.';
  $('#continue-button').hidden = $('#payment-info').hidden = !sales;
  $('#continue-button').textContent = state.user ? 'Preencher dados do titular' : 'Entrar para continuar';
  if (!sales) {
    $('#assisted').append(element('h3','Solicitar registro pelo WhatsApp'),
      element('p','Confirme a disponibilidade e o preço com Karen.'),
      contact(item.domain,'Consultar pelo WhatsApp'));
  }
}
function chooseDomain(item,resuming=false) {
  if (state.checkout) return;
  if (item.quote_expires * 1000 <= Date.now()) return search(item.domain);
  if (state.selected !== item) {
    clearSelection();
    state.selected = item;
    try {
      const selection={name:item.domain,price:item.annual_cents,renewal:item.renewal_cents};
      history.replaceState({...history.state,selection},'');
    } catch {}
    requested=item.domain;
    state.requestKey = state.config.sales_ready ? crypto.randomUUID() : null;
    feedback('#checkout-status','');
  }
  updateSelection();
  renderResults();
  if(resuming) return;
  if (state.config.sales_ready && !state.user) return askLogin(item);
  const destination = state.config.sales_ready ? $('#registrant-section') : summary;
  (destination.closest('.result-row') || destination).scrollIntoView({block:'nearest'});
  destination.querySelector('input, #assisted button.lime')?.focus({preventScroll:true});
}
function askLogin(item) {
  requested=item?.domain||'';
  openAccount();
}
function resultRow(item,{extensionOnly=false}={}) {
  const selected = state.selected === item;
  const row = element('article', '', 'result-row' + (selected ? ' selected' : ''));
  const identity = element('div');
  row.dataset.domain=item.domain;
  identity.append(extensionOnly?element('strong',item.domain.slice(item.domain.indexOf('.')),'result-name'):
    domainName('strong',item.domain,'result-name'));
  const labels = {special:'Requer consulta especial',regthroughus:'Já registrado',regthroughothers:'Já registrado',unavailable:'Indisponível'};
  const expired = item.available && item.quote_expires*1000 <= Date.now();
  const label = item.available ? (expired?'Consulta vencida':'Disponível nesta consulta') : (labels[item.status] || 'Disponibilidade não confirmada');
  if(!extensionOnly)identity.append(element('p',label,'result-status' + (item.available && !expired ? ' ok' : '')));
  row.append(identity);
  if (item.available) {
    const price = element('div','','result-price');
    if(expired)price.classList.add('expired-price');
    if (!expired) price.append(element('strong',money(item.annual_cents)),element('small',state.config.sales_ready?'por 1 ano':'estimativa anual'),element('small','Renovação de ' + money(item.renewal_cents) + '/ano'));
    const button = element('button',expired?'Verificar de novo':selected?'Selecionado':'Escolher','button lime');
    button.type = 'button';
    button.setAttribute('aria-label',button.textContent+' '+item.domain);
    button.setAttribute('aria-pressed',String(selected));
    button.onclick=()=>chooseDomain(item);
    price.append(button);
    row.append(price);
  }
  return row;
}
function action(label,callback) {
  const button=element('button',label,'button');
  button.type='button';
  button.onclick=callback;
  return button;
}
// Redraw expired prices even when no row has been selected yet.
function scheduleExpiry() {
  clearTimeout(expiry);
  const now=Date.now();
  const times=[...state.items,...state.suggestions].filter(i=>i.available)
    .map(i=>i.quote_expires*1000).filter(t=>t>now);
  if (!times.length) return;
  expiry=setTimeout(()=>{
    if (state.checkout) return;
    if (state.selected && state.selected.quote_expires*1000<=Date.now()) clearSelection();
    renderResults();
  },Math.min(...times)-now+50);
}
function renderSuggestions(items){
  const groups=new Map();
  for(const item of items){
    const label=item.domain.split('.')[0];
    if(!groups.has(label))groups.set(label,[]);
    groups.get(label).push(item);
  }
  const entries=[...groups];
  const groupList=element('div','','suggestion-groups');
  for(const [name,domains] of entries.slice(0,state.showAllSuggestions?entries.length:3)){
    const group=element('section','','suggestion-group');
    group.dataset.name=name;
    group.append(element('h3',name),...domains.map(item=>resultRow(item,{extensionOnly:true})));
    groupList.append(group);
  }
  results.append(element('h2','Nomes parecidos disponíveis'),groupList);
  if(!state.showAllSuggestions && entries.length>3){
    results.append(action('Ver mais nomes',()=>{
      state.showAllSuggestions=true;
      renderResults();
      const heading=results.querySelectorAll('.suggestion-group h3')[3];
      if(heading){heading.tabIndex=-1;heading.focus();}
    }));
  }
}
function renderResults() {
  scheduleExpiry();
  if (!state.items.length) return;
  // Moving the summary back inside mobile results temporarily detaches its focused link.
  const active=document.activeElement;
  const focused=summary.contains(active)?active:null;
  const focusedDomain=active?.matches('.result-price button')?active.closest('.result-row')?.dataset.domain:null;
  const now=Date.now();
  const current=item=>item.available && item.quote_expires*1000>now;
  const available=state.items.filter(current);
  const suggestions=state.suggestions.filter(current);
  const expired=[...state.items,...state.suggestions].filter(item=>item.available && !current(item));
  const other=state.items.filter(item=>!item.available);
  results.replaceChildren();
  if(available.length){
    results.append(element('h2','Disponíveis nesta consulta'),...available.map(item=>resultRow(item)));
  }
  if(suggestions.length){
    renderSuggestions(suggestions);
  }else if(!state.complete){
    const more=action(state.loading?'Conferindo nomes parecidos…':'Ver nomes parecidos',()=>alternatives());
    more.disabled=state.loading;
    results.append(more);
  }
  if(other.length){
    results.append(element('h2',available.length?'Outras extensões':'Nome pesquisado'),...other.map(item=>resultRow(item)));
    if(!available.length && other.some(item=>!['regthroughus','regthroughothers','unavailable'].includes(item.status))){
      results.append(action('Tentar novamente',()=>search(state.term)));
    }
  }
  if(expired.length){
    results.append(element('h2','Consultas vencidas'),...expired.map(item=>resultRow(item)));
  }
  if(state.note)results.append(element('p',state.note,'hint'));
  if(!available.length && !suggestions.length && !state.loading){
    results.append(contact(state.term,'Pedir ajuda pelo WhatsApp'));
  }
  positionSummary();
  if(focused?.isConnected && document.activeElement!==focused)focused.focus({preventScroll:true});
  else if(focusedDomain && document.activeElement===document.body){
    results.querySelector('[data-domain="'+CSS.escape(focusedDomain)+'"] .result-price button')?.focus({preventScroll:true});
  }
}
async function alternatives({automatic=false}={}) {
  if (state.loading) return;
  const id=searchId;
  state.loading=true;
  state.note='';
  renderResults();
  try {
    const data=await lookup(state.term,true);
    if (id!==searchId) return;
    state.suggestions=data.suggestions || [];
    state.complete=!data.incomplete;
    if (data.incomplete) state.note=state.suggestions.length
      ? 'Resultado parcial. Não foi possível conferir todas as sugestões.'
      : 'Não foi possível consultar todas as sugestões.';
    else if (!state.suggestions.length) state.note='Experimente outro nome.';
  } catch (error) {
    if (id===searchId) state.note=error.message;
  } finally {
    if (id===searchId) {
      state.loading=false;
      renderResults();
      if (!automatic && !state.selected && document.activeElement===document.body) {
        results.querySelector('h2:nth-of-type(2)')?.scrollIntoView({block:'nearest'});
      }
    }
  }
}
async function lookup(term,more=false) {
  controller=new AbortController();
  const signal=controller.signal;
  const controllerForRequest=controller;
  const timer=setTimeout(()=>controllerForRequest.abort(),more?18000:14000);
  try {
    return await api('/search?q='+encodeURIComponent(term)+(more?'&alternatives=true':''),{signal});
  } catch(error) {
    if (signal.aborted) throw new Error('A consulta demorou demais. Tente novamente.');
    if (error instanceof TypeError) throw new Error('Falha de conexão. Confira a internet e tente novamente.');
    throw error;
  } finally { clearTimeout(timer); }
}
function resetSearch() {
  clearTimeout(typingTimer);
  registerFor=null;
  query.removeAttribute('aria-invalid');
  $('#domain-error').textContent='';
  clearTimeout(expiry);
  searchId++;
  controller?.abort();
  Object.assign(state,{items:[],suggestions:[],loading:false,complete:false,showAllSuggestions:false,note:''});
  clearSelection();
  results.replaceChildren();
  $('#search-button').disabled=!storeLoading && !state.config?.search_ready;
  $('#search-button').textContent='Buscar';
}
function rememberSearch(term){
  const url=new URL(location.href);
  // A new search supersedes the old order, without putting the new name in a shared URL.
  if(wanted || url.hash==='#my-domains'){
    wanted=null;
    focusedOrder=false;
    url.searchParams.delete('pedido');
    if(url.hash==='#my-domains')url.hash='';
    $('#orders-list .returned')?.classList.remove('returned');
  }
  if(url.searchParams.has('buscar') && url.searchParams.get('buscar')!==term)url.searchParams.delete('buscar');
  try { history.replaceState({...history.state,domainSearch:term,selection:null},'',url); } catch {}
}
async function search(raw,{live=false}={}) {
  if (!state.config?.search_ready || state.checkout) return;
  resetSearch();
  const term=normalizeQuery(raw);
  renderExtensions(term);
  const [label,...parts]=term.split('.');
  const suffix=parts.join('.');
  if (!validLabel.test(label) || label.startsWith('xn--') || parts.some(part=>!validLabel.test(part))) {
    const message=$('#domain-error');
    message.textContent='Use letras, números e hífen no meio do nome. Limite de 63 caracteres por parte.';
    query.setAttribute('aria-invalid','true');
    query.focus({preventScroll:true});
    query.closest('.domain-field').scrollIntoView({block:'nearest',behavior:'instant'});
    return;
  }
  if (!suffix || suffix==='com.br' || state.config.tlds.includes(suffix)) {
    rememberSearch(term);
  }
  if (suffix && !state.config.tlds.includes(suffix)) {
    const endings = [...state.config.tlds,'com.br'].sort((a,b)=>b.length-a.length);
    const ending = endings.find(t=>suffix.endsWith('.'+t));
    if (ending) {
      const parent = term.slice(0,-ending.length-1).split('.').pop()+'.'+ending;
      results.append(element('h2','Você informou um subdomínio'),
        element('p','Confira se o domínio que você quer consultar é '+parent+'.','hint'),
        action('Buscar '+parent,()=>{query.value=parent;search(parent)}));
      if(!live)results.scrollIntoView({block:'nearest'});
      return;
    }
    if(suffix==='com.br'){
      if(!live)query.value=term;
      results.append(element('h2','Solicitar registro de domínio brasileiro'),
        domainName('p',term,'chosen-domain'),
        element('p','Disponibilidade e preço pelo WhatsApp.','hint'),
        contact(term,'Consultar pelo WhatsApp'),
        action('Buscar outras extensões',()=>{query.value=label;search(label)}));
      if(!live)results.scrollIntoView({block:'nearest'});
      return;
    }
    results.append(element('h2','Extensão fora da busca'),
      element('p','Não consultamos .'+suffix+' automaticamente. A disponibilidade de '+term+' não foi verificada.','hint'),
      action('Buscar '+label+' em outras extensões',()=>{query.value=label;search(label)}));
    if(parts.length===1) results.append(contact(term,'Consultar pelo WhatsApp'));
    if(!live)results.scrollIntoView({block:'nearest'});
    return;
  }
  if(!live)query.value=term;
  state.term=term;
  const id=searchId;
  $('#search-button').disabled=true;
  $('#search-button').textContent='Consultando…';
  results.append(element('p','Consultando disponibilidade…','hint'));
  try {
    const data=await lookup(term);
    if(id!==searchId) return;
    if (!data.results?.length) throw new Error('Não recebemos a disponibilidade deste nome.');
    state.items=data.results;
    state.config.sales_ready=data.sales_ready===true;
    const taken=state.items.every(item=>['regthroughus','regthroughothers','unavailable'].includes(item.status));
    if(taken && canCheckSimilarNames())void alternatives({automatic:true});
    else renderResults();
  } catch (error) {
    if(id!==searchId) return;
    results.replaceChildren(element('p',error.message,'feedback error'),action('Tentar novamente',()=>search(term)),contact(term,'Pedir ajuda'));
  } finally {
    if(id===searchId) {
      $('#search-button').disabled=false;
      $('#search-button').textContent='Buscar';
      if(!live && results.getBoundingClientRect().top>innerHeight*.65) results.scrollIntoView({block:'start'});
    }
  }
}
const recentSuggestions=[];
function canCheckSimilarNames(){
  const now=Date.now();
  while(recentSuggestions.length && recentSuggestions[0]<now-60000)recentSuggestions.shift();
  // Leave room in the registrar's separate limit for explicitly requested alternatives.
  if(recentSuggestions.length>=3)return false;
  recentSuggestions.push(now);
  return true;
}
function renderExtensions(term){
  const group=$('#domain-extensions');
  if(!state.config?.search_ready || !validLabel.test(term) || term.startsWith('xn--')){
    group.replaceChildren();
    delete group.dataset.term;
    group.hidden=true;
    return;
  }
  if(group.dataset.term===term)return;
  group.dataset.term=term;
  group.replaceChildren();
  for(const suffix of new Set([...state.config.tlds,'com.br'])){
    const name=term+'.'+suffix;
    const button=action('.'+suffix,()=>{
      query.value=name;
      query.focus({preventScroll:true});
      search(name,{live:true});
    });
    button.setAttribute('aria-label', 'Buscar '+name);
    group.append(button);
  }
  group.hidden=false;
}
function scheduleTypedSearch(){
  clearTimeout(typingTimer);
  const term=normalizeQuery(query.value);
  renderExtensions(term);
  const [label,...parts]=term.split('.');
  if(!state.config?.search_ready || (!parts.length && label.length<3) || !validLabel.test(label) || label.startsWith('xn--'))return;
  if(parts.some(part=>!validLabel.test(part)))return;
  typingTimer=setTimeout(()=>search(term,{live:true}),1000);
}
query.addEventListener('input',event=>{
  if(!state.config)typedBeforeConfig=true;
  queuedSearch=null;
  resetSearch();
  if(!event.isComposing)scheduleTypedSearch();
  try { history.replaceState({...history.state,domainSearch:'',selection:null},''); } catch {}
});
$('#search-form').addEventListener('submit',event=>{
  event.preventDefault();
  if(storeLoading){
    queuedSearch=query.value;
    $('#search-button').textContent='Preparando busca…';
    $('#search-button').disabled=true;
    return;
  }
  search(query.value);
});

$('#continue-button').addEventListener('click', () => {
  if (!state.selected || !state.config.sales_ready) return;
  if (!state.user) { askLogin(state.selected); return; }
  $('#registrant-section').scrollIntoView({behavior:'smooth'}); $('#registrant-form input').focus({preventScroll:true});
});
$('#account-button').addEventListener('click', () => { $('#auth-context').textContent = ''; openAccount(); });
let authView=0;
// Only store the navigation step. Credentials and confirmation tokens stay out of history.
window.addEventListener('popstate',()=>{
  if(history.state?.domainAccess){
    if(!state.user && !authDialog.open)openAccount(true);
  }else if(authDialog.open)authDialog.close();
});
authDialog.addEventListener('close',()=>{
  authView++;
  registerFor=!state.user && !state.resetToken && $('#auth-form [type=submit]').value==='register' ? requested : null;
  if(!state.user && authTrigger?.isConnected)authTrigger.focus({preventScroll:true});
  $('#auth-form input[name=password]').value='';
  resetPasswordView();
  if (state.config?.email_ready) feedback('#auth-status','');
  provider.stop();
  $('#reset-form').reset();
  if(state.resetToken) {
    state.resetToken=null;
    $('#reset-form').hidden=true;
    $('#auth-form').hidden=!state.config.email_ready;
  }
});
function dismissAccount(){
  if(!authDialog.open)return;
  if(history.state?.domainAccess)history.back();
  else authDialog.close();
}
// Start the same-document navigation before closing, so a delayed close cannot cancel the next link.
authDialog.addEventListener('cancel',event=>{
  event.preventDefault();
  dismissAccount();
});
$('#close-auth').addEventListener('click',dismissAccount);
function resumePurchase(){
  const next=state.selected && state.config.sales_ready ? $('#registrant-section input') :
    requested && $('.request-help .lime:not([hidden])');
  if(next){
    next.focus({preventScroll:true});
    next.scrollIntoView({block:'center'});
  } else (requested?results:$('#my-domains')).scrollIntoView({block:'start'});
}
function signedIn(user, interactive=true) {
  sessionVersion++;
  if (state.user && user.email!==state.user.email) signOut();
  if (interactive) sessionEvents?.postMessage('changed');
  clearEmail();
  state.user = user; bar.show(user); $('#account-button').textContent = 'Meus domínios'; dismissAccount(); $('#auth-context').textContent = '';
  $('#my-domains').hidden = false; $('#account-email').textContent = user.email; updateSelection(); renderResults();
  syncRequests();
  $('#orders-status').textContent='Carregando pedidos…';
  loadOrders();
  if(interactive){
    if(authDialog.open)authDialog.addEventListener('close',resumePurchase,{once:true});
    else resumePurchase();
  }
}
$('#auth-form').addEventListener('submit', async (event) => {
  event.preventDefault(); const form = event.currentTarget; const action = event.submitter?.value || 'login';
  const values = Object.fromEntries(new FormData(form)); busy(form, true); feedback('#auth-status', 'Aguarde…');
  try {
    const data = await post('/auth/' + action, values);
    if(action==='register')rememberEmail(values.email);
    if (action === 'login') { form.reset(); signedIn(data); }
    else {
      setAccessMode(false);
      const message=$('#auth-status');
      feedback('#auth-status', data.message);
      message.prepend(element('strong','Confira seu e-mail'));
    }
  } catch (error) { feedback('#auth-status', error.message, true); }
  finally { busy(form, false); }
});
async function sendEmail(kind) {
  const email = $('#auth-form input[name=email]');
  if (email.readOnly || !email.reportValidity()) return;
  const view=authView;
  const form=email.form;
  if(kind==='reset'){
    form.elements.password.value='';
    resetPasswordView();
  }
  busy(form,true);
  email.readOnly=true;
  feedback('#auth-status','Solicitando o e-mail…');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15000);
  try {
    const data=await api('/auth/email?kind='+kind,{method:'POST',body:JSON.stringify({email:email.value}),signal:controller.signal});
    if(kind==='verify')rememberEmail(email.value);
    if (view===authView) feedback('#auth-status',data.message);
  } catch (error) {
    const message=error.status ? error.message : 'Não foi possível confirmar o envio. Confira sua caixa de entrada antes de tentar novamente.';
    if (view===authView) feedback('#auth-status',message,true);
  } finally {
    clearTimeout(timer);
    email.readOnly=false;
    busy(form,false);
  }
}
$('#forgot-password').addEventListener('click', () => sendEmail('reset'));
$('#resend-verification').addEventListener('click', () => sendEmail('verify'));
$('#reset-form').addEventListener('submit', async (event) => {
  event.preventDefault(); const form = event.currentTarget; busy(form, true);
  try {
    const data = await post('/auth/reset', {token: state.resetToken, password: new FormData(form).get('password')});
    state.resetToken=null;
    sessionEvents?.postMessage('changed');
    form.reset();
    form.hidden=true;
    if (state.user) {
      // A reset invalidates sessions for the reset address only.
      try { await timedGet('/me'); }
      catch (error) { if (error.status===401) signOut(); }
    }
    setAccessMode(false);
    showDomainContext();
    feedback('#auth-status',data.message);
    $('#auth-form').hidden=!state.config.email_ready;
    googleSetup();
  } catch (error) { feedback('#auth-status', error.message, true); }
  finally { busy(form, false); }
});
$('#registrant-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.user || state.checkout) return;
  const account=state.user;
  $('#session-notice').hidden=true;
  const form = event.currentTarget; busy(form, true); feedback('#checkout-status', 'Conferindo o domínio e preparando o pagamento…');
  const values = Object.fromEntries(new FormData(form)); const accepted = values.accepted_terms === 'on'; delete values.accepted_terms;
  for (const key of ['document','phone','zipcode']) values[key] = values[key].replace(/\D/g, '');
  try {
    if (values.phone.length >= 12 && values.phone.startsWith('55')) values.phone=values.phone.slice(2);
    if (values.document.length===14 && !values.company.trim()) {
      form.elements.company.focus();
      throw new Error('Informe a razão social para registrar em um CNPJ.');
    }
    if (!state.selected || state.selected.quote_expires * 1000 <= Date.now()) throw new Error('A consulta expirou. Busque o nome novamente antes de continuar.');
    state.checkout=true;
    query.disabled=$('#search-button').disabled=true;
    results.inert=true;
    $('#logout').disabled=true;
    const data = await post('/checkout', {quote_id: state.selected.quote_id, registrant:values, accepted_terms:accepted}, {...accountHeaders(),'Idempotency-Key':state.requestKey});
    if (account!==state.user) return;
    // Confirm the cookie still matches before leaving for the payment provider.
    await timedGet('/me',accountHeaders());
    if (account!==state.user) return;
    const target = new URL(data.checkout_url);
    if (target.protocol !== 'https:' || !['www.mercadopago.com.br','sandbox.mercadopago.com.br'].includes(target.hostname)) throw new Error('Endereço de pagamento inválido. Fale com Karen.');
    window.location.assign(target.href);
  } catch (error) {
    if (account!==state.user) return;
    if (error.status===401) signOut();
    else if (error.status===412) syncAccount(true);
    else feedback('#checkout-status',error.status || !state.checkout ? error.message :
      'Não foi possível confirmar o pagamento. Confira Meus domínios antes de tentar novamente.',true);
  } finally {
    if (account!==state.user) {
      const notice=$('#session-notice');
      notice.textContent='A sessão mudou. O pagamento não foi aberto. Confira os pedidos na conta anterior antes de tentar novamente.';
      notice.hidden=false;
      notice.focus();
    }
    state.checkout=false;
    query.disabled=$('#search-button').disabled=$('#logout').disabled=false;
    results.inert=false;
    if (state.selected && state.selected.quote_expires*1000<=Date.now()) { clearSelection(); renderResults(); }
    busy(form,false);
  }
});
function orderText(domain,id){
  return (domain+' '+id).toLowerCase();
}
function matchesFilter(element,term){
  return element.dataset.search.includes(term);
}
function filterOrders(){
  const term=orderSearch($('#domain-filter').value);
  for(const message of document.querySelectorAll('.filtered-request')){
    message.hidden=matchesFilter(message,term);
  }
  let hits=0;
  for(const card of document.querySelectorAll('.order-card')){
    card.hidden=!matchesFilter(card,term);
    if(!card.hidden) hits++;
  }
  $('#no-orders-found').hidden=!ordersListCurrent || !term || hits>0;
}
function clearDomainFilter(){
  const input=$('#domain-filter');
  input.value='';
  filterOrders();
  input.focus({preventScroll:true});
  input.scrollIntoView({block:'center'});
}
$('#clear-filter').onclick=clearDomainFilter;
$('#domain-filter').oninput=filterOrders;
let ordersVersion=0;
let lastOrders;
let ordersListCurrent=false;
async function loadOrders() {
  const account=state.user;
  if (!account) return;
  const version=++ordersVersion;
  ordersListCurrent=false;
  filterOrders();
  if(ordersUnavailable){ordersUnavailable=false;syncRequests();}
  try {
    const data={orders:[]};
    let more=true;
    while(more){
      const params=new URLSearchParams();
      if(wanted) params.set('pedido',wanted);
      if(data.orders.length) params.set('offset',data.orders.length);
      const page=await timedGet('/orders'+(params.size?'?'+params:''),accountHeaders());
      if(account!==state.user || version!==ordersVersion)return;
      data.orders.push(...page.orders);
      more=page.more && page.orders.length;
    }
    if (account!==state.user || version!==ordersVersion) return;
    $('#orders-status').textContent = data.orders.length ? 'O registro só está concluído quando aparecer “Domínio registrado”.' : 'Você ainda não tem pedidos. Encontre seu primeiro domínio na busca acima.';
    if(wanted && !data.orders.some(o=>o.id===wanted)) $('#orders-status').textContent='Pedido não localizado nesta conta. Confira a conta usada na compra.';
    // Preserve keyboard focus and expanded DNS instructions during background refresh.
    const snapshot=JSON.stringify(data.orders);
    // A successful response can still predate a save. Keep its receipt and retry link.
    const missing=unlistedOrders().filter(([,saved])=>!data.orders.some(row=>row.id===saved.id));
    if(missing.length){
      ordersUnavailable=true;
      $('#orders-status').textContent=savedNotice;
    }
    ordersListCurrent=!missing.length;
    if (snapshot===lastOrders){
      filterOrders();
      if(missing.length)syncRequests();
      return;
    }
    savedDomains.clear();
    for(const row of data.orders){
      if(row.assisted && row.status!=='cancelled')savedDomains.set(row.domain,row);
    }
    for(const [domain,saved] of missing)savedDomains.set(domain,saved);
    const list=$('#orders-list');
    const expanded=new Set([...list.querySelectorAll('details[open]')].map(node=>node.dataset.order));
    const cards=document.createDocumentFragment();
    for (const order of data.orders) {
      const card=element('article','','order-card');
      card.dataset.search=orderText(order.domain,order.id);
      const waiting=order.status==='awaiting_payment';
      const stateText=waiting && order.attempt ? (order.checkout_url?'Pedido aberto':'Pedido em conferência')
        : validity(order) || statuses[order.status] || label(order.status);
      card.append(domainName('h3',order.domain),element('span',stateText,'order-state'));
      if(order.id===wanted) card.classList.add('returned');
      const copyId=element('button','Copiar número','text-button');
      copyId.onclick=async()=>{try{await navigator.clipboard.writeText(order.id);copyId.textContent='Copiado';}
        catch{copyId.textContent=order.id;copyId.style.userSelect='all';copyId.style.overflowWrap='anywhere';}};
      card.append(element('p','Pedido '+shortOrder(order.id)+' · '+date(order.created)),copyId);
      if(order.attempt) card.append(element('p',(waiting?'Última tentativa · ':'Situação financeira · ')+label(order.attempt)));
      if(order.status==='awaiting_payment' && !order.checkout_url) card.append(element('p','Link indisponível. Aguarde a conferência antes de tentar de novo.'));
      if(order.status==='requested') card.append(element('p','Salvar não reserva o domínio nem gera cobrança.'));
      else if(order.assisted) card.append(element('p','Atendimento manual'+(order.amount?' · Total pago '+money(order.amount):'')));
      else card.append(element('p', `Registro de 1 ano: ${money(order.amount)} · Renovação de referência: ${money(order.renewal)}/ano`));
      if (order.note) card.append(element('p', order.note));
      if (order.expires) card.append(element('p', 'Validade informada · ' + new Date(order.expires * 1000).toLocaleDateString('pt-BR', {timeZone:'UTC'})));
      if (order.status === 'awaiting_payment' && order.checkout_url) {
        const target = new URL(order.checkout_url);
        if (target.protocol === 'https:' && ['www.mercadopago.com.br','sandbox.mercadopago.com.br'].includes(target.hostname)) {
          const deadline=(order.created+1800)*1000;
          if(deadline<=Date.now()){card.append(element('p','Link vencido · aguardando conferência'));}
          else {
          const link = element('a', 'Continuar pagamento', 'button lime'); link.href = target.href;
          card.append(element('p','Link válido até '+new Date(deadline).toLocaleString('pt-BR')),link);
          setTimeout(()=>link.replaceWith(element('p','Link vencido · atualize o pedido')),deadline-Date.now());
          }
        }
      }
      if (order.status === 'active' && order.nameservers?.length) {
        const details = element('details');
        details.dataset.order=order.id;
        details.open=expanded.has(String(order.id)) || (order.id===wanted && !focusedOrder);
        details.append(element('summary', 'Conectar ao site'));
        details.append(element('p', 'Servidores DNS configurados para este domínio:'), element('pre', order.nameservers.join('\n')));
        details.append(element('p', 'Os registros A, CNAME, MX e TXT dependem da sua hospedagem. Peça ajuda para conectar sem alterar o e-mail da sua empresa.'));
        const copy = element('button', 'Copiar servidores DNS', 'button'); copy.type = 'button';
        copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(order.nameservers.join('\n')); copy.textContent = 'Copiado'; } catch { copy.textContent = 'Selecione o texto acima para copiar'; } });
        details.append(copy); card.append(details);
      }
      if(needsConnectionHelp(order)){
        const connect=connectionHelp(order);
        connect.className='support-link';
        card.append(connect);
      }
      const action=order.status==='requested' ? 'Continuar no WhatsApp' :
        order.status==='active' ? 'Pedir ajuda ou renovar' : 'Falar sobre este pedido';
      const support = element('a', action, 'support-link');
      support.href = 'https://wa.me/5547997336808?text=' + encodeURIComponent(`Olá, Karen! Preciso de ajuda com ${order.domain}. Pedido ${order.id}.`);
      support.target = '_blank'; support.rel = 'noopener noreferrer'; card.append(support); cards.append(card);
    }
    list.replaceChildren(cards);
    filterOrders();
    lastOrders=snapshot;
    syncRequests();
    if(wanted && !focusedOrder && list.querySelector('.returned')){
      focusedOrder=true;
      const target=list.querySelector('.returned');
      target.tabIndex=-1;
      target.focus();
      target.scrollIntoView({block:'center',behavior:'instant'});
    }
  } catch (error) {
    if (account!==state.user || version!==ordersVersion) return;
    if (error.status===401) { signOut(); return; }
    if (error.status===412) { syncAccount(true); return; }
    if(lastOrders===undefined || unlistedOrders().length){
      ordersUnavailable=true;
      syncRequests();
    }
    ordersListCurrent=false;
    filterOrders();
    $('#orders-status').textContent = error.message;
  }
}
$('#refresh-orders').addEventListener('click', loadOrders);
async function syncAccount(changed=false) {
  if (!state.config) return;
  if (changed && state.user) signOut();
  const version=++sessionVersion;
  try {
    const user=await timedGet('/me');
    if (version!==sessionVersion) return;
    if (state.user?.email===user.email){bar.show(user);loadOrders();}
    else signedIn(user,false);
  } catch (error) {
    if(version!==sessionVersion)return;
    if(error.status===401){if(state.user)signOut();$('#domain-connection').textContent='Você não está conectado';}
    else if(state.user)bar.unavailable();
    else $('#domain-connection').textContent='Sessão não confirmada';
  }
}
sessionEvents?.addEventListener('message',()=>syncAccount(true));
function signOut() {
  sessionVersion++;
  $('#domain-filter').value='';
  $('#no-orders-found').hidden=true;
  lastOrders=undefined;
  ordersListCurrent=false;
  ordersUnavailable=false;
  savedDomains.clear();
  state.user=null;
  bar.hide();
  provider.stop();
  $('#my-domains').hidden=true;
  $('#orders-list').replaceChildren();
  $('#orders-status').textContent=$('#account-email').textContent='';
  $('#account-button').textContent='Minha conta';
  $('#registrant-form').reset();
  if (results.querySelector('.request-help') && !state.items.length) resetSearch();
  if (state.config?.sales_ready) clearSelection();
  else updateSelection();
  renderResults();
}
$('#logout').addEventListener('click',logoutAccount);
async function logoutAccount(){
  if (!state.user || state.checkout || $('#logout').disabled) return;
  $('#logout').disabled=true;
  const account=state.user;
  try {
    await post('/auth/logout',{},accountHeaders());
    if (account!==state.user) return;
    signOut();
    sessionEvents?.postMessage('changed');
  } catch (error) {
    if (error.status===412) syncAccount(true);
    else if (error.status===401) signOut();
    else {$('#orders-status').textContent = error.message;bar.logoutFailed();}
  } finally { $('#logout').disabled=false; }
}
function googleSetup(){
  $('#domain-social').hidden=Boolean(state.resetToken || state.user);
  $('#domain-connection').hidden=Boolean(state.resetToken || state.user);
  if(!$('#domain-social').hidden && state.config)provider.start(state.config.google_client_id);
}
function start() {
  const fragment = new URLSearchParams(location.hash.slice(1));
  const verifyToken = fragment.get('verify'); state.resetToken = fragment.get('reset');
  // Remove bearer tokens from the address bar before loading any third-party script.
  if (verifyToken || state.resetToken) history.replaceState(null, '', location.pathname + location.search);
  loadStore(verifyToken);
}
async function loadStore(verifyToken) {
  $('#retry-store').onclick=null;
  $('#retry-store').hidden=true;
  $('#store-status').textContent='Verificando a disponibilidade da loja…';
  storeLoading=true;
  $('#search-button').disabled=queuedSearch!==null;
  try {
    state.config = await timedGet('/config');
    storeLoading=false;
    $('#search-button').disabled = !state.config.search_ready;
    $('#search-button').textContent='Buscar';
    $('#store-help').hidden = state.config.search_ready;
    $('#store-status').textContent = !state.config.search_ready ? 'Busca indisponível agora. Consulte pelo WhatsApp.' :
      state.config.sales_ready ? (state.config.test_mode?'Ambiente de testes':'') : 'Registro pelo WhatsApp.';
    if (!state.config.email_ready) {
      $('#auth-form').hidden = true; $('#auth-status').textContent = 'O acesso por e-mail está em preparação. Fale com Karen se precisar de ajuda.';
    }
    const initialSearchId=searchId;
    const submitted=queuedSearch;
    if(state.config.search_ready)queuedSearch=null;
    if(submitted!==null && submitted===query.value)search(submitted);
    else if(typedBeforeConfig)scheduleTypedSearch();
    typedBeforeConfig=false;
    await syncAccount();
    $('#account-button').disabled=false;
    if (verifyToken) {
      $('#auth-dialog').showModal();
      try {
        const verified=await post('/auth/verify',{token:verifyToken});
        if(!state.user)fillEmail($('#auth-form input[name=email]'));
        feedback('#auth-status',state.user ? verified.message : 'E-mail confirmado.');
        if(!state.user)$('#auth-status').append(' ',element('strong','Agora entre com seu e-mail e senha.'));
      }
      catch (error) { feedback('#auth-status', error.message, true); }
    } else if (state.resetToken) {
      setAccessMode(false);
      $('#auth-form').hidden = true;
      $('#reset-form').hidden = false;
      $('#auth-dialog').showModal();
    }
    // A saved selection is a hint. Only a fresh quote can re-enable checkout.
    const selection=history.state?.selection;
    const previous=selection?.name || (history.state?.domainSearch ?? returned.get('buscar'));
    if (searchId===initialSearchId && previous && !wanted && location.hash!=='#my-domains' &&
        (!query.value || normalizeQuery(query.value)===previous ||
         normalizeQuery(query.value)===history.state?.domainSearch) && state.config.search_ready){
      query.value=previous;
      const name=normalizeQuery(query.value);
      const pending=search(name);
      const id=searchId;
      await pending;
      if(id===searchId && (selection || history.state?.domainAccess || verifyToken || state.resetToken || (state.user && returned.has('buscar')))){
        const item=state.items.find(i=>i.domain===name && i.available && i.quote_expires*1000>Date.now());
        const changed=item && selection && (item.annual_cents!==selection.price || item.renewal_cents!==selection.renewal);
        if(changed){
          const warning=element('p','O preço mudou. Confira o registro e a renovação e selecione o domínio novamente.','feedback');
          warning.setAttribute('role','alert');
          results.prepend(warning);
          warning.scrollIntoView({block:'nearest'});
        } else if(item) chooseDomain(item,true);
        else if(results.querySelector('.request-help')) requested=name;
        if(state.user && requested) resumePurchase();
        else if($('#auth-dialog').open){showDomainContext();setAccessMode(false);}
        else if(selection && !changed && !state.user && !state.checkout){
          const action=$('#assisted button.lime') || results.querySelector('.selected button, .request-help button.lime');
          if(action && document.activeElement===document.body){
            action.scrollIntoView({block:'center',behavior:'instant'});
            action.focus({preventScroll:true});
          }
        }
      }
    }
    // A reload retains the dialog's history entry. Restore the matching view before Back.
    if(!state.user && history.state?.domainAccess && !authDialog.open){
      authTrigger=$('#assisted button.lime') || results.querySelector('.selected button, .request-help button.lime') || $('#account-button');
      openAccount(true);
    }
    if (!verifyToken && !state.resetToken && (wanted || location.hash==='#my-domains')) {
      if (state.user) { if(!focusedOrder) $('#my-domains').scrollIntoView({behavior:'instant'}); }
      else {
        if(!authDialog.open)openAccount();
        feedback('#auth-status', 'Entre para acompanhar suas solicitações e seus domínios.');
      }
    }
    if(authDialog.open && (verifyToken || state.resetToken))googleSetup();
  } catch {
    storeLoading=false;
    $('#search-button').disabled=true;
    $('#search-button').textContent='Buscar';
    $('#retry-store').onclick=()=>loadStore(verifyToken);
    $('#retry-store').hidden=false;
    $('#store-status').textContent='Não foi possível carregar a loja. Confira a conexão e tente novamente ou peça ajuda pelo WhatsApp.';
    $('#store-help').hidden=false;
  }
}
if (location.hostname==='www.karenangelis.com') {
  location.replace('https://karenangelis.com'+location.pathname+location.search+location.hash);
} else start();
window.addEventListener('pageshow',event=>{
  if (!event.persisted) return;
  if (state.selected && state.selected.quote_expires*1000<=Date.now()) clearSelection();
  renderResults();
  syncAccount();
});
document.addEventListener('visibilitychange',()=>{
  if (!document.hidden && state.config && !state.checkout) syncAccount();
});
setInterval(() => { if (state.user && !document.hidden) loadOrders(); }, 30000);
