/* =====================================================================
   COVENKIN storefront data layer
   - Renders every category page, the Shop page and product details from
     the Supabase catalogue (managed in admin.html). If the backend can't be
     reached, the products written in index.html are used instead.
   - Filters (sub-category, size, colour), sorting, stock-aware sizes.
   - Accounts (sign in / sign up / reset), "My Orders" with tracking.
   - Checkout with discount codes, shipping rules and real order placement.
   - Contact messages and newsletter sign-ups saved to the backend.
   ===================================================================== */
(function () {
'use strict';

const CFG = window.COVENKIN_CONFIG || {};
const sb = (CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase)
  ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey)
  : null;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const money2 = n => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const parsePrice = t => parseFloat(String(t || '').replace(/[^\d.]/g, '')) || 0;
const cssUrl = u => "url('" + String(u || '').replace(/'/g, "\\'") + "')";
const toast = m => (window.ckToast ? window.ckToast(m) : console.log(m));
const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const sortSizes = arr => arr.slice().sort((a, b) => (SIZE_ORDER.indexOf(a) + 1 || 99) - (SIZE_ORDER.indexOf(b) + 1 || 99));
const fmtDate = d => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const HEART_SVG = '<svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>';

const CK = window.CK = {
  sb, remote: false, products: [], byKey: {}, categories: [],
  settings: {
    store: { free_shipping_over: 999, shipping_fee: 99, cod_enabled: true, online_payments_enabled: false },
    intro: { enabled: true, every_visit: true },
    location: { ask: 'first_visit' },
    popup: { enabled: true, code: 'WELCOME10' }
  },
  user: null, profile: null
};

// ---------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------
const probe = document.createElement('div');
function toHex(c) {
  if (!c) return '';
  if (/^transparent$/i.test(c.trim())) return '#111111';
  probe.style.color = ''; probe.style.color = c;
  if (!probe.style.color) return '';
  document.body.appendChild(probe);
  const rgb = getComputedStyle(probe).color; probe.remove();
  const m = rgb.match(/\d+/g); if (!m) return '';
  return '#' + m.slice(0, 3).map(n => (+n).toString(16).padStart(2, '0')).join('');
}
function colorName(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return 'Colour';
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx - mn < 18) return l < 40 ? 'Black' : l < 100 ? 'Charcoal' : l < 170 ? 'Grey' : l < 245 ? 'Off White' : 'White';
  if (b > r && b > g) return l < 90 ? 'Navy' : 'Blue';
  if (r >= g && g >= b && l > 170) return 'Beige';
  if (r >= g && g >= b && l > 110) return r - b < 70 ? 'Sand' : 'Tan';
  if (r >= g && g > b) return g > r - 15 ? 'Olive' : 'Brown';
  if (g > r && g > b) return l < 120 ? 'Olive' : 'Sage';
  return l > 150 ? 'Rose' : 'Maroon';
}

// ---------------------------------------------------------------------
// Sub-category guessing (used for products written in index.html)
// ---------------------------------------------------------------------
const wordsOf = n => String(n).toLowerCase().replace(/[^a-z\s&-]/g, ' ').split(/[\s&-]+/).map(w => w.replace(/s$/, '')).filter(w => w.length > 2);
function guessSub(title, subs) {
  const cnt = {};
  subs.forEach(c => new Set(wordsOf(c)).forEach(w => cnt[w] = (cnt[w] || 0) + 1));
  const t = title.toLowerCase();
  for (const c of subs) {
    const keys = wordsOf(c).filter(w => !(subs.length > 1 && cnt[w] > subs.length / 2));
    if (keys.some(k => t.includes(k))) return c;
  }
  return null;
}
const SHOP_RULES = {
  'shirts': t => /shirt/.test(t) && !/t-shirt|tee/.test(t), 't-shirts': t => /\btee\b|t-shirt/.test(t),
  'tops': t => /top|tank|cami|tee/.test(t), 'hoodies': t => /hoodie|sweatshirt/.test(t), 'sweatshirts': t => /hoodie|sweatshirt/.test(t),
  'bottomwear': t => /pant|cargo|trouser|jogger|short|skirt|bottom|jean/.test(t), 'co-ord sets': t => /co-ord|coord|\bset\b/.test(t)
};

// ---------------------------------------------------------------------
// Pages that list products
// ---------------------------------------------------------------------
const categoryPages = () => $$('.page-container').filter(p => $('.product-grid', p) && $('.sidebar', p) && $('.category-list', p));
const slugOf = page => page.id.replace(/^page-/, '');

function addProduct(p) {
  p.key = p.key || (p.id || ('s-' + Math.random().toString(36).slice(2, 9)));
  CK.byKey[p.key] = p;
  CK.products.push(p);
  return p;
}
CK.findByTitle = title => {
  const t = String(title || '').trim().toLowerCase();
  return CK.products.find(p => p.title.toLowerCase() === t) || null;
};

// Read the products written into index.html (fallback catalogue)
function readStaticCatalogue() {
  CK.products = []; CK.byKey = {};
  categoryPages().forEach(page => {
    const slug = slugOf(page);
    const subs = $$('.category-list li', page).slice(1).map(li => li.innerText.trim());
    const sizes = $$('.sidebar .size-box', page).map(b => b.innerText.trim()).filter(Boolean);
    $$('.product-grid .product-card', page).forEach(card => {
      const title = ($('.product-title', card) || {}).innerText || '';
      if (!title.trim()) return;
      const imgEl = $('.product-image', card);
      const m = imgEl && (imgEl.getAttribute('style') || '').match(/url\(['"]?(.*?)['"]?\)/);
      const colors = $$('.product-colors .color-circle', card).map(c => {
        const hex = toHex(c.style.background || c.style.backgroundColor);
        return hex ? { name: colorName(hex), hex } : null;
      }).filter(Boolean);
      addProduct({
        id: null, title: title.trim(), price: parsePrice(($('.product-price', card) || {}).innerText),
        images: m ? [m[1]] : [], colors, sizes: sizes.length ? sizes : ['S', 'M', 'L', 'XL', 'XXL'], stock: {},
        subcategory: guessSub(title, subs), pageSlug: slug, department: slug.split('-')[0] === 'combo' ? 'combos' : slug.split('-')[0],
        badge: null, description: null
      });
    });
  });
  [['products-men', 'men'], ['products-women', 'women']].forEach(([id, dept]) => {
    const area = document.getElementById(id); if (!area) return;
    $$('.product-card', area).forEach(card => {
      const title = ($('.p-title', card) || {}).innerText || '';
      const existing = CK.findByTitle(title);
      if (existing) { existing.shop = existing.shop || dept; return; }
      const img = $('img', card);
      addProduct({
        id: null, title: title.trim(), price: parsePrice(($('.p-price', card) || {}).innerText),
        images: img ? [img.getAttribute('src')] : [],
        colors: $$('.p-c-circle', card).map(c => { const hex = toHex(c.style.background); return hex ? { name: colorName(hex), hex } : null; }).filter(Boolean),
        sizes: ['S', 'M', 'L', 'XL', 'XXL'], stock: {}, subcategory: null, pageSlug: null, department: dept, shop: dept,
        badge: ($('.p-badge', card) || {}).innerText || null, description: null
      });
    });
  });
}

// Load the live catalogue from Supabase
async function loadRemote() {
  if (!sb) return false;
  try {
    const [cats, prods, settings] = await Promise.all([
      sb.from('categories').select('*').eq('is_active', true).order('sort_order'),
      sb.from('products').select('*').eq('is_active', true).order('sort_order').order('created_at', { ascending: false }),
      sb.from('site_settings').select('*')
    ]);
    if (settings.data) settings.data.forEach(r => CK.settings[r.key] = Object.assign({}, CK.settings[r.key] || {}, r.value || {}));
    if (cats.error || prods.error || !prods.data || !prods.data.length) return false;
    CK.categories = cats.data || [];
    const catById = {}; CK.categories.forEach(c => catById[c.id] = c);
    CK.products = []; CK.byKey = {};
    prods.data.forEach(p => {
      const c = catById[p.category_id];
      if (!c) return; // category hidden or missing
      addProduct({
        id: p.id, key: p.id, title: p.title, price: Number(p.price), compareAt: p.compare_at_price ? Number(p.compare_at_price) : null,
        images: p.images || [], colors: p.colors || [], sizes: sortSizes(p.sizes || []), stock: p.stock || {},
        subcategory: p.subcategory, pageSlug: c.slug, department: c.department, categoryName: c.name,
        badge: p.badge, description: p.description, featured: p.is_featured
      });
    });
    CK.remote = true;
    return true;
  } catch (e) {
    console.warn('[COVENKIN] Backend unavailable, using built-in products.', e);
    return false;
  }
}

const inStock = (p, size) => !p.stock || !Object.keys(p.stock).length || !(size in p.stock) || Number(p.stock[size]) > 0;
const totalStock = p => Object.keys(p.stock || {}).length ? Object.values(p.stock).reduce((a, b) => a + Number(b || 0), 0) : null;
const soldOut = p => totalStock(p) === 0;

// ---------------------------------------------------------------------
// Card templates
// ---------------------------------------------------------------------
function categoryCard(p) {
  const colors = (p.colors || []).slice(0, 4).map(c => `<div class="color-circle" style="background: ${esc(c.hex)};" title="${esc(c.name)}"></div>`).join('');
  return `<div class="product-card" data-key="${esc(p.key)}">
    <div class="product-image" style="background-image: ${cssUrl(p.images[0] || '')};">
      ${p.badge ? `<span class="ck-badge">${esc(p.badge)}</span>` : ''}${soldOut(p) ? '<span class="ck-badge ck-soldout">SOLD OUT</span>' : ''}
      <i class="fa-regular fa-heart heart-icon"></i>
    </div>
    <div class="product-title">${esc(p.title)}</div>
    <div class="product-price">${money(p.price)}${p.compareAt ? ` <s class="ck-compare">${money(p.compareAt)}</s>` : ''}</div>
    <div class="product-colors">${colors}</div>
  </div>`;
}
function shopCard(p) {
  return `<div class="product-card" data-key="${esc(p.key)}">
    <div class="p-img-box">${p.images[0] ? `<img src="${esc(p.images[0])}" alt="${esc(p.title)}" loading="lazy">` : '<img alt="" class="ck-img-missing">'}
      ${p.badge ? `<div class="p-badge">${esc(p.badge)}</div>` : ''}<div class="p-heart">${HEART_SVG}</div></div>
    <div class="p-title">${esc(p.title)}</div><div class="p-price">${money(p.price)}</div>
    <div class="p-colors">${(p.colors || []).slice(0, 4).map(c => `<div class="p-c-circle" style="background: ${esc(c.hex)};"></div>`).join('')}</div>
    <button class="add-cart-btn" ${soldOut(p) ? 'disabled' : ''}>${soldOut(p) ? 'SOLD OUT' : 'ADD TO CART'}</button>
  </div>`;
}

// ---------------------------------------------------------------------
// Category pages: render + filters + sort
// ---------------------------------------------------------------------
const COMBO_LINKS = { 'all combos': 'page-combos', 'shirts combo': 'page-combo-shirts', 't-shirts combo': 'page-combo-tshirts', 'hoodies combo': 'page-combo-hoodies', 'bottomwear combo': 'page-combo-bottomwear', 'co-ord sets combo': 'page-combo-cordsets' };
const pageState = new WeakMap();

function productsForPage(page) {
  const slug = slugOf(page);
  if (slug === 'combos') return CK.products.filter(p => p.department === 'combos');
  return CK.products.filter(p => p.pageSlug === slug);
}
function buildCategoryPage(page) {
  const slug = slugOf(page);
  const isCombo = slug === 'combos' || slug.startsWith('combo-');
  const sidebar = $('.sidebar', page);
  const grid = $('.product-grid', page);
  const list = $('.category-list', page);
  const prods = productsForPage(page);
  const st = pageState.get(page) || { sub: 'all', size: null, color: null, sort: 0, allLabel: (list.querySelector('li') || {}).innerText || 'All' };
  pageState.set(page, st);

  // Sub-categories (the combos pages link to each other instead)
  if (!isCombo) {
    const cat = CK.categories.find(c => c.slug === slug);
    const subs = CK.remote && cat ? (cat.subcategories || []) : $$('li', list).slice(1).map(li => li.innerText.trim());
    if (!list.dataset.ckBuilt || CK.remote) {
      list.innerHTML = `<li class="${st.sub === 'all' ? 'active' : ''}" data-sub="all">${esc(st.allLabel)}</li>` +
        subs.map(s => `<li data-sub="${esc(s)}" class="${st.sub === s ? 'active' : ''}">${esc(s)}</li>`).join('');
      list.dataset.ckBuilt = '1';
    }
  }
  // Sizes from the products on this page
  const sizeGrid = $('.size-grid', sidebar);
  if (sizeGrid && prods.length) {
    const sizes = sortSizes([...new Set(prods.flatMap(p => p.sizes || []))]);
    if (sizes.length) sizeGrid.innerHTML = sizes.map(s => `<div class="size-box ${st.size === s ? 'active' : ''}">${esc(s)}</div>`).join('');
  }
  // Colours from the products on this page
  const colorGrid = $('.color-grid', sidebar);
  if (colorGrid && prods.length) {
    const seen = new Map();
    prods.forEach(p => (p.colors || []).forEach(c => { const h = (c.hex || '').toLowerCase(); if (h && !seen.has(h)) seen.set(h, c.name); }));
    colorGrid.innerHTML = [...seen].slice(0, 10).map(([hex, name]) =>
      `<div class="color-circle ${st.color === hex ? 'ck-selected' : ''}" data-hex="${esc(hex)}" title="${esc(name)}" style="background: ${esc(hex)}; border-color: #555;"></div>`).join('');
  }
  grid.innerHTML = prods.map(categoryCard).join('');
  wireCategoryPage(page);
  applyCategoryFilters(page);
}
function applyCategoryFilters(page) {
  const st = pageState.get(page); if (!st) return;
  const grid = $('.product-grid', page);
  const cards = $$('.product-card', grid);
  let visible = 0;
  cards.forEach(card => {
    const p = CK.byKey[card.dataset.key]; if (!p) return;
    const ok = (st.sub === 'all' || p.subcategory === st.sub) &&
      (!st.size || ((p.sizes || []).includes(st.size) && inStock(p, st.size))) &&
      (!st.color || (p.colors || []).some(c => (c.hex || '').toLowerCase() === st.color));
    card.style.display = ok ? '' : 'none';
    if (ok) visible++;
  });
  // sort
  const price = c => (CK.byKey[c.dataset.key] || {}).price || 0;
  const order = c => CK.products.indexOf(CK.byKey[c.dataset.key]);
  cards.sort((a, b) => st.sort === 1 ? price(a) - price(b) : st.sort === 2 ? price(b) - price(a) : order(a) - order(b)).forEach(c => grid.appendChild(c));
  let empty = $('.ck-empty', grid);
  if (!visible) {
    if (!empty) { empty = document.createElement('div'); empty.className = 'ck-empty'; grid.appendChild(empty); }
    empty.textContent = cards.length ? 'NO PIECES MATCH THESE FILTERS' : 'NEW PIECES DROPPING SOON';
  } else if (empty) empty.remove();
  const toolbar = $('.product-toolbar', page);
  if (toolbar && toolbar.firstElementChild) {
    const label = st.sub === 'all' ? (st.allLabel || 'ALL') : st.sub;
    const isCombo = slugOf(page).startsWith('combo');
    toolbar.firstElementChild.textContent = (isCombo ? toolbar.firstElementChild.dataset.label || (toolbar.firstElementChild.dataset.label = toolbar.firstElementChild.textContent.replace(/\s*\(\d+\)$/, '')) : label.toUpperCase()) + ' (' + visible + ')';
  }
}
function wireCategoryPage(page) {
  if (page.dataset.ckWired) return;
  page.dataset.ckWired = '1';
  const sidebar = $('.sidebar', page);
  const slug = slugOf(page);
  sidebar.addEventListener('click', e => {
    const st = pageState.get(page);
    const li = e.target.closest('.category-list li');
    if (li) {
      if (slug === 'combos' || slug.startsWith('combo-')) {
        const target = COMBO_LINKS[li.innerText.trim().toLowerCase()];
        if (target && target !== page.id) navigate(target);
        return;
      }
      $$('.category-list li', sidebar).forEach(x => x.classList.toggle('active', x === li));
      st.sub = li.dataset.sub || 'all';
      return applyCategoryFilters(page);
    }
    const box = e.target.closest('.size-box');
    if (box) {
      const on = !box.classList.contains('active');
      $$('.size-box', sidebar).forEach(b => b.classList.remove('active'));
      box.classList.toggle('active', on);
      st.size = on ? box.innerText.trim() : null;
      return applyCategoryFilters(page);
    }
    const dot = e.target.closest('.color-circle');
    if (dot) {
      const on = !dot.classList.contains('ck-selected');
      $$('.color-circle', sidebar).forEach(c => c.classList.remove('ck-selected'));
      dot.classList.toggle('ck-selected', on);
      st.color = on ? (dot.dataset.hex || toHex(getComputedStyle(dot).backgroundColor)) : null;
      return applyCategoryFilters(page);
    }
    if (e.target.closest('.fa-sliders')) {
      st.sub = 'all'; st.size = null; st.color = null;
      $$('.category-list li', sidebar).forEach((x, i) => x.classList.toggle('active', (x.dataset.sub || '') === 'all' || (!x.dataset.sub && i === 0 && !slug.startsWith('combo'))));
      $$('.size-box', sidebar).forEach(b => b.classList.remove('active'));
      $$('.color-circle', sidebar).forEach(c => c.classList.remove('ck-selected'));
      applyCategoryFilters(page);
      return toast('Filters cleared.');
    }
    const title = e.target.closest('.filter-group-title');
    if (title && !e.target.closest('.ph-arrows-clockwise')) {
      const group = title.closest('.filter-group, .filter-section');
      if (group) group.classList.toggle('ck-collapsed');
    }
  });
  const sortEl = $('.product-toolbar', page) && $('.product-toolbar', page).children[1];
  if (sortEl && /SORT/i.test(sortEl.textContent)) {
    const modes = ['NEWEST', 'PRICE: LOW TO HIGH', 'PRICE: HIGH TO LOW'];
    sortEl.addEventListener('click', () => {
      const st = pageState.get(page);
      st.sort = (st.sort + 1) % 3;
      const icon = $('i', sortEl);
      sortEl.textContent = 'SORT BY: ' + modes[st.sort] + ' ';
      if (icon) sortEl.appendChild(icon);
      applyCategoryFilters(page);
    });
  }
}

// ---------------------------------------------------------------------
// Shop page (Menswear / Womenswear "VIEW ALL")
// ---------------------------------------------------------------------
const shopState = {};
function buildShop(dept) {
  const sidebar = document.getElementById('sidebar-' + dept);
  const area = document.getElementById('products-' + dept);
  if (!sidebar || !area) return;
  const grid = $('.grid-container', area);
  const prods = CK.remote
    ? CK.products.filter(p => p.department === dept || p.department === 'unisex')
    : CK.products.filter(p => p.shop === dept);
  const st = shopState[dept] = shopState[dept] || { cats: [], size: null, color: null };
  // Category checkboxes
  const catList = $('.cat-list', sidebar);
  if (catList) {
    let names;
    if (CK.remote) names = CK.categories.filter(c => c.department === dept).map(c => c.name);
    else names = $$('.cat-item', catList).map(l => l.textContent.replace(/\d+/g, '').trim());
    const countFor = n => prods.filter(p => catMatch(p, n)).length;
    catList.innerHTML = names.map(n => `<label class="cat-item"><input type="checkbox" value="${esc(n)}" ${st.cats.includes(n) ? 'checked' : ''}> ${esc(n)} <span>${countFor(n)}</span></label>`).join('');
  }
  const sizeGrid = $('.size-grid', sidebar);
  if (sizeGrid) {
    const sizes = sortSizes([...new Set(prods.flatMap(p => p.sizes || []))]);
    sizeGrid.innerHTML = sizes.map(s => `<div class="size-box ${st.size === s ? 'active' : ''}">${esc(s)}</div>`).join('');
  }
  const colorGrid = $('.color-grid', sidebar);
  if (colorGrid) {
    const seen = new Map();
    prods.forEach(p => (p.colors || []).forEach(c => { const h = (c.hex || '').toLowerCase(); if (h && !seen.has(h)) seen.set(h, c.name); }));
    colorGrid.innerHTML = [...seen].slice(0, 10).map(([hex, name]) => `<div class="color-circle ${st.color === hex ? 'ck-selected' : ''}" data-hex="${esc(hex)}" title="${esc(name)}" style="background: ${esc(hex)};"></div>`).join('');
  }
  grid.innerHTML = prods.map(shopCard).join('');
  const sortSel = $('.sort-dropdown', area);
  if (sortSel && sortSel.options.length < 3) sortSel.add(new Option('PRICE: HIGH TO LOW'));
  if (!sidebar.dataset.ckWired) {
    sidebar.dataset.ckWired = '1';
    sidebar.addEventListener('change', e => {
      if (!e.target.matches('.cat-item input')) return;
      st.cats = $$('.cat-item input', sidebar).filter(c => c.checked).map(c => c.value);
      applyShop(dept);
    });
    sidebar.addEventListener('click', e => {
      const box = e.target.closest('.size-box');
      if (box) {
        const on = !box.classList.contains('active');
        $$('.size-box', sidebar).forEach(b => b.classList.remove('active'));
        box.classList.toggle('active', on); st.size = on ? box.innerText.trim() : null; return applyShop(dept);
      }
      const dot = e.target.closest('.color-circle');
      if (dot) {
        const on = !dot.classList.contains('ck-selected');
        $$('.color-circle', sidebar).forEach(c => c.classList.remove('ck-selected'));
        dot.classList.toggle('ck-selected', on); st.color = on ? dot.dataset.hex : null; return applyShop(dept);
      }
      if (e.target.closest('.clear-all')) {
        st.cats = []; st.size = null; st.color = null;
        $$('.cat-item input', sidebar).forEach(c => c.checked = false);
        $$('.size-box', sidebar).forEach(b => b.classList.remove('active'));
        $$('.color-circle', sidebar).forEach(c => c.classList.remove('ck-selected'));
        if (sortSel) sortSel.selectedIndex = 0;
        return applyShop(dept);
      }
      const ft = e.target.closest('.filter-title');
      if (ft && !e.target.closest('.ph-arrows-clockwise')) ft.closest('.filter-section').classList.toggle('ck-collapsed');
    });
    if (sortSel) sortSel.addEventListener('change', () => applyShop(dept));
  }
  applyShop(dept);
}
function catMatch(p, name) {
  if (CK.remote) return p.categoryName === name;
  const rule = SHOP_RULES[name.toLowerCase()] || (t => t.includes(name.toLowerCase().replace(/s$/, '')));
  return rule(p.title.toLowerCase());
}
function applyShop(dept) {
  const st = shopState[dept];
  const area = document.getElementById('products-' + dept);
  const grid = $('.grid-container', area);
  const cards = $$('.product-card', grid);
  let visible = 0;
  cards.forEach(card => {
    const p = CK.byKey[card.dataset.key]; if (!p) return;
    const ok = (!st.cats.length || st.cats.some(n => catMatch(p, n))) &&
      (!st.size || ((p.sizes || []).includes(st.size) && inStock(p, st.size))) &&
      (!st.color || (p.colors || []).some(c => (c.hex || '').toLowerCase() === st.color));
    card.style.display = ok ? '' : 'none'; if (ok) visible++;
  });
  const sortSel = $('.sort-dropdown', area);
  const v = sortSel ? sortSel.value : '';
  const price = c => (CK.byKey[c.dataset.key] || {}).price || 0;
  const order = c => CK.products.indexOf(CK.byKey[c.dataset.key]);
  cards.sort((a, b) => /LOW TO HIGH/.test(v) ? price(a) - price(b) : /HIGH TO LOW/.test(v) ? price(b) - price(a) : order(a) - order(b)).forEach(c => grid.appendChild(c));
  let empty = $('.ck-empty', grid);
  if (!visible) { if (!empty) { empty = document.createElement('div'); empty.className = 'ck-empty'; grid.appendChild(empty); } empty.textContent = 'NO PIECES MATCH THESE FILTERS'; }
  else if (empty) empty.remove();
  const count = $('.products-count span', area);
  if (count) count.innerHTML = '| &nbsp;' + visible + ' Item' + (visible === 1 ? '' : 's');
}

function renderAll() {
  categoryPages().forEach(buildCategoryPage);
  buildShop('men'); buildShop('women');
  // the search & broken-image helpers look at the DOM; re-check images
  $$('.product-card img').forEach(img => img.addEventListener('error', () => img.classList.add('ck-img-missing'), { once: true }));
}

// ---------------------------------------------------------------------
// Product interactions: add to cart, quick view, product page
// ---------------------------------------------------------------------
const cardProduct = card => card && CK.byKey[card.dataset.key];
function firstAvailableSize(p, preferred) {
  if (preferred && (p.sizes || []).includes(preferred) && inStock(p, preferred)) return preferred;
  return (p.sizes || []).find(s => inStock(p, s)) || (p.sizes || [])[0] || 'One Size';
}
// Tag each cart row with the product it came from
const baseAdd = window.addItemToCart;
window.addItemToCart = function (title, price, imgSrc, size, color, openDrawer) {
  const p = CK.pendingProduct || CK.findByTitle(title);
  CK.pendingProduct = null;
  if (p) price = p.price; // always the catalogue price
  baseAdd(title, price, imgSrc, size, color, openDrawer);
  try { CKT.track('add_to_cart', { label: title, value: price, product_id: p && /^[0-9a-f-]{36}$/.test(p.id || '') ? p.id : null }); } catch (e) {}
  const rowId = `${title}-${size}`.replace(/\s+/g, '-').toLowerCase();
  const row = $(`.cart-items .cart-item[data-id="${CSS.escape(rowId)}"]`);
  if (row && p) { row.dataset.key = p.key; row.dataset.size = size; row.dataset.color = color || ''; }
  saveCart();
};
document.addEventListener('click', e => {
  const btn = e.target.closest('.add-cart-btn');
  if (!btn) return;
  e.stopPropagation(); e.preventDefault();
  const p = cardProduct(btn.closest('.product-card'));
  if (!p) return;
  if (soldOut(p)) return toast('This piece is sold out.');
  const dept = btn.closest('#products-women') ? 'women' : 'men';
  const size = firstAvailableSize(p, shopState[dept] && shopState[dept].size);
  CK.pendingProduct = p;
  addItemToCart(p.title, p.price, p.images[0] || '', size, (p.colors[0] || {}).name || 'Default');
}, true);

// Out-of-stock sizes can't be picked
document.addEventListener('click', e => { if (e.target.closest('.size-box.ck-oos')) { e.stopPropagation(); e.preventDefault(); toast('That size is sold out.'); } }, true);

function sizeBoxes(p, cls, onclick) {
  return (p.sizes || []).map(s => `<div class="size-box ${inStock(p, s) ? '' : 'ck-oos'}" ${onclick ? `onclick="${onclick}"` : ''} title="${inStock(p, s) ? '' : 'Sold out'}">${esc(s)}</div>`).join('');
}
// Quick View: real sizes, stock and image
document.addEventListener('click', e => {
  const card = e.target.closest('.product-card');
  if (!card || e.target.closest('.add-cart-btn, .p-heart, .heart-icon')) return;
  const p = cardProduct(card); if (!p) return;
  CK.currentProduct = p;
  try { CKT.track('product_view', { page: 'quick-view', product_id: /^[0-9a-f-]{36}$/.test(p.id || '') ? p.id : null, label: p.title, value: p.price }); } catch (e) {}
  const qvSizes = document.getElementById('qv-sizes');
  if (qvSizes) {
    qvSizes.innerHTML = sizeBoxes(p, '', 'selectQvSize(this)');
    const first = $$('.size-box', qvSizes).find(b => !b.classList.contains('ck-oos'));
    if (first) first.classList.add('active');
  }
  if (p.images[0]) document.getElementById('qv-img').style.backgroundImage = cssUrl(p.images[0]);
  const qvPrice = document.getElementById('qv-price');
  if (qvPrice) qvPrice.textContent = money(p.price);
  const qvBtn = $('#quickview-drawer .checkout-btn');
  if (qvBtn) { qvBtn.disabled = soldOut(p); qvBtn.textContent = soldOut(p) ? 'SOLD OUT' : 'ADD TO CART'; }
});
const baseQvAdd = window.addQvToCart;
window.addQvToCart = function () {
  if (!$('#qv-sizes .size-box.active')) return toast('Please choose a size.');
  CK.pendingProduct = CK.currentProduct || null;
  baseQvAdd();
};

// Product page: fill in everything from the product record
function fillProductPage(p) {
  const pdp = document.getElementById('page-product'); if (!pdp || !p) return;
  CK.currentProduct = p;
  const main = $('.main-image', pdp);
  const imgs = p.images.length ? p.images : [];
  if (imgs[0]) main.style.backgroundImage = cssUrl(imgs[0]);
  const thumbs = $$('.thumb-box', pdp);
  thumbs.forEach((t, i) => {
    const img = $('img', t);
    if (imgs[i]) { img.src = imgs[i]; t.style.display = ''; } else t.style.display = 'none';
    t.classList.toggle('active', i === 0);
  });
  const badge = $('.badge', pdp); if (badge) { badge.textContent = p.badge || ''; badge.style.display = p.badge ? '' : 'none'; }
  const sub = $('.pdp-right .subtitle', pdp); if (sub) sub.textContent = p.description || 'Minimal design. Maximum impact.';
  try { CKT.track('product_view', { page: 'page-product', product_id: /^[0-9a-f-]{36}$/.test(p.id || '') ? p.id : null, label: p.title, value: p.price }); } catch (e) {}
  try { setPageSeo(p.title, p.description || `${p.title} by COVENKIN. ₹${p.price}. ${p.categoryName || ''}`.trim(), p.images && p.images[0]); } catch (e) {}
  $('.title', pdp).innerText = p.title;
  $('.price', pdp).innerHTML = money2(p.price) + (p.compareAt ? ` <s class="ck-compare">${money(p.compareAt)}</s>` : '');
  const grid = $('.pdp-right .size-grid', pdp);
  if (grid) {
    grid.innerHTML = sizeBoxes(p);
    const first = $$('.size-box', grid).find(b => !b.classList.contains('ck-oos'));
    if (first) first.classList.add('active');
  }
  const cg = $('.pdp-right .color-grid', pdp);
  if (cg) {
    cg.innerHTML = (p.colors.length ? p.colors : [{ name: 'Default', hex: '#111111' }]).map((c, i) =>
      `<div class="color-circle ${i === 0 ? 'active' : ''}" data-name="${esc(c.name)}" title="${esc(c.name)}" style="background: ${esc(c.hex)};"></div>`).join('');
  }
  const ct = $('.color-title span', pdp); if (ct) ct.textContent = (p.colors[0] || {}).name || 'Default';
  const total = totalStock(p);
  const alert = $('.stock-alert', pdp);
  if (alert) {
    alert.style.display = total !== null && total <= 6 ? '' : 'none';
    if (total !== null && total <= 6) alert.lastChild.textContent = total === 0 ? ' Sold out' : ` Only ${total} piece${total === 1 ? '' : 's'} left in stock!`;
  }
  const cartBtn = document.getElementById('pdp-add-to-cart');
  if (cartBtn) { cartBtn.disabled = soldOut(p); cartBtn.innerHTML = soldOut(p) ? 'SOLD OUT' : 'ADD TO CART &nbsp;→&nbsp; ' + money2(p.price); }
  const buy = $('.btn-buy', pdp); if (buy) buy.disabled = soldOut(p);
  const st = document.getElementById('sticky-title'); if (st) st.innerText = p.title;
  const sp = document.getElementById('sticky-price'); if (sp) sp.innerText = money2(p.price);
  const si = document.getElementById('sticky-img'); if (si && imgs[0]) si.style.backgroundImage = cssUrl(imgs[0]);
}
document.addEventListener('click', e => {
  const c = e.target.closest('#page-product .pdp-right .color-circle');
  if (!c || !c.dataset.name) return;
  setTimeout(() => { const ct = $('#page-product .color-title span'); if (ct) ct.textContent = c.dataset.name; }, 0);
});
// Product page buttons go through the catalogue too
['pdp-add-to-cart'].forEach(id => {
  const b = document.getElementById(id);
  if (b) b.addEventListener('click', () => { CK.pendingProduct = CK.currentProduct || null; }, true);
});
const buyBtn = $('#page-product .btn-buy');
if (buyBtn) buyBtn.addEventListener('click', () => { CK.pendingProduct = CK.currentProduct || null; }, true);

function hookFullDetails() {
  const fd = document.getElementById('qv-full-details');
  if (!fd || typeof fd.onclick !== 'function' || fd.dataset.ckHooked) return;
  fd.dataset.ckHooked = '1';
  const base = fd.onclick;
  fd.onclick = function (e) {
    const p = CK.currentProduct;
    base.call(this, e);
    if (p) fillProductPage(p);
  };
}

// Cross-sell: suggest a real product from another category
window.triggerCrossSell = function (addedTitle) {
  const added = CK.findByTitle(addedTitle);
  const pool = CK.products.filter(p => p !== added && !soldOut(p) && p.images.length && (!added || p.pageSlug !== added.pageSlug));
  const block = document.getElementById('cart-cross-sell');
  if (!pool.length || !block) { if (block) block.style.display = 'none'; return; }
  const pick = pool[Math.floor(Math.random() * Math.min(pool.length, 12))];
  block.style.display = 'block';
  document.getElementById('cs-title').innerText = pick.title;
  document.getElementById('cs-price').innerText = money2(pick.price);
  document.getElementById('cs-img').style.backgroundImage = cssUrl(pick.images[0]);
  block.dataset.key = pick.key;
};
window.addCrossSellToCart = function () {
  const p = CK.byKey[(document.getElementById('cart-cross-sell') || {}).dataset.key];
  if (!p) return;
  CK.pendingProduct = p;
  addItemToCart(p.title, p.price, p.images[0] || '', firstAvailableSize(p), (p.colors[0] || {}).name || 'Default');
};

// ---------------------------------------------------------------------
// Cart persistence (survives a refresh)
// ---------------------------------------------------------------------
const CART_KEY = 'covenkin_cart';
function cartRows() {
  return $$('.cart-items .cart-item').map(r => ({
    key: r.dataset.key || '', title: ($('.cart-item-title', r) || {}).innerText || '',
    size: (($('.current-size', r) || {}).innerText || r.dataset.size || '').trim(), color: r.dataset.color || '',
    qty: parseInt(($('.qty-num', r) || {}).innerText || '1', 10) || 1,
    img: (($('.cart-item-img', r) || {}).style || {}).backgroundImage || ''
  }));
}
function saveCart() { try { localStorage.setItem(CART_KEY, JSON.stringify(cartRows())); } catch (e) { /* ignore */ } }
CK.saveCart = saveCart;
function restoreCart() {
  let rows = [];
  try { rows = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch (e) { rows = []; }
  rows.forEach(r => {
    const p = CK.byKey[r.key] || CK.findByTitle(r.title);
    if (!p) return;
    CK.pendingProduct = p;
    addItemToCart(p.title, p.price, p.images[0] || '', r.size || firstAvailableSize(p), r.color, false);
    const rowId = `${p.title}-${r.size}`.replace(/\s+/g, '-').toLowerCase();
    const row = $(`.cart-items .cart-item[data-id="${CSS.escape(rowId)}"]`);
    if (row && r.qty > 1) {
      const plus = $$('.qty-btn', row).pop();
      for (let i = 1; i < r.qty; i++) updateQty(1, plus);
    }
  });
  const cs = document.getElementById('cart-cross-sell');
  if (cs && !rows.length) cs.style.display = 'none';
}
// Save after quantity changes, size changes and removals
document.addEventListener('click', e => {
  if (e.target.closest('.cart-items .qty-btn, .cart-items .size-dropdown span')) setTimeout(saveCart, 0);
  if (e.target.closest('.cart-items .cart-item-remove')) setTimeout(saveCart, 400);
});
function clearCart() {
  const items = $('.cart-items');
  if (items) items.innerHTML = '<div style="text-align:center; padding: 3rem 0; color: #888; font-size: 0.8rem; letter-spacing: 0.1rem;">YOUR CART IS CURRENTLY EMPTY</div>';
  const sub = document.getElementById('cart-subtotal'); if (sub) sub.innerText = '₹0.00';
  const cs = document.getElementById('cart-cross-sell'); if (cs) cs.style.display = 'none';
  if (typeof updateCartBadge === 'function') updateCartBadge();
  localStorage.removeItem(CART_KEY);
}

// ---------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------
const LOCAL_USER = 'covenkin_user', LOCAL_USERS = 'covenkin_users', LOCAL_ORDERS = 'covenkin_orders';
const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
async function hashPw(pw) {
  if (!window.crypto || !crypto.subtle) return pw;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('covenkin:' + pw));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function refreshUser() {
  if (sb) {
    const { data } = await sb.auth.getSession();
    CK.user = data.session ? data.session.user : null;
    if (CK.user) {
      const { data: prof } = await sb.from('profiles').select('*').eq('id', CK.user.id).maybeSingle();
      CK.profile = prof || { full_name: (CK.user.user_metadata || {}).full_name || '', email: CK.user.email, phone: (CK.user.user_metadata || {}).phone || '' };
    } else CK.profile = null;
  } else {
    const u = readJSON(LOCAL_USER, null);
    CK.user = u; CK.profile = u ? { full_name: u.name, email: u.email, phone: u.phone } : null;
  }
  return CK.user;
}
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim());
function bad(input, isBad) {
  input.classList.toggle('ck-invalid', !!isBad);
  if (isBad) input.addEventListener('input', () => input.classList.remove('ck-invalid'), { once: true });
  return !!isBad;
}

window.ckSignIn = async function () {
  const [emailEl, passEl] = $$('#login-view input');
  const b1 = bad(emailEl, !validEmail(emailEl.value)), b2 = bad(passEl, passEl.value.length < 6);
  if (b1 || b2) return toast(b1 ? 'Enter the email you signed up with.' : 'Password must be at least 6 characters.');
  const btn = $('#login-view .profile-btn'); btn.disabled = true; btn.textContent = 'SIGNING IN...';
  try {
    if (sb) {
      const { error } = await sb.auth.signInWithPassword({ email: emailEl.value.trim(), password: passEl.value });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message === 'Email not confirmed' ? 'Please confirm your email first (check your inbox).' : error.message);
    } else {
      const users = readJSON(LOCAL_USERS, {});
      const u = users[emailEl.value.trim().toLowerCase()];
      if (!u || u.pw !== await hashPw(passEl.value)) throw new Error('Wrong email or password.');
      localStorage.setItem(LOCAL_USER, JSON.stringify({ name: u.name, email: u.email, phone: u.phone }));
    }
    await refreshUser();
    emailEl.value = ''; passEl.value = '';
    toast('Welcome back' + (CK.profile && CK.profile.full_name ? ', ' + CK.profile.full_name.split(' ')[0] : '') + '.');
    showAccount();
  } catch (err) { toast(err.message); }
  finally { btn.disabled = false; btn.textContent = 'SIGN IN'; }
};
window.ckSignUp = async function () {
  const [first, last, email, phone, pass] = $$('#signup-view input');
  const errs = [bad(first, !first.value.trim()), bad(email, !validEmail(email.value)),
    bad(phone, phone.value.trim() && phone.value.replace(/\D/g, '').length < 10), bad(pass, pass.value.length < 6)];
  if (errs.some(Boolean)) return toast(errs[0] ? 'Please enter your first name.' : errs[1] ? 'Please enter a valid email.' : errs[2] ? 'Phone number looks too short.' : 'Password must be at least 6 characters.');
  const name = (first.value.trim() + ' ' + last.value.trim()).trim();
  const btn = $('#signup-view .profile-btn'); btn.disabled = true; btn.textContent = 'CREATING...';
  try {
    if (sb) {
      const { data, error } = await sb.auth.signUp({ email: email.value.trim(), password: pass.value,
        options: { data: { full_name: name, phone: phone.value.trim() }, emailRedirectTo: location.href.split('#')[0] } });
      if (error) throw new Error(error.message);
      if (!data.session) {
        [first, last, email, phone, pass].forEach(i => i.value = '');
        toggleAuthView('login');
        return toast('Account created. Check your inbox to confirm your email, then sign in.');
      }
    } else {
      const users = readJSON(LOCAL_USERS, {});
      const key = email.value.trim().toLowerCase();
      if (users[key]) throw new Error('An account with this email already exists. Please sign in.');
      users[key] = { name, email: email.value.trim(), phone: phone.value.trim(), pw: await hashPw(pass.value) };
      localStorage.setItem(LOCAL_USERS, JSON.stringify(users));
      localStorage.setItem(LOCAL_USER, JSON.stringify({ name, email: email.value.trim(), phone: phone.value.trim() }));
    }
    await refreshUser();
    const firstName = first.value.trim();
    [first, last, email, phone, pass].forEach(i => i.value = '');
    toast('Welcome to COVENKIN, ' + firstName + '.');
    try { CKT.track('signup'); } catch (e) {}
    showAccount();
  } catch (err) { toast(err.message); }
  finally { btn.disabled = false; btn.textContent = 'CREATE ACCOUNT'; }
};
async function signOut() {
  if (sb) await sb.auth.signOut(); else localStorage.removeItem(LOCAL_USER);
  CK.user = null; CK.profile = null;
  closeAllOverlays();
  toast('You have been signed out.');
}

// Forgot password link under the sign-in form
(function addForgot() {
  const footer = $('#login-view .profile-footer');
  if (!footer || $('#ck-forgot')) return;
  const a = document.createElement('div');
  a.innerHTML = '<a id="ck-forgot" style="cursor:pointer; display:inline-block; margin-top:0.8rem;">Forgot your password?</a>';
  footer.appendChild(a);
  $('#ck-forgot').addEventListener('click', async () => {
    const email = $('#login-view input[type=email]');
    if (!validEmail(email.value)) { bad(email, true); return toast('Type your email above first.'); }
    if (!sb) return toast('Password reset needs the store backend to be connected.');
    const { error } = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.href.split('#')[0] });
    toast(error ? error.message : 'Password reset link sent to ' + email.value.trim() + '.');
  });
})();
if (sb) sb.auth.onAuthStateChange(async (event) => {
  if (event === 'PASSWORD_RECOVERY') {
    const pw = prompt('Choose a new password (at least 6 characters):');
    if (pw && pw.length >= 6) { const { error } = await sb.auth.updateUser({ password: pw }); toast(error ? error.message : 'Password updated. You are signed in.'); }
  }
  if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') refreshUser();
});

// ---------------------------------------------------------------------
// Account panel: My Orders (with tracking), profile, wishlist, sign out
// ---------------------------------------------------------------------
const STEPS = ['placed', 'confirmed', 'packed', 'shipped', 'delivered'];
const STEP_LABEL = { placed: 'Order placed', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled', returned: 'Returned' };
async function fetchMyOrders() {
  if (CK.remote && sb && CK.user) {
    const { data, error } = await sb.from('orders').select('*').eq('user_id', CK.user.id).order('created_at', { ascending: false });
    if (error) { toast(error.message); return []; }
    return data || [];
  }
  const email = (CK.profile && CK.profile.email || '').toLowerCase();
  return readJSON(LOCAL_ORDERS, []).filter(o => !email || (o.email || '').toLowerCase() === email).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}
function orderCard(o) {
  const items = o.items || [];
  const stepIdx = STEPS.indexOf(o.status);
  const stopped = o.status === 'cancelled' || o.status === 'returned';
  const timeline = stopped
    ? `<div class="ck-track-stopped">${esc(STEP_LABEL[o.status])}</div>`
    : `<div class="ck-track">${STEPS.map((s, i) => `<div class="ck-step ${i <= stepIdx ? 'done' : ''} ${i === stepIdx ? 'current' : ''}"><span></span><em>${STEP_LABEL[s]}</em></div>`).join('')}</div>`;
  return `<div class="ck-order">
    <div class="ck-order-head" role="button" tabindex="0">
      <div><div class="ck-order-no">#${esc(o.order_number)}</div><div class="ck-order-meta">${fmtDate(o.created_at)} · ${items.reduce((a, i) => a + Number(i.qty || 0), 0)} item(s) · ${money(o.total)}</div></div>
      <div class="ck-order-status ${stopped ? 'bad' : o.status === 'delivered' ? 'ok' : ''}">${esc(STEP_LABEL[o.status] || o.status)}</div>
    </div>
    <div class="ck-order-body">
      ${timeline}
      ${o.tracking_number ? `<div class="ck-order-line"><span>Tracking</span><b>${esc(o.tracking_number)}</b></div>` : (o.status === 'shipped' ? '' : '<div class="ck-order-line muted">Tracking details appear here once your order ships.</div>')}
      ${items.map(i => `<div class="ck-order-item"><div class="ck-order-img" style="background-image:${cssUrl(i.image || '')}"></div><div style="flex:1;"><div>${esc(i.title)}</div><div class="ck-order-meta">${esc(i.size || '')}${i.color ? ' · ' + esc(i.color) : ''} · Qty ${i.qty}</div></div><div>${money(i.line_total)}</div></div>`).join('')}
      <div class="ck-order-line"><span>Subtotal</span><span>${money(o.subtotal)}</span></div>
      ${Number(o.discount_amount) ? `<div class="ck-order-line"><span>Discount${o.discount_code ? ' (' + esc(o.discount_code) + ')' : ''}</span><span>−${money(o.discount_amount)}</span></div>` : ''}
      <div class="ck-order-line"><span>Shipping</span><span>${Number(o.shipping_fee) ? money(o.shipping_fee) : 'Free'}</span></div>
      <div class="ck-order-line"><span><b>Total</b></span><b>${money(o.total)}</b></div>
      <div class="ck-order-line"><span>Payment</span><span>${o.payment_method === 'cod' ? 'Cash on delivery' : esc(o.payment_method)} · ${esc(o.payment_status)}</span></div>
      ${o.shipping_address ? `<div class="ck-order-line muted">${esc(Object.values(o.shipping_address).filter(Boolean).join(', '))}</div>` : ''}
    </div>
  </div>`;
}
async function showAccount(tab) {
  const modal = document.getElementById('profile-modal');
  let acc = document.getElementById('account-view');
  if (!acc) { acc = document.createElement('div'); acc.id = 'account-view'; modal.appendChild(acc); }
  $('#login-view').style.display = 'none';
  $('#signup-view').style.display = 'none';
  modal.classList.add('ck-wide');
  const name = (CK.profile && CK.profile.full_name) || '';
  acc.style.display = 'flex';
  acc.innerHTML = `
    <div class="profile-header" style="margin-bottom:1.2rem;"><h2 aria-label="COVENKIN"><img class="ck-c" src="assets/logo-mark.png" alt="C">OVENKIN</h2><p>${name ? 'Hi ' + esc(name.split(' ')[0]) + '.' : 'Your account'} <span class="ck-acc-email">${esc((CK.profile && CK.profile.email) || '')}</span></p></div>
    <div class="ck-tabs"><button data-tab="orders">MY ORDERS</button><button data-tab="profile">PROFILE</button><button data-tab="wishlist">WISHLIST</button></div>
    <div id="ck-tab-body" class="ck-tab-body"></div>
    ${CK.profile && CK.profile.role === 'admin' ? '<a class="ck-link-btn" href="admin.html" style="display:block;margin-top:1rem;">OPEN COMMAND CENTER</a>' : ''}
    <button class="ck-link-btn" id="acc-signout" type="button" style="margin-top:1rem;">SIGN OUT</button>`;
  $('#acc-signout').addEventListener('click', signOut);
  spaceLogoC(acc);
  $$('.ck-tabs button', acc).forEach(b => b.addEventListener('click', () => renderTab(b.dataset.tab)));
  renderTab(tab || 'orders');
}
async function renderTab(tab) {
  $$('.ck-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  const body = $('#ck-tab-body');
  if (tab === 'orders') {
    body.innerHTML = '<div class="ck-muted">Loading your orders…</div>';
    const orders = await fetchMyOrders();
    body.innerHTML = orders.length ? orders.map(orderCard).join('')
      : '<div class="ck-muted" style="padding:2rem 0; text-align:center;">You haven\'t placed any orders yet.<br><a style="cursor:pointer;" id="ck-start-shop">Start shopping →</a></div>';
    const s = $('#ck-start-shop'); if (s) s.addEventListener('click', () => { closeAllOverlays(); navigate('page-categories'); });
    $$('.ck-order-head', body).forEach(h => h.addEventListener('click', () => h.parentElement.classList.toggle('open')));
    const first = $('.ck-order', body); if (first) first.classList.add('open');
  } else if (tab === 'profile') {
    const p = CK.profile || {};
    body.innerHTML = `<div class="profile-form">
      <input type="text" id="ck-pf-name" placeholder="Full name" value="${esc(p.full_name || '')}">
      <input type="tel" id="ck-pf-phone" placeholder="Phone number" value="${esc(p.phone || '')}">
      <input type="email" value="${esc(p.email || '')}" disabled title="Email can't be changed here">
      <button class="profile-btn" id="ck-pf-save" type="button">SAVE DETAILS</button></div>`;
    $('#ck-pf-save').addEventListener('click', async () => {
      const n = $('#ck-pf-name').value.trim(), ph = $('#ck-pf-phone').value.trim();
      if (!n) return toast('Please enter your name.');
      if (sb && CK.user && CK.user.id) {
        const { error } = await sb.rpc('update_my_profile', { p_full_name: n, p_phone: ph });
        if (error) return toast(error.message);
      } else {
        const u = readJSON(LOCAL_USER, {}); u.name = n; u.phone = ph; localStorage.setItem(LOCAL_USER, JSON.stringify(u));
        const users = readJSON(LOCAL_USERS, {}); const k = (u.email || '').toLowerCase(); if (users[k]) { users[k].name = n; users[k].phone = ph; localStorage.setItem(LOCAL_USERS, JSON.stringify(users)); }
      }
      await refreshUser(); toast('Details saved.');
    });
  } else {
    const list = (typeof wishlistData !== 'undefined' ? wishlistData : []);
    body.innerHTML = list.length ? list.map(i => `<div class="ck-order-item"><div class="ck-order-img" style="background-image:${cssUrl(i.imgSrc)}"></div><div style="flex:1;">${esc(i.title)}</div><div>${esc(i.price)}</div></div>`).join('') +
      '<button class="ck-link-btn" id="ck-open-wl" type="button" style="margin-top:1rem; width:100%;">OPEN WISHLIST</button>'
      : '<div class="ck-muted" style="padding:2rem 0; text-align:center;">Tap the heart on any piece to save it here.</div>';
    const b = $('#ck-open-wl'); if (b) b.addEventListener('click', () => openWishlist());
  }
}
window.ckOpenOrders = async function () {
  closeAllOverlays();
  await refreshUser();
  openProfile('orders');
};
const baseOpenProfile = window.openProfile;
window.openProfile = async function (tab) {
  baseOpenProfile();
  document.getElementById('profile-modal').classList.remove('ck-wide');
  const acc = document.getElementById('account-view'); if (acc) acc.style.display = 'none';
  if (!CK.user) await refreshUser();
  if (CK.user) showAccount(typeof tab === 'string' ? tab : 'orders');
};
const baseToggleAuth = window.toggleAuthView;
window.toggleAuthView = function (v) {
  const acc = document.getElementById('account-view'); if (acc) acc.style.display = 'none';
  document.getElementById('profile-modal').classList.remove('ck-wide');
  baseToggleAuth(v);
};

// ---------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------
const checkoutState = { discount: null };
function setupCheckout() {
  const page = document.getElementById('page-checkout'); if (!page || page.dataset.ckReady) return;
  page.dataset.ckReady = '1';
  const sections = $$('main section', page);
  const ship = sections[0], pay = sections[1];
  const inputStyle = 'width: 100%; background: transparent; border: 1px solid #222; color: #fff; padding: 1.5vh; font-size: 1.2vh;';
  if (ship) {
    const row = document.createElement('div');
    row.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr; gap: 1.5vw; margin-top: 1.5vh;';
    row.innerHTML = `<input type="email" placeholder="Email" autocomplete="email" style="${inputStyle}"><input type="tel" placeholder="Phone" autocomplete="tel" style="${inputStyle}">`;
    ship.appendChild(row);
    const addr = $$('input', ship).find(i => i.placeholder === 'Address'); if (addr) addr.autocomplete = 'street-address';
  }
  if (pay) {
    pay.innerHTML = `<h4 style="font-size: 1.2vh; letter-spacing: 0.2vw; margin-bottom: 2vh; color: #888;">PAYMENT</h4>
      <div class="ck-pay">
        <label class="ck-pay-opt"><input type="radio" name="ck-pay" value="cod" checked> <span><b>Cash on Delivery</b><small>Pay when your order arrives.</small></span></label>
        <label class="ck-pay-opt ck-disabled"><input type="radio" name="ck-pay" value="online" disabled> <span><b>Card / UPI / Netbanking</b><small>Online payments are coming soon.</small></span></label>
      </div>`;
  }
  const summary = document.getElementById('checkout-subtotal').closest('div').parentElement;
  const shipRow = $$('div', summary).find(d => /Shipping/.test(d.textContent) && d.children.length === 2);
  if (shipRow) shipRow.lastElementChild.id = 'checkout-shipping';
  const discBox = document.createElement('div');
  discBox.innerHTML = `<div style="display:flex; gap:0.5vw; margin-bottom: 2vh;">
      <input type="text" id="ck-code" placeholder="Discount code" style="flex:1; background: transparent; border: 1px solid #222; color: #fff; padding: 1.2vh; font-size: 1.2vh; text-transform: uppercase;">
      <button type="button" id="ck-apply" style="background:#fff; color:#000; border:none; padding: 0 1.2vw; font-size:1.1vh; font-weight:600; letter-spacing:0.1vw; cursor:pointer;">APPLY</button></div>
    <div id="ck-code-msg" style="font-size:1.1vh; margin:-1vh 0 1.5vh; min-height:1.2vh;"></div>
    <div id="ck-disc-row" style="display:none; justify-content: space-between; margin-bottom: 1vh; font-size: 1.3vh;"><span style="color:#888;">Discount <span id="ck-disc-code"></span></span><span id="ck-disc-amt" style="color:#c8ccd2;"></span></div>`;
  summary.insertBefore(discBox, document.getElementById('checkout-subtotal').closest('div'));
  $('#ck-apply').addEventListener('click', applyCode);
  $('#ck-code').addEventListener('keydown', e => { if (e.key === 'Enter') applyCode(); });
}
function checkoutSubtotal() {
  return cartRows().reduce((s, r) => { const p = CK.byKey[r.key] || CK.findByTitle(r.title); return s + (p ? p.price : 0) * r.qty; }, 0);
}
function updateSummary() {
  const sub = checkoutSubtotal();
  const disc = checkoutState.discount ? Number(checkoutState.discount.amount) : 0;
  const s = CK.settings.store || {};
  const free = Number(s.free_shipping_over == null ? 999 : s.free_shipping_over), fee = Number(s.shipping_fee == null ? 99 : s.shipping_fee);
  const shipping = sub - disc >= free ? 0 : fee;
  document.getElementById('checkout-subtotal').innerText = money2(sub);
  const shipEl = document.getElementById('checkout-shipping');
  if (shipEl) { shipEl.innerText = shipping ? money2(shipping) : 'FREE'; shipEl.style.color = shipping ? '#fff' : '#4ccf8a'; }
  document.getElementById('ck-disc-row').style.display = disc ? 'flex' : 'none';
  document.getElementById('ck-disc-amt').innerText = '−' + money2(disc);
  document.getElementById('ck-disc-code').innerText = checkoutState.discount ? '(' + checkoutState.discount.code + ')' : '';
  document.getElementById('checkout-total-final').innerText = money2(sub - disc + shipping);
}
async function applyCode() {
  const code = $('#ck-code').value.trim().toUpperCase();
  const msg = $('#ck-code-msg');
  if (!code) { checkoutState.discount = null; msg.textContent = ''; return updateSummary(); }
  const sub = checkoutSubtotal();
  let res;
  if (CK.remote && sb) {
    const { data, error } = await sb.rpc('check_discount', { p_code: code, p_subtotal: sub });
    res = error ? { valid: false, message: error.message } : data;
  } else {
    const local = { WELCOME10: { kind: 'percent', value: 10 } }[code];
    res = local ? { valid: true, code, amount: Math.round(sub * local.value) / 100, message: local.value + '% off applied.' } : { valid: false, message: 'This code is not valid.' };
  }
  checkoutState.discount = res && res.valid ? { code: res.code || code, amount: res.amount } : null;
  msg.textContent = (res && res.message) || '';
  msg.style.color = res && res.valid ? '#4ccf8a' : '#ff5a5a';
  updateSummary();
}
const baseGoToCheckout = window.goToCheckout;
window.goToCheckout = async function () {
  try { CKT.track('begin_checkout', { page: 'page-checkout' }); } catch (e) {}
  baseGoToCheckout();
  if (!document.getElementById('page-checkout').classList.contains('active')) return;
  setupCheckout();
  updateSummary();
  if (!CK.user) await refreshUser();
  const page = document.getElementById('page-checkout');
  const by = ph => $$('main input', page).find(i => i.placeholder === ph);
  const p = CK.profile || {};
  const fill = (el, v) => { if (el && !el.value && v) el.value = v; };
  if (p.full_name) { const [f, ...l] = p.full_name.split(' '); fill(by('First Name'), f); fill(by('Last Name'), l.join(' ')); }
  fill(by('Email'), p.email); fill(by('Phone'), p.phone);
};
window.processOrder = async function (e) {
  const page = document.getElementById('page-checkout');
  const btn = e && e.target ? e.target.closest('button') : $('.checkout-btn', page);
  const rows = cartRows();
  if (!rows.length) { toast('Your cart is empty.'); return navigate('page-categories'); }
  const by = ph => $$('main input', page).find(i => i.placeholder === ph);
  const f = { first: by('First Name'), last: by('Last Name'), address: by('Address'), city: by('City'), state: by('State'), pin: by('PIN Code'), email: by('Email'), phone: by('Phone') };
  const errs = [
    bad(f.first, !f.first.value.trim()), bad(f.address, f.address.value.trim().length < 5), bad(f.city, !f.city.value.trim()),
    bad(f.state, !f.state.value.trim()), bad(f.pin, !/^\d{6}$/.test(f.pin.value.trim())), bad(f.email, !validEmail(f.email.value)),
    bad(f.phone, f.phone.value.replace(/\D/g, '').length < 10)
  ];
  if (errs.some(Boolean)) { const first = Object.values(f).find(i => i.classList.contains('ck-invalid')); if (first) first.focus(); return toast('Please check the highlighted details.'); }
  const payment = ($('input[name="ck-pay"]:checked', page) || {}).value || 'cod';
  const customer = {
    name: (f.first.value.trim() + ' ' + f.last.value.trim()).trim(), email: f.email.value.trim(), phone: f.phone.value.trim(),
    address: { line1: f.address.value.trim(), city: f.city.value.trim(), state: f.state.value.trim(), pin: f.pin.value.trim() }
  };
  const items = rows.map(r => {
    const p = CK.byKey[r.key] || CK.findByTitle(r.title);
    return { p, product_id: p && p.id, size: r.size, color: r.color, qty: r.qty };
  });
  if (items.some(i => !i.p)) return toast('One of the items in your cart is no longer available. Please remove it.');
  const label = btn.innerHTML; btn.innerHTML = 'PLACING ORDER...'; btn.style.pointerEvents = 'none';
  try {
    let result;
    if (CK.remote && sb) {
      const { data, error } = await sb.rpc('place_order', {
        p_customer: customer, p_items: items.map(i => ({ product_id: i.product_id, size: i.size, color: i.color, qty: i.qty })),
        p_discount_code: checkoutState.discount ? checkoutState.discount.code : null, p_payment_method: payment
      });
      if (error) throw new Error(error.message);
      result = data;
    } else {
      const sub = items.reduce((s, i) => s + i.p.price * i.qty, 0);
      const disc = checkoutState.discount ? Number(checkoutState.discount.amount) : 0;
      const st = CK.settings.store; const shipping = sub - disc >= st.free_shipping_over ? 0 : st.shipping_fee;
      const order = {
        order_number: 'CK' + Date.now().toString().slice(-6), created_at: new Date().toISOString(), status: 'placed', payment_status: 'pending', payment_method: payment,
        customer_name: customer.name, email: customer.email, phone: customer.phone, shipping_address: customer.address,
        items: items.map(i => ({ title: i.p.title, size: i.size, color: i.color, qty: i.qty, unit_price: i.p.price, line_total: i.p.price * i.qty, image: i.p.images[0] || '' })),
        subtotal: sub, discount_code: checkoutState.discount ? checkoutState.discount.code : null, discount_amount: disc, shipping_fee: shipping, total: sub - disc + shipping
      };
      const all = readJSON(LOCAL_ORDERS, []); all.push(order); localStorage.setItem(LOCAL_ORDERS, JSON.stringify(all));
      result = order;
    }
    clearCart();
    checkoutState.discount = null;
    Object.values(f).forEach(i => { i.value = ''; i.classList.remove('ck-invalid'); });
    const code = $('#ck-code'); if (code) code.value = '';
    const msg = $('#ck-code-msg'); if (msg) msg.textContent = '';
    try { CKT.track('purchase', { label: String(result.order_number || ''), value: Number(result.total) || null }); } catch (e) {}
    showOrderPlaced(result, customer);
    if (CK.remote) { const fresh = await loadRemote(); if (fresh) renderAll(); }
  } catch (err) {
    toast(err.message || 'Could not place the order. Please try again.');
  } finally { btn.innerHTML = label; btn.style.pointerEvents = ''; }
};
function showOrderPlaced(o, customer) {
  let m = document.getElementById('ck-order-modal');
  if (!m) { m = document.createElement('div'); m.id = 'ck-order-modal'; m.className = 'ck-modal'; document.body.appendChild(m); }
  m.innerHTML = `<div class="ck-modal-box">
    <div style="font-size:0.7rem; letter-spacing:0.2em; color:#c8ccd2; margin-bottom:1rem;">ORDER CONFIRMED</div>
    <h2 style="font-family:'Playfair Display', serif; font-weight:400; font-size:2rem; margin-bottom:1rem;">Thank you, ${esc(customer.name.split(' ')[0])}.</h2>
    <p style="color:#a0a0a0; font-size:0.85rem; line-height:1.6; margin-bottom:0.5rem;">Your order <strong style="color:#fff;">#${esc(o.order_number)}</strong> for ${money2(o.total)} has been placed.</p>
    <p style="color:#666; font-size:0.75rem; line-height:1.6; margin-bottom:2rem;">${CK.user ? 'You can follow it any time under My Orders in your account.' : 'Create an account with ' + esc(customer.email) + ' to follow your orders.'}</p>
    <button class="checkout-btn" type="button" id="ck-view-orders" style="margin-bottom:0.8rem;">${CK.user ? 'VIEW MY ORDERS' : 'CREATE AN ACCOUNT'}</button>
    <button class="ck-link-btn" type="button" id="ck-continue" style="width:100%;">CONTINUE SHOPPING</button></div>`;
  m.classList.add('active');
  const close = () => m.classList.remove('active');
  $('#ck-continue', m).addEventListener('click', () => { close(); navigate('page-home'); });
  $('#ck-view-orders', m).addEventListener('click', () => {
    close(); navigate('page-home');
    if (CK.user) ckOpenOrders();
    else { openProfile(); toggleAuthView('signup'); const em = $$('#signup-view input')[2]; if (em) em.value = customer.email; }
  });
}

// ---------------------------------------------------------------------
// Contact form & newsletter → backend
// ---------------------------------------------------------------------
const contactForm = document.getElementById('contact-form');
if (contactForm) contactForm.addEventListener('submit', async e => {
  e.preventDefault(); e.stopImmediatePropagation();
  const btn = document.getElementById('contact-submit');
  const status = document.getElementById('form-status');
  const val = id => (document.getElementById(id) || {}).value || '';
  if (!validEmail(val('contact-email'))) { status.textContent = 'Please enter a valid email.'; status.style.color = '#ff5a5a'; return; }
  const original = btn.innerHTML; btn.innerHTML = 'SENDING...'; btn.style.pointerEvents = 'none';
  const row = { first_name: val('contact-fname').trim(), last_name: val('contact-lname').trim(), email: val('contact-email').trim(), phone: val('contact-phone').trim(), message: val('contact-message').trim() };
  let error = null;
  if (sb) ({ error } = await sb.from('messages').insert(row));
  else { const all = readJSON('covenkin_messages', []); all.push(Object.assign({ created_at: new Date().toISOString() }, row)); localStorage.setItem('covenkin_messages', JSON.stringify(all)); }
  if (error) { btn.innerHTML = original; btn.style.pointerEvents = ''; status.textContent = 'Could not send right now. Please email ' + ((CK.settings.contact || {}).email || 'covenkin@gmail.com') + '.'; status.style.color = '#ff5a5a'; return; }
  contactForm.reset();
  btn.innerHTML = 'MESSAGE SENT ✓';
  status.textContent = 'Thank you! Your message has been received.'; status.style.color = '#fff';
  setTimeout(() => { btn.innerHTML = original; btn.style.pointerEvents = ''; status.textContent = "We'll get back to you within 24–48 hours."; status.style.color = '#666'; }, 3000);
}, true);

document.addEventListener('click', async e => {
  const btn = e.target.closest('.newsletter-form button, #elegant-slide-in button');
  if (!btn) return;
  const input = btn.parentElement.querySelector('input'); if (!input) return;
  const v = input.value.trim();
  const ok = input.type === 'email' ? validEmail(v) : v.replace(/\D/g, '').length >= 10;
  if (!ok) return;
  const source = btn.closest('#elegant-slide-in') ? 'welcome pop-up' : 'newsletter';
  if (sb) {
    const { error } = await sb.from('subscribers').insert({ contact: v, source });
    try { CKT.track('subscribe', { label: source }); } catch (e) {}
    if (error && error.code !== '23505') console.warn('[COVENKIN] subscribe failed', error.message);
  }
  if (source === 'welcome pop-up') {
    const code = (CK.settings.popup || {}).code;
    if (code) setTimeout(() => toast('Your 10% code: ' + code + '. Use it at checkout.'), 1600);
  }
}, true);

// ---------------------------------------------------------------------
// Site settings from the admin panel
// ---------------------------------------------------------------------
function applySettings() {
  try { localStorage.setItem('ck_intro', JSON.stringify(CK.settings.intro || {})); } catch (e) {}
  const S = CK.settings;
  const h = S.hero;
  if (h) {
    const home = document.getElementById('page-home');
    const sub = $('.hero-subhead', home); if (sub && h.subhead) sub.textContent = h.subhead;
    const t = $('.hero-content h1', home);
    if (t && h.title) {
      // Keep the logo C in front when the title starts with C (e.g. COVENKIN)
      const title = String(h.title).trim();
      t.setAttribute('aria-label', title);
      t.innerHTML = /^c/i.test(title) ? '<img class="ck-c ck-hero-c" src="assets/logo-mark.png" alt="C">' + esc(title.slice(1)) : esc(title);
    }
    const p = $('.hero-content p', home); if (p && h.tagline) p.innerHTML = esc(h.tagline).replace(/\n/g, '<br>');
    const b = $('.hero-content .btn', home); if (b && h.button_text) b.firstChild.textContent = h.button_text + ' ';
    const v = document.getElementById('hero-video');
    if (v && h.video_url) {
      const current = $('source', v);
      if (!current || current.getAttribute('src') !== h.video_url) {
        v.innerHTML = `<source src="${esc(h.video_url)}" type="video/mp4">`;
        if (h.poster_url) v.poster = h.poster_url;
        v.load(); const pr = v.play(); if (pr && pr.catch) pr.catch(() => {});
      }
    }
    if (h.video_url && typeof COVENKIN_PRODUCT_VIDEO !== 'undefined') window.COVENKIN_PRODUCT_VIDEO_URL = h.video_url;
  }
  const c = S.contact;
  if (c) {
    $$('.info-text').forEach(box => {
      const label = ($('h4', box) || {}).textContent || ''; const p = $('p', box); if (!p) return;
      if (/EMAIL/.test(label) && c.email) p.innerHTML = `<a href="mailto:${esc(c.email)}" style="color: inherit; text-decoration: none;">${esc(c.email)}</a>`;
      if (/CALL/.test(label) && c.phone) p.innerHTML = `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}" style="color: inherit; text-decoration: none;">${esc(c.phone)}</a>` + (c.hours ? '<br>' + esc(c.hours.split('\n')[0]) : '');
      if (/VISIT/.test(label) && c.address) p.innerHTML = esc(c.address).replace(/\n/g, '<br>');
      if (/HOURS/.test(label) && c.hours) p.innerHTML = esc(c.hours).replace(/\n/g, '<br>');
    });
    if (c.email) $$('a[href^="mailto:"]').forEach(a => { if (!a.closest('.info-text')) { a.href = 'mailto:' + c.email; a.textContent = c.email; } });
  }
  if (S.social && typeof COVENKIN_SOCIAL_LINKS === 'object') Object.keys(S.social).forEach(k => { if (S.social[k]) COVENKIN_SOCIAL_LINKS[k] = S.social[k]; });
  const pop = S.popup;
  if (pop) {
    const slide = document.getElementById('elegant-slide-in');
    if (pop.enabled === false) { sessionStorage.setItem('slideInClosed', 'true'); if (slide) slide.classList.remove('active'); }
    if (slide) {
      const t = $('.serif-text', slide); if (t && pop.title) t.textContent = pop.title;
      const d = $$('div', slide).find(x => /off|offer|access/i.test(x.textContent) && !x.querySelector('input')); if (d && pop.text) d.textContent = pop.text;
    }
  }
  const ann = S.announcement;
  let bar = document.getElementById('ck-announcement');
  if (ann && ann.enabled && ann.text) {
    if (!bar) { bar = document.createElement('div'); bar.id = 'ck-announcement'; document.body.prepend(bar); }
    bar.textContent = ann.text; document.body.classList.add('ck-has-announcement');
  } else if (bar) { bar.remove(); document.body.classList.remove('ck-has-announcement'); }
}

// ---------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------


// ---------------------------------------------------------------------
// Categories created in the Command Center get their own store page and a
// card on the "Explore categories" page automatically.
// ---------------------------------------------------------------------
// Dark overlay that sits on top of a category banner, matching each department's original look.
function heroGrad(c) {
  if (c.department === 'intimate') return window.CK_INT_GRAD || 'linear-gradient(to right, rgba(13, 13, 13, 0.9) 0%, rgba(13, 13, 13, 0.3) 45%, transparent 100%)';
  if (c.department === 'combos') return 'linear-gradient(to right, #080808 10%, transparent)';
  if (c.department === 'women') return 'linear-gradient(to right, #080808 35%, transparent)';
  return 'linear-gradient(to right, var(--bg-black) 35%, transparent)';
}
function ensureCategoryPages() {
  if (!CK.remote || !CK.categories) return;
  const tpl = document.getElementById('page-men-shirts');
  if (!tpl) return;
  const sections = $$('#page-categories .category-section');
  const sectionFor = d => d === 'women' ? sections[1] : d === 'combos' ? sections[2] : sections[0];
  CK.categories.forEach(c => {
    const id = 'page-' + c.slug;
    if (!document.getElementById(id)) {
      const page = tpl.cloneNode(true);
      page.id = id;
      page.classList.remove('active');
      page.style.cssText = '';
      const grid = $('.product-grid', page); if (grid) grid.innerHTML = '';
      const list = $('.category-list', page); if (list) { delete list.dataset.ckBuilt; list.innerHTML = '<li class="active" data-sub="all">All ' + esc(c.name) + '</li>'; }
      const crumb = $('.breadcrumbs span', page); if (crumb) crumb.textContent = c.name.toUpperCase();
      const sub = $('.hero-sub', page); if (sub) sub.textContent = ({ men: "MEN'S", women: "WOMEN'S", intimate: 'INTIMATE', combos: "COUPLE'S", unisex: 'UNISEX' }[c.department] || '') + ' COLLECTION';
      const h1 = $('.hero h1', page); if (h1) h1.textContent = c.name.toUpperCase();
      const desc = $('.hero p', page); if (desc) desc.textContent = c.description || '';
      const hero = $('.hero', page);
      const heroImg = c.banner_url || c.image_url;
      if (hero) hero.style.setProperty('background', `${heroGrad(c)}, ${heroImg ? `url('${String(heroImg).replace(/'/g, '%27')}')` : '#151515'} center right/cover no-repeat`, 'important');
      tpl.parentNode.insertBefore(page, tpl.nextSibling);
    } else if (c.banner_url) {
      const hero = $('#' + CSS.escape(id) + ' .hero');
      if (hero && !hero.closest('#page-home')) hero.style.setProperty('background-image', `${heroGrad(c)}, url('${String(c.banner_url).replace(/'/g, '%27')}')`, 'important');
    }
    const sec = sectionFor(c.department);
    if (sec && c.department !== 'intimate' && !$(`.card[onclick*="navigate('${id}')"]`, document.getElementById('page-categories'))) {
      const grid = $('.product-grid', sec), first = grid && $('.card', grid);
      if (first) {
        const card = first.cloneNode(true);
        card.setAttribute('onclick', `navigate('${id}')`);
        card.style.backgroundImage = c.image_url ? `url('${String(c.image_url).replace(/'/g, '%27')}')` : 'none';
        if (!c.image_url) card.style.backgroundColor = '#151515';
        const h3 = $('h3', card); if (h3) h3.textContent = c.name.toUpperCase();
        const pp = $('.card-content p', card); if (pp) pp.textContent = c.description || '';
        grid.appendChild(card);
      }
    }
  });
}


// ---------------------------------------------------------------------
// Visitor analytics (first-party, no cookies banner needed: no personal data).
// Feeds the Command Center's Performance and Marketing screens.
// ---------------------------------------------------------------------
const CKT = (() => {
  let sid = sessionStorage.getItem('ck_sid');
  if (!sid) { sid = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 24); sessionStorage.setItem('ck_sid', sid); }
  const qs = new URLSearchParams(location.search);
  let utm = {};
  try { utm = JSON.parse(localStorage.getItem('ck_utm') || '{}'); } catch (e) {}
  if (qs.get('utm_source') || qs.get('utm_campaign')) {
    utm = { utm_source: qs.get('utm_source') || '', utm_medium: qs.get('utm_medium') || '', utm_campaign: qs.get('utm_campaign') || '', at: Date.now() };
    localStorage.setItem('ck_utm', JSON.stringify(utm));
  }
  if (utm.at && Date.now() - utm.at > 30 * 864e5) utm = {}; // first-touch campaign lasts 30 days
  const ref = document.referrer && !document.referrer.startsWith(location.origin) ? document.referrer.slice(0, 300) : '';
  const w = Math.min(screen.width, innerWidth);
  const device = w < 700 ? 'mobile' : w < 1100 ? 'tablet' : 'desktop';
  const isBot = /bot|crawl|spider|lighthouse|headless/i.test(navigator.userAgent);
  let lastPage = null;
  function track(type, extra) {
    if (!sb || isBot || location.protocol === 'file:') return;
    const row = Object.assign({ session_id: sid, type, referrer: ref || null, device,
      utm_source: (utm.utm_source || '').slice(0, 100) || null, utm_medium: (utm.utm_medium || '').slice(0, 100) || null, utm_campaign: (utm.utm_campaign || '').slice(0, 100) || null }, extra || {});
    try { const g = JSON.parse(localStorage.getItem('ck_geo') || 'null'); if (g) { row.city = g.city || null; row.region = g.region || null; row.country = g.country || null; } } catch (e) {}
    if (row.label) row.label = String(row.label).slice(0, 200);
    if (row.page) row.page = String(row.page).slice(0, 120);
    sb.from('events').insert(row).then(() => {}, () => {});
  }
  function page(id) { if (!id || id === lastPage) return; lastPage = id; track('page_view', { page: id }); }
  return { track, page };
})();
window.ckTrack = CKT.track;

// ---------------------------------------------------------------------
// Location: a COVENKIN-styled request, then the browser's own permission prompt.
// Only the city / state / country is kept (never exact coordinates). It is used to
// pre-fill checkout and to show the owner which cities visitors come from.
// When to ask is set in Command Center > Site Settings > Visitor location.
// ---------------------------------------------------------------------
const CKGeo = (() => {
  const KEY = 'ck_geo', DECIDED = 'ck_geo_decided';
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  async function locate() {
    if (!('geolocation' in navigator)) return null;
    const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: false, timeout: 15000, maximumAge: 6 * 3600e3 })).catch(() => null);
    localStorage.setItem(DECIDED, '1');
    if (!pos) return null;
    const { latitude, longitude } = pos.coords;
    let g = { city: null, region: null, country: null, pin: null };
    try {
      const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude.toFixed(3)}&longitude=${longitude.toFixed(3)}&localityLanguage=en`);
      const j = await r.json();
      g = { city: (j.city || j.locality || '').slice(0, 80) || null, region: (j.principalSubdivision || '').slice(0, 80) || null, country: (j.countryName || '').slice(0, 80) || null, pin: (j.postcode || '').slice(0, 12) || null };
    } catch (e) {}
    localStorage.setItem(KEY, JSON.stringify(g));
    fillCheckout();
    return g;
  }
  function fillCheckout() {
    const g = get(); if (!g) return;
    const page = document.getElementById('page-checkout'); if (!page) return;
    const set = (ph, v) => { const el = page.querySelector(`input[placeholder="${ph}"]`); if (el && v && !el.value) el.value = v; };
    set('City', g.city); set('State', g.region); set('PIN Code', g.pin);
  }
  function banner(reason) {
    if (document.getElementById('ck-geo')) return;
    const el = document.createElement('div');
    el.id = 'ck-geo';
    el.innerHTML = `<div class="ck-geo-in">
        <img src="assets/logo-mark.png" alt="" class="ck-geo-mark">
        <div class="ck-geo-txt"><b>Allow your location?</b><span>${reason}</span></div>
        <div class="ck-geo-btns"><button type="button" class="ck-geo-no">Not now</button><button type="button" class="ck-geo-yes">Allow</button></div>
      </div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    const close = () => { el.classList.remove('show'); setTimeout(() => el.remove(), 400); };
    el.querySelector('.ck-geo-no').onclick = () => { localStorage.setItem(DECIDED, '1'); close(); };
    el.querySelector('.ck-geo-yes').onclick = () => { close(); locate(); };
  }
  function shouldAsk() {
    if (get() || localStorage.getItem(DECIDED)) return false;
    if (!('geolocation' in navigator) || location.protocol === 'file:' && !/[?&]geo=1/.test(location.search)) return false;
    if (navigator.webdriver && !/[?&]geo=1/.test(location.search)) return false;
    return true;
  }
  function mode() { return ((CK.settings && CK.settings.location) || {}).ask || 'first_visit'; }
  function init() {
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted' && !get()) locate(); }).catch(() => {});
    }
    if (mode() === 'first_visit' && shouldAsk()) {
      const wait = () => document.documentElement.classList.contains('ck-intro-on') ? setTimeout(wait, 500) : setTimeout(() => banner('We use it to show delivery to your area and fill in your address faster. We only keep your city.'), 1800);
      wait();
    }
  }
  function onCheckout() {
    fillCheckout();
    if (mode() !== 'never' && shouldAsk()) banner('We can fill in your city, state and PIN code for you.');
  }
  return { get, init, onCheckout, locate };
})();
window.ckGeo = CKGeo;


