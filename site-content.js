// COVENKIN page content map, shared by the store (index.html) and the Command Center (admin.html).
// Every picture and every line of copy listed here can be changed from Command Center -> Pages.
// Saved values live in site_settings key "pages" as { slotId: value }. An empty value means
// "use the original", so nothing on the site changes until it is edited.
//
// Slot types:
//   image    - a background picture. `grad` is the dark overlay kept on top of it.
//   text     - one line of plain text.
//   multi    - plain text; new lines become line breaks.
//   heading  - an animated heading; each word animates in, new lines become line breaks.
(function () {
  const INT_GRAD = 'linear-gradient(to right, rgba(13, 13, 13, 0.9) 0%, rgba(13, 13, 13, 0.3) 45%, transparent 100%)';
  window.CK_PAGE_SLOTS = [
    { page: 'Categories page', id: 'page-categories', note: 'The category cards and banners themselves are edited in Categories.', slots: [
      { id: 'cat.heading', type: 'heading', label: 'Heading', sel: '#page-categories .explore-header h1', def: 'EXPLORE CATEGORIES' },
      { id: 'cat.intro', type: 'multi', label: 'Intro text', sel: '#page-categories .explore-header > p', def: 'Designed for every individual. Pieces that move with you,\nthrough every mood and every moment.' }
    ] },
    { page: 'Shop (view all)', id: 'page-shop', slots: [
      { id: 'shop.hero', type: 'image', label: 'Banner image', sel: '#page-shop .hero-right', def: 'https://images.unsplash.com/photo-1618244972963-dbee1a7edc95?q=80&w=1500', wide: true },
      { id: 'shop.subtitle', type: 'text', label: 'Small heading', sel: '#page-shop .hero-left .subtitle', def: 'SHOP THE COLLECTION' },
      { id: 'shop.title', type: 'text', label: 'Big heading', sel: '#page-shop .hero-left h1', def: 'GET NOW' },
      { id: 'shop.tagline', type: 'text', label: 'Tagline', sel: '#page-shop .hero-left > p', def: 'Minimal. Timeless. Unisex.' }
    ] },
    { page: 'Intimate', id: 'page-intimate', slots: [
      { id: 'int.hero', type: 'image', label: 'Main banner image', sel: '#page-intimate .hero', grad: 'linear-gradient(rgba(0,0,0,0.3), rgba(0,0,0,0.3))', def: 'Page19.png', wide: true },
      { id: 'int.sub', type: 'text', label: 'Small heading', sel: '#page-intimate .hero-sub', def: 'INTIMATE WEAR' },
      { id: 'int.heading', type: 'heading', label: 'Big heading', sel: '#page-intimate .hero h1', def: 'Made for you.\nEvery day.' },
      { id: 'int.tagline', type: 'multi', label: 'Tagline', sel: '#page-intimate .hero > p', def: 'Comfort that feels personal.\nDesigned to move with you.' },
      { id: 'int.section', type: 'text', label: 'Cards section title', sel: '#page-intimate .shop-essentials .section-title', def: 'SHOP INTIMATE ESSENTIALS' },
      { id: 'int.card1.img', type: 'image', label: 'Card 1 image', sel: '#page-intimate .card-img.img-1', def: 'Page20.png' },
      { id: 'int.card1.label', type: 'text', label: 'Card 1 label', sel: '#page-intimate .cards-grid > .card:nth-child(1) .card-category', def: 'WOMEN' },
      { id: 'int.card1.title', type: 'text', label: 'Card 1 title', sel: '#page-intimate .cards-grid > .card:nth-child(1) .card-title', def: 'Intimate Bottoms' },
      { id: 'int.card2.img', type: 'image', label: 'Card 2 image', sel: '#page-intimate .card-img.img-2', def: 'Page21.png' },
      { id: 'int.card2.label', type: 'text', label: 'Card 2 label', sel: '#page-intimate .cards-grid > .card:nth-child(2) .card-category', def: 'WOMEN' },
      { id: 'int.card2.title', type: 'text', label: 'Card 2 title', sel: '#page-intimate .cards-grid > .card:nth-child(2) .card-title', def: 'Intimate Tops' },
      { id: 'int.card3.img', type: 'image', label: 'Card 3 image', sel: '#page-intimate .card-img.img-3', def: 'Page22.png' },
      { id: 'int.card3.label', type: 'text', label: 'Card 3 label', sel: '#page-intimate .cards-grid > .card:nth-child(3) .card-category', def: 'MEN' },
      { id: 'int.card3.title', type: 'text', label: 'Card 3 title', sel: '#page-intimate .cards-grid > .card:nth-child(3) .card-title', def: 'Intimate Bottoms' },
      { id: 'int.f1.title', type: 'text', label: 'Feature 1 title', sel: '#page-intimate .features-bar .feature-item:nth-child(1) h4', def: 'ULTRA SOFT FABRICS' },
      { id: 'int.f1.text', type: 'text', label: 'Feature 1 text', sel: '#page-intimate .features-bar .feature-item:nth-child(1) p', def: 'Feels like a second skin.' },
      { id: 'int.f2.title', type: 'text', label: 'Feature 2 title', sel: '#page-intimate .features-bar .feature-item:nth-child(2) h4', def: 'EASY RETURNS' },
      { id: 'int.f2.text', type: 'text', label: 'Feature 2 text', sel: '#page-intimate .features-bar .feature-item:nth-child(2) p', def: 'Hassle-free returns within 7 days.' },
      { id: 'int.f3.title', type: 'text', label: 'Feature 3 title', sel: '#page-intimate .features-bar .feature-item:nth-child(3) h4', def: 'DISCREET PACKAGING' },
      { id: 'int.f3.text', type: 'text', label: 'Feature 3 text', sel: '#page-intimate .features-bar .feature-item:nth-child(3) p', def: 'Your privacy, our priority.' }
    ] },
    { page: 'About', id: 'page-about', slots: [
      { id: 'about.hero', type: 'image', label: 'Top image', sel: '#page-about .hero-right', def: 'Page15.png', wide: true },
      { id: 'about.subtitle', type: 'text', label: 'Small heading', sel: '#page-about .hero-left .subtitle', def: 'ABOUT US' },
      { id: 'about.heading', type: 'heading', label: 'Big heading', sel: '#page-about .hero-left h1', def: "More Than Clothing.\nIt's A Mindset." },
      { id: 'about.intro', type: 'multi', label: 'Intro text', sel: '#page-about .hero-left > p', def: 'Covenkin is built for those who move with intention. We create minimal, timeless and unisex pieces that speak confidence without saying a word. No trends. No noise. Just elevated essentials.' },
      { id: 'about.phil', type: 'heading', label: 'Philosophy heading', sel: '#page-about .philosophy h2', def: 'Less Noise. More Presence.' },
      { id: 'about.p1.title', type: 'text', label: 'Point 1 title', sel: '#page-about .phil-item:nth-child(1) h3', def: 'TIMELESS DESIGN' },
      { id: 'about.p1.text', type: 'text', label: 'Point 1 text', sel: '#page-about .phil-item:nth-child(1) p', def: 'Silhouettes and details that stay relevant, season after season.' },
      { id: 'about.p2.title', type: 'text', label: 'Point 2 title', sel: '#page-about .phil-item:nth-child(2) h3', def: 'QUALITY FIRST' },
      { id: 'about.p2.text', type: 'text', label: 'Point 2 text', sel: '#page-about .phil-item:nth-child(2) p', def: 'Premium fabrics, thoughtful construction and pieces made to last.' },
      { id: 'about.p3.title', type: 'text', label: 'Point 3 title', sel: '#page-about .phil-item:nth-child(3) h3', def: 'MADE FOR EVERYONE' },
      { id: 'about.p3.text', type: 'text', label: 'Point 3 text', sel: '#page-about .phil-item:nth-child(3) p', def: 'Minimal. Unisex. Versatile. Made to fit every body and every story.' },
      { id: 'about.img1', type: 'image', label: 'Details image (left)', sel: '#page-about .det-img-1', def: 'Page16.png' },
      { id: 'about.img2', type: 'image', label: 'Details image (right)', sel: '#page-about .det-img-2', def: 'Page17.png' },
      { id: 'about.details', type: 'heading', label: 'Details heading', sel: '#page-about .det-text h2', def: 'Intentional In Every Step.' },
      { id: 'about.details.text', type: 'multi', label: 'Details text', sel: '#page-about .det-text > p', def: 'From concept to closet, every piece is crafted with purpose. We work in limited drops to maintain quality, exclusivity and impact.' },
      { id: 'about.stat1', type: 'text', label: 'Year established', sel: '#page-about .stat-block:nth-child(1) strong', def: '2024' },
      { id: 'about.stat2', type: 'text', label: 'Happy customers number', sel: '#page-about .stat-block:nth-child(2) strong', def: '1,000+' },
      { id: 'about.stat3', type: 'text', label: 'Limited drops number', sel: '#page-about .stat-block:nth-child(3) strong', def: '10+' },
      { id: 'about.quote', type: 'multi', label: 'Quote', sel: '#page-about .trust-quote h2', def: "We don't follow trends.\nWe define calm confidence." }
    ] },
    { page: 'Contact', id: 'page-contact', note: 'Email, phone, address and hours are in Site Settings → Contact details.', slots: [
      { id: 'contact.img', type: 'image', label: 'Side image', sel: '#page-contact .image-col', def: 'Page18.png' },
      { id: 'contact.subtitle', type: 'text', label: 'Small heading', sel: '#page-contact .contact-info-col .subtitle', def: 'GET IN TOUCH' },
      { id: 'contact.heading', type: 'heading', label: 'Big heading', sel: '#page-contact .contact-info-col h1', def: "We'd Love To\nHear From You." },
      { id: 'contact.intro', type: 'multi', label: 'Intro text', sel: '#page-contact .contact-info-col > p', def: "Have a question, feedback, or just want to say hi? We're here for you." }
    ] },
    { page: "Couple's Combos", id: 'page-combos', note: 'Each combo category page banner is edited in Categories.', slots: [
      { id: 'combos.hero', type: 'image', label: 'All combos banner', sel: '#page-combos .hero', grad: 'linear-gradient(to right, #080808 10%, transparent)', def: '', wide: true }
    ] },
    { page: 'Footers & info bars', id: 'store-wide', note: 'Shown on many pages at once. Free-shipping amount is set in Site Settings.', slots: [
      { id: 'home.foot.title', type: 'text', label: 'Home footer: left title', sel: '#page-home footer .footer-left .footer-block h4', def: 'JOIN THE MOVEMENT' },
      { id: 'home.foot.text', type: 'text', label: 'Home footer: left text', sel: '#page-home footer .footer-left .footer-block p', def: 'Worn by 1,000+ trendsetters.' },
      { id: 'home.foot.r1.title', type: 'text', label: 'Home footer: right title 1', sel: '#page-home footer .footer-right .footer-block:nth-child(1) h4', def: 'FREE SHIPPING' },
      { id: 'home.foot.r1.text', type: 'text', label: 'Home footer: right text 1', sel: '#page-home footer .footer-right .footer-block:nth-child(1) p', def: 'On all prepaid orders.' },
      { id: 'home.foot.r2.title', type: 'text', label: 'Home footer: right title 2', sel: '#page-home footer .footer-right .footer-block:nth-child(2) h4', def: 'EASY RETURNS' },
      { id: 'home.foot.r2.text', type: 'text', label: 'Home footer: right text 2', sel: '#page-home footer .footer-right .footer-block:nth-child(2) p', def: 'Hassle-free returns within 7 days.' },
      { id: 'shop.foot.text', type: 'text', label: 'Shop footer line', sel: '#page-shop footer > div:nth-child(2)', def: 'Designed for those who move different.' },
      { id: 'bar.1.title', type: 'text', label: 'Category pages info bar: title 1', sel: '.page-container:not(#page-intimate) .features-bar .feature-item:nth-child(1) h4', def: 'FREE SHIPPING' },
      { id: 'bar.1.text', type: 'text', label: 'Category pages info bar: text 1', sel: '.page-container:not(#page-intimate) .features-bar .feature-item:nth-child(1) p', def: 'On all prepaid orders above ₹999.' },
      { id: 'bar.2.title', type: 'text', label: 'Category pages info bar: title 2', sel: '.page-container:not(#page-intimate) .features-bar .feature-item:nth-child(2) h4', def: 'EASY RETURNS' },
      { id: 'bar.2.text', type: 'text', label: 'Category pages info bar: text 2', sel: '.page-container:not(#page-intimate) .features-bar .feature-item:nth-child(2) p', def: 'Hassle-free returns within 7 days.' },
      { id: 'bar.3.title', type: 'text', label: 'Category pages info bar: title 3', sel: '.page-container:not(#page-intimate) .features-bar .feature-item:nth-child(3) h4', def: 'PREMIUM QUALITY' },
      { id: 'bar.3.text', type: 'text', label: 'Category pages info bar: text 3', sel: '.page-container:not(#page-intimate) .features-bar .feature-item:nth-child(3) p', def: 'Carefully selected fabrics. Built to last.' }
    ] },
    { page: 'Terms & Conditions', id: 'page-terms', note: 'Write "## " before a heading and "- " before a list item. Leave a blank line between paragraphs. The contact block at the end always shows your current email and Instagram.', slots: [
      { id: 'terms.date', type: 'multi', label: 'Last updated', sel: '#page-terms .terms-date', def: 'LAST UPDATED\nMAY 2026' },
      { id: 'terms.body', type: 'doc', label: 'Terms text', sel: '#page-terms .terms-wrapper', legal: 'terms', def: '' }
    ] },
    { page: 'Privacy Policy', id: 'page-privacy', note: 'Same format as the Terms: "## " for headings, "- " for list items, blank lines between paragraphs.', slots: [
      { id: 'privacy.date', type: 'multi', label: 'Last updated', sel: '#page-privacy .terms-date', def: 'LAST UPDATED\nMAY 2026' },
      { id: 'privacy.body', type: 'doc', label: 'Privacy policy text', sel: '#page-privacy .terms-wrapper', legal: 'privacy', def: '' }
    ] }
  ];
  if (window.CK_LEGAL_DEFAULTS) window.CK_PAGE_SLOTS.forEach(g => g.slots.forEach(sl => { if (sl.legal) sl.def = window.CK_LEGAL_DEFAULTS[sl.legal] || ''; }));
  window.CK_INT_GRAD = INT_GRAD;

  const cssUrl = u => `url('${String(u).replace(/['\\]/g, c => encodeURIComponent(c))}')`;
  const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // "## Heading", "- list item", blank line = new paragraph. Everything is escaped (no HTML allowed).
  window.ckRenderDoc = function (text) {
    const out = []; let sec = null, para = [], list = [];
    const flushP = () => { if (para.length) { sec.push('<p>' + para.map(escHtml).join('<br>') + '</p>'); para = []; } };
    const flushL = () => { if (list.length) { sec.push('<ul>' + list.map(li => '<li>' + escHtml(li) + '</li>').join('') + '</ul>'); list = []; } };
    const flushS = () => { if (sec) { flushP(); flushL(); out.push('<div class="terms-section">' + sec.join('') + '</div>'); } sec = null; };
    String(text).replace(/\r/g, '').split('\n').forEach(raw => {
      const line = raw.trim();
      if (/^##\s*/.test(line)) { flushS(); sec = ['<h2>' + escHtml(line.replace(/^##\s*/, '')) + '</h2>']; return; }
      if (!sec) sec = [];
      if (!line) { flushP(); flushL(); return; }
      if (/^[-•]\s+/.test(line)) { flushP(); list.push(line.replace(/^[-•]\s+/, '')); return; }
      flushL(); para.push(line);
    });
    flushS();
    return out.join('');
  };

  // Apply saved values to a document (the live store, or a preview).
  window.ckApplyPageContent = function (values, doc) {
    doc = doc || document; values = values || {};
    window.CK_PAGE_SLOTS.forEach(group => group.slots.forEach(s => {
      const v = values[s.id];
      if (v == null || String(v).trim() === '') return;
      doc.querySelectorAll(s.sel).forEach(el => {
        if (s.type === 'doc') {
          const secs = [...el.querySelectorAll(':scope > .terms-section')];
          const contact = secs.find(x => /^\s*CONTACT/i.test((x.querySelector('h2') || {}).textContent || ''));
          secs.forEach(x => { if (x !== contact) x.remove(); });
          const tmp = doc.createElement('div'); tmp.innerHTML = window.ckRenderDoc(v);
          [...tmp.children].forEach(n => contact ? el.insertBefore(n, contact) : el.appendChild(n));
        } else if (s.type === 'image') {
          el.style.setProperty('background-image', (s.grad ? s.grad + ', ' : '') + cssUrl(v), 'important');
        } else if (s.type === 'heading') {
          el.innerHTML = String(v).split('\n').map(line => line.trim().split(/\s+/).filter(Boolean).map(w => `<span class="t-word">${escHtml(w)}</span>`).join(' ')).join('<br>');
          el.setAttribute('aria-label', String(v).replace(/\s+/g, ' '));
        } else if (s.type === 'multi') {
          el.innerHTML = escHtml(v).replace(/\n/g, '<br>');
        } else {
          el.textContent = v;
        }
      });
    }));
  };
})();
