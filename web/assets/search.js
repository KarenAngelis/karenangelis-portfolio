export function normalize(value){
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
}
export function matchesWords(content,words){
  return words.every(word=>content.includes(word) ||
    (word.length>4 && word.endsWith('s') && content.includes(word.slice(0,-1))));
}

// Both catalogs use the same terms even when the action label changes after a purchase.
const skillTerms={
  'orcamento-inteligente':'vendas proposta serviços preço margem orçamento whatsapp',
  'analista-de-editais':'licitação edital documentos prazos lotes requisitos',
  'caneca-3d':'personalizar prompt caneca caneca-3d',
  'vinheta-com-voz':'personalizar prompt marca vinheta-com-voz',
  'perfumaria-3d':'personalizar prompt perfume perfumaria-3d',
  'convite-animado':'personalizar prompt convite convite-animado',
  'fones-3d':'personalizar prompt fones fones-3d',
  'oferta-animada':'personalizar prompt oferta oferta-animada',
  'configurador-3d':'prompt Sites aura design iluminação produto',
  'capa-de-disco':'prompt design identidade visual capa-de-disco Órbita',
  'rotulo-de-cafe':'prompt design identidade visual rotulo-de-cafe Serra',
  'vinheta-musical':'prompt Vídeos pulso festival música áudio 3d',
  'arquitetura-editorial':'prompt Imagens foto cabana hotel pousada arquitetura',
  'foto-de-produto':'prompt campanha marketing anúncio 3d sola Imagens',
  'site-de-produto':'prompt campanha marketing anúncio 3d sola Sites',
  'video-de-produto':'prompt campanha marketing anúncio 3d sola Vídeos'
};
const freeTerms=new Set(['gratis','gratuito','gratuita','gratuitos','gratuitas','free','gratuite']);

export function skillSearch(input){
  return normalize(input.replaceAll('·',' ')).split(/\s+/).map(word=>freeTerms.has(word)?'gratis':word);
}

export function skillDescription(slug,content){
  return normalize([slug,skillTerms[slug],content].join(' '));
}

export function skillKeywords(slug,hasPaid,content){
  return normalize([skillDescription(slug,content),'gratis claude chatgpt codex',
    hasPaid?'essencial versão completa full edition versione completa paga pagas pago pagos comprar premium paid buy acquista pagamento':''].join(' '));
}

export function domainHost(raw) {
  let name = raw.trim().toLowerCase();
  if (name.replace(/^https?:\/\//,'').split(/[/?#]/)[0].includes('@')) return '';
  // Only send the host to the registrar. Never forward a pasted URL's path or query.
  if (/^https?:\/\//.test(name) || /^[^/?#]+\.[^/?#]+[/?#]/.test(name)) {
    name = name.replace(/^https?:\/\//,'').split(/[/?#]/)[0];
  }
  name = name.replace(/:\d+$/, '');
  if (name.startsWith('www.') && name.split('.').length > 2) name = name.slice(4);
  name = name.replace(/\.$/,'');
  return name;
}

// Accept the reference as printed on the order card, or pasted from the copy button.
export function orderSearch(value){
  const term=normalize(value.replaceAll('·',' '));
  // Only strip paths from a hostname. Dates, prices and order references are also valid searches.
  const host=domainHost(term);
  if(/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host))return host;
  const reference=term.match(/^(?:(?:pedido|order|ordine|referencia|reference|riferimento)(?:\s+|:\s*))?#?\s*([a-f0-9]{8,32})\.?(?:\s+\d{1,2}\/\d{1,2}\/\d{4})?$/);
  return reference?.[1] ?? term;
}