// ---------------------------------------------------------------------
// SEO: titles, descriptions, share image, structured data and analytics,
// all controlled from Command Center > Site Settings > SEO.
// ---------------------------------------------------------------------
const PAGE_LABELS = {
  'page-home': '', 'page-categories': 'Shop All Categories', 'page-shop': 'Shop', 'page-privacy': 'Privacy Policy', 'page-terms': 'Terms',
  'page-intimate': 'Intimate', 'page-about': 'About', 'page-contact': 'Contact', 'page-combos': "Couple's Combos",
  'page-checkout': 'Checkout', 'page-product': ''
};
function seoSettings() {
  return Object.assign({
    site_title: 'COVENKIN — Minimal. Timeless. Unisex.',
    description: 'COVENKIN: minimal, timeless, unisex clothing for those who move different. Shop shirts, tees, hoodies, bottomwear, co-ord sets, intimates and couple\'s combos.',
    keywords: '', share_image: 'assets/og-image.jpg', ga_id: '', brand: 'COVENKIN'
  }, CK.settings.seo || {});
}
function setMeta(attr, key, content) {
  let m = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!content) { if (m) m.remove(); return; }
  if (!m) { m = document.createElement('meta'); m.setAttribute(attr, key); document.head.appendChild(m); }
  m.setAttribute('content', content);
}
function absUrl(u) { try { return new URL(u, location.href).href; } catch (e) { return u; } }
function setPageSeo(title, description, image) {
  const S = seoSettings();
  const full = title ? `${title} | ${S.brand || 'COVENKIN'}` : S.site_title;
  const desc = description || S.description;
  document.title = full;
  setMeta('name', 'description', desc);
  setMeta('name', 'keywords', S.keywords);
  setMeta('property', 'og:title', full);
  setMeta('property', 'og:description', desc);
  setMeta('property', 'og:image', absUrl(image || S.share_image));
  setMeta('property', 'og:url', location.href.split('#')[0]);
  setMeta('name', 'twitter:title', full);
  setMeta('name', 'twitter:description', desc);
  setMeta('name', 'twitter:image', absUrl(image || S.share_image));
}
function seoForPage(id) {
  if (id === 'page-product') return; // set by fillProductPage
  const cat = CK.categories && CK.categories.find(c => c.slug === id.replace(/^page-/, ''));
  let label = PAGE_LABELS[id];
  if (label === undefined) {
    const sc = CK.products.find(p => p.pageSlug === id.replace(/^page-/, ''));
    label = cat ? cat.name : (sc && sc.categoryName) || '';
    if (cat && cat.department && !/combo/i.test(label)) label = (cat.department === 'women' ? "Women's " : cat.department === 'men' ? "Men's " : '') + label;
  }
  setPageSeo(label, cat && cat.description, cat && cat.image_url);
}
function applySeo() {
  const S = seoSettings();
  setPageSeo('', S.description);
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link); }
  link.href = location.href.split('#')[0].split('?')[0];
  const C = CK.settings.contact || {}, So = CK.settings.social || {};
  const ld = {
    '@context': 'https://schema.org', '@type': 'ClothingStore', name: S.brand || 'COVENKIN',
    url: link.href, logo: absUrl('assets/icon-512.png'), image: absUrl(S.share_image), description: S.description,
    email: C.email || undefined, telephone: C.phone || undefined,
    address: C.address ? { '@type': 'PostalAddress', streetAddress: String(C.address).replace(/\n/g, ', '), addressCountry: 'IN' } : undefined,
    sameAs: Object.values(So).filter(Boolean)
  };
  let tag = document.getElementById('ck-ld');
  if (!tag) { tag = document.createElement('script'); tag.type = 'application/ld+json'; tag.id = 'ck-ld'; document.head.appendChild(tag); }
  tag.textContent = JSON.stringify(ld);
  if (S.ga_id && /^G-[A-Z0-9]+$/i.test(S.ga_id) && !window.ckGaLoaded) {
    window.ckGaLoaded = true;
    const g = document.createElement('script'); g.async = true; g.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(S.ga_id);
    document.head.appendChild(g);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag('js', new Date()); gtag('config', S.ga_id);
  }
}
if (typeof window.navigate === 'function' && !window.navigate.ckSeo) {
  const prevNavigate = window.navigate;
  window.navigate = function (id) {
    const r = prevNavigate.apply(this, arguments);
    try { CKT.page(id); } catch (e) {}
    try { seoForPage(id); if (window.gtag && window.ckGaLoaded) gtag('event', 'page_view', { page_title: document.title, page_location: location.href.split('#')[0] + '#' + id }); } catch (e) {}
    return r;
  };
  window.navigate.ckSeo = true;
}

