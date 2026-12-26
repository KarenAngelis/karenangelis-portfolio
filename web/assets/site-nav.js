const navigation = document.getElementById('main-nav');
const compact = window.matchMedia('(max-width: 900px)');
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
