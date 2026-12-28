const navigation = document.getElementById('main-nav');
const compact = window.matchMedia('(max-width: 1100px)');
const toggle = document.createElement('button');
toggle.type = 'button';
toggle.className = 'menu-toggle';
toggle.textContent = 'Menu';
toggle.setAttribute('aria-controls', navigation.id);
navigation.before(toggle);

function setOpen(open) {
  toggle.setAttribute('aria-expanded', String(open));
  navigation.hidden = compact.matches && !open;
}

toggle.addEventListener('click', () => setOpen(navigation.hidden));
navigation.addEventListener('click', event => {
  if (event.target.closest('a')) setOpen(false);
});
navigation.addEventListener('focusout', event => {
  if (event.relatedTarget && event.relatedTarget !== toggle &&
      !navigation.contains(event.relatedTarget)) setOpen(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && compact.matches && !navigation.hidden) {
    setOpen(false);
    toggle.focus();
  }
});
compact.addEventListener('change', () => {
  const moveFocus = compact.matches && navigation.contains(document.activeElement);
  setOpen(false);
  if (moveFocus) toggle.focus();
});
setOpen(false);

document.addEventListener('click', event => {
  if (compact.matches && !navigation.hidden && !navigation.contains(event.target)
      && !toggle.contains(event.target)) setOpen(false);
});

const anchors = [...navigation.querySelectorAll('a[href^="#"]')];
const sections = anchors.map(link => document.getElementById(link.hash.slice(1)));
let pending = false;
function markSection() {
  pending = false;
  const line = Math.min(innerHeight * 0.4, 200);
  const bottom = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 3;
  const active = bottom && sections.some(el => el?.id === 'contato')
    ? sections.findIndex(el => el?.id === 'contato')
    : sections.findIndex(section => {
    const box = section?.getBoundingClientRect();
    return box && box.top <= line && box.bottom > line;
  });
  anchors.forEach((link, i) => {
    if (active === i) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
function scheduleUpdate() {
  if (!pending) requestAnimationFrame(markSection);
  pending = true;
}
if (anchors.length) {
  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate);
  window.addEventListener('load', scheduleUpdate);
  scheduleUpdate();
}
