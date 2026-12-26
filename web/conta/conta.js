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

async function api(path, body, file = false) {
  let response;
  try {
    response = await fetch('/api/domains/' + path, body ? {
    signal:AbortSignal.timeout(25000), method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
    } : {cache:'no-store', signal:AbortSignal.timeout(15000)});
  } catch {
    throw new Error('Sem conexão com o servidor. Verifique a internet e tente novamente.');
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
  catch (error) { status.textContent = error.message; }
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
    if (action === 'login') return signedIn(data);
    show('login', data.message);
  });
};

function signedIn(user) {
  if (authenticated) return;
  authenticated = true;
  form.reset();
  $('#access').hidden = true;
  $('#session').hidden = false;
  $('#email').textContent = user.email;
  $('#intro').textContent = 'Escolha uma skill e baixe o ZIP para Claude ou Codex, ou o texto para usar em outra IA.';
  $('#session').after(status);
  status.textContent = '';
  for (const card of document.querySelectorAll('article')) {
    const group = document.createElement('div');
    group.className = 'actions';
    for (const format of ['zip','txt']) {
      const button = document.createElement('button');
      button.textContent = 'Baixar ' + format.toUpperCase();
      button.setAttribute('aria-label', button.textContent + ' · ' + card.querySelector('h2').textContent);
      button.onclick = () => busy(button, () => download(card.dataset.slug, format));
      group.append(button);
    }
    card.lastElementChild.append(group);
  }
}

async function download(slug, format) {
  try {
    const blob = await api('skills/' + slug + '/' + format, null, true);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = slug + '.' + format;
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
        try { signedIn(await api('auth/google', {credential})); }
        catch (error) { status.textContent = error.message + ' Para tentar com Google de novo, atualize a página.'; }
      }
    });
    google.accounts.id.renderButton($('#google'), {theme:'outline',size:'large',text:'continue_with',locale:'pt-BR'});
    $('#social').hidden = !['login','register'].includes(mode);
  } catch {
    $('#hint').textContent = 'Google indisponível agora. Entre com e-mail e senha.';
  }
}

async function start() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (location.hash) history.replaceState(null, '', location.pathname);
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
start().catch(error => show('login', error.message));
