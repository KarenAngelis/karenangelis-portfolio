const root = document.querySelector('#skills-ia');
const find = selector => root.querySelector(selector);
const cards = [...root.querySelectorAll('.catalog-grid article')];
const search = find('input[type=search]');
const categories = find('#categories');
const areas = [...new Set(cards.map(card => card.dataset.category))];
const selector = document.createElement('select');
selector.setAttribute('aria-label','Filtrar por área');
const pages = find('#catalog-pages');
const result = find('#catalog-result');
const clear = find('#catalog-clear');
const compact = matchMedia('(max-width:780px)');
let area = '', page = 0;

function normalize(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
}

function filter() {
  const words = normalize(search.value).split(/\s+/);
  const matches = cards.filter(card => {
    if (area && card.dataset.category !== area) return false;
    const content = normalize(card.textContent + ' ' + (card.dataset.terms || ''));
    return words.every(word => content.includes(word));
  });
  const size = compact.matches ? 3 : 6;
  const count = Math.ceil(matches.length / size);
  page = Math.min(page, Math.max(0, count - 1));
  const visible = matches.slice(page * size, (page + 1) * size);
  for (const card of cards) card.hidden = !visible.includes(card);
  selector.value = area;
  for (const button of categories.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.value === area));
  }
  clear.hidden = matches.length > 0;
  result.textContent = matches.length === 0 ? 'Nenhuma skill encontrada. Tente outra palavra ou categoria.'
    : area || search.value ? (matches.length === 1 ? '1 skill encontrada' : matches.length + ' skills encontradas') : '';
  pages.hidden = count < 2;
  pages.firstElementChild.disabled = page === 0;
  pages.lastElementChild.disabled = page + 1 >= count;
  pages.querySelector('span').textContent = 'Página ' + (page + 1) + ' de ' + count;
}

function setArea(value) {
  area = value;
  page = 0;
  filter();
}

// A long row of category buttons would push the first result below the fold.
if (areas.length > 5) {
  selector.add(new Option('Todas as áreas',''));
  for (const value of areas) selector.add(new Option(value,value));
  selector.onchange = () => setArea(selector.value);
  categories.append(selector);
} else {
  for (const value of ['', ...areas]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = value;
    button.textContent = value || 'Todas';
    button.onclick = () => setArea(value);
    categories.append(button);
  }
}
search.oninput = () => { page = 0; filter(); };
clear.onclick = () => { search.value = area = ''; page = 0; filter(); search.focus(); };
pages.onclick = event => {
  if (!event.target.matches('button')) return;
  page += event.target === pages.firstElementChild ? -1 : 1;
  filter();
  find('.catalog-grid article:not([hidden]) :is(button:not([hidden]),a)').focus({preventScroll:true});
  find('.catalog-tools').scrollIntoView({block:'start'});
};
compact.addEventListener('change', () => { page = 0; filter(); });
window.addEventListener('portfolio-language',filter);
find('.catalog-tools').hidden = false;
filter();

const dialog = find('#skill-demo');
const money = new Intl.NumberFormat('pt-BR',{style:'currency', currency:'BRL'});
function quote(form) {
  const {quantity,price,extra} = form.elements;
  const valid = quantity.validity.valid && /^\d{1,6}([.,]\d{1,2})?$/.test(price.value.trim());
  const [whole, fraction = ''] = price.value.trim().split(/[.,]/);
  const cents = valid ? Number(whole) * 100 + Number(fraction.padEnd(2,'0')) : 0;
  const n = quantity.valueAsNumber;
  const service = n === 1 ? '1 aparelho' : n + ' aparelhos';
  find('#demo-order').textContent = quantity.validity.valid
    ? '“Quanto fica instalar ' + service + '?' + (extra.checked ? ' Também preciso de limpeza.' : '') + '”' : 'Informe a quantidade.';
  if (cents <= 0) {
    find('#demo-total').textContent = 'Use de 1 a 99 unidades e um preço positivo, como 350,00.';
    find('#demo-message').textContent = '';
    return;
  }
  const amount = money.format(cents * n / 100);
  find('#demo-total').textContent = (extra.checked ? 'Subtotal de instalação · ' : 'Total · ') + amount;
  find('#demo-message').textContent = 'Olá! A instalação de ' + service + ' fica em ' + amount +
    (extra.checked ? '. A limpeza ainda não está incluída. Quantos aparelhos precisam desse serviço?' : '. Posso confirmar o endereço e verificar uma data para você?');
}

