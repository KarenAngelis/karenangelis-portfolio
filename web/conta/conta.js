const $ = selector => document.querySelector(selector);
const form = $('#auth');
const status = $('#status');
const modes = {
  login: ['Acesse sua conta', 'Entrar', 'login'],
  register: ['Crie sua conta', 'Cadastrar e confirmar por e-mail', 'register'],
  forgot: ['Recuperar senha', 'Enviar link de recuperação', 'email?kind=reset'],
  resend: ['Confirmar e-mail', 'Reenviar confirmação', 'email?kind=verify'],
  reset: ['Escolha uma nova senha', 'Salvar nova senha', 'reset'],
};
let mode, token, config;
let authenticated = false;
const sessions = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ka-domain-account') : null;
let accountEmail;
let changingSession = false;
function refreshSession() {
  if (changingSession || mode==='reset' || !config) return;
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
    if (user.email===accountEmail) return true;
    refreshSession();
  } catch (error) {
    if ([401,412].includes(error.code)) refreshSession();
  }
}
document.addEventListener('visibilitychange',()=>{ if (!document.hidden) checkAccount(); });

const query = new URLSearchParams(location.search);
const cards = [...document.querySelectorAll('article[data-slug]')];
let choice = query.get('skill');
try {
  if (!choice && location.hash) choice = localStorage.getItem('ka-skill');
  if (cards.some(card => card.dataset.slug === choice)) localStorage.setItem('ka-skill',choice);
} catch {}
const selected = cards.find(card => card.dataset.slug === choice);
if (selected) {
  $('#chosen').hidden = false;
  $('#chosen').textContent = selected.querySelector('h2').textContent + (selected.hasAttribute('data-free') ? ' · Entre para baixar a skill gratuita.' : ' · Entre para comparar as versões.');
  selected.parentNode.prepend(selected);
}

async function api(path, body, file = false) {
  let response;
  const timeout=new AbortController();
  const timer=setTimeout(()=>timeout.abort(),body?30000:15000);
  try {
    const headers=authenticated ? {'X-Account-Email':encodeURIComponent(accountEmail)} : {};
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
  mode = next;
  if (next!=='reset') token=undefined;
  $('#title').textContent = modes[next][0];
  $('#submit').textContent = modes[next][1];
  form.hidden = $('#links').hidden = false;
  $('#mail').hidden = form.elements.email.disabled = next === 'reset';
  $('#pass').hidden = form.elements.password.disabled = ['forgot','resend'].includes(next);
  form.elements.password.autocomplete = next === 'login' ? 'current-password' : 'new-password';
  form.elements.password.value = '';
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.hidden = (next === 'login') === (button.dataset.mode === 'login');
  }
  $('#social').hidden = !['login','register'].includes(next) || !$('#google').childElementCount;
  $('#hint').hidden = next !== 'login';
  if (config && !config.email_ready && ['login','register'].includes(next)) {
    $('#hint').hidden = false;
    $('#hint').textContent = 'Envio de e-mails temporariamente indisponível. Use Google ou uma conta já confirmada.';
  }
  $('#access').append(status);
  status.textContent = message;
}

$('#links').addEventListener('click', event => {
  if (event.target.dataset.mode) show(event.target.dataset.mode);
});

async function busy(button, action) {
  button.disabled = true;
  if (button === $('#submit')) $('#links').inert = true;
  status.textContent = 'Aguarde…';
  try { await action(); }
  catch (error) { if (error.code === 401 && authenticated) location.reload(); else status.textContent = error.message; }
  finally {
    button.disabled = false;
    if (button === $('#submit')) $('#links').inert = false;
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
  });
};

async function signedIn(user) {
  if (authenticated) return;
  authenticated = true;
  accountEmail=user.email;
  try { localStorage.removeItem('ka-skill'); } catch {}
  form.reset();
  $('#access').hidden = true;
  $('#session').hidden = false;
  $('#email').textContent = user.email;
  $('#intro').textContent = 'Use o ZIP no Claude ou Codex, ou o TXT em outra IA. As edições Essenciais são gratuitas.';
  $('#session').after(status);
  status.textContent = '';
  for (const card of cards) {
    card.lastElementChild.append(downloads(card, false));
  }
  try {
    const payment = query.get('payment_id') || query.get('collection_id');
    const order = query.get('pedido');
    if (order && payment && payment !== 'null') {
      const params = new URLSearchParams({payment_id:payment, reference:order});
      const result = await api('library/confirm?' + params, {});
      status.textContent = result.status === 'approved' ? 'Pagamento aprovado. Sua versão completa está disponível.'
        : 'Pagamento ainda não aprovado. Confira o status no Mercado Pago.';
    }
  } catch { status.textContent = 'Não foi possível confirmar o pagamento. Confira sua biblioteca antes de comprar novamente.'; }
  if (query.has('pedido')) history.replaceState(null, '', selected ? '?skill=' + selected.dataset.slug : location.pathname);
  try {
    const catalog = await api('library');
    for (const card of cards) {
      if (catalog[card.dataset.slug]) renderOffer(card, catalog[card.dataset.slug]);
    }
    if (selected) {
      selected.classList.add('selected');
      selected.setAttribute('tabindex','-1');
      selected.focus({preventScroll:true});
      if (!status.textContent) selected.scrollIntoView({block:'nearest'});
    }
  } catch { status.textContent = 'Não foi possível consultar as versões completas. Atualize a página.'; }
}

