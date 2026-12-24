(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Sound: every bell is synthesised, so there are no audio files ---------- */
  let ctx, master, soundOn = true;

  function initAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (ctx || !AC) return;
    ctx = new AC();
    const limiter = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = soundOn ? 0.7 : 0;
    master.connect(limiter).connect(ctx.destination);
  }

  const now = () => (ctx ? ctx.currentTime : performance.now() / 1000);

  // A bell is a handful of slightly inharmonic tones; the high ones fade first.
  const PARTIALS = [[0.5, 0.18, 1.3], [1, 0.5, 1], [2, 0.3, 0.7], [2.76, 0.16, 0.45], [5.4, 0.08, 0.2]];
  function strike(freq, t, vol = 0.3, length = 1.8) {
    if (!ctx) return;
    for (const [ratio, amp, decay] of PARTIALS) {
      const o = ctx.createOscillator(), g = ctx.createGain(), end = t + length * decay;
      o.frequency.value = freq * ratio;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp * vol, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      o.connect(g).connect(master);
      o.start(t); o.stop(end + 0.02);
    }
  }

  let noise;
  function sleigh(t, vol = 0.1) {
    if (!ctx) return;
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    for (const f of [5200, 7400, 9100]) {
      const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 14;
      g.gain.setValueAtTime(vol * 3, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      s.connect(b).connect(g).connect(master);
      s.start(t); s.stop(t + 0.18);
    }
  }

  /* ---------- Swinging bells: small pendulums, tuned C to C ---------- */
  const SCALE = [72, 74, 76, 77, 79, 81, 83, 84]; // MIDI notes
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  const bells = $$('.bell').map((el, i) => ({
    el, a: (i % 2 ? 1 : -1) * 0.12, v: 0, phase: i * 0.9, dir: i % 2 ? 1 : -1, last: 0
  }));

  function push(i, force = 2.6) {
    const b = bells[i];
    b.v += (Math.abs(b.v) > 0.2 ? Math.sign(b.v) : b.dir) * force;
    b.v = Math.max(-4.5, Math.min(4.5, b.v));
  }
  function ringBell(i) {
    push(i);
    strike(hz(SCALE[i]), now(), 0.4, 2.4);
  }

  bells.forEach((b, i) => {
    b.el.addEventListener('click', () => { b.last = performance.now(); ringBell(i); });
    b.el.addEventListener('pointerenter', e => {
      if (e.pointerType !== 'mouse' || performance.now() - b.last < 350) return;
      b.last = performance.now();
      ringBell(i);
    });
  });

  function swing(dt, t) {
    for (const b of bells) {
      const breeze = Math.sin(t * 1.7 + b.phase) * 1.1;
      b.v += (-22 * Math.sin(b.a) - 0.9 * b.v + breeze) * dt;
      b.a += b.v * dt;
      b.el.style.transform = `rotate(${b.a}rad)`;
    }
  }

  /* ---------- Carols (both public domain): [scale degree, beats], '#' = raised ---------- */
  const parse = s => s.trim().split(/\s+/).map(n => {
    const [p, beats] = n.split(':');
    return { i: +p[0] - 1, sharp: p[1] === '#', beats: +(beats || 1) };
  });
  const DECK = '5:1.5 4:.5 3 2 1 2 3 1 2:.5 3:.5 4:.5 2:.5 3:1.5 2:.5 1 7 1:2 ';
  const SONGS = [
    { bpm: 184, notes: parse(`3 3 3:2 3 3 3:2 3 5 1:1.5 2:.5 3:4 4 4 4:1.5 4:.5 4 3 3 3:.5 3:.5 3 2 2 3 2:2 5:2
      3 3 3:2 3 3 3:2 3 5 1:1.5 2:.5 3:4 4 4 4:1.5 4:.5 4 3 3 3:.5 3:.5 5 5 4 2 1:4`) },
    { bpm: 152, notes: parse(DECK + DECK + `2:1.5 3:.5 4 2 3:1.5 4:.5 5 2 3:.5 4#:.5 5 6:.5 7:.5 8 7 6 5:2
      5:1.5 4:.5 3 2 1 2 3 1 6:.5 6:.5 6:.5 6:.5 5:1.5 4:.5 3 2 1:4`) }
  ];

  let song = 0, note = 0, beat = 0, nextAt = Infinity, cues = [];
  function schedule() {
    if (!ctx || ctx.state !== 'running') return;
    while (nextAt < ctx.currentTime + 0.25) {
      const { bpm, notes } = SONGS[song], n = notes[note], spb = 60 / bpm;
      strike(hz(SCALE[n.i] + (n.sharp ? 1 : 0)), nextAt, 0.26);
      if (beat % 2 === 0) strike(hz(SCALE[n.i] - 24), nextAt, 0.09, 1.2);
      for (let b = 0; b < n.beats; b++) sleigh(nextAt + b * spb, 0.09);
      cues.push({ at: nextAt, i: n.i });
      beat += n.beats;
      nextAt += n.beats * spb;
      if (++note === notes.length) {
        note = beat = 0;
        song = (song + 1) % SONGS.length;
        nextAt += 2;
      }
    }
  }
  setInterval(schedule, 60);

  /* ---------- Snow and sparkles ---------- */
  const canvas = $('#snow'), g = canvas.getContext('2d');
  let W = 0, H = 0, photo, flakes = [], sparks = [];
  function size() {
    const r = Math.min(devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * r; canvas.height = H * r;
    g.setTransform(r, 0, 0, r, 0, 0);
    const f = $('.frame').getBoundingClientRect(), c = canvas.getBoundingClientRect();
    photo = { l: f.left - c.left, r: f.right - c.left, t: f.top - c.top, b: f.bottom - c.top };
    const count = Math.min(170, Math.round(W * H / 8000));
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.6, p: Math.random() * 6.3
    }));
    if (calm) draw(0, 0);
  }
  function burst(x, y) {
    if (calm) return;
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.3, s = 60 + Math.random() * 220;
      sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120, life: 1, c: ['#f0c566', '#f4f8f5', '#e8404f'][i % 3] });
    }
  }
  function draw(dt, t) {
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(244,248,245,.8)';
    g.beginPath();
    for (const f of flakes) {
      f.y += (14 + f.r * 16) * dt;
      f.x += Math.sin(t * 0.8 + f.p) * 12 * dt;
      if (f.y > H + 5) { f.y = -5; f.x = Math.random() * W; }
      // Snow passes behind the photo so it never covers a face
      if (f.x > photo.l && f.x < photo.r && f.y > photo.t && f.y < photo.b) continue;
      g.moveTo(f.x + f.r, f.y);
      g.arc(f.x, f.y, f.r, 0, 6.3);
    }
    g.fill();
    sparks = sparks.filter(s => (s.life -= dt * 1.1) > 0);
    for (const s of sparks) {
      s.vy += 340 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      g.globalAlpha = s.life; g.fillStyle = s.c;
      g.beginPath(); g.arc(s.x, s.y, 3.5, 0, 6.3); g.fill();
    }
    g.globalAlpha = 1;
  }
  new ResizeObserver(size).observe(canvas);

  let prev = performance.now();
  function frame(ms) {
    const dt = Math.min(0.033, (ms - prev) / 1000), t = ms / 1000;
    prev = ms;
    if (ctx) while (cues.length && cues[0].at <= ctx.currentTime) push(cues.shift().i, 1.5);
    swing(dt, t);
    draw(dt, t);
    requestAnimationFrame(frame);
  }
  if (!calm) requestAnimationFrame(frame);

  /* ---------- Elves ---------- */
  const JINGLES = { leo: [0, 2, 4], ethan: [2, 4, 7], jo: [4, 5, 7] };
  $$('.who').forEach(btn => btn.addEventListener('click', () => {
    const name = btn.dataset.elf, hat = $(`.elf[data-elf="${name}"] .hat`);
    hat.classList.remove('wiggle');
    hat.getBoundingClientRect(); // restart the animation
    hat.classList.add('wiggle');
    const h = hat.getBoundingClientRect(), c = canvas.getBoundingClientRect();
    burst(h.left + h.width / 2 - c.left, h.top + h.height / 2 - c.top);
    JINGLES[name].forEach((i, k) => {
      strike(hz(SCALE[i] + 12), now() + k * 0.11, 0.25, 1.2);
      sleigh(now() + k * 0.11, 0.2);
    });
  }));

  /* ---------- Controls ---------- */
  function peal() {
    // Two runs down the scale, like a church tower
    [...SCALE.keys(), ...SCALE.keys()].forEach((_, k) => {
      const i = 7 - (k % 8);
      setTimeout(() => ringBell(i), k * 150);
    });
  }
  $('#ring').addEventListener('click', peal);

  const soundBtn = $('#sound');
  soundBtn.addEventListener('click', () => {
    soundOn = !soundOn;
    soundBtn.textContent = `Sound: ${soundOn ? 'on' : 'off'}`;
    if (master) master.gain.setTargetAtTime(soundOn ? 0.7 : 0, ctx.currentTime, 0.03);
  });

  document.addEventListener('visibilitychange', () => {
    if (ctx) document.hidden ? ctx.suspend() : ctx.resume();
  });

  /* ---------- Unwrapping (the click also lets the browser play sound) ---------- */
  const page = $('#page'), gift = $('#gift');
  page.inert = true;
  $('#open').addEventListener('click', () => {
    initAudio();
    if (ctx) {
      ctx.resume();
      nextAt = ctx.currentTime + 2.6;
    }
    peal();
    page.inert = false;
    gift.classList.add('opened');
    setTimeout(() => { gift.remove(); $('#ring').focus({ preventScroll: true }); }, calm ? 0 : 1400);
  }, { once: true });
})();