function tender(form) {
  const {lot,units} = form.elements;
  const gap = Number(lot.value) - units.valueAsNumber;
  if (!units.validity.valid) {
    find('#demo-check').textContent = 'Informe uma quantidade inteira entre 0 e 99.999.';
    find('#demo-gap').textContent = '';
    return;
  }
  find('#demo-check').textContent = gap > 0 ? '2 de 3 conferidos · 1 pendência' : '3 de 3 conferidos no exemplo';
  find('#demo-gap').textContent = 'Atestado · ' + units.valueAsNumber + ' de ' + lot.value + ' unidades exigidas (item 7). ' +
    (gap > 0 ? 'Falta comprovar ' + gap + (gap === 1 ? ' unidade.' : ' unidades.') : 'Quantidade suficiente para este lote.');
}

const examples = {orcamento:quote, edital:tender};
const disclosure = find('#demo-disclosure');
const originalDisclosure = disclosure.textContent;
const account = find('#demo-account');
const reset = find('#demo-reset');

for (const card of cards) {
  const key = card.dataset.example;
  const panel = document.getElementById(key);
  if (!panel || !dialog.contains(panel)) continue;
  const video = panel.querySelector('video');
  const creative = panel.classList.contains('creative-demo');
  if (!creative && !Object.hasOwn(examples,key)) continue;
  const input = panel.querySelector('textarea');
  const feedback = panel.querySelector('.copy-state');
  function restore() {
    if (creative) {
      input.value = input.defaultValue;
      feedback.textContent = '';
    } else {
      panel.reset();
      examples[key](panel);
    }
  }
  if (creative) {
    input.oninput = () => { feedback.textContent = ''; };
    panel.querySelector('.copy-prompt').onclick = async () => {
      if (!input.value.trim()) {
        feedback.textContent = 'Escreva um prompt para copiar.';
        return;
      }
      try {
        await navigator.clipboard.writeText(input.value);
        feedback.textContent = 'Prompt copiado!';
      } catch {
        input.focus();
        input.select();
        feedback.textContent = 'Texto selecionado. Use Copiar no seu dispositivo.';
      }
    };
  } else {
    panel.onsubmit = event => event.preventDefault();
    panel.oninput = () => examples[key](panel);
  }
  function openExample() {
    for (const other of dialog.querySelectorAll('form,.creative-demo')) other.hidden = other !== panel;
    find('#demo-title').textContent = card.querySelector('h3').textContent;
    account.href = card.querySelector('.skill-footer a').href;
    account.textContent = creative ? 'Baixar skill grátis' : 'Comparar versões na conta';
    disclosure.textContent = creative
      ? 'Exemplo fictício. Edite e copie o prompt para usar na sua IA. A prévia é fixa.'
      : originalDisclosure;
    reset.onclick = restore;
    if (!creative) examples[key](panel);
    dialog.classList.toggle('film',Boolean(video));
    dialog.showModal();
    dialog.scrollTop = 0;
    if (video) {
      video.currentTime = 0;
      video.play().catch(()=>{
        if (dialog.open && !panel.hidden) disclosure.textContent = 'Use os controles do vídeo para iniciar. Se não carregar, abra o MP4 abaixo.';
      });
    }
  }
  for (const button of card.querySelectorAll('button')) {
    button.hidden = false;
    button.onclick = openExample;
  }
}
dialog.addEventListener('close',()=>dialog.querySelectorAll('video').forEach(clip=>clip.pause()));
find('#demo-close').onclick = () => dialog.close();
dialog.addEventListener('click', event => {
  const box = dialog.getBoundingClientRect();
  if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom)) dialog.close();
});
