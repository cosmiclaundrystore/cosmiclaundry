/* Site menu (all screens): opened by the ☰ button, closed by the X, Escape, or choosing a link. Styled in menu.css. */
(() => {
  'use strict';
  const menu = document.querySelector('#mobile-menu');
  const openButton = document.querySelector('[data-menu-open]');
  if (!menu || !openButton) return;

  // Collection links under "Laundries", built from the catalog so they stay in sync with catalog.js.
  const list = menu.querySelector('[data-menu-laundries]');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Laundries in a category (e.g. Anime) are listed together on their own row, after the category's link.
  if (list) {
    const all = window.CosmicCatalog?.collections || [];
    const link = (href, label) => `<a href="/laundries/${esc(href)}" data-menu-link>${esc(label)}</a>`;
    const categories = new Map(all.filter(c => c.category).map(c => [c.category.id, c.category.name]));
    let i = 0;
    list.innerHTML = all.filter(c => !c.category).map(c => `<li style="--i:${i++}">${link(c.id, c.name)}</li>`).join('')
      + [...categories].map(([id, name]) => `<li class="menu-category" style="--i:${i++}">${link(id, name)}<ul aria-label="${esc(name)} series">`
        + all.filter(c => c.category?.id === id).map(c => `<li>${link(c.id, c.short)}</li>`).join('') + '</ul></li>').join('');
  }

  // The panel grows out of the ☰ button as a circle: menu.css reads its centre from --ox / --oy.
  function setOrigin() {
    const r = openButton.getBoundingClientRect();
    menu.style.setProperty('--ox', `${Math.round(r.left + r.width / 2)}px`);
    menu.style.setProperty('--oy', `${Math.round(r.top + r.height / 2)}px`);
  }
  function open() {
    if (menu.open) return;
    setOrigin();
    menu.showModal();
    document.documentElement.classList.add('menu-open');
    openButton.setAttribute('aria-expanded', 'true');
    menu.querySelector('[data-menu-close]').focus();
  }
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let closing = false;
  // Plays the closing animation first, then actually closes the dialog.
  function close() {
    if (!menu.open || closing) return;
    if (reduceMotion.matches || document.documentElement.hasAttribute('data-motion-paused')) { menu.close(); return; }
    closing = true;
    menu.classList.add('is-closing');
    let done = false;
    const finish = () => {
      if (done) return; done = true; closing = false;
      menu.classList.remove('is-closing');
      menu.close();
    };
    menu.addEventListener('animationend', e => { if (e.target === menu) finish(); }, { once: true });
    setTimeout(finish, 800);
  }

  menu.addEventListener('close', () => {
    document.documentElement.classList.remove('menu-open');
    openButton.setAttribute('aria-expanded', 'false');
    openButton.focus({ preventScroll: true });
  });
  openButton.addEventListener('click', open);
  menu.addEventListener('cancel', event => { event.preventDefault(); close(); });
  menu.addEventListener('click', event => {
    if (event.target.closest('[data-menu-close]')) { close(); return; }
    if (event.target.closest('[data-menu-link]')) close();
  });
  // Mark the current page.
  const markCurrent = () => menu.querySelectorAll('.mobile-menu-nav a[data-menu-link]').forEach(a => {
    if (a.getAttribute('href') === (location.pathname.replace(/\/+$/, '') || '/')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  // app.js announces each page change (links, back/forward).
  document.addEventListener('cosmic:navigate', markCurrent);
  markCurrent();
})();