function downloads(card, paid) {
  const group = document.createElement('div');
  group.className = 'actions';
  for (const format of ['zip','txt']) {
    const button = document.createElement('button');
    button.textContent = 'Baixar ' + format.toUpperCase();
    button.setAttribute('aria-label', button.textContent + ' · ' + card.querySelector('h2').textContent + (paid ? ' completa' : ' essencial'));
    button.onclick = () => busy(button, () => download(card.dataset.slug, format, paid));
    group.append(button);
  }
  return group;
}

function renderOffer(card, product) {
  const slug = card.dataset.slug;
  const title = card.querySelector('h2').textContent;
  const box = document.createElement('div');
  box.className = 'offer';
  const heading = document.createElement('h3');
  heading.textContent = product.owned ? 'Versão completa · Liberada' : 'Versão completa';
  const description = document.createElement('p');
  description.textContent = slug === 'orcamento-inteligente'
    ? 'Compare até três propostas, calcule margem e desconto máximo, e prepare mensagens de acompanhamento.'
    : 'Compare lotes, confira documentos da empresa, acompanhe retificações e monte uma matriz de riscos com responsáveis.';
  box.append(heading, description);
  if (product.owned) box.append(downloads(card, true));
  else if (product.pending || !product.available) {
    const note = document.createElement('p');
    note.textContent = product.pending ? 'Pagamento em análise. Atualize esta página após a aprovação.' : 'Compra temporariamente indisponível.';
    box.append(note);
  } else {
    const price = (product.price / 100).toLocaleString('pt-BR', {style:'currency',currency:'BRL'});
    const terms = document.createElement('p');
    terms.textContent = price + ' · Compra única. Baixe o ZIP e o TXT aqui após a aprovação. Não inclui assinatura de IA.';
    const button = document.createElement('button');
    button.className = 'primary';
    button.textContent = 'Comprar pelo Mercado Pago';
    button.setAttribute('aria-label', button.textContent + ' · ' + title + ' · ' + price);
    button.onclick = () => busy(button, async () => {
      const {url} = await api('library/' + slug + '/buy', {});
      const target = new URL(url);
      if (target.origin !== 'https://www.mercadopago.com.br') throw new Error('Checkout indisponível.');
      if (!await checkAccount() || changingSession) {
        throw new Error('Não foi possível confirmar a conta. Confira sua biblioteca antes de tentar novamente.');
      }
      location.assign(target.href);
    });
    box.append(terms, button);
  }
  if (!product.owned && (product.started || product.pending)) {
    const refresh = document.createElement('button');
    refresh.textContent = 'Já paguei · Conferir pagamento';
    refresh.className = 'recheck';
    refresh.onclick = () => busy(refresh, async () => {
      const result = await api('library/' + slug + '/refresh', {});
      if (result.owned) return location.reload();
      refresh.textContent = 'Sem aprovação ainda · Conferir de novo';
      status.textContent = 'Aguarde a confirmação do Mercado Pago. Se já pagou, não faça outra compra.';
    });
    box.append(refresh);
  }
  card.lastElementChild.append(box);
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
    status.textContent = '';
  } catch (error) {
    if (error.code === 401) return location.reload();
    throw error;
  }
}

$('#logout').onclick = () => busy($('#logout'), async () => {
  await api('auth/logout', {});
  sessions?.postMessage('changed');
  location.reload();
});

async function googleLogin() {
  if (!config.google_client_id) return;
  try {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    if (authenticated) return;
    const {nonce} = await api('auth/google/nonce', {});
    google.accounts.id.initialize({client_id:config.google_client_id, nonce,
      callback: async ({credential}) => {
        try {
          const user=await api('auth/google',{credential});
          sessions?.postMessage('changed');
          await signedIn(user);
        }
        catch (error) { status.textContent = error.message + ' Para tentar com Google de novo, atualize a página.'; }
      }
    });
    google.accounts.id.renderButton($('#google'), {theme:'outline',size:'large',text:'continue_with',locale:'pt-BR'});
    $('#social').hidden = !['login','register'].includes(mode);
  } catch {
    $('#hint').textContent = 'Google indisponível agora. Entre com e-mail e senha.';
  }
}

const params = new URLSearchParams(location.hash.slice(1));
const originalHash=location.hash;
if (originalHash) history.replaceState(null, '', location.pathname + location.search);
async function start() {
  $('#access').append(status);
  config = await api('config');
  if (params.has('reset')) {
    token = params.get('reset');
    show('reset');
  } else if (params.has('verify')) {
    try {
      const data = await api('auth/verify', {token:params.get('verify')});
      show('login', data.message);
    } catch (error) { show('login', error.message); }
  } else {
    try { return signedIn(await api('me')); }
    catch (error) { if (error.code !== 401) throw error; }
    show('login');
  }
  googleLogin();
}
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
async function connect() {
  status.textContent='Verificando acesso…';
  try { await start(); }
  catch (error) {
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
} else connect();
