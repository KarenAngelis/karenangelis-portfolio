import {label,brl,date,node,validity} from '/conta/states.js';
const $=s=>document.querySelector(s);
let email,rows=[],alerts=[];
function lock(){
  $('#sales').hidden=true;
  $('#ledger').replaceChildren();
  rows=[];
  location.reload();
}
if(window.BroadcastChannel) new BroadcastChannel('ka-domain-account').onmessage=lock;
window.onpageshow=e=>{if(e.persisted)lock();};
async function api(path,body){
  const r=await fetch('/api/domains/'+path,{cache:'no-store',method:body?'POST':'GET',
    headers:{'Content-Type':'application/json',...(email?{'X-Account-Email':encodeURIComponent(email)}:{})},
    body:body?JSON.stringify(body):undefined});
  const data=await r.json().catch(()=>({detail:"Serviço indisponível."}));
  if(!r.ok){
    if(email && [401,412].includes(r.status)) lock();
    throw new Error(data.detail||'Acesso indisponível.');
  }
  return data;
}
function issues(r){
  const notes=alerts.filter(a=>a.order_id===r.id).map(a=>a.kind);
  if(r.duplicate) notes.push('Possível duplicidade · confira os pagamentos antes de devolver');
  if(r.payment==='in_mediation')notes.push('Disputa');
  if(r.payment==='approved' && !['approved','active'].includes(r.status))notes.push('Pagamento sem entrega confirmada');
  if(r.status==='requested')notes.push('Aguardando atendimento');
  if(['review_required','refund_pending','paid','charged_back'].includes(r.status))notes.push(label(r.status));
  if(validity(r))notes.push(validity(r));
  return notes.join(' · ');
}
const pending=r=>['pending','authorized','in_process','in_mediation'].includes(r.payment);
const approved=r=>r.payment==='approved';
const refunded=r=>r.refunded>0;
const match={'Conferir':issues,'Aprovados':approved,'Pendentes':pending,'Devoluções':refunded,'Renovações':validity};
function render(){
  const q=$('#find').value.trim().toLowerCase();
  const data=rows.filter(r=>{
    const day=new Date((r.updated||r.created)*1000).toLocaleDateString('sv-SE');
    return (!$('#kind').value||r.item===$('#kind').value) && (!$('#from').value||day>=$('#from').value) &&
      (!$('#to').value||day<=$('#to').value) && (!$('#queue').value||match[$('#queue').value](r)) &&
      [r.id,r.item,r.title,r.email,r.payment_id].join(' ').toLowerCase().includes(q);
  });
  const sum=fn=>brl(data.filter(fn).reduce((n,r)=>n+(fn===refunded?r.refunded:r.amount),0));
  $('.metrics').replaceChildren();
  for(const [title,n] of [['Aprovados',sum(approved)],['Em análise ou disputa',sum(pending)],['Devoluções',sum(refunded)],['Pedidos a conferir',new Set(data.filter(issues).map(r=>r.id)).size]]){
    const el=node('div',title);
    el.append(node('strong',n));
    $('.metrics').append(el);
  }
  const renewals=$('#queue').value==='Renovações';
  const groups=new Map();
  for(const row of data){
    const key=row.kind+'-'+row.id;
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(row);
  }
  $('#count').textContent=groups.size+' pedidos · '+data.length+' registros';
  $('#ledger').replaceChildren();
  const forms=new Set();
  for(const r of renewals ? Array.from(groups.values(),group=>group[0]) : data){
    const el=node('article','');
    el.append(node('small',r.kind+' · '+date(r.updated||r.created)),node('h2',r.title||r.item),node('p',r.email),
      node('p','Pedido '+r.id+' · '+(validity(r)||label(r.status))));
    if(renewals){
      const history=node('details','');
      history.append(node('summary','Histórico do domínio'));
      for(const entry of groups.get(r.kind+'-'+r.id)){
        history.append(node('p',date(entry.updated||entry.created)+' · '+label(entry.payment)+' · '+brl(entry.amount)+' · '+(entry.payment_id||'Sem referência')));
      }
      el.append(history);
    }else{
      el.append(node('p',(r.payment?label(r.payment):'Sem pagamento')+' · '+brl(r.amount)+' · '+(r.payment_id||'Sem referência financeira')));
      if(r.refunded)el.append(node('p','Devolvido '+brl(r.refunded)+' · Saldo '+brl(r.amount-r.refunded)));
    }
    if(r.expires) el.append(node('p','Validade '+new Date(r.expires*1000).toLocaleDateString('pt-BR',{timeZone:'UTC'})));
    if(issues(r))el.append(node('small',issues(r)));
    if(r.kind==='Assistido' && !forms.has(r.id)){
      forms.add(r.id);
      for(const action of ({requested:['paid','cancelled'],paid:['active'],active:['renewed']}[r.status]||[])) el.append(receipt(r,action));
    }
    $('#ledger').append(el);
  }
}
function receipt(r,action){
  const box=node('details','');
  const title={paid:'Confirmar recebimento',active:'Confirmar registro',renewed:'Anotar renovação paga',cancelled:'Cancelar solicitação'}[action];
  box.append(node('summary',title));
  const form=node('form','');
  form.innerHTML='<label>Referência externa única<input required name="ref" minlength="3" maxlength="80"></label>'+
    (['paid','renewed'].includes(action)?'<label>Valor recebido em reais<input required name="amount" type="number" step="0.01" min="0.01"></label>':'')+
    (['active','renewed'].includes(action)?'<label>Nova validade<input required name="until" type="date"></label>':'')+
    '<p>Registre apenas operações já comprovadas fora do site. Esta ação atualiza a conta do cliente.</p><button>Salvar registro</button><output></output>';
  form.onsubmit=async e=>{
    e.preventDefault();
    const v=Object.fromEntries(new FormData(form));
    if(!confirm(title+' · '+r.item+' · '+r.email+' · '+v.ref+'?'))return;
    const b=form.querySelector('button');
    b.disabled=true;
    try{
      await api('sales/'+r.id,{action,reference:v.ref,amount:Math.round(Number(v.amount||0)*100),
        expires:v.until?Date.parse(v.until+'T23:59:59Z')/1000:0});
      location.reload();
    }catch(err){form.querySelector('output').textContent=err.message;b.disabled=false;}
  };
  box.append(form);
  return box;
}
async function start(){
  try{
    const user=await api('me');
    if(!user.manager)throw new Error('Acesso restrito à gestão.');
    email=user.email;
    ({rows,alerts}=await api('sales'));
    for(const item of new Set(rows.map(r=>r.item))) $('#kind').append(new Option(rows.find(r=>r.item===item).title||item,item));
    $('#status').textContent='';
    $('#sales').hidden=false;
    $('.filters').oninput=render;
    $('#reload').onclick=()=>location.reload();
    render();
  }catch(err){$('#status').textContent=err.message+' Entre pela opção Minha conta.';}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&email) api('me').then(u=>{if(!u.manager)lock();}).catch(lock);});
start();
