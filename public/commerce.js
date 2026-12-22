/* Cosmic Laundry commerce: local selection bag; no payments or invented stock. */
(function () {
  'use strict';

  const STORAGE_KEY = 'cosmic-laundry:bag:v1';
  // Custom Laundry: made to order. The customer uploads their design in the tee window, then buys as usual.
  // The design is stored privately (POST /api/custom-design); the basket keeps its id, a small preview and the note.
  const DESIGN_COLLECTIONS = new Set(['custom']);
  const needsDesign = (product) => DESIGN_COLLECTIONS.has(product?.collection);
  const DESIGN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|webp)$/;
  const uploadIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4m-5 5 5-5 5 5"/><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15"/></svg>';
  function cleanDesign(design) {
    if (!design || typeof design !== 'object' || !DESIGN_ID.test(String(design.id))) return null;
    const thumb = typeof design.thumb === 'string' && design.thumb.startsWith('data:image/') && design.thumb.length < 150000 ? design.thumb : '';
    return { id: String(design.id), note: String(design.note || '').slice(0, 500), thumb };
  }
  /** Shrinks a design in the browser (max 3000px, transparency kept) so it uploads quickly and fits the 5 MB limit. */
  async function shrinkDesign(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 3000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const toBlob = (type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    let blob = await toBlob('image/png');
    if (!blob || blob.size > 4 * 1024 * 1024) blob = await toBlob('image/webp', 0.95);
    const thumbCanvas = document.createElement('canvas');
    const t = Math.min(1, 480 / Math.max(canvas.width, canvas.height));
    thumbCanvas.width = Math.max(1, Math.round(canvas.width * t)); thumbCanvas.height = Math.max(1, Math.round(canvas.height * t));
    thumbCanvas.getContext('2d').drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
    // Small preview for the basket (WebP keeps transparency and stays a few KB).
    let thumb = thumbCanvas.toDataURL('image/webp', 0.8);
    if (!thumb.startsWith('data:image/webp')) thumb = thumbCanvas.toDataURL('image/png');
    return { blob, thumb, preview: URL.createObjectURL(blob) };
  }
  // Mockup: the customer's design drawn onto the plain tee photo, in the same print area as the shop's own tees
  // (measured on the 1122 x 1402 product photos: about 32–74% across, 22–63% down).
  const PRINT_AREA = { x: 365, y: 303, w: 460, h: 581 };
  const mockupCache = new Map();
  const loadImage = (src) => new Promise((resolve, reject) => { const img = new Image(); img.decoding = 'async'; img.onload = () => resolve(img); img.onerror = reject; img.src = src; });
  async function mockupFor(teeSrc, designSrc, width = 1122) {
    const key = `${teeSrc}|${designSrc.slice(-64)}|${designSrc.length}|${width}`;
    if (mockupCache.has(key)) return mockupCache.get(key);
    const [tee, design] = await Promise.all([loadImage(teeSrc), loadImage(designSrc)]);
    const scale = width / 1122;
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = Math.round(1402 * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(tee, 0, 0, canvas.width, canvas.height);
    // Fit inside the print area, centred across and starting at the top (like a chest print).
    const fit = Math.min(PRINT_AREA.w / design.naturalWidth, PRINT_AREA.h / design.naturalHeight);
    const w = design.naturalWidth * fit, h = design.naturalHeight * fit;
    const x = PRINT_AREA.x + (PRINT_AREA.w - w) / 2, y = PRINT_AREA.y;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = 0.97;
    ctx.drawImage(design, x * scale, y * scale, w * scale, h * scale);
    const url = canvas.toDataURL('image/webp', 0.92);
    mockupCache.set(key, url);
    return url;
  }
  /** Shows the uploaded design on the tee front in the tee window (front view only). */
  async function applyDesignMockup() {
    const product = state.products.get(state.current);
    const source = state.design?.preview || state.design?.thumb;
    if (!product || !needsDesign(product) || !source || state.view !== 'front') return;
    const token = (state.mockupToken = (state.mockupToken || 0) + 1);
    try {
      const url = await mockupFor(imageFor(product, state.color), source);
      if (token !== state.mockupToken || state.view !== 'front' || !productDialog.open) return;
      const picture = productDialog.querySelector('.cl-product-picture');
      picture.src = url;
      picture.alt = `${product.name}, ${colorFor(product, state.color)}, front, with your design`;
    } catch (_) { /* keep the plain tee if the mockup can't be drawn */ }
  }

  async function uploadDesign(file) {
    const status = productDialog.querySelector('[data-cl-design-status]');
    const error = productDialog.querySelector('[data-cl-design-error]');
    const preview = productDialog.querySelector('[data-cl-design-preview]');
    const empty = productDialog.querySelector('[data-cl-design-empty]');
    error.hidden = true;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { error.textContent = 'Upload a PNG, JPG or WebP image.'; error.hidden = false; return; }
    if (file.size > 25 * 1024 * 1024) { error.textContent = 'That file is too big. Use an image under 25 MB.'; error.hidden = false; return; }
    const token = (state.designToken = (state.designToken || 0) + 1);
    state.design = { uploading: true };
    status.textContent = 'Uploading your design…';
    try {
      const { blob, thumb, preview: full } = await shrinkDesign(file);
      preview.src = thumb; preview.hidden = false; empty.hidden = true;
      state.design = { uploading: true, preview: full, thumb };
      applyDesignMockup();
      const form = new FormData();
      form.append('design', new File([blob], blob.type === 'image/png' ? 'design.png' : 'design.webp', { type: blob.type }));
      const response = await fetch('/api/custom-design', { method: 'POST', body: form });
      const data = await response.json().catch(() => ({}));
      if (token !== state.designToken) return;
      if (!response.ok || !data.id) throw new Error(data.message || 'The upload didn’t go through. Please try again.');
      state.design = { id: data.id, thumb, preview: full };
      applyDesignMockup();
      status.textContent = 'Design uploaded. Choose another file to replace it.';
      announce('Your design is uploaded.');
    } catch (problem) {
      if (token !== state.designToken) return;
      state.design = null;
      status.textContent = '';
      setProductView(state.view); // back to the plain tee
      preview.hidden = true; empty.hidden = false;
      error.textContent = problem instanceof Error && problem.message ? problem.message : 'The upload didn’t go through. Please try again.';
      error.hidden = false;
    }
  }
  const escape = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const closeIcon = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.5"/></svg>';
  const arrowIcon = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5" stroke="currentColor" stroke-width="1.5"/></svg>';
  const bagIcon = '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M15 22h34l4 33H11l4-33Z" stroke="currentColor" stroke-width="1.5"/><path d="M23 25V17a9 9 0 0 1 18 0v8" stroke="currentColor" stroke-width="1.5"/></svg>';
  const state = { products: new Map(), bag: [], config: {}, current: null, color: null, view: 'front', returnFocus: null, ready: false, persist: true, announceTimer: null, removed: null, offerFilled: 0, justUnlocked: 0, justAdded: false };
  let productDialog, bagDialog, announcer;

  function normalizeProduct(product) {
    const colors = (Array.isArray(product.colors) && product.colors.length ? product.colors : [{ id: 'pictured', label: 'As pictured', image: product.detailImage || product.image }]).map((color) => typeof color === 'string' ? { id: color, label: color } : { ...color, id: String(color.id || color.label), label: String(color.label || color.name || color.id) });
    const sizes = (Array.isArray(product.sizes) && product.sizes.length ? product.sizes : ['S', 'M', 'L', 'XL']).map((size) => typeof size === 'object' ? String(size.label || size.id) : String(size));
    return { ...product, id: String(product.id), colors, sizes, sizesConfirmed: Array.isArray(product.sizes) && product.sizes.length > 0 && product.sizesConfirmed === true };
  }

  // Plain tees that have run out ("black|M"), from /catalog.js. Every design prints on the same plain tees.
  function soldOut(color, size) { const list = window.CosmicCatalog?.soldOut; return Array.isArray(list) && list.includes(`${color}|${size}`); }
  function colorSoldOut(product, color) { return product.sizes.every((size) => soldOut(color, size)); }
  // After a colour change, grey out the sizes that colour has run out of (and drop a size choice that ran out).
  function updateSizeStock() {
    productDialog.querySelectorAll('.cl-size-option').forEach((label) => {
      const input = label.querySelector('input');
      const out = soldOut(state.color, input.value);
      label.classList.toggle('is-sold-out', out);
      input.disabled = out;
      if (out) input.checked = false;
      const note = label.querySelector('.cl-sr-only');
      if (out && !note) label.querySelector('span').insertAdjacentHTML('beforeend', '<span class="cl-sr-only"> (sold out)</span>');
      if (!out && note) note.remove();
    });
  }

  function itemKey(item) { return JSON.stringify([item.id, item.color, item.size, item.design?.id || '']); }
  function count() { return state.bag.reduce((sum, item) => sum + item.quantity, 0); }
  function imageFor(product, colorId) { return product.colors.find((color) => color.id === colorId)?.image || product.detailImage || product.image; }
  function backFor(product, colorId) { return product.colors.find((color) => color.id === colorId)?.backImage || product.backImage; }
  function colorFor(product, colorId) { return product.colors.find((color) => color.id === colorId)?.label || 'As pictured'; }
  function collectionName(product) {
    const collections = state.config.collections;
    if (Array.isArray(collections)) {
      const collection = collections.find((entry) => entry.id === product.collection || entry.slug === product.collection);
      if (collection) return collection.name || collection.title || product.collection;
    }
    return product.collectionLabel || product.collection || 'Cosmic Laundry';
  }
  // In the visitor's region currency (see window.CosmicCatalog.formatPrice in /catalog.js).
  function formatPrice(amount) { return window.CosmicCatalog?.formatPrice ? window.CosmicCatalog.formatPrice(amount) : `${Math.round(amount).toLocaleString('en-US')} LKR`; }
  function priceText(product) {
    if (typeof product.price !== 'number' || !Number.isFinite(product.price)) return 'Pricing to be confirmed';
    return formatPrice(product.price);
  }
  function basketTotal() {
    let total = 0;
    for (const item of state.bag) {
      const product = state.products.get(item.id);
      if (typeof product?.price !== 'number' || !Number.isFinite(product.price)) return null;
      total += product.price * item.quantity;
    }
    return total;
  }

  /** How full the big-order discount bar is, or null when there's nothing to show (no offer, empty basket, unpriced tee). */
  function orderOffer() {
    const offer = window.CosmicCatalog?.commerce?.orderDiscount;
    const tees = basketTotal();
    if (!offer || !(offer.from > 0) || !state.bag.length || tees === null) return null;
    return { percentOff: offer.percent, filled: Math.min(100, (tees / offer.from) * 100), left: Math.max(0, offer.from - tees), unlocked: tees >= offer.from };
  }
  /** The final amount, worked out the same way as checkout (lib/checkout/pricing.ts), which has the last word. */
  function basketAmounts(offer) {
    const tees = basketTotal();
    const delivery = window.CosmicCatalog?.commerce?.deliveryFee;
    if (tees === null || typeof delivery !== 'number') return null;
    const full = tees + delivery;
    const unit = (window.CosmicCatalog.commerce.currency || 'LKR') === 'LKR' ? 1 : 100; // whole rupees, or pence / cents
    const discount = offer?.unlocked ? Math.round((full * unit * offer.percentOff) / 100) / unit : 0;
    return { tees, delivery, full, discount, total: full - discount };
  }
  function offerBar(offer, amounts) {
    if (!offer) return '';
    const saved = amounts?.discount ? ` You save ${escape(formatPrice(amounts.discount))}.` : '';
    return `<div class="cl-offer${offer.unlocked ? ' is-unlocked' : ''}"><p>${offer.unlocked ? `<strong>You’ve unlocked ${offer.percentOff}% off!</strong>${saved}` : `Add <strong>${escape(formatPrice(offer.left))}</strong> more to get ${offer.percentOff}% off your order.`}</p><div class="cl-offer-track" role="progressbar" aria-label="Progress to ${offer.percentOff}% off" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(offer.filled)}"><span style="width:${state.offerFilled}%" data-cl-offer-fill></span></div></div>`;
  }
  function amountRows(amounts) {
    const pieces = `${count()} ${count() === 1 ? 'piece' : 'pieces'}`;
    const row = (label, value, extra = '') => `<div class="cl-bag-summary${extra}"><span>${label}</span><span>${value}</span></div>`;
    if (!amounts) return row(`${pieces} selected`, basketTotal() === null ? 'Pricing to be confirmed' : `${formatPrice(basketTotal())} + delivery`);
    return row(`Subtotal (${pieces})`, formatPrice(amounts.tees))
      + row('Delivery', formatPrice(amounts.delivery))
      + (amounts.discount ? row(`${window.CosmicCatalog.commerce.orderDiscount.percent}% off`, `−${formatPrice(amounts.discount)}`, ' cl-bag-discount') : '')
      + row('Total', `${amounts.discount ? `<s>${formatPrice(amounts.full)}</s> ` : ''}${formatPrice(amounts.total)}`, ' cl-bag-total');
  }
  /** The basket is redrawn on every change, so the bar starts at its old width and slides to the new one. */
  function fillOfferBar(offer) {
    const before = state.offerFilled;
    state.offerFilled = offer ? offer.filled : 0;
    const unlockedNow = !!offer?.unlocked && before < 100;
    state.justUnlocked = unlockedNow ? offer.percentOff : 0;
    requestAnimationFrame(() => {
      const fill = bagDialog.querySelector('[data-cl-offer-fill]');
      if (fill) { void fill.offsetWidth; fill.style.width = `${state.offerFilled}%`; }
    });
    // Confetti goes off as the bar finishes filling (its slide takes .7s).
    // Adding a tee to a basket that already has the discount celebrates too.
    if (unlockedNow || (offer?.unlocked && state.justAdded)) setTimeout(() => { if (bagDialog.open && state.offerFilled >= 100) window.CosmicConfetti?.(bagDialog); }, 600);
    state.justAdded = false;
  }

  function cleanBag(value) {
    if (!Array.isArray(value)) return [];
    const merged = new Map();
    value.slice(0, 200).forEach((item) => {
      if (!item || typeof item !== 'object') return;
      const product = state.products.get(String(item.id));
      // Baskets saved before tees came in two colours used 'pictured'; treat that as the tee's first colour.
      if (product && item.color === 'pictured') item = { ...item, color: product.colors[0].id };
      if (!product || !product.colors.some((color) => color.id === item.color) || !product.sizes.includes(item.size)) return;
      const quantity = Math.min(99, Math.floor(Number(item.quantity)));
      if (!Number.isFinite(quantity) || quantity < 1) return;
      const clean = { id: product.id, color: item.color, size: item.size, quantity };
      if (needsDesign(product)) {
        const design = cleanDesign(item.design);
        if (!design) return; // a Custom tee without its design can't be made
        clean.design = design;
      }
      const key = itemKey(clean);
      if (merged.has(key)) merged.get(key).quantity = Math.min(99, merged.get(key).quantity + quantity);
      else merged.set(key, clean);
    });
    return [...merged.values()];
  }
  function loadBag() {
    let saved;
    try { saved = localStorage.getItem(STORAGE_KEY); state.persist = true; }
    catch (_) { state.bag = []; state.persist = false; return; }
    try { state.bag = cleanBag(JSON.parse(saved || '[]')); }
    catch (_) { state.bag = []; }
  }
  function announce(message) {
    clearTimeout(state.announceTimer);
    [announcer, ...document.querySelectorAll('[data-cl-live]')].forEach((element) => { element.textContent = ''; });
    state.announceTimer = setTimeout(() => {
      const target = (bagDialog.open ? bagDialog : productDialog.open ? productDialog : null)?.querySelector('[data-cl-live]') || announcer;
      target.textContent = state.justUnlocked ? `${message} You’ve unlocked ${state.justUnlocked}% off.` : message;
      state.justUnlocked = 0;
    }, 40);
  }
  function syncBag() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.bag)); state.persist = true; }
    catch (_) { state.persist = false; }
    updateCounts();
    saveRemoteSoon();
    window.dispatchEvent(new CustomEvent('cosmic:bag-change', { detail: { count: count(), items: getBag() } }));
  }
  // ---------- Basket reminders (signed-in customers who tick the box) ----------
  let reminder = null, saveTimer = 0;
  const signedIn = () => /(^|;\s*)sb-/.test(document.cookie);
  function saveRemote(choice) {
    const items = state.bag.map(({ id, color, size, quantity }) => ({ id, color, size, quantity }));
    return fetch('/api/basket', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items, remind: choice }), keepalive: true })
      .then((response) => response.ok);
  }
  function saveRemoteSoon() {
    clearTimeout(saveTimer);
    if (reminder?.remind) saveTimer = setTimeout(() => saveRemote().catch(() => {}), 1500);
  }
  async function loadReminder(fromEmail) {
    if (!signedIn()) return;
    try {
      const data = await (await fetch('/api/basket')).json();
      if (!data.available) return;
      reminder = { remind: data.remind === true };
      // Arriving from a reminder on a device with an empty basket: bring the saved one back.
      if (fromEmail && !state.bag.length && data.items?.length) { state.bag = cleanBag(data.items); syncBag(); }
      // A basket filled before signing in. An empty one is never sent here, so it can't wipe the saved basket.
      else if (state.bag.length) saveRemoteSoon();
      if (bagDialog.open) renderBag();
    } catch (_) { /* reminders are optional: the basket works without them */ }
  }
  function reminderBox() {
    return reminder ? `<label class="cl-remind"><input type="checkbox" data-cl-remind${reminder.remind ? ' checked' : ''}> <span>Email me a reminder if I leave these here</span></label>` : '';
  }
  async function toggleReminder(box) {
    reminder.remind = box.checked;
    let saved = false;
    try { saved = await saveRemote(box.checked); } catch (_) { /* reported below */ }
    if (!saved) { reminder.remind = !box.checked; box.checked = reminder.remind; }
    announce(!saved ? 'Could not save that. Try again.' : reminder.remind ? 'We’ll email you a reminder.' : 'Reminders are off.');
  }

  function updateCounts() {
    document.querySelectorAll('[data-bag-count]').forEach((element) => { element.textContent = String(count()); });
    document.querySelectorAll('[data-open-bag]').forEach((element) => { element.setAttribute('aria-label', `Open laundry basket, ${count()} ${count() === 1 ? 'item' : 'items'}`); });
  }
  function getBag() { return state.bag.map((item) => ({ ...item })); }

  function createDialogs() {
    const fragment = document.createElement('div');
    fragment.innerHTML = `<dialog class="cl-dialog cl-product-dialog" aria-labelledby="cl-product-title"><div class="cl-product-shell"></div></dialog><dialog class="cl-dialog cl-bag-dialog" aria-labelledby="cl-bag-title"><div class="cl-bag-shell"></div></dialog><div class="cl-sr-only" aria-live="polite" aria-atomic="true" id="cl-announcer"></div>`;
    productDialog = fragment.children[0];
    bagDialog = fragment.children[1];
    announcer = fragment.children[2];
    document.body.append(productDialog, bagDialog, announcer);
    // The confetti for the basket's discount bar. Loaded from here so it's there on every page that has the basket.
    if (!window.CosmicConfetti) document.head.append(Object.assign(document.createElement('script'), { src: '/confetti.js', async: true }));
    [productDialog, bagDialog].forEach((dialog) => {
      dialog.addEventListener('click', (event) => {
        if (event.target.closest('[data-cl-close]')) { dialog.close(); return; }
        if (event.target === dialog) {
          const bounds = dialog.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
        }
      });
      dialog.addEventListener('close', () => {
        // Lets the page drop the tee's link (/tees/<id>) when its window closes.
        if (dialog === productDialog && typeof state.config.onProductClose === 'function') state.config.onProductClose(state.current);
        if (!productDialog.open && !bagDialog.open) {
          document.documentElement.classList.remove('cl-dialog-open');
          if (state.returnFocus?.isConnected) state.returnFocus.focus({ preventScroll: true });
        }
      });
    });
    productDialog.addEventListener('submit', addSelection);
    bagDialog.addEventListener('change', (event) => { if (event.target.matches('[data-cl-remind]')) toggleReminder(event.target); });
    // Custom tee: drop a design file onto the upload box.
    productDialog.addEventListener('dragover', (event) => {
      const drop = event.target.closest('[data-cl-design-drop]');
      if (drop) { event.preventDefault(); drop.classList.add('is-dragging'); }
    });
    productDialog.addEventListener('dragleave', (event) => event.target.closest('[data-cl-design-drop]')?.classList.remove('is-dragging'));
    productDialog.addEventListener('drop', (event) => {
      const drop = event.target.closest('[data-cl-design-drop]');
      if (!drop) return;
      event.preventDefault();
      drop.classList.remove('is-dragging');
      const file = event.dataTransfer?.files?.[0];
      if (file) uploadDesign(file);
    });
    productDialog.addEventListener('change', (event) => {
      if (event.target.name === 'cl-color') {
        state.color = event.target.value;
        const product = state.products.get(state.current);
        setProductView(state.view);
        productDialog.querySelector('[data-cl-current-color]').textContent = colorFor(product, state.color);
        updateSizeStock();
      }
      if (event.target.name === 'cl-size') productDialog.querySelector('[data-cl-size-error]').hidden = true;
      if (event.target.matches('[data-cl-design-file]') && event.target.files?.[0]) uploadDesign(event.target.files[0]);
      if (event.target.name === 'cl-quantity') setQuantity(event.target, Number(event.target.value) || 1);
    });
    productDialog.addEventListener('click', (event) => {
      const qtyButton = event.target.closest('[data-cl-qty]');
      if (qtyButton) { const input = productDialog.querySelector('input[name="cl-quantity"]'); setQuantity(input, (Number(input.value) || 1) + Number(qtyButton.dataset.clQty)); return; }
      if (event.target.closest('[data-cl-retry-image]')) {
        const picture = productDialog.querySelector('.cl-product-picture');
        const source = picture.getAttribute('src');
        setImageStatus('loading');
        picture.removeAttribute('src');
        picture.src = source;
        return;
      }
      const view = event.target.closest('[data-cl-view]');
      if (view) { setProductView(view.dataset.clView); return; }
      const zoom = event.target.closest('[data-cl-zoom]');
      if (zoom) {
        if (state.hoverZoom) return;
        const expanded = zoom.getAttribute('aria-pressed') !== 'true';
        if (expanded && event.detail > 0) setZoomOrigin(zoom, event.clientX, event.clientY);
        else if (expanded) zoom.style.setProperty('--zoom-x', '50%'), zoom.style.setProperty('--zoom-y', '42%');
        setZoom(zoom, expanded);
      }
      const collectionButton = event.target.closest('[data-cl-collection]');
      if (collectionButton && typeof state.config.onCollectionChange === 'function') {
        productDialog.close();
        state.config.onCollectionChange(state.products.get(state.current).collection);
      }
    });
    bagDialog.addEventListener('click', handleBagClick);
    document.addEventListener('click', (event) => {
      const bagTrigger = event.target.closest('[data-open-bag]');
      if (bagTrigger) { event.preventDefault(); openBag(bagTrigger); return; }
      const trigger = event.target.closest('[data-product-id]');
      if (trigger && !trigger.closest('.cl-dialog') && state.products.has(trigger.dataset.productId)) {
        event.preventDefault();
        openProduct(trigger.dataset.productId, trigger);
      }
    });
    window.addEventListener('storage', (event) => {
      if (event.key !== STORAGE_KEY && event.key !== null) return;
      loadBag(); updateCounts();
      if (bagDialog.open) renderBag();
    });
  }

  // Product window quantity: − n + stepper, kept between 1 and 99.
  function setQuantity(input, value) {
    const next = Math.min(99, Math.max(1, Math.round(value)));
    input.value = String(next);
    const group = input.closest('.cl-qty');
    group.querySelector('[data-cl-qty="-1"]').disabled = next <= 1;
    group.querySelector('[data-cl-qty="1"]').disabled = next >= 99;
  }

  function showDialog(dialog, trigger) {
    if (!productDialog.open && !bagDialog.open) state.returnFocus = trigger || document.activeElement;
    if (productDialog.open && dialog !== productDialog) productDialog.close();
    if (bagDialog.open && dialog !== bagDialog) bagDialog.close();
    document.documentElement.classList.add('cl-dialog-open');
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('[data-cl-heading]')?.focus({ preventScroll: true });
  }

  function designField(selectedItem) {
    const existing = cleanDesign(selectedItem?.design);
    return `<fieldset class="cl-fieldset cl-design" aria-describedby="cl-design-error"><legend>Your design</legend>
      <label class="cl-design-drop" data-cl-design-drop>
        <input type="file" class="cl-design-input" accept="image/png,image/jpeg,image/webp" data-cl-design-file>
        <img class="cl-design-preview" data-cl-design-preview alt="Your design" ${existing?.thumb ? `src="${escape(existing.thumb)}"` : 'hidden'}>
        <span class="cl-design-empty" data-cl-design-empty ${existing?.thumb ? 'hidden' : ''}>${uploadIcon}<strong>Upload your design</strong><span>PNG with a transparent background works best · up to 25 MB</span></span>
      </label>
      <p class="cl-design-status" data-cl-design-status role="status">${existing ? 'Design uploaded. Choose another file to replace it.' : ''}</p>
      <p class="cl-design-rule">Please note: we don’t print designs with human figures or real people’s faces.</p>
      <p class="cl-form-error" id="cl-design-error" data-cl-design-error hidden>Upload your design to continue.</p>
      <label class="cl-design-note"><span>How do you want it? <em>(optional)</em></span><textarea name="cl-design-note" maxlength="500" rows="3" placeholder="e.g. Big on the front, centred. Keep the colours as they are.">${escape(existing?.note || '')}</textarea></label>
    </fieldset>`;
  }

  function openProduct(id, trigger, selectedItem) {
    const product = state.products.get(String(id));
    if (!state.ready || !product) return false;
    state.current = product.id;
    state.view = 'front';
    const requestedColor = selectedItem?.color || trigger?.dataset.productColor;
    const firstInStock = product.colors.find((color) => !colorSoldOut(product, color.id)) || product.colors[0];
    state.color = product.colors.some((color) => color.id === requestedColor) && !colorSoldOut(product, requestedColor) ? requestedColor : firstInStock.id;
    const allSoldOut = product.colors.every((color) => colorSoldOut(product, color.id));
    const colors = product.colors.map((color) => { const out = colorSoldOut(product, color.id); return `<label class="cl-color-option${out ? ' is-sold-out' : ''}"><input type="radio" name="cl-color" value="${escape(color.id)}" ${color.id === state.color ? 'checked' : ''} ${out ? 'disabled' : ''}><span>${escape(color.label)}${out ? '<span class="cl-sr-only"> (sold out)</span>' : ''}</span></label>`; }).join('');
    const sizes = product.sizes.map((size) => { const out = soldOut(state.color, size); return `<label class="cl-size-option${out ? ' is-sold-out' : ''}"><input type="radio" name="cl-size" value="${escape(size)}" ${selectedItem?.size === size && !out ? 'checked' : ''} ${out ? 'disabled' : ''}><span>${escape(size)}${out ? '<span class="cl-sr-only"> (sold out)</span>' : ''}</span></label>`; }).join('');
    productDialog.querySelector('.cl-product-shell').innerHTML = `
      <button type="button" class="cl-icon-button cl-product-close" data-cl-close aria-label="Close product">${closeIcon}</button>
      <div class="cl-product-stage">
        <div class="cl-photo-panel">
          <div class="cl-image-status" role="status" data-cl-image-status hidden><span data-cl-image-message>Loading garment…</span><button type="button" data-cl-retry-image hidden>Retry image</button></div>
          <button type="button" class="cl-product-zoom" data-cl-zoom aria-label="Zoom into the front of the tee" aria-pressed="false"><img class="cl-product-picture" src="${escape(imageFor(product, state.color))}" alt="${escape(product.name)}, ${escape(colorFor(product, state.color))}, front" width="1122" height="1402" decoding="async" draggable="false"><span class="cl-zoom-label" data-cl-zoom-label aria-hidden="true"><span class="cl-zoom-hint-hover">Hover to zoom</span><span class="cl-zoom-hint-touch">Tap to zoom</span></span></button>
        </div>
        ${product.backImage ? '<div class="cl-view-controls cl-photo-views" role="group" aria-label="Tee side"><button type="button" data-cl-view="front" aria-pressed="true">Front</button><button type="button" data-cl-view="back" aria-pressed="false">Back</button></div>' : ''}
      </div>
      <div class="cl-product-content">
        ${typeof state.config.onCollectionChange === 'function' ? `<button class="cl-collection-link" type="button" data-cl-collection>${escape(collectionName(product))}</button>` : `<p class="cl-collection-label">${escape(collectionName(product))}</p>`}
        ${product.fastSelling ? '<span class="cl-product-tag tag-fast">Fast Selling<svg class="tag-fire" viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5.67s.74 2.65.74 4.8c0 2.060-1.35 3.73-3.41 3.73-2.070 0-3.63-1.670-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.420 3.58 8 8 8s8-3.580 8-8C20 8.610 17.41 3.800 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z"/></svg></span>' : ''}
        ${product.seasonal ? '<span class="cl-product-tag">Seasonal</span>' : ''}
        <h2 id="cl-product-title" tabindex="-1" data-cl-heading>${escape(product.name)}</h2>
        <p class="cl-price">${escape(priceText(product))}</p>
        <p class="cl-description">${escape(product.description || 'A familiar character. A completely different attitude. Make this oversized tee part of your rotation.')}</p>
        <form class="cl-product-form" novalidate>
          <fieldset class="cl-fieldset"><legend>Pictured color <span class="cl-selected-color" data-cl-current-color>${escape(colorFor(product, state.color))}</span></legend><div class="cl-color-options">${colors}</div></fieldset>
          <fieldset class="cl-fieldset" aria-describedby="cl-size-note cl-size-error"><legend>${product.sizesConfirmed ? 'Size' : 'Preferred size'}</legend><div class="cl-size-options">${sizes}</div><p id="cl-size-error" class="cl-form-error" data-cl-size-error hidden>Please choose your preferred size.</p><p id="cl-size-note" class="cl-field-note">${allSoldOut ? 'This tee is sold out for now. Check back soon.' : product.colors.some((color) => product.sizes.some((size) => soldOut(color.id, size))) ? 'Greyed-out options are sold out.' : product.sizesConfirmed ? 'Choose a size for your selection.' : 'Preference only. Available sizes and garment measurements are not confirmed.'}</p><details class="cl-size-guidance"><summary>Fit &amp; Size Guidance</summary><img class="cl-size-chart" src="/assets/size-chart.png" alt="Oversized T-shirt size chart in inches. S: chest width 23.5, length 26. M: chest width 25, length 27. L: chest width 26.5, length 28. XL: chest width 28, length 29. Chest width is measured flat, armpit to armpit." width="1122" height="1402" loading="lazy" decoding="async"></details><details class="cl-size-guidance cl-care"><summary>Washing Instructions</summary><ul class="cl-care-list"><li>Hand wash only. Turn your T-shirt inside out and wash gently in cold water (30°C or below) with a mild detergent. Machine washing can stretch the fabric and cause the print to crack.</li><li>Wash dark colours separately. Avoid bleach, and don’t scrub the print or wring the shirt.</li><li>Lay flat to dry in the shade. Do not tumble dry or dry clean.</li><li>Iron inside out on low heat. Never iron directly over the print.</li></ul></details></fieldset>
          ${needsDesign(product) ? designField(selectedItem) : ''}
          <div class="cl-add-row"><div class="cl-qty-field"><span class="cl-qty-label" id="cl-qty-label">Quantity</span><div class="cl-qty" role="group" aria-labelledby="cl-qty-label"><button type="button" data-cl-qty="-1" aria-label="Decrease quantity" disabled>−</button><input type="number" name="cl-quantity" min="1" max="99" step="1" inputmode="numeric" value="1" required aria-label="Quantity"><button type="button" data-cl-qty="1" aria-label="Increase quantity">+</button></div></div>${allSoldOut ? '<button class="cl-button cl-button-primary" type="submit" disabled>Sold out</button>' : `<button class="cl-button cl-button-primary" type="submit">Add to laundry basket ${arrowIcon}</button>`}</div>
        </form>
        <div class="cl-sr-only" data-cl-live aria-live="polite" aria-atomic="true"></div>
      </div>`;
    bindProductImage();
    state.design = needsDesign(product) ? cleanDesign(selectedItem?.design) : null;
    state.designToken = (state.designToken || 0) + 1;
    showDialog(productDialog, trigger);
    applyDesignMockup();
    // Lets the page give the open tee its own link (/tees/<id>).
    if (typeof state.config.onProductOpen === 'function') state.config.onProductOpen(product.id);
    return true;
  }

  const ZOOM_SCALE = 2.4;
  function zoomLabelFor(expanded) {
    const side = state.view === 'back' ? 'back' : 'front';
    return expanded ? 'Zoom out' : `Zoom into the ${side} of the tee`;
  }
  function setZoom(zoom, expanded) {
    zoom.setAttribute('aria-pressed', String(expanded));
    zoom.setAttribute('aria-label', zoomLabelFor(expanded));
    zoom.classList.toggle('is-zoomed', expanded);
  }
  function setZoomOrigin(zoom, clientX, clientY) {
    const picture = zoom.querySelector('.cl-product-picture');
    const box = picture.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((clientX - box.left) / box.width) * 100));
    const y = Math.min(100, Math.max(0, ((clientY - box.top) / box.height) * 100));
    zoom.style.setProperty('--zoom-x', `${x}%`);
    zoom.style.setProperty('--zoom-y', `${y}%`);
  }
  function bindZoom() {
    const zoom = productDialog.querySelector('[data-cl-zoom]');
    if (!zoom) return;
    zoom.style.setProperty('--zoom-scale', String(ZOOM_SCALE));
    // Mouse and pen: zoom while the cursor is over the tee, following the cursor.
    zoom.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'touch' || zoom.disabled) return;
      state.hoverZoom = true;
      setZoomOrigin(zoom, event.clientX, event.clientY);
      setZoom(zoom, true);
    });
    zoom.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch') {
        if (zoom.classList.contains('is-zoomed')) setZoomOrigin(zoom, event.clientX, event.clientY);
        return;
      }
      if (!state.hoverZoom) { state.hoverZoom = true; setZoom(zoom, true); }
      setZoomOrigin(zoom, event.clientX, event.clientY);
    });
    zoom.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'touch') return;
      state.hoverZoom = false;
      setZoom(zoom, false);
    });
    // Touch: a tap toggles zoom at that point (handled by click); while zoomed, dragging pans instead of scrolling.
    zoom.addEventListener('touchmove', (event) => { if (zoom.classList.contains('is-zoomed')) event.preventDefault(); }, { passive: false });
    zoom.addEventListener('keydown', (event) => { if (event.key === 'Escape' && zoom.classList.contains('is-zoomed')) { event.preventDefault(); event.stopPropagation(); setZoom(zoom, false); } });
  }

  function setImageStatus(status) {
    const container = productDialog.querySelector('[data-cl-image-status]');
    const picture = productDialog.querySelector('.cl-product-picture');
    const zoom = productDialog.querySelector('[data-cl-zoom]');
    if (!container || !picture || !zoom) return;
    container.hidden = status === 'ready';
    container.querySelector('[data-cl-image-message]').textContent = status === 'error' ? 'This garment image could not load.' : 'Loading garment…';
    container.querySelector('[data-cl-retry-image]').hidden = status !== 'error';
    picture.style.visibility = status === 'error' ? 'hidden' : '';
    zoom.disabled = status === 'error';
    zoom.setAttribute('aria-busy', String(status === 'loading'));
  }

  function bindProductImage() {
    state.hoverZoom = false;
    bindZoom();
    const picture = productDialog.querySelector('.cl-product-picture');
    picture.addEventListener('load', () => setImageStatus('ready'));
    picture.addEventListener('error', () => setImageStatus('error'));
    setImageStatus(picture.complete ? (picture.naturalWidth ? 'ready' : 'error') : 'loading');
  }

  function setProductView(view) {
    const product = state.products.get(state.current);
    if (!product) return;
    state.view = view === 'back' && product.backImage ? 'back' : 'front';
    const isBack = state.view === 'back';
    const picture = productDialog.querySelector('.cl-product-picture');
    setImageStatus('loading');
    picture.src = isBack ? backFor(product, state.color) : imageFor(product, state.color);
    picture.alt = isBack ? `${colorFor(product, state.color)} tee back reference, shared across this color` : `${product.name}, ${colorFor(product, state.color)}, front`;
    productDialog.querySelectorAll('[data-cl-view]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.clView === state.view)));
    const zoom = productDialog.querySelector('[data-cl-zoom]');
    state.hoverZoom = false;
    setZoom(zoom, false);
    picture.getAnimations?.().forEach((animation) => animation.cancel());
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && !window.CosmicMotion?.paused) {
      picture.animate?.([{ opacity: .3 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
    }
    applyDesignMockup();
  }

  function addSelection(event) {
    event.preventDefault();
    const product = state.products.get(state.current);
    if (!product) return;
    const data = new FormData(event.target);
    const size = data.get('cl-size');
    if (!product.sizes.includes(size) || soldOut(state.color, size)) {
      const error = productDialog.querySelector('[data-cl-size-error]');
      error.hidden = false;
      productDialog.querySelector('[name="cl-size"]')?.focus();
      announce('Please choose your preferred size.');
      return;
    }
    const quantityInput = productDialog.querySelector('[name="cl-quantity"]');
    if (!quantityInput.reportValidity()) return;
    let design = null;
    if (needsDesign(product)) {
      const error = productDialog.querySelector('[data-cl-design-error]');
      if (state.design?.uploading) { error.textContent = 'Your design is still uploading. One moment.'; error.hidden = false; return; }
      if (!state.design?.id) { error.textContent = 'Upload your design to continue.'; error.hidden = false; productDialog.querySelector('[data-cl-design-file]')?.focus(); return; }
      design = { id: state.design.id, thumb: state.design.thumb || '', note: String(data.get('cl-design-note') || '').trim().slice(0, 500) };
    }
    const item = { id: product.id, size, color: state.color, quantity: Math.min(99, Math.max(1, Math.floor(Number(data.get('cl-quantity')) || 1))) };
    if (design) item.design = design;
    const existing = state.bag.find((entry) => itemKey(entry) === itemKey(item));
    if (existing) existing.quantity = Math.min(99, existing.quantity + item.quantity);
    else state.bag.push(item);
    state.removed = null;
    state.justAdded = true;
    syncBag();
    openBag();
    const note = bagDialog.querySelector('[data-cl-bag-status]');
    note.textContent = `${product.name} added to your laundry basket.`;
    announce(`${product.name} added to your laundry basket. ${count()} ${count() === 1 ? 'item' : 'items'} in your laundry basket.`);
  }

  function renderBag() {
    const offer = orderOffer();
    const amounts = basketAmounts(offer);
    const items = state.bag.map((item) => {
      const product = state.products.get(item.id);
      const key = escape(itemKey(item));
      return `<li class="cl-bag-item">
        <button class="cl-bag-picture" type="button" data-cl-edit="${escape(item.id)}" data-cl-key="${key}" aria-label="View ${escape(product.name)}"><img src="${escape(imageFor(product, item.color))}" ${item.design?.thumb ? `data-cl-mockup="${escape(itemKey(item))}"` : ''} alt=""" width="208" height="260" decoding="async" loading="lazy"></button>
        <div class="cl-bag-item-content"><div class="cl-bag-item-heading"><h3>${escape(product.name)}</h3><button type="button" class="cl-remove" data-cl-action="remove" data-cl-key="${key}" aria-label="Remove ${escape(product.name)}, ${escape(item.size)}, ${escape(colorFor(product, item.color))}">Remove</button></div>
          <p class="cl-bag-variant">${escape(colorFor(product, item.color))} <span aria-hidden="true">/</span> Preferred size ${escape(item.size)}</p>
          ${item.design ? `<div class="cl-bag-design">${item.design.thumb ? `<img src="${escape(item.design.thumb)}" alt="Your design" width="40" height="40">` : ''}<span><strong>Your design</strong>${item.design.note ? ` · ${escape(item.design.note.length > 70 ? item.design.note.slice(0, 70) + '…' : item.design.note)}` : ''}</span></div>` : ''}
          <p class="cl-bag-item-price">${escape(priceText(product))}</p>
          <div class="cl-stepper" aria-label="Quantity for ${escape(product.name)}"><button type="button" data-cl-action="decrease" data-cl-key="${key}" aria-label="Decrease ${escape(product.name)} quantity" ${item.quantity === 1 ? 'disabled' : ''}>−</button><span aria-label="Quantity ${item.quantity}">${item.quantity}</span><button type="button" data-cl-action="increase" data-cl-key="${key}" aria-label="Increase ${escape(product.name)} quantity" ${item.quantity >= 99 ? 'disabled' : ''}>+</button></div>
        </div></li>`;
    }).join('');
    bagDialog.querySelector('.cl-bag-shell').innerHTML = `
      <header class="cl-bag-header"><h2 id="cl-bag-title" tabindex="-1" data-cl-heading>Laundry Basket <span>${count()}</span></h2><button type="button" class="cl-icon-button" data-cl-close aria-label="Close laundry basket">${closeIcon}</button></header>
      <p class="cl-bag-status" data-cl-bag-status role="status"></p>
      ${state.removed ? `<div class="cl-undo-row"><span>${escape(state.products.get(state.removed.id).name)} removed</span><button type="button" data-cl-undo>Undo</button></div>` : ''}
      ${state.bag.length ? `<ul class="cl-bag-items">${items}</ul><footer class="cl-bag-footer">${amountRows(amounts)}${basketTotal() !== null ? `<p class="cl-checkout-note" id="cl-checkout-reason">Delivery details and payment on the next step.</p>${offerBar(offer, amounts)}<a class="cl-button cl-button-primary cl-full-width" href="${escape(checkoutUrl())}" aria-describedby="cl-checkout-reason" data-cl-checkout><span>Checkout</span>${arrowIcon}</a>` : `<p class="cl-checkout-note" id="cl-checkout-reason">Checkout opens once pricing is confirmed for your region.</p>`}<button type="button" class="cl-button cl-button-secondary cl-full-width" data-cl-close>Keep exploring</button>${reminderBox()}<p class="cl-storage-note">${state.persist ? 'Your laundry basket is saved on this device.' : 'Your browser could not save this laundry basket. Keep this tab open.'}</p></footer>` : `<div class="cl-empty-bag">${bagIcon}<h3>Room for a new favorite.</h3><p>Explore the Laundries and save your favourite designs here.</p><button type="button" class="cl-button cl-button-primary" data-cl-close>Explore the Laundries ${arrowIcon}</button></div>`}
      <div class="cl-sr-only" data-cl-live aria-live="polite" aria-atomic="true"></div>`;
    fillOfferBar(offer);
    renderBagMockups();
  }
  /** Basket: custom tees show the customer's design on the tee, like the tee window does. */
  function renderBagMockups() {
    bagDialog.querySelectorAll('img[data-cl-mockup]').forEach((img) => {
      const item = state.bag.find((entry) => itemKey(entry) === img.dataset.clMockup);
      const product = item && state.products.get(item.id);
      if (!product || !item.design?.thumb) return;
      mockupFor(imageFor(product, item.color), item.design.thumb, 416).then((url) => { if (img.isConnected) img.src = url; }).catch(() => {});
    });
  }


  function openBag(trigger) {
    if (!state.ready) return;
    renderBag();
    showDialog(bagDialog, trigger);
  }

  // Orders are placed only through checkout (paid on OnePay).
  function checkoutUrl() { const url = window.CosmicCatalog?.commerce?.checkoutUrl; return typeof url === 'string' && url.startsWith('/') ? url : '/checkout'; }

  async function handleBagClick(event) {
    if (event.target.closest('[data-cl-undo]') && state.removed) {
      const restored = { ...state.removed };
      state.removed = null;
      const existing = state.bag.find((item) => itemKey(item) === itemKey(restored));
      if (existing) existing.quantity = Math.min(99, existing.quantity + restored.quantity);
      else state.bag.push(restored);
      syncBag(); renderBag();
      bagDialog.querySelector('[data-cl-heading]')?.focus({ preventScroll: true });
      announce(`${state.products.get(restored.id).name} restored to your laundry basket.`);
      return;
    }
    const editButton = event.target.closest('[data-cl-edit]');
    if (editButton) { openProduct(editButton.dataset.clEdit, null, state.bag.find((item) => itemKey(item) === editButton.dataset.clKey)); return; }
    const actionButton = event.target.closest('[data-cl-action]');
    if (actionButton) {
      const key = actionButton.dataset.clKey;
      const action = actionButton.dataset.clAction;
      const index = state.bag.findIndex((entry) => itemKey(entry) === key);
      if (index === -1) return;
      const item = state.bag[index];
      const name = state.products.get(item.id).name;
      if (action === 'remove') { state.removed = { ...item }; state.bag.splice(index, 1); announce(`${name} removed from your laundry basket. Undo is available.`); }
      else if (action === 'increase') { item.quantity = Math.min(99, item.quantity + 1); announce(`${name}, quantity ${item.quantity}.`); }
      else if (action === 'decrease') { item.quantity = Math.max(1, item.quantity - 1); announce(`${name}, quantity ${item.quantity}.`); }
      syncBag(); renderBag();
      const replacement = [...bagDialog.querySelectorAll('[data-cl-action]')].find((button) => button.dataset.clKey === key && button.dataset.clAction === action && !button.disabled);
      const fallback = bagDialog.querySelectorAll('[data-cl-action="remove"]')[Math.min(index, state.bag.length - 1)] || bagDialog.querySelector('[data-cl-close]');
      (replacement || fallback)?.focus({ preventScroll: true });
      return;
    }

  }

  function init(config) {
    state.config = config || {};
    state.products = new Map((state.config.products || []).filter((product) => product?.id && product?.name && product?.image).map((product) => { const normalized = normalizeProduct(product); return [normalized.id, normalized]; }));
    if (!state.ready) { createDialogs(); state.ready = true; }
    loadBag(); updateCounts();
    // A reminder email's button lands on ?basket=1: show the basket.
    const params = new URLSearchParams(location.search), fromEmail = params.get('basket') === '1';
    if (fromEmail) {
      params.delete('basket');
      history.replaceState(history.state, '', location.pathname + (params.size ? `?${params}` : '') + location.hash);
      setTimeout(() => openBag(), 0);
    }
    loadReminder(fromEmail);
    return api;
  }

  const api = { init, openProduct, openBag, getBag, close: () => { productDialog?.close(); bagDialog?.close(); } };
  window.CosmicCommerce = api;
})();
