import {element,renderGroups,renderSoftSkills} from './profile-view.js?v=4';
const container=document.querySelector('#project-list');
document.querySelector('#year').textContent=new Date().getFullYear();
const controls=document.querySelectorAll('#skill-search,#skill-area,#reset-catalog,[data-filter],#scenario-skills');
const count=document.querySelector('#skill-count');
async function loadProfile(){
  for(const control of controls) control.disabled=true;
  count.textContent='Carregando habilidades…';
  container.textContent='Carregando projetos…';
  document.querySelector('#soft-skills').replaceChildren();
  let profile;
  try {
    const response=await fetch('/data/profile.json',{signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw new Error('Dados indisponíveis');
    profile=await response.json();
    if(!profile?.skillGroups?.length || !profile?.projects?.length) throw new Error();
  } catch {
    for(const region of [count,container,document.querySelector('#soft-skills')]){
      const retry=element('button','Tentar novamente','catalog-reset');
      retry.type='button';
      retry.onclick=loadProfile;
      region.replaceChildren('Não foi possível carregar os dados. ',retry);
    }
    return;
  }
  const evidence=await fetch('/data/evidence.json',{signal:AbortSignal.timeout(4000)}).then(r=>r.ok?r.json():null).catch(()=>null);
  for(const control of controls) control.disabled=false;
  const catalog=document.querySelector('#skill-catalog');
  document.querySelector('.evidence-note').hidden=!evidence;
  const search=document.querySelector('#skill-search'),area=document.querySelector('#skill-area');
  let focused=[];
  for(const group of profile.skillGroups){const option=element('option',group.title);option.value=group.id;area.append(option);}
  const updateCatalog=()=>{const groups=focused.length?profile.skillGroups.filter(g=>focused.includes(g.id)):profile.skillGroups;const total=renderGroups(catalog,groups,{query:search.value,area:area.value,evidence});document.querySelector('#skill-count').textContent=`${total} ${total===1?'área':'áreas'} · ${profile.skills.length} competências no repertório`;};
  const clearFocus=()=>{focused=[];updateCatalog();};
  updateCatalog();search.addEventListener('input',clearFocus);area.addEventListener('change',clearFocus);
  window.addEventListener('portfolio-language',updateCatalog);
  window.addEventListener('portfolio-focus',event=>{focused=event.detail.ids;area.value='all';search.value='';updateCatalog();});
  document.querySelector('#reset-catalog').addEventListener('click',()=>{focused=[];area.value='all';search.value='';updateCatalog();});
  renderSoftSkills(document.querySelector('#soft-skills'),profile.softSkills);
  function render(filter='all'){
    container.replaceChildren();
    profile.projects.filter(p=>filter==='all'||p.category===filter).forEach((p,index)=>{
      const row=document.createElement('article');row.className='project-row';
      const number=document.createElement('span');number.className='project-number';number.textContent=String(index+1).padStart(2,'0');
      const info=document.createElement('div');const title=document.createElement('h3');title.textContent=p.name;const desc=document.createElement('p');desc.textContent=p.description;info.append(title,desc);
      // Selo de CI servido pelo GitHub: mostra o estado atual do fluxo, não um valor fixo.
      const checks=evidence?.projects[p.name];
      if(checks){const row=element('div','','project-checks');for(const check of checks){const badge=document.createElement('a'),image=document.createElement('img');badge.href=evidence.repository+check.workflow;badge.target='_blank';badge.rel='noopener noreferrer';image.src=badge.href+'/badge.svg';image.alt=check.label;image.loading='lazy';image.height=20;image.addEventListener('error',()=>badge.remove());badge.append(image);row.append(badge);}info.append(row);}
      const link=document.createElement('a');link.href=p.url;link.target='_blank';link.rel='noopener noreferrer';link.textContent=p.linkLabel;link.setAttribute('aria-label',`${p.linkLabel}: ${p.name} em outra aba`);row.append(number,info,link);container.append(row);
    });
  }
  render();
  document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{
    document.querySelectorAll('[data-filter]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',String(b===button));});render(button.dataset.filter);
  }));
}
loadProfile();
