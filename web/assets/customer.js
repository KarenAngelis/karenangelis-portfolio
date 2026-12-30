// Shared customer navigation, independent of the product being viewed.
function make(tag,text,cls){
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
export function shortOrder(id){
  return String(id).slice(0,8);
}
export function customerBar({root,open,retry,logout}){
  if(!root){
    root=make('section');
    document.querySelector('header.nav').after(root);
  }
  root.classList.add('customer-bar');
  root.hidden=true;
  const identity=make('div',null,'customer-id');
  const label=make('span','Sessão ativa','session-label');
  const email=make('strong');
  email.id=root.id==='session'?'email':'current-email';
  email.setAttribute('data-no-translate','');
  identity.append(label,email);
  const panel=make('a','Meu painel','panel-link');
  panel.href='/conta/';
  const toggle=make('button',null,'profile-toggle');
  toggle.type='button';
  toggle.setAttribute('aria-label','Menu da conta');
  toggle.setAttribute('aria-expanded','false');
  toggle.setAttribute('aria-controls','profile-links');
  const menu=make('div',null,'profile-links');
  menu.id='profile-links';
  menu.hidden=true;
  const owner=make('strong');
  owner.setAttribute('data-no-translate','');
  menu.append(owner);
  const backdrop=make('div',null,'profile-backdrop');
  backdrop.onclick=()=>{close();toggle.focus();};
  function close(){
    menu.hidden=true;
    toggle.setAttribute('aria-expanded','false');
  }
  toggle.onclick=()=>{
    menu.hidden=!menu.hidden;
    toggle.setAttribute('aria-expanded',String(!menu.hidden));
  };
  document.addEventListener('click',e=>{if(!root.contains(e.target))close();});
  root.addEventListener('focusout',e=>{if(e.relatedTarget&&!root.contains(e.relatedTarget))close();});
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!menu.hidden){close();toggle.focus();}
  });
  function bind(link,view){
    link.onclick=e=>{
      if(!open || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)return;
      e.preventDefault();
      close();
      open(view);
    };
  }
  bind(panel,'overview');
  for(const [view,title] of [['overview','Meu painel'],['paid','Skills compradas'],['domains','Meus domínios'],['orders','Meus pedidos']]){
    const a=make('a',title);
    a.href=view==='overview'?'/conta/':'/conta/?view='+view;
    a.dataset.destination=view;
    bind(a,view);
    menu.append(a);
  }
  const manage=make('a','Gestão de vendas');
  manage.href='/gestao/';
  manage.hidden=true;
  manage.id='manage';
  const leave=make('button','Sair');
  leave.type='button';
  if(root.id==='session')leave.id='logout';
  async function leaveAccount(){
    if(leave.disabled)return;
    close();
    leave.disabled=again.disabled=true;
    try{await logout();}finally{leave.disabled=again.disabled=false;}
  }
  leave.onclick=leaveAccount;
  menu.append(manage,leave);
  const warning=make('div',null,'session-warning');
  warning.hidden=true;
  warning.setAttribute('role','status');
  const note=make('span','Não foi possível confirmar sua sessão.');
  const again=make('button','Tentar novamente');
  again.type='button';
  let retryLogout=false;
  again.onclick=async()=>{
    if(retryLogout)return leaveAccount();
    again.disabled=true;
    try{await retry();}finally{again.disabled=false;}
  };
  warning.append(note,again);
  root.append(identity,panel,toggle,backdrop,menu,warning);
  if(document.body.classList.contains('portfolio')){
    const header=document.querySelector('header.nav');
    const adjust=()=>root.style.top=header.offsetHeight+'px';
    new ResizeObserver(adjust).observe(header);
    adjust();
  }
  let current='';
  function show(user){
    if(current!==user.email){close();retryLogout=false;}
    current=user.email;
    root.hidden=false;
    document.body.classList.add('has-customer');
    manage.hidden=!user.manager;
    email.textContent=owner.textContent=current;
    const parts=current.split('@')[0].split(/[._+-]+/).filter(Boolean);
    toggle.textContent=(parts.length>1?parts[0][0]+parts.at(-1)[0]:current.slice(0,2)).toUpperCase();
    label.textContent='Sessão ativa';
    warning.hidden=!retryLogout;
    root.classList.remove('unconfirmed');
  }
  return {show, hide(){
    close();current='';root.hidden=true;retryLogout=false;
    email.textContent=owner.textContent=toggle.textContent='';
    document.body.classList.remove('has-customer');
  }, unavailable(){
    if(!current)return;
    if(!retryLogout)note.textContent='Não foi possível confirmar sua sessão.';
    label.textContent='Sessão não confirmada';
    root.classList.add('unconfirmed');
    warning.hidden=false;
  },logoutFailed(){
    retryLogout=true;
    note.textContent='Não foi possível sair. Confira a conexão.';
    warning.hidden=false;
  }};
}

