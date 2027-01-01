/* LipChoice front end. Vanilla JS, no dependencies, no backend. */
(() => {
  'use strict';

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const root = document.documentElement;
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const inr = n => '₹' + n.toLocaleString('en-IN');

  // localStorage can throw (private mode, blocked storage), so every access is guarded.
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* cart lives in memory only */ } }
  };

  root.classList.add('js');
  $('[data-year]').textContent = new Date().getFullYear();

  /* =========================================================
     Motion preference: OS setting or the on-page pause button
     ========================================================= */
  const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const shortScreen = matchMedia('(max-height: 600px)');
  const motionButton = $('[data-motion-toggle]');
  let paused = store.get('lipchoice.paused') === true;
  const motionOff = () => paused || reduceQuery.matches;

  /* =========================================================
     Shop data and cart state
     ========================================================= */
  const CART_KEY = 'lipchoice.cart';
  const FREE_FROM = 300, DELIVERY = 40, MAX_QTY = 99;

  // Product cards in index.html are the single source of truth for names and prices.
  const catalog = new Map($$('.product').map(el => [el.dataset.sku, {
    name: el.dataset.name, size: el.dataset.size, price: Number(el.dataset.price), art: $('svg', el)
  }]));

  const loadCart = () => {
    const saved = store.get(CART_KEY);
    // Ignore unknown products and nonsense quantities from storage.
    return new Map(Object.entries(saved && typeof saved === 'object' ? saved : {})
      .filter(([sku, q]) => catalog.has(sku) && Number.isInteger(q) && q > 0)
      .map(([sku, q]) => [sku, Math.min(q, MAX_QTY)]));
  };
  let cart = loadCart();

  const bill = subtotal => {
    const delivery = subtotal === 0 || subtotal >= FREE_FROM ? 0 : DELIVERY;
    return { subtotal, delivery, total: subtotal + delivery };
  };
  // Self-check for the money rules. Silent unless broken.
  console.assert(bill(0).total === 0 && bill(299).total === 339 && bill(300).total === 300, 'bill() rules changed');

  const totals = () => bill([...cart].reduce((sum, [sku, q]) => sum + catalog.get(sku).price * q, 0));
  const count = () => [...cart.values()].reduce((a, b) => a + b, 0);

  const cartDialog = $('#cart');
  const checkoutDialog = $('#checkout');
  const toast = $('.toast');
  let toastTimer;

  function notify(message) {
    toast.textContent = message;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-on'), 2600);
  }

  function setQty(sku, qty) {
    if (qty <= 0) cart.delete(sku); else cart.set(sku, Math.min(qty, MAX_QTY));
    store.set(CART_KEY, Object.fromEntries(cart));
    renderCart();
  }

  // Product text here comes from our own HTML, never from user input.
  const lineHTML = (sku, q) => {
    const p = catalog.get(sku);
    return `<li class="line" data-sku="${sku}">
      <span class="thumb"></span>
      <div><h3>${p.name}</h3><small>${p.size}, ${inr(p.price)} each</small>
        <div class="qty">
          <button type="button" data-step="-1" aria-label="Decrease ${p.name} quantity" ${q === 1 ? 'disabled' : ''}>−</button>
          <output>${q}</output>
          <button type="button" data-step="1" aria-label="Increase ${p.name} quantity" ${q === MAX_QTY ? 'disabled' : ''}>+</button>
        </div>
      </div>
      <div class="line-end"><strong>${inr(p.price * q)}</strong>
        <button class="link" type="button" data-remove aria-label="Remove ${p.name}">Remove</button></div>
    </li>`;
  };

  function renderCart() {
    const { subtotal, delivery, total } = totals();
    const items = count();

    $('[data-cart-count]').textContent = items;
    $('.cart-empty').hidden = items > 0;
    $('.drawer-foot').hidden = items === 0;

    const list = $('.cart-lines');
    list.innerHTML = [...cart].map(([sku, q]) => lineHTML(sku, q)).join('');
    $$('.line', list).forEach(li => {
      const art = catalog.get(li.dataset.sku).art.cloneNode(true);
      art.setAttribute('aria-hidden', 'true');
      art.removeAttribute('role');
      $('.thumb', li).append(art);
    });

    $$('[data-totals]').forEach(dl => {
      dl.innerHTML = `<div><dt>Subtotal</dt><dd>${inr(subtotal)}</dd></div>
        <div><dt>Delivery</dt><dd>${delivery ? inr(delivery) : 'Free'}</dd></div>
        <div><dt>Total</dt><dd>${inr(total)}</dd></div>`;
    });
    $('.delivery-note').textContent = subtotal >= FREE_FROM
      ? 'You get free delivery.'
      : `Add ${inr(FREE_FROM - subtotal)} more for free delivery.`;
    $('.delivery-bar i').style.transform = `scaleX(${clamp(subtotal / FREE_FROM)})`;

    $('[data-summary]').innerHTML = [...cart].map(([sku, q]) => {
      const p = catalog.get(sku);
      return `<li><span>${q} × ${p.name} (${p.size})</span><span>${inr(p.price * q)}</span></li>`;
    }).join('');
  }

  function addToCart(sku) {
    const qty = cart.get(sku) || 0;
    if (qty >= MAX_QTY) return notify(`You can order up to ${MAX_QTY} of each.`);
    setQty(sku, qty + 1);
    const badge = $('[data-cart-count]');
    badge.classList.remove('bump');
    void badge.offsetWidth; // restart the CSS animation (one deliberate reflow)
    badge.classList.add('bump');
    notify(`${catalog.get(sku).name} added to cart`);
  }

  // Quantity and remove buttons. Focus is restored after the list re-renders.
  $('.cart-lines').addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    const sku = button.closest('.line').dataset.sku;
    const step = Number(button.dataset.step || 0);
    setQty(sku, step ? cart.get(sku) + step : 0);
    $('[data-cart-status]').textContent = cart.has(sku)
      ? `${catalog.get(sku).name}: ${cart.get(sku)}. Total ${inr(totals().total)}.`
      : `${catalog.get(sku).name} removed.`;
    const li = $(`.line[data-sku="${sku}"]`);
    const target = li && ($(`[data-step="${step}"]:not(:disabled)`, li) || $('[data-step]:not(:disabled)', li));
    (target || $('[data-close]', cartDialog)).focus();
  });

  // Keep several open tabs in step.
  addEventListener('storage', e => {
    if (e.key !== CART_KEY && e.key !== null) return;
    cart = loadCart();
    renderCart();
    if (!cart.size && checkoutDialog.open && $('[data-confirmation]').hidden) checkoutDialog.close();
  });

  function openCheckout() {
    if (!cart.size) {
      if (cartDialog.open) cartDialog.close();
      $('#shop').scrollIntoView();
      return notify('Choose a size to start your order');
    }
    if (cartDialog.open) cartDialog.close();
    $('[data-checkout-form]').hidden = false;
    $('[data-confirmation]').hidden = true;
    $('#checkout-title').textContent = 'Checkout';
    renderCart();
    checkoutDialog.showModal();
  }

  /* =========================================================
     Checkout form validation and mock order
     ========================================================= */
  const form = $('#order-form');
  const rules = {
    name:    v => /^[\p{L}\p{M} .'-]{2,60}$/u.test(v) || 'Enter your name using letters, at least 2.',
    phone:   v => /^(\+?91|0)?[6-9]\d{9}$/.test(v.replace(/[\s()-]/g, '')) || 'Enter a 10-digit Indian mobile number.',
    email:   v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || 'Enter an email like name@example.com.',
    address: v => v.length >= 10 || 'Enter house number, street and area.',
    city:    v => v.length >= 2 || 'Enter your city.',
    pin:     v => /^[1-9]\d{5}$/.test(v) || 'Enter a 6-digit PIN code.'
  };

  function validate(input) {
    const result = rules[input.name](input.value.trim());
    const ok = result === true;
    input.setAttribute('aria-invalid', String(!ok));
    $('#e-' + input.name).textContent = ok ? '' : result;
    return ok;
  }

  form.addEventListener('focusout', e => { if (e.target.name && e.target.value) validate(e.target); });
  form.addEventListener('input', e => { if (e.target.getAttribute('aria-invalid') === 'true') validate(e.target); });

  function orderId() {
    const d = new Date();
    const date = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('');
    const rand = crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase().padStart(6, '0').slice(-6);
    return `LC-${date}-${rand}`;
  }

  form.addEventListener('submit', e => {
    e.preventDefault();
    const invalid = Object.keys(rules).map(n => form.elements.namedItem(n)).filter(input => !validate(input));
    if (invalid.length) return invalid[0].focus();
    if (!cart.size) return checkoutDialog.close();

    const data = new FormData(form);
    const field = n => data.get(n).trim();
    // textContent only: these values are typed by the user.
    $('[data-order-id]').textContent = orderId();
    $('[data-order-to]').textContent =
      `Thank you, ${field('name')}. Delivery to ${field('address')}, ${field('city')} ${field('pin')}. ` +
      `Contact: ${field('phone')}, ${field('email')}.`;
    $('[data-order-lines]').innerHTML = $('[data-summary]').innerHTML;
    $('[data-order-total]').textContent = `Pay on delivery: ${inr(totals().total)}`;

    cart.clear();
    store.set(CART_KEY, {});
    renderCart();
    form.reset();
    $$('[aria-invalid]', form).forEach(el => el.removeAttribute('aria-invalid'));

    $('[data-checkout-form]').hidden = true;
    $('[data-confirmation]').hidden = false;
    $('#checkout-title').textContent = 'Thank you';
    checkoutDialog.scrollTop = 0;
    $('[data-confirmation] h3').focus();
  });

  /* =========================================================
     Navigation, dialogs, delegated clicks, button ripple
     ========================================================= */
  const nav = $('#site-nav');
  const menuButton = $('.menu-button');
  const setMenu = open => {
    nav.classList.toggle('is-open', open);
    menuButton.setAttribute('aria-expanded', String(open));
  };
  menuButton.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  nav.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && nav.classList.contains('is-open')) { setMenu(false); menuButton.focus(); }
  });

  // Native <dialog> supplies focus containment, Escape and focus return.
  $$('dialog').forEach(dialog => dialog.addEventListener('click', e => {
    if (e.target === dialog) dialog.close(); // backdrop
  }));

  document.addEventListener('click', e => {
    const t = e.target;
    const btn = t.closest('.btn');
    if (btn && !motionOff()) {
      const box = btn.getBoundingClientRect();
      const ring = document.createElement('span');
      ring.className = 'ripple';
      ring.setAttribute('aria-hidden', 'true');
      // Keyboard activation has no pointer position, so start at the centre.
      ring.style.left = (e.detail ? e.clientX - box.left : box.width / 2) + 'px';
      ring.style.top = (e.detail ? e.clientY - box.top : box.height / 2) + 'px';
      btn.append(ring);
      ring.addEventListener('animationend', () => ring.remove());
    }

    if (t.closest('[data-add]')) addToCart(t.closest('.product').dataset.sku);
    else if (t.closest('[data-open-cart]')) { setMenu(false); renderCart(); cartDialog.showModal(); }
    else if (t.closest('[data-order-now], [data-checkout]')) openCheckout();
    else if (t.closest('[data-browse]')) { cartDialog.close(); $('#shop').scrollIntoView(); }
    else if (t.closest('[data-close]')) t.closest('dialog').close();
    else if (t.closest('[data-legal]')) {
      e.preventDefault();
      const template = $('#legal-' + t.closest('[data-legal]').dataset.legal);
      $('#legal-title').textContent = template.dataset.title;
      $('.legal-body').replaceChildren(template.content.cloneNode(true));
      $('#legal').showModal();
    }
  });

  /* =========================================================
     Scroll reveal
     ========================================================= */
  const revealer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    entry.target.classList.add('is-in');
    revealer.unobserve(entry.target);
  }), { threshold: 0.12 });
  $$('.reveal').forEach(el => revealer.observe(el));

  /* =========================================================
     Scroll position: progress bar and pour progress
     ========================================================= */
  const level = $('.scroll-level');
  let ticking = false;
  function onScroll() {
    ticking = false;
    // Read all layout first, then write, to avoid thrashing.
    const box = hero.getBoundingClientRect();
    const view = innerHeight;
    const pageMax = root.scrollHeight - view;

    level.style.transform = `scaleX(${pageMax > 0 ? clamp(scrollY / pageMax) : 0})`;

    const unpinned = motionOff() || shortScreen.matches;
    setPour(unpinned ? 1 : clamp((68 - box.top) / (box.height - view + 68)));

    const tideBox = tide.getBoundingClientRect();
    tideP = clamp((68 - tideBox.top) / (tideBox.height - view + 68));
    cue.classList.toggle('is-hidden', tideP > 0.02);
    slosh = Math.min(30, slosh + Math.abs(scrollY - lastY) * 0.12); // faster scroll, rougher water
    lastY = scrollY;

    if (motionOff()) { renderHero(); drawTide(0); } // no animation loop, so draw still frames here
  }
  const queueScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } };
  addEventListener('scroll', queueScroll, { passive: true });
  addEventListener('resize', queueScroll);

  /* =========================================================
     Hero tide: each pour is a scene clipped to a moving water surface
     ========================================================= */
  const tide = $('.tide'), tideStage = $('.tide-stage');
  const pools = $$('.scene[data-pour]'), backs = $$('.wave-back');
  const crest = $('.crest path'), tideGauge = $('.tide-gauge'), tideTag = $('.tide-gauge output');
  const cue = $('.scroll-cue');
  const POURS = [[0.04, 0.28], [0.36, 0.62], [0.7, 0.94]]; // scroll range of each pour
  let tideP = 0, slosh = 0, lastY = scrollY, tideW = 0, tideH = 0;
  const bump = { x: 0, height: 0 };                         // where the pointer disturbs the surface

  function surface(base, amp, time) {
    const points = [];
    for (let i = 0; i <= 48; i++) {
      const x = tideW * i / 48;
      const near = Math.exp(-(((x - bump.x) / 90) ** 2));
      const y = base + amp * Math.sin(x * 0.0085 + time * 1.7) + amp * 0.55 * Math.sin(x * 0.021 - time * 2.6)
        + bump.height * near * Math.sin(time * 9);
      points.push(`${x.toFixed(1)}px ${y.toFixed(1)}px`);
    }
    return points;
  }
  const below = points => `polygon(${points.join(',')},${tideW}px ${tideH}px,0px ${tideH}px)`;

  function drawTide(time) {
    const flat = motionOff() || shortScreen.matches;
    let line = '', level = tideH, amount = 0;
    pools.forEach((pool, i) => {
      const [from, to] = POURS[i];
      let fill = clamp((tideP - from) / (to - from));
      if (i === 0) fill = 0.1 + fill * 0.9;                 // a shallow pool waits at the bottom
      if (flat || !fill) {
        pool.style.clipPath = backs[i].style.clipPath = flat ? 'none' : 'inset(100% 0 0 0)';
        return;
      }
      const y = tideH - fill * (tideH + 80);                // overshoot so a full pour covers the screen
      const amp = 6 + slosh;
      const front = surface(y, amp, time + i * 2);
      pool.style.clipPath = below(front);
      backs[i].style.clipPath = below(surface(y - 20, amp * 1.25, -time * 0.8 + i));
      level = y; amount = fill;
      line = fill < 1 ? 'M' + front.join(' L').replace(/px/g, '') : '';
    });
    crest.setAttribute('d', line);
    tideTag.textContent = `${Math.round(amount * 100) * 10} ml`;
    tideGauge.style.setProperty('--level', `${clamp(level, 14, tideH - 14)}px`);
  }

  new ResizeObserver(() => {
    tideW = tideStage.clientWidth;
    tideH = tideStage.clientHeight;
    drawTide(0);
  }).observe(tideStage);
  tideStage.addEventListener('pointermove', e => {
    if (motionOff()) return;
    bump.x = e.clientX - tideStage.getBoundingClientRect().left;
    bump.height = 16;
  });

  /* =========================================================
     Realistic bottle and water, drawn by one WebGL shader.
     Used for the scroll-pour hero and for the product photos.
     ========================================================= */
  const SHADER = `
    precision highp float;
    uniform vec2 res;
    uniform vec3 box;            // bottle centre x, base y, height (canvas pixels)
    uniform vec4 state;          // fill, stream head, stream tail, cap
    uniform float t, solo;       // solo = product photo on a transparent background
    uniform sampler2D label;
    uniform vec3 drops[8];

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
    }
    float caustic(vec2 p) {
      for (int i = 1; i < 4; i++) { float f = float(i); p += vec2(sin(p.y * f + t * .6), cos(p.x * f + t * .5)) / f; }
      return pow(abs(sin(p.x + p.y)), 8.);
    }
    float rib(float y, float at) { float d = (y - at) / .009; return exp(-d * d); }

    // Silhouette of a 1 litre PET bottle: radius at height y (bottle height = 1)
    float radius(float y) {
      if (y < 0. || y > .958) return 0.;
      float r = .135;
      if (y < .055) { float k = 1. - y / .055; r -= .03 * k * k; }
      r -= .003 * (step(.255, y) - step(.505, y));
      r -= .0065 * (rib(y, .085) + rib(y, .13) + rib(y, .175) + rib(y, .225) + rib(y, .535) + rib(y, .585));
      if (y > .63) {
        float s = clamp((y - .63) / .21, 0., 1.);
        r = .043 + .092 * mix(1. - s * s, 1. - s * s * (3. - 2. * s), .5);
      }
      if (y > .895 && y < .913) r = .058;
      else if (y > .913) r = .044 + .0035 * sin(y * 560.);
      return r;
    }

    vec3 backdrop(vec2 uv) {
      vec2 q = (uv * res - vec2(box.x, box.y + box.z * .48)) / box.z;
      if (solo > .5) return mix(vec3(.015, .09, .15), vec3(.04, .2, .29), clamp(q.y + .5, 0., 1.));
      vec3 c = mix(vec3(.008, .05, .09), vec3(.012, .11, .175), uv.y);
      vec2 g = q * vec2(1.6, 1.);
      c += vec3(.04, .3, .4) * exp(-dot(g, g) * 2.4);
      c += vec3(.02, .1, .13) * pow(.5 + .5 * sin(uv.x * res.x / res.y * 8. + uv.y * 3. + t * .2), 6.) * uv.y;
      c += vec3(.05, .22, .26) * caustic(q * vec2(5., 11.)) * smoothstep(-.3, -.6, q.y);
      return c;
    }

    float level() { return .022 + state.x * .79; }
    float pouring() { return state.y * (1. - state.z); }

    // The falling stream. Returns colour and coverage.
    vec4 stream(vec2 p, vec2 uv) {
      float top = (res.y - box.y) / box.z + .02, end = level();
      float lo = mix(top, end, state.y), hi = mix(top, end, state.z);
      if (p.y < lo || p.y > hi) return vec4(0.);
      float x = p.x - .0035 * sin(p.y * 31. + t * 19.) * smoothstep(1.3, end, p.y);
      float w = .0105 + .007 * smoothstep(end, 1.35, p.y) + .003 * (noise(vec2(p.y * 24. + t * 17., 1.)) - .5);
      float s = x / w, a = smoothstep(1.12, .82, abs(s));
      if (a <= 0.) return vec4(0.);
      vec3 c = backdrop(uv - vec2(s * .03, 0.)) * .8;
      c += vec3(.45, .8, .9) * (.16 + .55 * pow(min(abs(s), 1.), 3.) + .42 * noise(vec2(s * 2.5, p.y * 11. + t * 21.)));
      c += vec3(.8) * exp(-pow((s + .45) * 6., 2.));
      return vec4(c, a);
    }

    vec4 bottle(vec2 p, vec2 uv) {
      float x = p.x, y = p.y, px = 1.2 / box.z;
      float r = radius(y);
      float feet = .011 * (1. - abs(sin(x * 34.)));      // petaloid base
      float cover = smoothstep(r + px, r - px, abs(x)) * step(feet, y);
      if (cover <= 0.) return vec4(0.);
      float s = clamp(x / r, -.999, .999), nz = sqrt(1. - s * s);
      float slope = clamp((radius(y + .004) - radius(y - .004)) / .008, -1.5, 1.5);
      if (y > .945 || abs(y - .904) < .014) slope = 0.;

      vec3 col = backdrop(uv + vec2(-s * .012, slope * .006)) * 1.06 + vec3(.008, .025, .03);

      float lev = level(), pour = pouring();
      float ri = r * .968, rl = radius(lev) * .968;
      if (state.x > .001 && abs(x) < ri) {
        float wave = pour * (.0055 * sin(x * 95. + t * 11.) + .004 * sin(x * 51. - t * 14.)) + .0012 * sin(x * 33. + t * 2.2);
        float ey = .17 * sqrt(max(rl * rl - x * x, 0.));
        float front = lev - ey + wave, back = lev + ey + wave;
        if (y < front) {
          vec3 w = backdrop(uv + vec2(-s * r * .95 * box.z / res.x, slope * .035));   // lens effect
          w = mix(w, w * vec3(.5, .9, 1.) + vec3(.012, .13, .19), nz);
          w += vec3(.02, .17, .23) * nz * (.4 + y);
          w += vec3(.45, .92, 1.) * pow(abs(s), 8.) * .6;                            // bright inner wall
          w *= 1. - .3 * exp(-pow((abs(s) - .8) * 11., 2.));
          w += vec3(.3, .8, .9) * caustic(vec2(x * 24., y * 15.)) * (.07 + .1 * pour);
          float depth = front - y;
          float foam = exp(-x * x / (.0011 + depth * .018)) * exp(-depth * 11.) * pour;
          w += vec3(.75, .93, .97) * foam * smoothstep(.3, 1.05, .65 * noise(vec2(x * 95. + y * 40., y * 95. - x * 40. - t * 7.)) + .45 * noise(vec2(x * 190. - y * 90., y * 190. + x * 90. - t * 13.)) + foam * .35);
          vec2 g = vec2(x * 46., y * 46. - t * 2.3), id = floor(g);
          vec2 f = fract(g) - .5 - (vec2(hash(id), hash(id + 7.)) - .5) * .5;
          float br = .05 + .12 * hash(id + 3.);
          if (hash(id + 11.) > .9 - .12 * pour) w += vec3(.55, .9, 1.) * smoothstep(.04, 0., abs(length(f) - br)) * .8;
          col = w;
        } else if (y < back) {
          float k = (y - front) / max(back - front, .001);
          vec3 w = mix(vec3(.08, .38, .5), vec3(.6, .92, .98), k * k);
          float d = length(vec2(x, (y - lev - wave) / .17));
          w += vec3(.5) * sin(d * 300. - t * 17.) * exp(-d * 26.) * pour;
          w += vec3(.8, .95, 1.) * exp(-d * d * 1500.) * pour;
          col = mix(col, w, .82);
        }
        col += vec3(.75, .97, 1.) * exp(-abs(y - front) / (px * 1.6)) * .7;           // meniscus
      }

      vec4 jet = stream(p, uv);
      if (y > lev) col = mix(col, jet.rgb, jet.a * .95);

      // Plastic shell: fresnel edge and studio soft-box reflections
      float fres = pow(1. - nz, 3.);
      col = mix(col, vec3(.55, .86, .95), fres * .6);
      col *= 1. - .35 * smoothstep(.96, 1., abs(s));
      float shine = .42 * exp(-pow((s + .66) * 15., 2.)) + .16 * exp(-pow((s + .47) * 38., 2.))
                  + .3 * exp(-pow((s - .74) * 24., 2.)) + .06 * exp(-pow((s - .2) * 5., 2.));
      col += vec3(.85, .96, 1.) * shine * (.8 + .2 * noise(vec2(3., y * 30.)));
      col += vec3(.6, .85, .95) * max(slope, 0.) * .2 * (.4 + nz);
      col -= .05 * max(-slope, 0.);

      if (y > .255 && y < .505) {
        vec3 ink = texture2D(label, vec2(asin(s) / 3.14159 + .5, (y - .255) / .25), -.6).rgb;
        col = ink * (.36 + .68 * nz - .1 * s) + vec3(shine * .28);
        col *= 1. - .25 * (exp(-(y - .255) / .004) + exp(-(.505 - y) / .004));
      } else if (y < lev && y < .86) {
        // Condensation beads where the bottle holds cold water
        vec2 g = vec2(asin(s) * r * 62., y * 62.), id = floor(g);
        vec2 f = fract(g) - .5 - (vec2(hash(id + 1.), hash(id + 5.)) - .5) * .55;
        float br = .07 + .2 * pow(hash(id + 9.), 3.);
        if (hash(id + 13.) > .6) {
          float bead = smoothstep(br, br - .08, length(f)) * min(state.x * 2.5, 1.);
          col *= 1. - .3 * bead * smoothstep(-br, br, -f.y);
          col += vec3(.9, .98, 1.) * bead * (smoothstep(br * .45, 0., length(f - vec2(-.35, .35) * br)) * .9
                 + .2 * smoothstep(0., br, -f.y));
        }
      }
      return vec4(col, cover);
    }

    vec4 capLayer(vec2 p) {
      if (state.w <= 0.) return vec4(0.);
      float x = p.x, y = p.y - (1. - state.w) * .13, px = 1.2 / box.z;
      float ring = step(.916, y) * step(y, .93), body = step(.934, y) * step(y, .996);
      float w = ring > .5 ? .053 : .056;
      float a = smoothstep(w + px, w - px, abs(x)) * max(ring, body) * min(state.w * 3., 1.);
      if (a <= 0.) return vec4(0.);
      float s = clamp(x / w, -.999, .999), nz = sqrt(1. - s * s);
      float ridge = y < .984 ? .84 + .16 * smoothstep(-.3, .3, sin(asin(s) * 46.)) : 1.08;
      vec3 c = vec3(.06, .34, .48) * (.34 + .74 * nz) * mix(1., ridge, body);
      c += vec3(.36, .75, .92) * exp(-pow((s + .55) * 9., 2.));
      return vec4(c, a);
    }

    void main() {
      vec2 f = gl_FragCoord.xy, uv = f / res, p = (f - box.xy) / box.z;
      if (solo > .5) {
        vec4 b = bottle(p, uv), c = capLayer(p);
        float a = c.a + b.a * (1. - c.a);
        gl_FragColor = vec4(c.rgb * c.a + b.rgb * b.a * (1. - c.a), a);
        return;
      }
      // Pond ripples from the pointer bend the light behind the bottle
      vec2 bend = vec2(0.); float glint = 0.;
      for (int i = 0; i < 8; i++) {
        float age = t - drops[i].z;
        if (age > 0. && age < 3.) {
          vec2 d = (f - drops[i].xy * res) / res.y;
          float front = length(d) - age * .28;
          float w = sin(front * 85.) * exp(-front * front * 240.) * (1. - age / 3.);
          bend += normalize(d + .0001) * w * .025; glint += max(w, 0.);
        }
      }
      vec3 col = backdrop(uv + bend) + vec3(.1, .35, .4) * glint;

      vec4 jet = stream(p, uv);
      col = mix(col, jet.rgb, jet.a);

      // Floor: shadow and mirror image
      if (p.y < 0.) {
        vec4 m = bottle(vec2(p.x + .004 * sin(p.y * 220. + t * 2.) * min(-p.y * 9., 1.), -p.y), uv);
        col *= 1. - .5 * exp(-pow(p.x / .16, 2.) - pow(p.y / .022, 2.));
        col = mix(col, m.rgb, m.a * .3 * max(1. + p.y * 4.5, 0.));
      }
      vec4 b = bottle(p, uv);
      col = mix(col, b.rgb, b.a);
      vec4 c = capLayer(p);
      col = mix(col, c.rgb, c.a);
      col += (hash(f) - .5) / 255.;   // dither away gradient banding
      gl_FragColor = vec4(col, 1.);
    }`;

  // The wrap-around label, painted on a 2D canvas and used as a texture
  function paintLabel(size) {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    const g = c.getContext('2d');
    const serif = 'Marcellus, "Palatino Linotype", Georgia, serif';
    const sans = 'Manrope, "Segoe UI", system-ui, sans-serif';
    g.fillStyle = '#f8fcfc'; g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#0b5575'; g.fillRect(0, 14, 1024, 12);
    g.textAlign = 'center';
    g.fillStyle = '#35c4d6';
    g.beginPath(); g.moveTo(512, 44); g.bezierCurveTo(530, 72, 546, 88, 546, 104);
    g.arc(512, 104, 34, 0, Math.PI); g.bezierCurveTo(478, 88, 494, 72, 512, 44); g.fill();
    g.fillStyle = '#05263d';
    g.save(); g.translate(512, 0); g.scale(1.18, 1); // the cylinder wrap narrows the artwork
    g.font = `128px ${serif}`; g.fillText('LipChoice', 0, 262, 580);
    g.font = `700 38px ${sans}`; g.fillText('Packaged drinking water', 0, 328);
    g.restore();
    g.fillStyle = '#07728f';
    g.beginPath(); g.moveTo(0, 392);
    g.bezierCurveTo(200, 330, 320, 440, 512, 396); g.bezierCurveTo(720, 348, 850, 440, 1024, 380);
    g.lineTo(1024, 512); g.lineTo(0, 512); g.fill();
    g.fillStyle = '#fff';
    g.font = `700 44px ${sans}`; g.fillText(size, 512, 450);
    g.font = `500 26px ${sans}`; g.fillText('Ok Beverages Pvt Ltd', 512, 490);
    return c;
  }

  function createBottle(canvas) {
    const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: true });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }'], [gl.FRAGMENT_SHADER, SHADER]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const u = name => gl.getUniformLocation(program, name);
    const uRes = u('res'), uBox = u('box'), uState = u('state'), uTime = u('t'), uSolo = u('solo'), uDrops = u('drops');

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    for (const [key, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR]]) {
      gl.texParameteri(gl.TEXTURE_2D, key, value);
    }

    return {
      label(size) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintLabel(size)); gl.generateMipmap(gl.TEXTURE_2D); },
      draw({ box, state, time = 0, solo = false, drops }) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform3fv(uBox, box);
        gl.uniform4fv(uState, state);
        gl.uniform1f(uTime, time);
        gl.uniform1f(uSolo, solo ? 1 : 0);
        if (drops) gl.uniform3fv(uDrops, drops);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
  }

  /* =========================================================
     Scroll-pour hero
     ========================================================= */
  const hero = $('.hero'), heroStage = $('.hero-stage'), slot = $('.bottle-slot');
  const heroCanvas = $('.hero-canvas'), gauge = $('.gauge'), readout = $('.gauge output');
  const steps = $$('.journey-steps li');
  const water = createBottle(heroCanvas);
  hero.classList.toggle('no-webgl', !water);

  const drops = new Float32Array(24).fill(-10);
  let nextDrop = 0, clock = 0;
  let pour = [0, 0, 0, 0];             // fill, stream head, stream tail, cap
  let bottleBox = [0, 0, 1], scale = 1;

  const renderHero = () => water && water.draw({ box: bottleBox, state: pour, time: clock, drops });

  function layoutHero() {
    const outer = heroStage.getBoundingClientRect(), inner = slot.getBoundingClientRect();
    const height = Math.min(inner.height * 0.94, inner.width / 0.29);
    const base = inner.bottom - outer.top - inner.height * 0.05;   // px from stage top
    const centre = inner.left - outer.left + inner.width / 2;
    // Capped resolution keeps phones smooth.
    scale = Math.min(devicePixelRatio || 1, 1.5);
    heroCanvas.width = Math.round(outer.width * scale);
    heroCanvas.height = Math.round(outer.height * scale);
    bottleBox = [centre * scale, (outer.height - base) * scale, height * scale];
    gauge.style.cssText = `left:${centre + height * 0.17}px;top:${base - height}px;height:${height}px`;
    renderHero();
  }
  if (water) {
    water.label('1 L');
    // Repaint once the web fonts arrive
    document.fonts.ready.then(() => { water.label('1 L'); renderHero(); paintProducts(); });
  }
  new ResizeObserver(layoutHero).observe(heroStage);

  function setPour(p) {
    pour = [clamp((p - 0.04) / 0.78), clamp(p / 0.04), clamp((p - 0.82) / 0.05), clamp((p - 0.88) / 0.08)];
    readout.textContent = `${Math.round(pour[0] * 100) * 10} ml`;
    const active = Math.min(steps.length - 1, Math.floor(p * steps.length));
    steps.forEach((step, i) => step.classList.toggle('is-active', i === active));
  }

  /* Product photos: render the same bottle once and drop it into the product cards */
  function paintProducts() {
    const canvas = document.createElement('canvas');
    canvas.width = 300; canvas.height = 900;
    const studio = createBottle(canvas);
    if (!studio) return; // the drawn SVG bottles stay
    for (const [size, skus] of [['500 ml', ['LC-500', 'LC-500x24']], ['1 L', ['LC-1000', 'LC-1000x12']]]) {
      studio.label(size);
      studio.draw({ box: [150, 6, 888], state: [1, 1, 1, 1], solo: true });
      const src = canvas.toDataURL();
      skus.forEach(sku => $$(`.product[data-sku="${sku}"] use, .product[data-sku="${sku}"] image`).forEach(old => {
        const image = document.createElementNS('http://www.w3.org/2000/svg', 'image');
        for (const name of ['x', 'y', 'width', 'height']) image.setAttribute(name, old.getAttribute(name));
        image.setAttribute('href', src);
        old.replaceWith(image);
      }));
    }
    renderCart();
  }

  /* =========================================================
     Follow text: cursor orbit in the hero, trailing headline
     ========================================================= */
  const orbit = $('.cursor-orbit');
  const orbitPos = { x: 0, y: 0, tx: 0, ty: 0 };
  let lastDrop = 0;

  const heroPoint = e => {
    const box = heroStage.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top, w: box.width, h: box.height };
  };
  const heroDrop = e => {
    const p = heroPoint(e);
    if (motionOff()) return;
    drops.set([p.x / p.w, 1 - p.y / p.h, clock], nextDrop * 3);
    nextDrop = (nextDrop + 1) % 8;
  };
  hero.addEventListener('pointerdown', heroDrop);
  hero.addEventListener('pointermove', e => {
    if (motionOff()) return;
    const now = performance.now();
    if (now - lastDrop > 260) { lastDrop = now; heroDrop(e); }
    if (e.pointerType !== 'mouse') return;
    const p = heroPoint(e);
    orbitPos.tx = p.x - 70;
    orbitPos.ty = p.y - 70;
    if (!orbit.classList.contains('is-on')) { orbitPos.x = orbitPos.tx; orbitPos.y = orbitPos.ty; }
    orbit.classList.add('is-on');
  });
  hero.addEventListener('pointerleave', () => orbit.classList.remove('is-on'));

  const followLine = $('[data-follow]');
  followLine.setAttribute('aria-label', followLine.textContent);
  const followLetters = [...followLine.textContent].map(ch => {
    const span = document.createElement('span');
    span.textContent = ch;
    span.setAttribute('aria-hidden', 'true');
    return { span, x: 0, y: 0 };
  });
  followLine.replaceChildren(...followLetters.map(l => l.span));

  let pointerX = 0, pointerY = 0; // -1..1 from the viewport centre
  addEventListener('pointermove', e => {
    pointerX = e.clientX / innerWidth * 2 - 1;
    pointerY = e.clientY / innerHeight * 2 - 1;
  }, { passive: true });

  /* =========================================================
     Pond ripple: 2D canvas rings on the sustainability section
     ========================================================= */
  const eco = $('.eco'), pond = $('.pond'), pondCtx = pond.getContext('2d');
  let rings = [], pondSize = { w: 0, h: 0 }, ambient = 0, lastRing = 0;

  new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    pondSize = { w: pond.clientWidth, h: pond.clientHeight };
    pond.width = pondSize.w * ratio;
    pond.height = pondSize.h * ratio;
    pondCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }).observe(pond);

  const addRing = (x, y, strength = 1) => {
    if (motionOff()) return;
    rings.push({ x, y, age: 0, strength });
    if (rings.length > 30) rings.shift();
  };
  const ringFromEvent = (e, strength) => {
    const box = pond.getBoundingClientRect();
    addRing(e.clientX - box.left, e.clientY - box.top, strength);
  };
  eco.addEventListener('pointerdown', e => ringFromEvent(e, 1.4));
  eco.addEventListener('pointermove', e => {
    if (performance.now() - lastRing > 180) { lastRing = performance.now(); ringFromEvent(e, 0.6); }
  });
  $('[data-drop]').addEventListener('click', () => addRing(pondSize.w * (0.3 + Math.random() * 0.4), pondSize.h * (0.3 + Math.random() * 0.4), 1.8));

  function drawPond(dt) {
    ambient += dt;
    if (ambient > 1.8) { ambient = 0; addRing(Math.random() * pondSize.w, Math.random() * pondSize.h, 0.8); }
    pondCtx.clearRect(0, 0, pondSize.w, pondSize.h);
    rings = rings.filter(r => (r.age += dt) < 3.2);
    for (const r of rings) {
      for (let i = 0; i < 3; i++) {
        const radius = (r.age - i * 0.28) * 70 * r.strength;
        if (radius <= 0) continue;
        pondCtx.strokeStyle = `rgba(200, 244, 250, ${(1 - r.age / 3.2) * (0.45 - i * 0.12)})`;
        pondCtx.lineWidth = 2;
        pondCtx.beginPath();
        pondCtx.ellipse(r.x, r.y, radius, radius * 0.42, 0, 0, Math.PI * 2);
        pondCtx.stroke();
      }
    }
  }

  /* =========================================================
     Letter portal: letters fall into the ring, a new word emerges
     ========================================================= */
  const words = [
    ['LipChoice', 'Bottled by Ok Beverages Pvt Ltd.'],
    ['Purity', 'Filtered in stages and checked batch by batch.'],
    ['Balance', 'Calcium and magnesium for a soft, rounded taste.'],
    ['Source', 'Drawn from protected groundwater.']
  ];
  const stage = $('.portal-stage'), ringEl = $('.portal-ring'), wordEl = $('.portal-word'), caption = $('.portal-caption');
  let wordIndex = 0, portalBusy = false, portalTimer;

  const setLetters = word => {
    wordEl.replaceChildren(...[...word].map(ch => {
      const span = document.createElement('span');
      span.textContent = ch;
      return span;
    }));
    return [...wordEl.children];
  };

  // Each letter's journey between its place and the centre of the ring.
  const animateLetters = (letters, entering) => {
    const middle = wordEl.offsetWidth / 2;
    const offsets = letters.map(s => middle - s.offsetLeft - s.offsetWidth / 2);
    return Promise.all(letters.map((span, i) => {
      const frames = [
        { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
        { transform: `translate(${offsets[i] / 2}px, ${i % 2 ? -45 : 45}px) rotate(${i % 2 ? 90 : -90}deg) scale(.6)`, opacity: .7 },
        { transform: `translate(${offsets[i]}px, 0) rotate(${i % 2 ? 200 : -200}deg) scale(0)`, opacity: 0 }
      ];
      return span.animate(entering ? frames.reverse() : frames, {
        duration: 650, delay: i * 45, fill: 'both', easing: 'cubic-bezier(.6, 0, .3, 1)'
      }).finished;
    }));
  };

  async function nextWord() {
    if (portalBusy || motionOff()) return;
    portalBusy = true;
    try {
      ringEl.classList.toggle('is-open');
      await animateLetters([...wordEl.children], false);
      wordIndex = (wordIndex + 1) % words.length;
      caption.textContent = words[wordIndex][1];
      await animateLetters(setLetters(words[wordIndex][0]), true);
    } finally {
      portalBusy = false;
    }
  }
  setLetters(words[0][0]);
  stage.addEventListener('click', nextWord);

  /* =========================================================
     Visibility tracking and one shared animation frame loop
     ========================================================= */
  const visible = new Set();
  new IntersectionObserver(entries => entries.forEach(entry => {
    visible[entry.isIntersecting ? 'add' : 'delete'](entry.target);
    if (entry.target !== stage) return;
    clearInterval(portalTimer);
    if (entry.isIntersecting) {
      if (!motionOff() && !portalBusy) animateLetters([...wordEl.children], true).catch(() => {});
      portalTimer = setInterval(() => { if (!document.hidden) nextWord(); }, 3600);
    }
  })).observe(stage);
  const watcher = new IntersectionObserver(entries => entries.forEach(entry => {
    visible[entry.isIntersecting ? 'add' : 'delete'](entry.target);
  }));
  [tide, hero, eco, followLine].forEach(el => watcher.observe(el));

  let previous = performance.now(), frameId = 0;
  function frame(now) {
    const dt = Math.min((now - previous) / 1000, 0.05);
    previous = now;

    if (visible.has(tide)) {
      slosh *= 0.95;
      bump.height *= 0.95;
      drawTide(now / 1000);
    }
    if (visible.has(hero)) {
      clock += dt;
      renderHero();
      orbitPos.x += (orbitPos.tx - orbitPos.x) * 0.12;
      orbitPos.y += (orbitPos.ty - orbitPos.y) * 0.12;
      orbit.style.transform = `translate3d(${orbitPos.x}px, ${orbitPos.y}px, 0)`;
    }
    if (visible.has(eco)) drawPond(dt);
    if (visible.has(followLine)) {
      followLetters.forEach((letter, i) => {
        const ease = 0.14 - i * 0.008;               // later letters lag behind
        letter.x += (pointerX * 36 - letter.x) * ease;
        letter.y += (pointerY * 18 + Math.sin(now / 600 + i * 0.5) * 4 - letter.y) * ease;
        letter.span.style.transform = `translate3d(${letter.x}px, ${letter.y}px, 0)`;
      });
    }
    frameId = requestAnimationFrame(frame);
  }

  function applyMotion() {
    const off = motionOff();
    root.classList.toggle('motion-off', off);
    motionButton.hidden = reduceQuery.matches; // already honoured by the OS setting
    motionButton.textContent = paused ? 'Play animations' : 'Pause animations';
    motionButton.setAttribute('aria-pressed', String(paused));
    cancelAnimationFrame(frameId);
    if (off) {
      rings = [];
      pondCtx.clearRect(0, 0, pondSize.w, pondSize.h);
      followLetters.forEach(l => { l.span.style.transform = ''; l.x = l.y = 0; });
      wordEl.getAnimations({ subtree: true }).forEach(a => a.cancel());
    } else {
      previous = performance.now();
      frameId = requestAnimationFrame(frame);
    }
    queueScroll();
  }

  motionButton.addEventListener('click', () => {
    paused = !paused;
    store.set('lipchoice.paused', paused);
    applyMotion();
  });
  reduceQuery.addEventListener('change', applyMotion);
  shortScreen.addEventListener('change', queueScroll);

  renderCart();
  applyMotion();
})();
