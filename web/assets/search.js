export function normalize(value){
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
}
export function matchesWords(content,words){
  return words.every(word=>content.includes(word) ||
    (word.length>4 && word.endsWith('s') && content.includes(word.slice(0,-1))));
}

// Accept the reference as printed on the order card, or pasted from the copy button.
export function orderSearch(value){
  const term=normalize(value);
  const reference=term.match(/^(?:(?:pedido|order|ordine|referencia|reference|riferimento)(?:\s+|:\s*))?#?\s*([a-f0-9]{8,32})\.?$/);
  return reference?.[1] ?? term;
}
