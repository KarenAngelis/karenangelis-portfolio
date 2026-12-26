const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const brands = new Map([...document.querySelectorAll('.work-index li a')].map(link =>
  [link.hostname,link.querySelector('.work-mark')]));

function enableRow(row) {
  row.classList.add('deck-row');
  const controls = document.createElement('div');
  controls.className = 'deck-controls';
  const previous = document.createElement('button');
  const next = document.createElement('button');
  const counter = document.createElement('output');
  counter.dataset.noTranslate = '';
  previous.type = next.type = 'button';
  previous.textContent = 'Anterior';
  next.textContent = 'Próximo';
  controls.append(previous, counter, next);
  row.after(controls);

  let targets = [];
  let index = 0;
  let visible = 1;
  function sync() {
    const offset = row.scrollLeft;
    index = targets.reduce((best, x, i) =>
      Math.abs(offset - x) < Math.abs(offset - targets[best]) ? i : best, 0);
    previous.disabled = offset < 2;
    next.disabled = offset >= row.scrollWidth - row.clientWidth - 2;
    const range = visible > 1 ? (index + 1) + '–' + (index + visible) : index + 1;
    const position = range + ' / ' + row.childElementCount;
    if (counter.textContent !== position) counter.textContent = position;
  }
  function refresh() {
    if (row.id === 'project-list') {
      for (const link of row.querySelectorAll('.project-row > a')) {
        const number = link.parentElement.querySelector('.project-number');
        const logo = brands.get(link.hostname);
        if (logo && number && !number.firstElementChild) number.append(logo.cloneNode(true));
      }
    }
    const max = row.scrollWidth - row.clientWidth;
    controls.hidden = max < 2;
    const start = row.firstElementChild?.offsetLeft;
    targets = [...new Set(Array.from(row.children, item =>
      max - (item.offsetLeft - start) <= 2 ? max : item.offsetLeft - start))];
    visible = row.childElementCount - targets.length + 1;
    sync();
  }
  if (row.matches('.work-index ul')) {
    const small = matchMedia('(max-width:850px)');
    const adapt = () => {
      row.classList.toggle('deck-row',small.matches);
      refresh();
      if (!small.matches) controls.hidden = true;
    };
    small.addEventListener('change',adapt);
    adapt();
  }
  function move(delta) {
    const left = targets[Math.max(0, Math.min(index + delta, targets.length - 1))];
    row.scrollTo({left, behavior:reduced.matches ? 'instant' : 'smooth'});
  }
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  row.addEventListener('scroll', sync, {passive:true});
  new ResizeObserver(refresh).observe(row);
  new MutationObserver(() => {
    row.scrollLeft = 0;
    refresh();
  }).observe(row, {childList:true});
  refresh();
}

document.querySelectorAll('#conteudo :is(.lab-grid,.api-deck,.team-grid,.work-index ul,#soft-skills,#project-list)').forEach(enableRow);

const guide = [...document.querySelectorAll('.chapter-index a')];
const screens = guide.map(link => document.querySelector(link.hash));
const header = document.querySelector('header.nav');
const measure = new ResizeObserver(() => {
  if (!header.querySelector('[aria-expanded="true"]')) {
    document.documentElement.style.setProperty('--bar', header.offsetHeight + 'px');
  }
});
measure.observe(header);

function followScreen() {
  const line = innerHeight * .45;
  const index = screens.findIndex(screen => screen.getBoundingClientRect().bottom > line);
  if (index < 0 || guide[index].hasAttribute('aria-current')) return;
  guide.forEach((link, i) => {
    if (i === index) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  });
}
window.addEventListener('scroll',followScreen,{passive:true});
window.addEventListener('resize',followScreen);
followScreen();
