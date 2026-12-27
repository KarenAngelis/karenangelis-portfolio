import {element,link,renderGroups,renderExperience,renderEducation,renderLanguages,renderSoftSkills} from '../../assets/profile-view.js?v=4';
const source=document.querySelector('#source');
function render(profile){
  document.querySelector('#summary').textContent=profile.summary;
  renderGroups(document.querySelector('#skills'),profile.skillGroups);
  renderExperience(document.querySelector('#experience'),profile.experience);
  renderEducation(document.querySelector('#education'),profile);
  renderLanguages(document.querySelector('#languages'),profile.languages);
  renderSoftSkills(document.querySelector('#soft'),profile.softSkills);
  const projects=document.querySelector('#projects');projects.replaceChildren();
  profile.projects.forEach(project=>{const row=element('article','','resume-entry');row.append(element('h3',project.name),element('p',project.description),link(project.linkLabel,project.url));projects.append(row);});
}
const connect=document.querySelector('#connect');
let loaded=false;
async function loadResume(local){
  connect.disabled=true;
  const endpoint=['localhost','127.0.0.1'].includes(location.hostname)?'http://127.0.0.1:8080':'';
  try {
    const response=await fetch(local?'../../data/profile.json':endpoint+'/api/profile',
      {signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw new Error();
    render(await response.json());
    loaded=true;
    source.textContent=local?'Fonte: dados locais do portfólio. Interface web em JavaScript.':'Fonte: API Go · GET /api/profile';
    source.classList.remove('error');
  }catch{
    if(local) return loadResume(false);
    source.textContent=loaded?'API Go indisponível. Os dados anteriores continuam visíveis.':'Não foi possível carregar o currículo.';
    source.classList.add('error');
    if(!loaded){
      const retry=element('button','Tentar novamente');
      retry.type='button';
      retry.onclick=()=>{retry.remove();loadResume(true);};
      source.append(' ',retry);
    }
  }
  connect.disabled=false;
}
connect.addEventListener('click',()=>loadResume(false));
document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>{
  document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',String(b===button));document.querySelector('#'+b.dataset.tab).hidden=b!==button;});
}));
loadResume(true);
