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
     Pour scroll: progress through the section fills the bottle
     ========================================================= */
  const journey = $('.journey');
  const stream = $('.pour-stream'), water = $('.pour-water'), cap = $('.pour-cap'), label = $('.pour-label');
  const steps = $$('.journey-steps li');
  const level = $('.scroll-level');

  function drawPour(p) {
    const fill = clamp((p - 0.05) / 0.8);
    const y = 610 - fill * 435;                       // water surface inside the 640-unit SVG
    const drain = clamp((p - 0.83) / 0.07);           // tail of the stream falling away
    const top = 62 + (Math.min(y, 600) - 62) * drain;
    const bottom = 62 + (Math.min(y, 600) - 62) * clamp(p / 0.05);
    stream.setAttribute('y', top);
    stream.setAttribute('height', Math.max(0, bottom - top));
    water.setAttribute('transform', `translate(${Math.sin(p * 30) * 60} ${y})`);
    const sealed = clamp((p - 0.9) / 0.07);
    cap.setAttribute('opacity', sealed);
    cap.setAttribute('transform', `translate(0 ${(sealed - 1) * 40})`);
    label.setAttribute('opacity', clamp((p - 0.88) / 0.08));
  }

  let ticking = false;
  function onScroll() {
    ticking = false;
    // Read all layout first, then write, to avoid thrashing.
    const box = journey.getBoundingClientRect();
    const view = innerHeight;
    const pageMax = root.scrollHeight - view;

    level.style.transform = `scaleX(${pageMax > 0 ? clamp(scrollY / pageMax) : 0})`;

    const unpinned = motionOff() || shortScreen.matches;
    const p = unpinned ? 1 : clamp(-(box.top - 68) / (box.height - view + 68));
    drawPour(p);
    const active = Math.min(steps.length - 1, Math.floor(p * steps.length));
    steps.forEach((step, i) => step.classList.toggle('is-active', i === active));
  }
  const queueScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } };
  addEventListener('scroll', queueScroll, { passive: true });
  addEventListener('resize', queueScroll);

  /* =========================================================
     Liquid distortion, part 1: WebGL water behind the hero
     ========================================================= */
  const hero = $('.hero');
  const water3d = (() => {
    const canvas = $('.hero-water');
    const gl = canvas.getContext('webgl', { antialias: false });
    if (!gl) return null; // the CSS gradient on .hero is the fallback

    const vertex = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }';
    const fragment = `
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      uniform vec2 res; uniform float t; uniform vec3 drops[8];

      float caustic(vec2 p) {
        for (int i = 1; i < 4; i++) {
          float f = float(i);
          p += vec2(sin(p.y * f + t * .35), cos(p.x * f + t * .28)) / f;
        }
        return pow(abs(sin(p.x + p.y)), 8.);
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / res;
        float aspect = res.x / res.y;
        vec2 p = vec2(uv.x * aspect, uv.y);
        float wave = 0.; vec2 bend = vec2(0.);
        for (int i = 0; i < 8; i++) {
          float age = t - drops[i].z;
          if (age > 0. && age < 3.) {
            vec2 d = p - vec2(drops[i].x * aspect, drops[i].y);
            float r = length(d);
            float front = r - age * .28;
            float w = sin(front * 80.) * exp(-front * front * 220.) * (1. - age / 3.);
            wave += w;
            bend += d / (r + .001) * w * .04;
          }
        }
        float depth = smoothstep(.3, 1.25, uv.x + (1. - uv.y) * .35);
        vec3 col = mix(vec3(.975, .995, 1.), vec3(.56, .85, .9), depth);
        col += caustic(p * 4. + bend * 8.) * (.07 + .2 * depth);
        col += max(wave, 0.) * .3;
        col -= max(-wave, 0.) * vec3(.22, .1, .07);
        gl_FragColor = vec4(col, 1.);
      }`;

    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { canvas.hidden = true; return null; }
    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, 'res');
    const uTime = gl.getUniformLocation(program, 't');
    const uDrops = gl.getUniformLocation(program, 'drops');
    const drops = new Float32Array(24).fill(-10);
    let next = 0, time = 0;

    const render = dt => {
      time += dt;
      gl.uniform1f(uTime, time);
      gl.uniform3fv(uDrops, drops);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const resize = () => {
      // Rendered below screen resolution: soft water does not need more, and it saves battery.
      canvas.width = Math.round(canvas.clientWidth * 0.75);
      canvas.height = Math.round(canvas.clientHeight * 0.75);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      render(0);
    };
    new ResizeObserver(resize).observe(canvas);

    return {
      render,
      drop(x, y) { drops.set([x, 1 - y, time], next * 3); next = (next + 1) % 8; }
    };
  })();

  /* =========================================================
     Liquid distortion, part 2: SVG filter on the hero bottle
     ========================================================= */
  const bottle = $('.hero-bottle'), bottleArt = $('use', bottle);
  const noise = $('#liquid-noise'), displace = $('#liquid-map');
  let wobble = 0; // 1 = just touched, 0 = still

  const stir = () => {
    if (motionOff()) return;
    wobble = 1;
    bottleArt.setAttribute('filter', 'url(#liquid)');
  };
  bottle.addEventListener('pointerenter', stir);
  bottle.addEventListener('click', stir);

  function updateWobble(dt, now) {
    if (!wobble) return;
    wobble = Math.max(0, wobble - dt / 1.4);
    noise.setAttribute('baseFrequency', `0.01 ${0.05 + Math.sin(now / 160) * 0.015}`);
    displace.setAttribute('scale', wobble * 16);
    if (!wobble) bottleArt.removeAttribute('filter');
  }

  /* =========================================================
     Follow text: cursor orbit in the hero, trailing headline
     ========================================================= */
  const orbit = $('.cursor-orbit');
  const orbitPos = { x: 0, y: 0, tx: 0, ty: 0 };
  let lastDrop = 0;

  const heroPoint = e => {
    const box = hero.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top, w: box.width, h: box.height };
  };
  const heroDrop = e => {
    const p = heroPoint(e);
    if (water3d && !motionOff()) water3d.drop(p.x / p.w, p.y / p.h);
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
  [hero, eco, followLine].forEach(el => watcher.observe(el));

  let previous = performance.now(), frameId = 0;
  function frame(now) {
    const dt = Math.min((now - previous) / 1000, 0.05);
    previous = now;

    if (visible.has(hero)) {
      if (water3d) water3d.render(dt);
      updateWobble(dt, now);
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
      wobble = 0;
      bottleArt.removeAttribute('filter');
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
  stir();
})();
