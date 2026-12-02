/* Diwyanjali Jayasooriya — portfolio interactions
   - Hero: triangular terrain mesh with water agents that follow the slope,
     coloured by speed (a nod to the flood ABM research). Cursor = rain.
   - Word-by-word headline reveals, triangular card wipes, counters,
     magnetic buttons, tilt + spotlight cards, scroll-linked timeline,
     and a Motion on/off toggle that is remembered per visitor. */
(() => {
  const root = document.documentElement;
  root.classList.add("js");

  /* ---------------- Motion preference ---------------- */
  const osReduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stored = null;
  try { stored = localStorage.getItem("motion"); } catch (e) {}
  let motion = stored ? stored === "on" : !osReduce;
  const toggle = document.getElementById("motion");
  function applyMotion() {
    root.classList.toggle("no-motion", !motion);
    if (toggle) {
      toggle.setAttribute("aria-pressed", String(motion));
      toggle.querySelector(".lbl").textContent = motion ? "Motion on" : "Motion off";
    }
  }
  applyMotion();
  toggle?.addEventListener("click", () => {
    motion = !motion;
    try { localStorage.setItem("motion", motion ? "on" : "off"); } catch (e) {}
    applyMotion();
    if (!motion) revealAll();
  });

  /* ---------------- Split headings into words ---------------- */
  function split(el) {
    let i = 0;
    const walk = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const parts = n.textContent.split(/(\s+)/);
          const frag = document.createDocumentFragment();
          parts.forEach((p) => {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(" ")); return; }
            const w = document.createElement("span"); w.className = "w";
            const inner = document.createElement("span"); inner.textContent = p; inner.style.setProperty("--i", i++);
            w.appendChild(inner); frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(el);
  }
  document.querySelectorAll("[data-split]").forEach(split);
  const heroTitle = document.querySelector('[data-split="hero"]');
  requestAnimationFrame(() => requestAnimationFrame(() => heroTitle?.classList.add("go")));

  /* ---------------- Hero terrain + agents ---------------- */
  const riverY = (u) => 0.58 + 0.08 * Math.sin(u * 6.0 + 0.4) + 0.035 * Math.sin(u * 13.0);
  const height = (u, v) => {
    const d = v - riverY(u);
    return 0.9 * Math.abs(d) - 0.3 * u - 0.32 * Math.exp(-(d * d) / 0.005)
      + 0.06 * Math.sin(u * 9 + 1.3) * Math.cos(v * 7 - 0.6) + 0.03 * Math.sin(u * 23 + v * 17);
  };
  const hero = document.querySelector(".hero");
  const meshCv = document.getElementById("mesh");
  const agCv = document.getElementById("agents");
  const mix = (a, b, t) => a.map((x, k) => Math.round(x + (b[k] - x) * t));

  if (hero && meshCv && agCv) {
    const mctx = meshCv.getContext("2d"), actx = agCv.getContext("2d");
    let W = 0, H = 0, DPR = 1;
    const LOW = [20, 16, 28], HIGH = [44, 37, 60], WATER = [112, 84, 168];

    function drawMesh() {
      const step = Math.max(58, Math.min(W, H) / 10);
      const cols = Math.ceil(W / step) + 2, rows = Math.ceil(H / step) + 2;
      let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const pts = [];
      for (let r = 0; r < rows; r++) { pts.push([]); for (let c = 0; c < cols; c++) {
        const jx = r === 0 || r === rows - 1 ? 0 : (rnd() - .5) * step * .7;
        const jy = c === 0 || c === cols - 1 ? 0 : (rnd() - .5) * step * .7;
        pts[r].push([(c - .5) * step + jx, (r - .5) * step + jy]);
      } }
      let hmin = Infinity, hmax = -Infinity;
      for (let a = 0; a <= 40; a++) for (let b = 0; b <= 40; b++) { const h = height(a / 40, b / 40); hmin = Math.min(hmin, h); hmax = Math.max(hmax, h); }
      mctx.setTransform(DPR, 0, 0, DPR, 0, 0); mctx.clearRect(0, 0, W, H); mctx.lineWidth = 1;
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
        const A = pts[r][c], B = pts[r][c + 1], D = pts[r + 1][c], E = pts[r + 1][c + 1];
        const tris = (r + c) % 2 ? [[A, B, E], [A, E, D]] : [[A, B, D], [B, E, D]];
        for (const t of tris) {
          const cx = (t[0][0] + t[1][0] + t[2][0]) / 3 / W, cy = (t[0][1] + t[1][1] + t[2][1]) / 3 / H;
          const h = (height(cx, cy) - hmin) / (hmax - hmin);
          const dr = cy - riverY(cx), wet = Math.exp(-(dr * dr) / .0018);
          let col = mix(LOW, HIGH, Math.pow(h, .9)); col = mix(col, WATER, wet * .35);
          mctx.beginPath(); mctx.moveTo(t[0][0], t[0][1]); mctx.lineTo(t[1][0], t[1][1]); mctx.lineTo(t[2][0], t[2][1]); mctx.closePath();
          mctx.fillStyle = `rgb(${col})`; mctx.fill();
          mctx.strokeStyle = `rgba(190,162,249,${.05 + .09 * h})`; mctx.stroke();
        }
      }
      mctx.fillStyle = "rgba(237,239,244,.16)";
      for (const row of pts) for (const p of row) { mctx.beginPath(); mctx.arc(p[0], p[1], 1.2, 0, 6.283); mctx.fill(); }
    }

    const N = window.innerWidth < 700 ? 200 : 480;
    const agents = []; let next = 0;
    const spawn = (a, x, y) => {
      a.x = x ?? Math.random() * W;
      a.y = y ?? (Math.random() < .5 ? Math.random() * H * .3 : H * (.78 + Math.random() * .22));
      a.vx = 0; a.vy = 0; a.age = 0; a.life = 700 + Math.random() * 900; return a;
    };
    const SLOW = [190, 162, 249], MID = [246, 211, 101], FAST = [255, 138, 107];
    const speedColor = (s) => { const t = Math.min(s / 3.2, 1); return t < .5 ? mix(SLOW, MID, t * 2) : mix(MID, FAST, (t - .5) * 2); };
    function stepAgents() {
      const e = .002, G = .13;
      for (const a of agents) {
        const u = a.x / W, v = a.y / H;
        const gx = (height(u + e, v) - height(u - e, v)) / (2 * e), gy = (height(u, v + e) - height(u, v - e)) / (2 * e);
        a.vx = a.vx * .94 - gx * G * (W / 1400 + .3); a.vy = a.vy * .94 - gy * G * (H / 900 + .3);
        const s = Math.hypot(a.vx, a.vy); if (s > 5) { a.vx *= 5 / s; a.vy *= 5 / s; }
        a.x += a.vx; a.y += a.vy; a.age++;
        if (a.x > W + 8 || a.x < -8 || a.y < -8 || a.y > H + 8 || a.age > a.life) spawn(a);
      }
    }
    function drawAgents() {
      actx.setTransform(DPR, 0, 0, DPR, 0, 0);
      actx.globalCompositeOperation = "destination-out"; actx.fillStyle = "rgba(0,0,0,.15)"; actx.fillRect(0, 0, W, H);
      actx.globalCompositeOperation = "lighter";
      for (const a of agents) {
        const s = Math.hypot(a.vx, a.vy);
        actx.fillStyle = `rgba(${speedColor(s)},.85)`;
        actx.beginPath(); actx.arc(a.x, a.y, 1.6 + Math.min(s, 3) * .25, 0, 6.283); actx.fill();
      }
      actx.globalCompositeOperation = "source-over";
    }
    function resize() {
      DPR = Math.min(window.devicePixelRatio || 1, 2); W = hero.clientWidth; H = hero.clientHeight;
      for (const c of [meshCv, agCv]) { c.width = W * DPR; c.height = H * DPR; }
      drawMesh();
      if (!agents.length) for (let k = 0; k < N; k++) agents.push(spawn({})); else agents.forEach((a) => spawn(a));
      for (let k = 0; k < 60; k++) stepAgents();
      drawAgents();
    }
    resize();
    let rt; window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(resize, 150); });
    hero.addEventListener("pointermove", (ev) => {
      const r = hero.getBoundingClientRect();
      for (let k = 0; k < 3; k++) { spawn(agents[next], ev.clientX - r.left + (Math.random() - .5) * 30, ev.clientY - r.top + (Math.random() - .5) * 30); next = (next + 1) % agents.length; }
    });
    let visible = true;
    new IntersectionObserver(([en]) => { visible = en.isIntersecting; }).observe(hero);
    const loop = () => { if (visible && motion) { stepAgents(); drawAgents(); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  /* ---------------- Counters ---------------- */
  function setFinal(n) { n.textContent = parseFloat(n.dataset.count).toFixed(parseInt(n.dataset.dec || "0", 10)); }
  function count(n) {
    if (n.dataset.done) return; n.dataset.done = "1";
    if (!motion) return setFinal(n);
    const target = parseFloat(n.dataset.count), dec = parseInt(n.dataset.dec || "0", 10);
    const t0 = performance.now(), dur = 1600;
    const tick = (t) => { const p = Math.min((t - t0) / dur, 1); n.textContent = (target * (1 - Math.pow(1 - p, 4))).toFixed(dec); if (p < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  /* ---------------- Reveals ---------------- */
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      en.target.classList.add("in");
      en.target.querySelectorAll?.("[data-count]").forEach(count);
      io.unobserve(en.target);
    }
  }, { threshold: .15, rootMargin: "0px 0px -6% 0px" });
  document.querySelectorAll(".reveal, [data-split]:not([data-split='hero'])").forEach((el) => io.observe(el));

  // A fully clipped element can look invisible to IntersectionObserver,
  // so triangle wipes are triggered by their parent, staggered.
  const pio = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      [...en.target.children].filter((c) => c.classList.contains("tri-reveal")).forEach((el, k) => {
        setTimeout(() => { el.classList.add("in"); el.querySelectorAll("[data-count]").forEach(count); }, motion ? k * 110 : 0);
      });
      pio.unobserve(en.target);
    }
  }, { threshold: .08, rootMargin: "0px 0px -6% 0px" });
  new Set([...document.querySelectorAll(".tri-reveal")].map((el) => el.parentElement)).forEach((p) => pio.observe(p));

  // stagger simple reveals that share a parent
  document.querySelectorAll(".certs, .interests").forEach((g) => [...g.children].forEach((c, k) => (c.style.transitionDelay = `${k * 80}ms`)));

  function revealAll() {
    document.querySelectorAll(".reveal, .tri-reveal, [data-split]").forEach((el) => el.classList.add("in"));
    document.querySelectorAll("[data-count]").forEach((n) => { n.dataset.done = "1"; setFinal(n); });
  }
  if (!motion) revealAll();

  /* ---------------- Magnetic buttons ---------------- */
  const fine = window.matchMedia("(pointer: fine)").matches;
  if (fine) {
    document.querySelectorAll(".magnetic").forEach((el) => {
      el.addEventListener("mousemove", (e) => {
        const r = el.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        el.style.setProperty("--ox", `${(x / r.width) * 100}%`); el.style.setProperty("--oy", `${(y / r.height) * 100}%`);
        if (!motion) return;
        el.style.transform = `translate(${(x - r.width / 2) * .22}px, ${(y - r.height / 2) * .32}px)`;
      });
      el.addEventListener("mouseleave", () => { el.style.transform = ""; });
    });

    /* ---------------- Tilt + spotlight ---------------- */
    document.querySelectorAll(".tilt").forEach((el) => {
      el.addEventListener("mousemove", (e) => {
        const r = el.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        el.style.setProperty("--mx", `${px * 100}%`); el.style.setProperty("--my", `${py * 100}%`);
        if (!motion) return;
        el.classList.add("hovering");
        el.style.setProperty("--ry", `${(px - .5) * 10}deg`); el.style.setProperty("--rx", `${(.5 - py) * 10}deg`);
      });
      el.addEventListener("mouseleave", () => { el.classList.remove("hovering"); el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); });
    });
  }

  /* ---------------- Scroll-linked: timeline, nav ---------------- */
  const tl = document.getElementById("timeline");
  const items = tl ? [...tl.children] : [];
  const links = [...document.querySelectorAll(".nav nav a")];
  const targets = links.map((l) => document.querySelector(l.getAttribute("href")));
  let maxP = 0;
  function onScroll() {
    const vh = window.innerHeight;
    if (tl) {
      const r = tl.getBoundingClientRect();
      maxP = Math.max(maxP, Math.min(1, Math.max(0, (vh * .7 - r.top) / r.height)));
      tl.style.setProperty("--p", motion ? maxP.toFixed(3) : 1);
      items.forEach((li) => { if (!motion || li.getBoundingClientRect().top < vh * .72) li.classList.add("on"); });
    }
    let cur = -1; targets.forEach((t, k) => { if (t && t.getBoundingClientRect().top < vh * .4) cur = k; });
    links.forEach((l, k) => l.classList.toggle("active", k === cur));
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------------- Certificate lightbox ---------------- */
  const lb = document.getElementById("lightbox");
  if (lb && typeof lb.showModal === "function") {
    const img = lb.querySelector("img"), cap = lb.querySelector(".lb-cap");
    document.querySelectorAll("[data-lightbox]").forEach((b) => b.addEventListener("click", () => {
      img.src = b.dataset.lightbox; img.alt = b.dataset.caption || ""; cap.textContent = b.dataset.caption || "";
      lb.showModal();
    }));
    lb.querySelector(".lb-close").addEventListener("click", () => lb.close());
    lb.addEventListener("click", (e) => { if (e.target === lb) lb.close(); });
  } else {
    document.querySelectorAll("[data-lightbox]").forEach((b) => b.addEventListener("click", () => window.open(b.dataset.lightbox, "_blank")));
  }

  const yr = document.getElementById("yr"); if (yr) yr.textContent = new Date().getFullYear();
})();
