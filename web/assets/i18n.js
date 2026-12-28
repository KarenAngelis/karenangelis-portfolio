const locales=['pt-BR','pt-PT','en-US','it-IT'];
const storageKey='portfolio-language';
let saved;try{saved=localStorage.getItem(storageKey);}catch{}
export let locale=locales.includes(new URLSearchParams(location.search).get('lang'))?new URLSearchParams(location.search).get('lang'):locales.includes(saved)?saved:'pt-BR';
let catalog={};
async function loadTranslations(){
  try {
    const response=await fetch('/data/translations.json',{signal:AbortSignal.timeout(6000)});
    if(!response.ok) return false;
    const data=await response.json();
    if(!data || typeof data!=='object' || Array.isArray(data)) return false;
    catalog=data;
    return true;
  }catch { return false; }
}
export const ready=loadTranslations();
export function t(source){
  if(locale==='pt-BR'||!source)return source;
  const text=source.trim(), direct=catalog[text]?.[locale];
  if(direct!==undefined&&direct!==text)return source.replace(text,direct);
  const localized=(en,it,pt=text)=>locale==='en-US'?en:locale==='it-IT'?it:pt;
  let m;
  if((m=text.match(/^Consulta automática: (.+)\. Atendimento manual para \.com\.br\.$/)))
    return localized('Automatic search: '+m[1]+'. Manual requests for .com.br.','Ricerca automatica: '+m[1]+'. Richiesta manuale per .com.br.');
  if((m=text.match(/^Essencial grátis ou Completa por (.+)\. Entre ou crie sua conta para escolher\.$/)))
    return localized('Essential is free or get the full edition for '+m[1]+'. Sign in or register to choose.','Essenziale gratis o completa a '+m[1]+'. Accedi o registrati per scegliere.','Essencial grátis ou Completa por '+m[1]+'. Inicie sessão ou crie uma conta para escolher.');
  if((m=text.match(/^Comprar Completa por (.+)$/)))return localized('Buy full edition for '+m[1],'Acquista versione completa a '+m[1]);
  if((m=text.match(/^(Pedido|Pagamento|Devolvido|Saldo|Validade informada) (.+)$/)) && !text.includes(' · ') && /^(?:[a-f0-9-]{6,}|\d+|R\$[\s\S]+|\d+\/\d+\/\d+)$/i.test(m[2]))
    return t(m[1])+' '+m[2];
  if((m=text.match(/^Comprar por (.+)$/)))return localized('Buy for '+m[1],'Acquista a '+m[1]);
  if((m=text.match(/^Renovação de (.+)\/ano$/)))return localized('Renews at '+m[1]+'/year','Rinnovo a '+m[1]+'/anno');
  if((m=text.match(/^Renovação pelo preço atual de (.+)\/ano\.$/)))return localized('Current renewal price: '+m[1]+'/year.','Prezzo di rinnovo attuale: '+m[1]+'/anno.');
  if((m=text.match(/^(Escolher|Selecionado|Verificar de novo) ([a-z0-9.-]+)$/)))return t(m[1])+' '+m[2];
  if((m=text.match(/^Verificando (.+)…$/)))return localized('Checking '+m[1]+'…','Verifica di '+m[1]+'…','A verificar '+m[1]+'…');
  if((m=text.match(/^“Quanto fica instalar (\d+) aparelhos?\?([^”]*)”$/)))
    return localized('“How much to install '+m[1]+(m[1]==1?' unit?':' units?')+(m[2]?' I also need cleaning.':'')+'”','“Quanto costa installare '+m[1]+' unità?'+(m[2]?' Mi serve anche la pulizia.':'')+'”');
  if((m=text.match(/^Olá! A instalação de (\d+) aparelhos? fica em (.+?)\. (A limpeza|Posso)/)))
    return localized('Hi! Installation of '+m[1]+(m[1]==1?' unit':' units')+' costs '+m[2]+(m[3]==='Posso'?'. Can I confirm your address and check dates?':'. Cleaning is extra. How many units need cleaning?'),'Salve! Installare '+m[1]+' unità costa '+m[2]+(m[3]==='Posso'?'. Posso verificare indirizzo e data?':'. Pulizia esclusa. Quante unità vanno pulite?'));
  if((m=text.match(/^(\d+) de (\d+) unidades exigidas \(item 7\)\. (?:Falta comprovar (\d+)|Quantidade suficiente)/)))
    return localized(m[1]+' of '+m[2]+' required units (item 7). '+(m[3]?'Missing proof for '+m[3]+(m[3]==1?' unit.':' units.'):'Requirement met.'),m[1]+' su '+m[2]+' unità richieste (punto 7). '+(m[3]?'Manca la prova per '+m[3]+' unità.':'Requisito soddisfatto.'));
  let match;
  if ((match=text.match(/^(\d+–\d+) de (\d+) skills$/))) {
    const join=locale==='en-US'?'of':locale==='it-IT'?'di':'de';
    return match[1]+' '+join+' '+match[2]+' skills';
  }
  if ((match=text.match(/^Página (\d+) de (\d+)$/))) {
    return locale==='en-US'?'Page '+match[1]+' of '+match[2]:locale==='it-IT'?'Pagina '+match[1]+' di '+match[2]:text;
  }
  if ((match=text.match(/^(\d+) skills encontradas$/))) {
    return match[1]+(locale==='en-US'?' skills found':locale==='it-IT'?' skill trovate':' skills encontradas');
  }
  if ((match = text.match(/^Renova por (.+)\/ano\*$/))) {
    return locale==='en-US' ? `Renews at ${match[1]}/year*` : locale==='it-IT' ? `Rinnovo a ${match[1]}/anno*` : text;
  }
  if ((match = text.match(/^Renovação: (.+)\/ano no preço atual\.$/))) {
    return locale==='en-US' ? `Renewal at current price: ${match[1]}/year.` : locale==='it-IT' ? `Rinnovo al prezzo attuale: ${match[1]}/anno.` : text;
  }
  if((match=text.match(/^(\d+) competências$/)))return locale==='en-US'?`${match[1]} skills`:locale==='it-IT'?`${match[1]} competenze`:`${match[1]} competências`;
  if((match=text.match(/^(\d+) áreas? · (\d+) competências no repertório$/)))return locale==='en-US'?`${match[1]} areas · ${match[2]} skills`:locale==='it-IT'?`${match[1]} aree · ${match[2]} competenze`:`${match[1]} áreas · ${match[2]} competências no repertório`;
  if((match=text.match(/^(\d+) de 3 tarefas concluídas\.(.*)$/)))return (locale==='en-US'?`${match[1]} of 3 tasks completed.`:locale==='it-IT'?`${match[1]} attività completate su 3.`:`${match[1]} de 3 tarefas concluídas.`)+(match[2]?' '+t(match[2].trim()):'');
  if((match=text.match(/^(.+) movida para (.+)\. (\d+) de 3 tarefas concluídas\.$/)))return locale==='en-US'?`${t(match[1])} moved to ${t(match[2])}. ${match[3]} of 3 tasks completed.`:locale==='it-IT'?`${t(match[1])} spostata in ${t(match[2])}. ${match[3]} attività completate su 3.`:`${t(match[1])} movida para ${t(match[2])}. ${match[3]} de 3 tarefas concluídas.`;
  if((match=text.match(/^Notícias sobre “(.+)”$/)))return locale==='en-US'?`News about “${match[1]}”`:locale==='it-IT'?`Notizie su “${match[1]}”`:text;
  if((match=text.match(/^(\d+) notícias encontradas · (.+)$/)))return locale==='en-US'?`${match[1]} news results · ${t(match[2])}`:locale==='it-IT'?`${match[1]} notizie trovate · ${t(match[2])}`:text;
  if(locale==='it-IT'&&(match=text.match(/^(Visitar (?:aplicação|site)): (.+) em outra aba$/)))return `${t(match[1])} ${match[2]} in una nuova scheda`;
  if((match=text.match(/^Visitar (.+) em outra aba$/)))return locale==='en-US'?`Visit ${match[1]} in a new tab`:locale==='it-IT'?`Visita ${match[1]} in una nuova scheda`:`Visitar ${match[1]} noutro separador`;
  if((match=text.match(/^Conhecer minha trajetória na (.+) em nova aba$/)))return locale==='en-US'?`Explore my career at ${match[1]} in a new tab`:locale==='it-IT'?`Scopri il mio percorso presso ${match[1]} in una nuova scheda`:`Conhecer a minha trajetória na ${match[1]} num novo separador`;
  if((match=text.match(/^(.+) — conhecer minha trajetória$/)))return locale==='en-US'?`${match[1]} — explore my career`:locale==='it-IT'?`${match[1]} — scopri il mio percorso`:text;
  if((match=text.match(/^(.+) · Minha trajetória \| Karen Angelis$/)))return locale==='en-US'?`${match[1]} · My career | Karen Angelis`:locale==='it-IT'?`${match[1]} · Il mio percorso | Karen Angelis`:text;
  if((match=text.match(/^MINHA TRAJETÓRIA \/ (.+)$/)))return (locale==='en-US'?'MY CAREER / ':locale==='it-IT'?'IL MIO PERCORSO / ':'A MINHA TRAJETÓRIA / ')+t(match[1]);
  if((match=text.match(/^(.+): (.+) em outra aba$/)))return `${t(match[1])}: ${match[2]} ${locale==='en-US'?'in a new tab':locale==='it-IT'?'in una nuova scheda':'noutro separador'}`;
  if((match=text.match(/^Ler notícia: (.+)$/)))return `${t('Ler notícia')}: ${match[1]}`;
  if((match=text.match(/^(.+)\. (A fazer|Em andamento|Concluído)\. (Arraste para outra coluna.+)$/)))return `${t(match[1])}. ${t(match[2])}. ${t(match[3])}`;
  for(const separator of [' — ',' · '])if(text.includes(separator))return text.split(separator).map(t).join(separator);
  return source;
}