// ---------------------------------------------------------------------
// Homepage collection cards and category cover images from the Command Center
// ---------------------------------------------------------------------
function applyHomeAndCategories() {
  const cols = CK.settings.collections && CK.settings.collections.items;
  if (Array.isArray(cols)) {
    $$('#page-home .collection-card').forEach((card, i) => {
      const c = cols[i]; if (!c) return;
      if (c.image) card.style.backgroundImage = `url('${String(c.image).replace(/'/g, '%27')}')`;
      const h = $('h3', card); if (h && c.title) h.textContent = c.title;
      const pEl = $('p', card); if (pEl && c.text != null) pEl.textContent = c.text;
      if (c.link) { card.style.cursor = 'pointer'; card.onclick = () => navigate(c.link); } else { card.style.cursor = ''; card.onclick = null; }
    });
  }
  if (window.ckApplyPageContent && CK.settings.pages) { try { window.ckApplyPageContent(CK.settings.pages); } catch (e) { console.warn('page content', e); } }
  if (CK.remote && CK.categories && CK.categories.length) {
    const bySlug = {}; CK.categories.forEach(c => bySlug[c.slug] = c);
    $$('#page-categories .card[onclick]').forEach(card => {
      const m = (card.getAttribute('onclick') || '').match(/navigate\('page-([^']+)'\)/); if (!m) return;
      const c = bySlug[m[1]];
      card.style.display = c ? '' : 'none';
      if (c && c.image_url) card.style.backgroundImage = `url('${String(c.image_url).replace(/'/g, '%27')}')`;
    });
  }
}

