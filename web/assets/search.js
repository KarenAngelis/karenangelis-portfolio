export function normalize(value){
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
}
export function matchesWords(content,words){
  return words.every(word=>content.includes(word) ||
    (word.length>4 && word.endsWith('s') && content.includes(word.slice(0,-1))));
}
