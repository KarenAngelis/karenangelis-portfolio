import {brl,label,validity,date} from './states.js?v=desk18';
import {normalize,matchesWords} from '../assets/search.js?v=desk19';
import {t} from '../assets/i18n.js?v=access4';

export function groupFor(row){
  if(row.status==='requested')return 'requested';
  if(['refunded','refund_pending','charged_back','in_mediation'].includes(row.status))return 'refund';
  if(['expired','rejected','failed','checkout_failed','cancelled'].includes(row.status))return 'failed';
  if(['approved','paid','active','registering','registration_pending'].includes(row.status))return 'paid';
  return 'waiting';
}

const searchGroups={
  paid:'pago recebido paid pagato',
  waiting:'em andamento pendente aguardando pending waiting in progress in corso attesa',
  refund:'reembolso estorno refund rimborso',
  requested:'sem pagamento solicitação solicitações request richiesta',
  failed:'recusado cancelado declined cancelled rifiutato annullato'
};

export function amountTerms(cents){
  const amount=(cents/100).toFixed(2);
  const local=amount.replace('.',',');
  return [brl(cents),amount,local,'R$'+local,'R$'+amount].join(' ');
}

export function matchesOrder(row,words){
  // Match payment intent separately so "paga" cannot match "sem pagamento".
  const paid=groupFor(row)==='paid';
  const remaining=[];
  for(const word of words){
    if(/^pag[oa]s?$/.test(word)){
      if(!paid)return false;
    }else remaining.push(word);
  }
  const payments=row.payments||[];
  const states=[row.status,row.attempt,...payments.map(p=>p.status)].filter(Boolean).map(label);
  const text=[row.title,row.keywords,row.id,row.payment_id,'pedido order ordine',searchGroups[groupFor(row)],
    row.domain?'domínio domain dominio':'skill completa',
    validity(row),...states,...payments.map(p=>p.payment_id)];
  if(row.domain)text.push(nextStep(row));
  if(row.created){
    const printed=date(row.created);
    const [day,month,year]=printed.split('/');
    text.push(printed,printed.replaceAll('/','-'),[year,month,day].join('-'),[+day,+month,year].join('/'));
  }
  if(row.amount)text.push(amountTerms(row.amount));
  if(row.payment_id || payments.length)text.push('pagamento payment');
  const content=normalize(text.flatMap(value=>value?[String(value),t(String(value))]:[]).join(' '));
  // Search words from their start: "licitação" must not match "solicitação".
  // Keep literal fragments for domains, references, dates and currency.
  const tokens=' '+content.replace(/[^\p{L}\p{N}]+/gu,' ');
  return remaining.every(word=>{
    if(!/^\p{L}+$/u.test(word) || row.domain?.includes(word) || row.id?.includes(word)){
      return content.includes(word);
    }
    return matchesWords(tokens,[' '+word]);
  });
}

const priority=['review_required','registration_pending','paid','registering','awaiting_payment','requested'];
export function needsAttention(row){
  return Boolean(validity(row)) || priority.includes(row.status);
}
export function byUrgency(a,b){
  const rank=row=>validity(row)?0:priority.includes(row.status)?priority.indexOf(row.status)+1:99;
  return rank(a)-rank(b) || (validity(a)?a.expires-b.expires:b.created-a.created);
}
export function nextStep(row){
  switch(row.status){
    case 'requested':return 'Combine o registro pelo WhatsApp.';
    case 'paid':case 'registering':case 'registration_pending':return 'Pagamento recebido. Acompanhe o registro sem pagar novamente.';
    case 'review_required':return 'Confira o pedido com o suporte antes de pagar.';
    case 'awaiting_payment':return 'Confira o pagamento antes de continuar.';
    case 'active':
      if(validity(row))return 'Fale com o suporte para confirmar a renovação.';
      return row.nameservers?.length ? 'Consulte os dados de conexão no pedido.' : 'Peça os dados de conexão pelo WhatsApp.';
    default:return '';
  }
}