let googleScript;
async function loadGoogle(){
  if(window.google?.accounts?.id)return;
  if(!googleScript) googleScript=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';
    const timer=setTimeout(()=>{script.remove();reject(new Error('Google'));},8500);
    script.onload=()=>{clearTimeout(timer);resolve();};
    script.onerror=()=>{clearTimeout(timer);reject(new Error('Google'));};
    document.head.append(script);
  }).catch(error=>{googleScript=null;throw error;});
  await googleScript;
}

// Keep a constant slot height, including during retry and nonce renewal.
export function googleAccess(target,{nonce,login,active,error}){
  let timer,revision=0;
  async function start(client){
    if(!active())return;
    const id=++revision;
    clearTimeout(timer);
    const valid=()=>id===revision&&active();
    const retry=()=>{
      if(!valid())return;
      const button=make('button','Tentar Google novamente');
      button.type='button';
      button.onclick=()=>start(client);
      target.replaceChildren(button);
    };
    if(!client){target.textContent='Google indisponível agora.';return;}
    target.textContent='Carregando Google…';
    try{
      await loadGoogle();
      if(!valid())return;
      const token=await nonce();
      if(!valid())return;
      google.accounts.id.initialize({client_id:client,nonce:token.nonce,callback:async({credential})=>{
        if(!valid())return;
        try{await login(credential);}catch(e){if(valid()){error(e.message);retry();}}
      }});
      target.replaceChildren();
      google.accounts.id.renderButton(target,{theme:'outline',size:'large',text:'continue_with',locale:document.documentElement.lang});
      timer=setTimeout(()=>start(client),240000);
    }catch{retry();}
  }
  return {start,stop(){revision++;clearTimeout(timer);target.replaceChildren();}};
}

// A one-use hint for another tab in the same browser, never a session credential.
let waitingFor;
const confirmationKey='ka-confirmed-id';
export function onEmailConfirmed(input,notify){
  window.addEventListener('storage',event=>{
    if(event.key!==confirmationKey || !event.newValue || event.newValue!==waitingFor?.id)return;
    const hint=waitingFor;
    waitingFor=null;
    if(hint.until>Date.now() && hint.email && hint.email===input.value.trim().toLowerCase())notify();
  });
}
const hintKey='ka-confirm-email';
export function clearEmail(){
  waitingFor=null;
  try{localStorage.removeItem(hintKey);}catch{}
}
function pendingEmail(){
  try{
    const hint=JSON.parse(localStorage.getItem(hintKey));
    if(hint?.until>Date.now())return hint;
  }catch{}
  clearEmail();
}
export function rememberEmail(value){
  const previous=pendingEmail();
  const email=value.trim().toLowerCase();
  // Don't guess which link was opened after multiple different registrations.
  const hint={id:crypto.randomUUID?.(),email:previous && previous.email!==email?'':email,until:Date.now()+900000};
  try{localStorage.setItem(hintKey,JSON.stringify(hint));}catch{}
  waitingFor=hint;
}
export function fillEmail(input){
  const hint=pendingEmail();
  clearEmail();
  if(!input.value && typeof hint?.email==='string')input.value=hint.email;
  // Only called after successful verification. Never broadcast the email or verification token.
  if(hint?.email && hint.id)try{
    localStorage.setItem(confirmationKey,hint.id);
    localStorage.removeItem(confirmationKey);
  }catch{}
}
pendingEmail();

export function passwordControls(input){
  const tools=make('div','','password-tools');
  const toggle=make('button');
  toggle.type='button';
  const rule=make('span');
  rule.id=input.form.id+'-rule';
  rule.setAttribute('aria-live','polite');
  input.setAttribute('aria-describedby',rule.id);
  tools.append(rule,toggle);
  input.closest('label').after(tools);
  function refresh(){
    const size=Array.from(input.value).length;
    const valid=size>=input.minLength && size<=input.maxLength;
    rule.hidden=input.autocomplete!=='new-password';
    rule.classList.toggle('valid',valid);
    rule.textContent=valid?'Tamanho válido':'12 a 128 caracteres';
    toggle.textContent=input.type==='password'?'Mostrar senha':'Ocultar senha';
  }
  function reset(){
    input.type='password';
    tools.hidden=input.disabled;
    refresh();
  }
  toggle.onclick=()=>{
    input.type=input.type==='password'?'text':'password';
    refresh();
  };
  input.addEventListener('input',refresh);
  input.form.addEventListener('submit',reset);
  input.form.addEventListener('reset',()=>queueMicrotask(reset));
  window.addEventListener('pagehide',reset);
  reset();
  return reset;
}
