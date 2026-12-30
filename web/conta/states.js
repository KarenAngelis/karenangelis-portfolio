const labels = {
  checking:'Confirmação indisponível · confira o pedido antes de pagar', creating:'Preparando pagamento', open:'Pagamento iniciado', pending:'Pagamento pendente',
  in_process:'Em análise', authorized:'Autorizado · aguardando captura', in_mediation:'Em disputa · fale com o suporte',
  rejected:'Pagamento recusado', cancelled:'Cancelado', refunded:'Reembolsado', charged_back:'Estornado por contestação',
  approved:'Pagamento aprovado', expired:'Link expirado', failed:'Falha ao abrir pagamento',
  requested:'Solicitação de atendimento · sem pagamento', paid:'Pago · aguardando registro', active:'Domínio registrado',
  awaiting_payment:'Aguardando pagamento', registering:'Registro em andamento', registration_pending:'Registro pendente',
  creating_checkout:'Preparando pagamento', refund_pending:'Reembolso solicitado', review_required:'Conferência necessária',
  checkout_failed:'Pagamento não iniciado'
};
export const label = state => labels[state] || 'Em conferência';
export const date = time => new Date(time*1000).toLocaleDateString('pt-BR');
export const brl = cents => (cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function validity(row) {
  if (row.status!=='active') return '';
  const days=(row.expires*1000-Date.now())/86400000;
  if (!row.expires || days<=0) return 'Verifique a validade com o suporte';
  return days<=30 ? 'Renovação próxima · solicite atendimento' : '';
}
export function node(tag,text) {
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}

export function domainName(tag,name,style){
  const title=node(tag,name);
  if(style)title.className=style;
  const extension=name.match(/\.(?:com\.br|com|net|org)$/i)?.[0];
  if(extension){
    const suffix=node('span',extension);
    suffix.style.whiteSpace='nowrap';
    title.replaceChildren(name.slice(0,-extension.length),document.createElement('wbr'),suffix);
  }
  return title;
}

export function needsConnectionHelp(order){
  return order.status==='active' && !order.nameservers?.length && !validity(order);
}

export function connectionHelp(order){
  const link=node('a','Pedir ajuda para conectar');
  const message='Preciso de ajuda para conectar o domínio '+order.domain+'. Pedido '+order.id;
  link.href='https://wa.me/5547997336808?text='+encodeURIComponent(message);
  link.target='_blank';
  link.rel='noopener noreferrer';
  return link;
}