const textSources=new WeakMap(),attributeSources=new WeakMap();
// Normalized search and dynamic messages need the source even after a locale change.
export function sourceText(element){
  const entry=textSources.get(element.firstChild);
  return entry && element.textContent===entry.output ? entry.source : element.textContent;
}
const attributes=['aria-label','title','placeholder','alt','data-category','content'];
const excluded='script,style,pre,code,[data-no-translate],.project-name,.result-card h3';
let scheduled=false;
const observer=new MutationObserver(()=>{if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;translatePage();});}});
function translatePage(){
  observer.disconnect();
  document.documentElement.lang=locale;
  const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()){
    const node=walker.currentNode;if(!node.textContent.trim()||node.parentElement?.closest(excluded))continue;
    let state=textSources.get(node);if(!state||node.textContent!==state.output)state={source:node.textContent};
    state.output=t(state.source);if(node.textContent!==state.output)node.textContent=state.output;textSources.set(node,state);
  }
  for(const element of document.querySelectorAll('[aria-label],[title],[placeholder],[alt],[data-category],meta[name="description"]')){
    if(element.closest('[data-no-translate]'))continue;
    let state=attributeSources.get(element)||{};
    for(const attr of attributes){if(!element.hasAttribute(attr))continue;const current=element.getAttribute(attr);let entry=state[attr];if(!entry||current!==entry.output)entry={source:current};entry.output=t(entry.source);if(current!==entry.output)element.setAttribute(attr,entry.output);state[attr]=entry;}
    attributeSources.set(element,state);
  }
  for(const anchor of document.querySelectorAll('a[href]')){
    const raw=anchor.getAttribute('href');if(raw.startsWith('#'))continue;
    const target=new URL(raw,location.href);
    if(['http:','https:'].includes(target.protocol)&&target.origin===location.origin&&!target.pathname.startsWith('/assets/')&&!target.pathname.startsWith('/downloads/')){
      target.searchParams.set('lang',locale);if(anchor.href!==target.href)anchor.href=target.href;
    }
  }
  if(languageSelect){
    languageSelect.value=locale;
    languageCode.textContent=locale==='pt-BR'?'BR':locale.slice(-2)==='US'?'EN':locale.slice(-2);
  }
  picker?.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.locale===locale)));
  observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attributes});
}
function flag(country){
  if(country==='BR')return '<rect width="30" height="20" fill="#229e45"/><path d="M15 2 28 10 15 18 2 10Z" fill="#ffdf00"/><circle cx="15" cy="10" r="5.2" fill="#244ca0"/><path d="M10 8.5Q15 7.5 20 11" fill="none" stroke="white" stroke-width="1.2"/>';
  if(country==='PT')return '<rect width="30" height="20" fill="#e72c32"/><rect width="12" height="20" fill="#087f43"/><circle cx="12" cy="10" r="4.5" fill="none" stroke="#ffe054" stroke-width="1.5"/><path d="M9 6h6v6q-3 4-6 0Z" fill="white" stroke="#df2d36" stroke-width="1.5"/><path d="M11 8h2v4h-2Z" fill="#2351a3"/>';
  if(country==='IT')return '<rect width="30" height="20" fill="#f7f7f2"/><rect width="10" height="20" fill="#009246"/><rect x="20" width="10" height="20" fill="#ce2b37"/>';
  return '<rect width="30" height="20" fill="white"/>'+Array.from({length:7},(_,i)=>`<rect y="${i*40/13}" width="30" height="${20/13}" fill="#b22234"/>`).join('')+'<rect width="13" height="10.77" fill="#3c3b6e"/>'+Array.from({length:4},(_,y)=>Array.from({length:5},(_,x)=>`<circle cx="${1.4+x*2.5}" cy="${1.5+y*2.5}" r=".5" fill="white"/>`).join('')).join('');
}
let picker,notice,noticeTimer,languageSelect,languageCode;
function addPicker(){
  const header=document.querySelector('header.nav');if(!header)return;
  picker=document.createElement('div');picker.className='language-picker';picker.setAttribute('role','group');picker.setAttribute('aria-label','Idioma da página');
  const names=['Português do Brasil','Português de Portugal','Inglês dos Estados Unidos','Italiano'];
  locales.forEach((code,index)=>{const button=document.createElement('button');button.type='button';button.dataset.locale=code;button.setAttribute('aria-label',names[index]);button.title=names[index];button.innerHTML=`<svg viewBox="0 0 30 20" width="30" height="20" aria-hidden="true" focusable="false">${flag(['BR','PT','US','IT'][index])}</svg>`;button.addEventListener('click',()=>setLocale(code));picker.append(button);});
  if(header.hasAttribute('data-compact-language')){
    const label=document.createElement('label');
    label.className='language-short';
    languageCode=document.createElement('span');
    languageCode.setAttribute('aria-hidden','true');
    languageSelect=document.createElement('select');
    languageSelect.setAttribute('aria-label','Idioma da página');
    const names=['Português (Brasil)','Português (Portugal)','English','Italiano'];
    locales.forEach((code,index)=>{
      const option=new Option(names[index],code);
      option.dataset.noTranslate='';
      option.lang=code;
      languageSelect.add(option);
    });
    languageSelect.onchange=async()=>{
      if(!await setLocale(languageSelect.value)) languageSelect.value=locale;
    };
    label.append(languageCode,languageSelect);
    picker.append(label);
  }
  header.append(picker);
}
export async function setLocale(code){
  if(!locales.includes(code))return false;
  // Resume, news and laboratory modules must still start when the language file is offline.
  if(!(await ready) && !Object.keys(catalog).length && code!=='pt-BR'){
    if(!await loadTranslations()){
      if(!notice){
        notice=document.createElement('div');
        notice.setAttribute('role','status');
        notice.style.cssText='position:fixed;bottom:1rem;left:5%;max-width:90%;padding:1rem;border-radius:1rem;background:var(--panel,#15182b);color:var(--text,#fff);z-index:9999';
        document.body.append(notice);
      }
      notice.textContent='Tradução indisponível. Tente novamente.';
      clearTimeout(noticeTimer);
      noticeTimer=setTimeout(()=>{notice.remove();notice=undefined;},4500);
      return false;
    }
  }
  clearTimeout(noticeTimer);
  notice?.remove();
  notice=undefined;
  locale=code;try{localStorage.setItem(storageKey,code);}catch{}
  const url=new URL(location.href);url.searchParams.set('lang',code);history.replaceState(history.state,'',url);translatePage();window.dispatchEvent(new CustomEvent('portfolio-language',{detail:{locale:code}}));
  return true;
}
addPicker();
if(locale!=='pt-BR' && !await ready) locale='pt-BR';
translatePage();
