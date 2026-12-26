document.querySelector('#year').textContent = new Date().getFullYear();
const oldLinks = {
  'tela-inicio':'inicio', 'tela-portfolio':'sites', 'tela-criacao':'servicos',
  'tela-karen':'sobre', 'tela-conversa':'contato', 'site-essencial':'servicos',
  'tela-lab':'laboratorio', 'tela-apis':'console', 'tela-interacao':'scenario-chooser',
  'tela-estrutura':'arquitetura', 'tela-competencias':'habilidades', 'tela-codigo':'projetos',
  'tela-equipe':'time'
};
function restoreLink() {
  const hash = location.hash.slice(1);
  const target = Object.hasOwn(oldLinks, hash) ? oldLinks[hash] : hash;
  if (['laboratorio','console','arquitetura','habilidades','projetos','time','scenario-chooser','terminal'].includes(target)) {
    const url = new URL('/laboratorio/', location.origin);
    const lang = new URLSearchParams(location.search).get('lang');
    if (lang) url.searchParams.set('lang',lang);
    url.hash = target;
    location.replace(url);
  } else if (hash !== target) {
    history.replaceState(null,'','#'+target);
    document.getElementById(target)?.scrollIntoView();
  }
}
restoreLink();
window.addEventListener('hashchange',restoreLink);