// The logo C is an image, so it doesn't get the wordmark's letter-spacing:
// give it the same gap the other letters have.
function spaceLogoC(root) {
  (root || document).querySelectorAll('img.ck-c').forEach(img => {
    const ls = parseFloat(getComputedStyle(img.parentElement).letterSpacing) || 0;
    img.style.marginRight = Math.max(ls, 2) + 'px';
  });
}
window.ckSpaceLogoC = spaceLogoC;

(function () {
  const input = document.querySelector('#search-overlay input');
  if (!input) return;
  let t = null;
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { const v = input.value.trim(); if (v.length >= 3) { try { CKT.track('search', { label: v.toLowerCase() }); } catch (e) {} } }, 1500); });
})();
// ---------------------------------------------------------------------
// Browser Back / Forward between store pages, and shareable page links
// (e.g. .../COVENKIN/#men-shirts opens the Men's Shirts page directly).
// ---------------------------------------------------------------------
const CKH = { popping: false };
const pageFromHash = () => {
  const h = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
  if (!h) return 'page-home';
  const id = h.startsWith('page-') ? h : 'page-' + h;
  return document.getElementById(id) && document.getElementById(id).classList.contains('page-container') ? id : null;
};
const hashFor = id => id === 'page-home' ? location.pathname + location.search : '#' + id.replace(/^page-/, '');
if (typeof window.navigate === 'function' && !window.navigate.ckGeo) {
  const prevGeoNav = window.navigate;
  window.navigate = function (id) { const r = prevGeoNav.apply(this, arguments); if (id === 'page-checkout') { try { CKGeo.onCheckout(); } catch (e) {} } return r; };
  window.navigate.ckGeo = true;
}
if (typeof window.navigate === 'function' && !window.navigate.ckHistory) {
  const prevNav = window.navigate;
  window.navigate = function (id) {
    const before = (document.querySelector('.page-container.active') || {}).id;
    const r = prevNav.apply(this, arguments);
    const now = (document.querySelector('.page-container.active') || {}).id;
    if (!CKH.popping && now && now !== before) {
      try { history.pushState({ ckPage: now }, '', hashFor(now)); } catch (e) {}
    }
    return r;
  };
  window.navigate.ckHistory = true;
}
window.addEventListener('popstate', e => {
  const id = (e.state && e.state.ckPage) || pageFromHash() || 'page-home';
  try { if (typeof window.closeAllOverlays === 'function') window.closeAllOverlays(); } catch (err) {}
  const cur = (document.querySelector('.page-container.active') || {}).id;
  if (id === cur || !document.getElementById(id)) return;
  CKH.popping = true;
  try { window.navigate(id); } finally { CKH.popping = false; }
});
function initHistory() {
  // Open the page named in the link, if any (product and checkout pages need a product/cart first).
  const target = pageFromHash();
  const cur = (document.querySelector('.page-container.active') || {}).id || 'page-home';
  let moved = false;
  if (target && target !== cur && !/^page-(product|checkout)$/.test(target)) {
    CKH.popping = true; try { window.navigate(target); moved = true; } finally { CKH.popping = false; }
  }
  const active = (document.querySelector('.page-container.active') || {}).id || 'page-home';
  try {
    if (moved && active !== 'page-home') {
      // Put Home underneath, so Back from a shared link lands on the home page instead of leaving.
      history.replaceState({ ckPage: 'page-home' }, '', hashFor('page-home'));
      history.pushState({ ckPage: active }, '', hashFor(active));
    } else history.replaceState({ ckPage: active }, '', hashFor(active));
  } catch (e) {}
  return moved;
}

async function boot() {
  spaceLogoC();
  readStaticCatalogue();
  renderAll();
  hookFullDetails();
  restoreCart();
  refreshUser();
  const ok = await loadRemote();
  applySettings();
  applySeo();
  applyHomeAndCategories();
  spaceLogoC();
  if (ok) {
    ensureCategoryPages();
    renderAll();
    // re-link cart rows to live products & prices
    const saved = cartRows();
    if (saved.length) { clearCart(); localStorage.setItem(CART_KEY, JSON.stringify(saved)); restoreCart(); }
  }
  try { CKGeo.init(); } catch (e) {}
  const deepLinked = initHistory();
  if (!deepLinked) { try { CKT.page((document.querySelector('.page-container.active') || {}).id || 'page-home'); } catch (e) {} }
  document.documentElement.classList.add('ck-ready');
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
})();
