// Rio: the world he lives in, how he is drawn and what he does.
// Decisions about *what* to do next come from brain.js. This file plays them out.
(function () {
  'use strict';
  const CFG = window.RIO_CONFIG, { Brain } = window.RioBrain;
  const cv = document.getElementById('stage'), g = cv.getContext('2d');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, sign = v => (v < 0 ? -1 : 1);
  const ease = t => t * t * (3 - 2 * t), easeOut = t => 1 - Math.pow(1 - t, 3);
  const REF = 430;   // the standing sprite is 430 art pixels tall; CFG.size maps to this

  // ax: where his body centre sits across the sprite. tail: the box that sways. mouth: where a ball or window edge meets him.
  const SPR = {
    turn_front: { ax: .5 }, turn_qfront: { ax: .5 }, turn_back: { ax: .5 }, turn_qback: { ax: .5 },
    turn_side: { ax: .5, tail: [0, .42, .2, .98, 'top'], mouth: [.97, .2] },
    brace: { ax: .5, tail: [0, 0, .3, .5], mouth: [.93, .3] }, brace_ball: { ax: .5, tail: [0, 0, .3, .5], mouth: [.93, .3] },
    run_gather: { ax: .5, tail: [0, 0, .28, .5] }, run_gather_ball: { ax: .5, tail: [0, 0, .28, .5] },
    run_extend: { ax: .5, tail: [0, .08, .3, .56] }, run_extend_ball: { ax: .5, tail: [0, .08, .3, .56] },
    run_leap: { ax: .5, tail: [0, .1, .3, .62] }, run_leap_ball: { ax: .5, tail: [0, .1, .3, .62] },
    pickup_ball: { ax: .45, tail: [0, 0, .3, .5], mouth: [.81, .91] },
    sit_goofy: { k: 0.78, ax: .52 }, leash_sit: { k: 0.8, ax: .42 },
    lie_wag: { k: 0.88, ax: .45, tail: [.68, 0, 1, .6] }, sleep: { k: 0.9, ax: .5 },
    pillow_bite: { k: 0.8, ax: .3, prop: [.76, .84] }, pillow_pull: { k: 0.8, ax: .3, prop: [.76, .86] },
    stand_up: { k: 0.92, ax: .5, tail: [0, 0, .32, .55], mouth: [.985, .12] }, tug_back: { k: 0.92, ax: .5, tail: [0, .05, .34, .6], mouth: [.985, .13] },
    hop: { k: .86, ax: .5 }, butterfly: { ax: .5 },
  };
  const IMG = {};
  const EYES = window.RIO_EYES || {}, ANCH = window.RIO_ANCHORS || {}, ANIMS = window.RIO_ANIMS || {}, files = Object.keys(SPR).map(n => [n, n + '.png']);
  for (let i = 0; i < 5; i++) files.push(['hand' + i, 'hand' + i + '.png']);
  const CYC = window.RIO_CYCLES || {};      // the drawn 8-frame gallop (with and without the ball) and walk
  for (const key in CYC) for (let i = 0; i < 8; i++) { SPR[key + i] = { ax: .5, k: CYC[key].k, cyc: key, i }; files.push([key + i, key + i + '.webp']); }
  for (const pose in EYES) files.push([pose + '_eyes', pose + '_eyes.png']);
  for (const pose in ANIMS) for (const set in ANIMS[pose]) for (let i = 0; i < ANIMS[pose][set]; i++) files.push([pose + '_' + set + i, pose + '_' + set + String(i).padStart(2, '0') + '.webp']);
  const loaded = Promise.all(files.map(([n, f]) => new Promise(res => { const im = new Image(); im.onload = () => { IMG[n] = im; if (SPR[n]) { SPR[n].w = im.naturalWidth; SPR[n].h = im.naturalHeight; } res(); }; im.onerror = res; im.src = 'assets/' + f; })));

  // ---- the world
  const W = { w: innerWidth, h: innerHeight, ground: innerHeight - 8, left: 0, right: innerWidth, t: 0, dt: 0, paused: false, hidden: false, reduced: false, low: false };
  const dog = { x: 0, z: 0, v: 0, face: -1, pose: 'sit_goofy', prev: null, fade: 1, fadeDur: .09, sq: 0, sqv: 0, rot: 0, rotTo: 0, wag: 0, wagTo: 0, wagHz: 3, wagPhase: 0, breath: 1, alpha: 1, stride: 0, carried: false, lift: 0, pant: 0, animT: 0, placing: false, blink: 0, nextBlink: 3 };
  const ball = { x: 0, y: 0, vx: 0, vy: 0, rot: 0, state: 'hidden', bounces: 0, r: 9, throwX: 0 };
  const props = { pillow: null, tufts: [], fly: null, fakeWin: null, hand: null };
  const S = () => CFG.size / REF, K = n => (CFG.size / REF) * (SPR[n].k || 1);
  const brain = new Brain(CFG);
  let native = null;      // set by the Mac / Windows shell; null in a plain browser
  const post = (type, data) => { try { if (window.webkit && webkit.messageHandlers && webkit.messageHandlers.rio) webkit.messageHandlers.rio.postMessage(Object.assign({ type }, data || {})); } catch (e) { } };

  function resize() { const d = devicePixelRatio || 1; W.w = innerWidth; W.h = innerHeight; cv.width = Math.round(W.w * d); cv.height = Math.round(W.h * d); cv.style.width = W.w + 'px'; cv.style.height = W.h + 'px'; if (!native) { W.ground = W.h - 8; W.left = 0; W.right = W.w; } keepInside(); }
  function keepInside() { const m = 70 * S() * 2; dog.x = clamp(dog.x, W.left + m, W.right - m); ball.r = Math.max(7, 26 * S()); if (ball.state === 'rest') { ball.x = clamp(ball.x, W.left + ball.r, W.right - ball.r); ball.y = W.ground - ball.r; } }
  addEventListener('resize', resize);

  // ---- small motion helpers
  function setPose(p, o = {}) { if (dog.pose === p) return; if (p !== 'sit_goofy' && p !== 'lie_wag') dog.pant = 0; dog.prev = dog.pose; dog.pose = p; dog.fade = o.fade === 0 ? 1 : 0; dog.fadeDur = o.fade === undefined ? .09 : o.fade; if (o.pop) dog.sqv += o.pop; }
  const pop = v => { dog.sqv += v; };
  const mouthX = (pose, x = dog.x) => { const s = SPR[pose]; return x + dog.face * (s.mouth[0] - s.ax) * s.w * K(pose); };
  const mouthY = pose => { const s = SPR[pose]; return W.ground - dog.z - (1 - s.mouth[1]) * s.h * K(pose); };
  const bodyHalf = () => 310 * S();

  // ---- sequences. Each activity is a generator: yield a number to wait that many seconds,
  // a function to wait until it is true, or nothing to wait one frame.
  let current = null, currentName = '', wait = 0, waitFn = null, queued = null;
  function start(name, gen) { if (current) { try { current.return(); } catch (e) { } } current = gen; currentName = name; wait = 0; waitFn = null; }
  function stepSeq() {
    if (!current) { start('life', life()); }
    if (wait > 0) { wait -= W.dt; if (wait > 0) return; }
    if (waitFn) { if (!waitFn()) return; waitFn = null; }
    let guard = 0;
    while (guard++ < 50) { const r = current.next(); if (r.done) { current = null; return; } const v = r.value; if (typeof v === 'number') { wait = v; if (v > 0) return; } else if (typeof v === 'function') { if (!v()) { waitFn = v; return; } } else return; }
  }
  function* secs(t, each) { let e = 0; while (e < t) { if (each) each(e / t, e); yield; e += W.dt; } if (each) each(1, t); }

  function* turn(dir) { if (dog.face === dir) return; setPose('turn_qfront', { fade: .05 }); yield .06; setPose('turn_front', { fade: .05 }); yield .06; dog.face = dir; setPose('turn_qfront', { fade: .05 }); yield .05; }
  const seq = (key, old) => (window.RIO_CYCLES && window.RIO_CYCLES[key]) ? [0, 1, 2, 3, 4, 5, 6, 7].map(i => key + i) : old;
  const CYCLE = seq('run8_', ['run_gather', 'run_extend', 'run_leap', 'run_extend']), CYCLE_B = seq('runb_', ['run_gather_ball', 'run_extend_ball', 'run_leap_ball', 'run_extend_ball']), WALK = CYCLE;
  // Runs to wherever getX() says, re-aiming every frame. stop() can end it early.
  function* runTo(getX, o = {}) {
    const max = (o.speed || 620) * (W.reduced ? .6 : 1) * Math.sqrt(CFG.size / 150), acc = 2200, walking = !o.ball && (o.speed || 620) <= 340, frames = o.ball ? CYCLE_B : walking ? WALK : CYCLE, arrive = o.arrive || 5;
    while (true) {
      if (o.stop && o.stop()) break;
      const tx = clamp(getX(), W.left - (o.offscreen ? 700 : -40), W.right + (o.offscreen ? 700 : -40)), dx = tx - dog.x, dir = sign(dx);
      if (Math.abs(dx) <= arrive && dog.v < 200) break;
      if (dir !== dog.face && Math.abs(dx) > arrive && Math.abs(dx) < 34 * S() * 2.6 && dog.v < 80) { dog.x += dir * Math.min(Math.abs(dx), 170 * W.dt); setPose(o.ball ? 'brace_ball' : 'brace', { fade: .08 }); dog.z = 0; yield; continue; }      // a small step back, no need to turn round
      if (dir !== dog.face && Math.abs(dx) > arrive) { if (dog.v > 80) { dog.v = Math.max(0, dog.v - acc * 2 * W.dt); } else { yield* turn(dir); continue; } }
      else { const want = Math.min(max, Math.sqrt(2 * 1500 * Math.abs(dx)) + 30); dog.v += clamp(want - dog.v, -acc * 1.6 * W.dt, acc * W.dt); }
      const move = Math.min(Math.abs(dx), dog.v * W.dt); dog.x += dog.face * move;
      dog.stride += move / ((walking ? 760 : 900) * S()); const ph = dog.stride % 1;
      setPose(frames[Math.floor(ph * frames.length) % frames.length], { fade: 0 }); dog.z = 0;
      dog.wagTo = .25; dog.wagHz = 6; dog.rotTo = 0;
      yield;
    }
    dog.v = 0; dog.z = 0;
  }
  function* hop(height, dur, pose) { if (pose) setPose(pose, { fade: .06 }); pop(.1); yield* secs(dur, k => { dog.z = height * S() * 2.6 * 4 * k * (1 - k); }); dog.z = 0; pop(-.12); }
  function* settle(pose, o) { setPose(pose, Object.assign({ pop: -.07 }, o)); dog.rotTo = 0; yield .12; }

  // ---- arriving
  function* enter() {
    brain.began('enter');
    const fromRight = dog.homeX === undefined ? true : dog.homeX > W.w / 2, home = dog.homeX === undefined ? W.right - 300 * S() * 2.2 : dog.homeX;
    dog.face = fromRight ? -1 : 1; dog.x = fromRight ? W.right + 320 : W.left - 320; ball.state = 'mouth';
    yield* runTo(() => home + dog.face * 40, { ball: true, speed: 760, offscreen: true });
    setPose('brace_ball', { pop: -.16 }); yield* secs(.28, k => { dog.x += dog.face * 150 * (1 - k) * W.dt; dog.rotTo = -.05 * (1 - k); });      // skid
    yield .15; yield* drop();
    if (!W.reduced) { yield* hop(26, .34, 'hop'); yield* hop(18, .28, 'hop'); }
    yield* settle('sit_goofy'); dog.wagTo = 1; dog.wagHz = 2.4; dog.pant = 5; dog.rotTo = -.07; yield* secs(1.6, (k, e) => { dog.rotTo = -.07 * Math.cos(e * 5) * (1 - k * .6); }); dog.rotTo = 0;
    post('save', { x: dog.x });
  }
  function* drop() {
    brain.activity = 'drop'; setPose('brace_ball', { fade: .07 }); yield .16;
    ball.x = mouthX('brace_ball'); ball.y = mouthY('brace_ball'); ball.vx = dog.face * 130; ball.vy = -40; ball.bounces = 1; ball.state = 'air';
    setPose('brace', { fade: .05, pop: .05 }); dog.wagTo = 1; dog.wagHz = 5; yield .45;
  }

  // ---- fetch
  function* fetch() {
    brain.began('fetch'); dog.rotTo = 0; let tries = 0;
    while (tries++ < 40) {
      // watching the hand
      if (ball.state === 'held') { setPose('brace', { pop: -.08, fade: .08 }); let e = 0; while (ball.state === 'held') { e += W.dt; const d = ball.x - dog.x; if (Math.abs(d) > 40 && sign(d) !== dog.face) yield* turn(sign(d)); setPose('brace', { fade: .08 }); dog.wagTo = 1; dog.wagHz = 4.2; dog.rotTo = W.reduced ? 0 : .035 * Math.sin(e * 13) + clamp((W.ground - 120 * S() * 2 - ball.y) / 1400, -.06, .06) * -1; yield; } }
      dog.rotTo = 0; setPose('brace', { pop: -.1 }); yield .16;                                   // anticipation
      const reach = (SPR.pickup_ball.mouth[0] - SPR.pickup_ball.ax) * SPR.pickup_ball.w * K('pickup_ball'); let caught = false, regrab = false, approach = sign(ball.x - dog.x);
      // which side he comes at the ball from; it only flips when he is well clear of it or a wall is in the way
      const spot = () => { if (Math.abs(ball.x - dog.x) > reach + 70) approach = sign(ball.x - dog.x); if (ball.x - reach < W.left + 24) approach = -1; else if (ball.x + reach > W.right - 24) approach = 1; return ball.x - approach * reach; };
      yield* runTo(spot, {
        speed: 760, arrive: 7, stop: () => {
          if (ball.state === 'held') { regrab = true; return true; }
          const dx = Math.abs(ball.x - (dog.x + dog.face * reach)), hgt = W.ground - ball.y; spot();
          if (!W.reduced && ball.state === 'air' && ball.vy > 0 && hgt > 70 * S() * 2.4 && hgt < 190 * S() * 2.4 && dx < 46 && sign(ball.x - dog.x) === dog.face) { caught = true; return true; }
          return false;
        }
      });
      if (regrab) continue;
      if (caught) { brain.activity = 'pickup'; ball.state = 'mouth'; yield* hop(34, .36, 'run_leap_ball'); break; }
      if (ball.state !== 'rest' && (Math.abs(ball.vx) > 70 || ball.y < W.ground - ball.r - 4)) { setPose('brace'); yield; continue; }      // still rolling: keep after it
      if (Math.abs(spot() - dog.x) > 12) { yield; continue; }
      if (dog.face !== approach) yield* turn(approach);
      brain.activity = 'pickup'; setPose('pickup_ball', { pop: -.08, fade: .07 }); const fx = ball.x - approach * reach, sx = dog.x;
      yield* secs(.09, k => { dog.x = lerp(sx, fx, k); }); ball.state = 'mouth'; ball.vx = ball.vy = 0; yield .22; break;
    }
    const home = clamp(ball.throwX, W.left + bodyHalf(), W.right - bodyHalf());
    yield* runTo(() => home, { ball: true, speed: 520 });
    yield* drop();
    const rest = brain.fetched(); post('save', { x: dog.x });
    if (rest) { yield* pant(); return; }
    yield* settle('sit_goofy'); dog.wagTo = 1; dog.wagHz = 2.6; dog.pant = 4; yield* secs(1.1, (k, e) => { dog.rotTo = -.05 * Math.sin(e * 6) * (1 - k); }); dog.rotTo = 0;
  }
  function* pant() { brain.began('pant'); yield* settle('lie_wag', { fade: .16 }); dog.wagTo = 1; dog.wagHz = 2.4; dog.pant = brain.dwell('pant'); yield* idleFor(dog.pant, (k) => { dog.wagTo = lerp(1, .35, k); }); dog.pant = 0; }

  // ---- being petted, being carried
  let petUntil = 0;
  function* petted() {
    brain.interacted('pet');
    if (dog.pose === 'sleep') { yield* wake(); }
    yield* settle('sit_goofy', { fade: .1 });
    const hand = props.hand = { a: 0, f: 0, t: 0 }; petUntil = W.t + 1.8; dog.wagTo = 1; dog.wagHz = 3.4; dog.pant = 0; dog.rotTo = 0;
    try {
      while (W.t < petUntil || hand.f !== 0) {
        hand.t += W.dt; hand.a = Math.min(1, hand.a + W.dt * 10); hand.f = Math.floor(hand.t / .06) % 5;      // five frames, stepped like the meme
        dog.sq = PAT[hand.f] * hand.a; dog.sqv = 0; if (hand.f === 2) dog.blink = .12;
        yield;
      }
      yield* secs(.12, k => { hand.a = 1 - k; });
    } finally { props.hand = null; }
    pop(.12); dog.pant = 3; dog.wagHz = 2.6; yield .6;
  }
  function* wake() { brain.began('wake'); W.low = false; setPose('lie_wag', { fade: .3 }); dog.wagTo = .6; yield .9; yield* settle('sit_goofy', { fade: .16 }); }
  function* carried() {
    brain.began('carried'); setPose('turn_front', { pop: .1 }); dog.wagTo = 0;
    while (dog.carried) { if (dog.placing) { dog.x = lerp(dog.x, ptr.x, .35); dog.lift = lerp(dog.lift, Math.max(0, W.ground - ptr.y - 80 * S() * 2), .35); } dog.rotTo = clamp(-ptr.vx / 2600, -.5, .5); yield; }
    let vy = 0; dog.rotTo = 0; while (dog.lift > 0) { vy += 3200 * W.dt; dog.lift = Math.max(0, dog.lift - vy * W.dt); yield; }
    pop(-.2); keepInside(); post('save', { x: dog.x }); yield .25; yield* settle('sit_goofy'); dog.wagTo = .8; yield .6;
  }

  // ---- quiet things
  function* idleFor(t, each) { let e = 0; while (e < t) { if (queued) return; if (each) each(e / t, e); yield; e += W.dt; } }
  function* sit() { yield* settle('sit_goofy', { fade: .14 }); dog.wagTo = .5; dog.wagHz = 2.2; let rest = 0; yield* idleFor(brain.dwell('sit'), (k, e) => { dog.rotTo = -.07 * (Math.sin(e * .35) > -.3 ? 1 : .3); if (dog.pant <= 0) { rest -= W.dt; if (rest <= 0) { dog.pant = 3.5 + Math.random() * 3.5; rest = 2 + Math.random() * 4; } } }); dog.rotTo = 0; }      // pants in bursts, like a dog does
  function* stand() { yield* settle('turn_side', { fade: .14 }); dog.wagTo = .7; dog.wagHz = 2.6; yield* idleFor(brain.dwell('stand'), (k, e) => { dog.wagTo = .45 + .35 * Math.sin(e * .7); }); }
  function* look() { yield* settle('turn_qfront', { fade: .14 }); yield* idleFor(1.6); setPose('turn_front', { fade: .16 }); yield* idleFor(brain.dwell('look') * .5); setPose('turn_qfront', { fade: .16 }); yield* idleFor(1.2); }
  function* lie() { yield* settle('lie_wag', { fade: .18 }); dog.wagHz = 2.4; yield* idleFor(brain.dwell('lie'), (k, e) => { dog.wagTo = .3 + .3 * Math.max(0, Math.sin(e * .45)); }); }
  function* stretch() { yield* settle('turn_side', { fade: .14 }); dog.wagTo = .8; yield 1.2; }
  function* sleep() {
    yield* settle('lie_wag', { fade: .2 }); dog.wagHz = 2; yield* secs(2.2, k => { dog.wagTo = .5 * (1 - k); }); if (queued) return;
    setPose('sleep', { fade: .5 }); dog.wagTo = 0; dog.sq = 0; dog.sqv = 0; yield .6; W.low = true; let twitch = 6 + Math.random() * 10;
    try { yield* idleFor(brain.dwell('sleep'), () => { dog.breath = .5; dog.sq = 0; dog.sqv = 0; dog.rotTo = 0; }); }      // asleep: only slow breathing
    finally { W.low = false; dog.breath = 1; }
    if (!queued) yield* wake();
  }

  // ---- asking for a walk
  let attended = false;
  function* leash() {
    attended = false; yield* settle('leash_sit', { fade: .16, pop: .06 });
    try { let beg = 2.5; yield* idleFor(brain.dwell('leash'), (k, e) => { dog.rotTo = .05 * Math.sin(e * 1.3) * Math.max(0, Math.sin(e * .4)); beg -= W.dt; if (beg < 0 && !W.reduced) { beg = 3.5 + Math.random() * 2; pop(.09); dog.z = 0; } }); }
    finally { dog.rotTo = 0; brain.ended('leash', attended); }
    if (!attended) { yield* settle('lie_wag', { fade: .25 }); dog.wagTo = .1; yield 1.6; }        // puts it down, a little flat
  }

  // ---- butterfly
  function* butterfly() {
    const side = Math.random() < .5 ? -1 : 1, top = W.ground - 300 * S() * 2.4; let phase = 'in', t = 0;
    const f = props.fly = { x: side < 0 ? W.left - 40 : W.right + 40, y: top, tx: 0, ty: 0, a: 1 };
    try {
      yield* settle('turn_side', { fade: .12 }); let hopped = false, walkingNow = false;
      while (true) {
        t += W.dt;
        if (phase === 'in') { f.tx = dog.x + dog.face * 40 + 120 * Math.sin(t * .9); f.ty = W.ground - (150 + 60 * Math.sin(t * 1.7)) * S() * 2.4; if (t > 9 || hopped) { phase = 'out'; t = 0; } }
        else { f.tx = f.x + side * -400; f.ty = -80; if (f.y < -40 || t > 5) break; }
        const sp = phase === 'out' ? 1.6 : 1; f.x += clamp((f.tx - f.x) * 1.4, -230, 230) * sp * W.dt + Math.sin(t * 7) * 26 * W.dt; f.y += clamp((f.ty - f.y) * 1.6, -260, 260) * sp * W.dt + Math.cos(t * 11) * 34 * W.dt;
        const d = f.x - dog.x; if (Math.abs(d) > 30 && sign(d) !== dog.face && dog.v < 10) yield* turn(sign(d));
        const far = Math.abs(d) > (walkingNow ? 50 : 190) * S() * 2.4;
        if (phase === 'in' && t > 1.6 && far) {
          walkingNow = true; const step = Math.min(Math.abs(d), 300 * Math.sqrt(CFG.size / 150) * W.dt), nx = clamp(dog.x + sign(d) * step, W.left + bodyHalf(), W.right - bodyHalf());
          if (Math.abs(nx - dog.x) < .01) walkingNow = false; else { dog.stride += Math.abs(nx - dog.x) / (820 * S()); dog.x = nx; setPose(WALK[Math.floor((dog.stride % 1) * WALK.length) % WALK.length], { fade: 0 }); dog.z = 0; }
        } else {
          if (walkingNow) { walkingNow = false; setPose('turn_side', { fade: .12 }); }
          dog.z = 0; if (f.y < W.ground - 190 * S() * 2.4) setPose('stand_up', { fade: .18 }); else if (f.y > W.ground - 150 * S() * 2.4) setPose('turn_side', { fade: .18 });
          dog.wagTo = .9; dog.wagHz = 3;
          if (phase === 'in' && !hopped && t > 4 && Math.abs(d) < 130 * S() * 2.4 && !W.reduced) { hopped = true; f.ty -= 90; yield* hop(22, .5, 'hop'); setPose('stand_up', { fade: .12 }); }
        }
        yield;
      }
      yield* settle('sit_goofy', { fade: .16 }); dog.wagTo = .6; yield 1.2;
    } finally { props.fly = null; dog.z = 0; }
  }

  // ---- the pillow
  function* pillow() {
    const dir = dog.x > W.w / 2 ? -1 : 1, off = (SPR.pillow_bite.prop[0] - SPR.pillow_bite.ax) * SPR.pillow_bite.w * K('pillow_bite');
    const p = props.pillow = { x: 0, y: -80, vy: 0, a: 1, torn: false, show: true, sq: 0, rot: 0 };
    try {
      yield* settle('sit_goofy', { fade: .12 }); if (dog.face !== dir) { yield* turn(dir); yield* settle('sit_goofy', { fade: .1 }); }
      dog.x = clamp(dog.x, W.left + bodyHalf() + (dir < 0 ? off : 0), W.right - bodyHalf() - (dir > 0 ? off : 0)); p.x = dog.x + dir * off;
      let landed = false, e = 0;
      while (!landed || e < .5) {
        if (!landed) { p.vy += 2600 * W.dt; p.y += p.vy * W.dt; p.rot = -dir * .5 * Math.max(0, 1 - (p.y + 80) / (W.ground + 80)); if (p.y >= W.ground) { p.y = W.ground; landed = true; p.rot = 0; pop(.1); dog.rotTo = -.05; } }
        else { e += W.dt; p.sq = -.28 * Math.exp(-e * 9) * Math.cos(e * 26); }      // the pillow squashes and settles; he flinches in the same beat
        yield;
      }
      p.sq = 0; dog.rotTo = 0; yield .35; dog.wagTo = 1; dog.wagHz = 4; yield .5;
      if (!W.reduced) yield* hop(12, .26);                                          // the pounce
      brain.began('pillow');
      const shake = function* (t, amp) { yield* secs(t, (k, e) => { dog.rotTo = W.reduced ? 0 : amp * Math.sin(e * 46); dog.rot = dog.rotTo; }); dog.rotTo = 0; };
      p.show = false; setPose('pillow_bite', { fade: .1, pop: -.06 }); yield* shake(.8, .022);
      for (let i = 0; i < 2; i++) {
        setPose('pillow_pull', { fade: .07, pop: .12 }); puff(p.x - dir * 10, W.ground - 130 * S() * 2.4, i ? 9 : 6, dir); yield* shake(.55, .014); yield .2;
        setPose('pillow_bite', { fade: .09, pop: -.08 }); yield* shake(.6, .026);
      }
      yield .55;                                                                            // freezes
      p.show = true; p.torn = true; setPose('sit_goofy', { fade: .12 }); dog.rotTo = -.06; dog.wagTo = .2; yield 1.9;      // who, me?
      dog.rotTo = 0; dog.wagTo = .8; yield* secs(1.1, k => { p.a = 1 - k; props.tufts.forEach(q => { q.a = Math.min(q.a, 1 - k); }); });
    } finally { props.pillow = null; props.tufts.length = 0; dog.rotTo = 0; }
  }
  function puff(x, y, n, dir) { for (let i = 0; i < n; i++) props.tufts.push({ x, y, vx: dir * (40 + Math.random() * 190) * (Math.random() < .25 ? -1 : 1), vy: -(180 + Math.random() * 330), r: (5 + Math.random() * 6) * S() * 2.4, rot: Math.random() * 6, a: 1, rest: false }); }

  // ---- borrowing a window
  let winReply, winLost = false, stolen = null;
  function* steal() {
    winReply = undefined; winLost = false; post('window.pick', { mouth: (1 - SPR.stand_up.mouth[1]) * SPR.stand_up.h * K('stand_up'), room: 2 * bodyHalf() + 40 });
    if (!native && props.fakeWin) winReply = Object.assign({ ok: true, movable: true }, props.fakeWin);
    let t = 0; while (winReply === undefined && t < 1.2) { t += W.dt; yield; }
    const win = winReply; if (!win || !win.ok) { yield* sit(); return; }
    // Stand on the side with more room and pull toward that screen edge.
    const side = (W.right - (win.x + win.w)) >= (win.x - W.left) ? 1 : -1, edge = () => (side > 0 ? win.x + win.w : win.x) + (stolen ? stolen.dx : 0);
    const reach = (SPR.stand_up.mouth[0] - SPR.stand_up.ax) * SPR.stand_up.w * K('stand_up');
    brain.began('steal'); stolen = { dx: 0, side, win, at: 0, away: false };
    try {
      yield* runTo(() => edge() + side * (reach + 30), { speed: 420 }); if (dog.face !== -side) yield* turn(-side);
      setPose('stand_up', { fade: .12 }); const gx = edge() + side * reach, sx = dog.x; yield* secs(.25, k => { dog.x = lerp(sx, gx, ease(k)); });
      yield* secs(1.1, (k, e) => { dog.rotTo = .03 * Math.sin(e * 22); });                    // a testing nibble
      dog.rotTo = 0; if (winLost) return;
      setPose('tug_back', { fade: .08, pop: -.1 });
      if (!win.movable) {                                                                    // no permission: he tries, it will not budge
        for (let i = 0; i < 3; i++) { yield* secs(.5, k => { dog.rotTo = .07 * Math.sin(k * Math.PI); dog.x = gx + side * 5 * Math.sin(k * Math.PI); }); yield .22; }
        dog.rotTo = 0; stolen = null; yield* settle('sit_goofy', { fade: .15 }); yield 1.2; return;
      }
      const limit = side > 0 ? Math.max(0, W.right - CFG.steal.keepVisible - win.x) : Math.max(0, win.x + win.w - CFG.steal.keepVisible - W.left);
      while (Math.abs(stolen.dx) < limit - 1) {
        if (winLost) break; const from = stolen.dx, to = side * Math.min(limit, Math.abs(from) + CFG.steal.pull * (W.reduced ? .7 : 1) * 2.2);
        yield* secs(.36, k => { const e = ease(k); stolen.dx = lerp(from, to, e); dog.x = gx + stolen.dx; dog.rotTo = .06 * Math.sin(k * Math.PI); moveWin(); });
        setPose(Math.random() < .3 ? 'stand_up' : 'tug_back', { fade: .1 }); yield .16; setPose('tug_back', { fade: .06, pop: -.05 });
      }
      dog.rotTo = 0; if (winLost) { stolen = null; yield* settle('turn_side'); yield .8; return; }
      stolen.away = true; stolen.at = W.t; post('window.hold');
      if (dog.face !== side) yield* turn(side); yield* runTo(() => (side > 0 ? W.right + 260 : W.left - 260), { speed: 560, offscreen: true }); yield 1.4;      // off he goes
      yield* runTo(() => clamp(edge() + side * 10, W.left + bodyHalf(), W.right - bodyHalf()), { speed: 380 });
      yield* settle('sit_goofy', { fade: .14 }); dog.wagTo = 1; dog.rotTo = -.06;                // very pleased with himself
    } finally { dog.rotTo = 0; if (stolen && !stolen.away) { releaseWin(false); } }
  }
  function moveWin() { if (!stolen) return; if (props.fakeWin) props.fakeWin.dx = stolen.dx; post('window.move', { dx: Math.round(stolen.dx) }); }
  function releaseWin(restore) { if (!stolen) return; if (props.fakeWin) props.fakeWin.dx = restore === false && !winLost ? 0 : props.fakeWin.dx; post('window.release', { restore: restore !== false && !winLost }); stolen = null; }
  function* returnWindow() {
    if (!stolen) return; brain.began('return-window'); const st = stolen, win = st.win, side = st.side;
    const reach = (SPR.brace.mouth[0] - SPR.brace.ax) * SPR.brace.w * K('brace'), edge = () => (side > 0 ? win.x + win.w : win.x) + st.dx;
    try {
      if (!winLost) {
        yield* runTo(() => clamp(edge() + side * (reach + 6), W.left - 200, W.right + 200), { speed: 520, offscreen: true }); if (dog.face !== -side) yield* turn(-side);
        setPose('brace', { fade: .1, pop: -.06 }); const from = st.dx, dur = clamp(Math.abs(from) / 520, .5, 1.6);
        yield* secs(dur, k => { st.dx = lerp(from, 0, ease(k)); dog.x = edge() + side * reach; dog.z = 3 * Math.abs(Math.sin(k * 30)); moveWin(); if (winLost) st.dx = st.dx; });
        dog.z = 0;
      }
    } finally { releaseWin(true); }
    yield* settle('sit_goofy', { fade: .14 }); dog.wagTo = 1; yield 1.2;
  }

  // ---- the day
  const ACT = { sit, stand, look, lie, sleep, butterfly, pillow, leash, steal, stretch };
  let hasWindow = false, forced = null, first = true;
  function* life() {
    if (first) { first = false; yield* enter(); }
    while (true) {
      if (queued) { const q = queued; queued = null; yield* q(); continue; }
      if (stolen && stolen.away && (W.t - stolen.at > CFG.steal.holdFor || winLost)) { yield* returnWindow(); continue; }
      const a = forced || brain.next({ hasWindow: hasWindow || !!props.fakeWin }); forced = null;
      brain.began(a); dog.breath = 1; yield* (ACT[a] || sit)();
      if (a === 'butterfly' || a === 'steal' || a === 'stretch') { yield* settle('turn_side', { fade: .12 }); dog.wagTo = .8; dog.wagHz = 2.4; yield* idleFor(1.6); }      // stands a moment after doing something, then back to his sit
    }
  }
  // Something the person did. It runs now if Rio can be interrupted, otherwise right after what he is finishing.
  function ask(name, make) { if (W.paused) return; if (brain.canInterrupt()) { queued = null; start(name, (function* () { yield* make(); })()); } else queued = make; }

  // ---- ball physics
  function stepBall() {
    if (ball.state !== 'air') return; const f = CFG.fetch, dt = W.dt, floor = W.ground - ball.r;
    ball.vy += f.gravity * dt; ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.rot += ball.vx * dt / ball.r;
    if (ball.x < W.left + ball.r) { ball.x = W.left + ball.r; ball.vx = Math.abs(ball.vx) * .55; } if (ball.x > W.right - ball.r) { ball.x = W.right - ball.r; ball.vx = -Math.abs(ball.vx) * .55; }
    if (ball.y < ball.r + 2) { ball.y = ball.r + 2; ball.vy = Math.abs(ball.vy) * .4; }
    if (ball.y >= floor) { ball.y = floor; const b = f.bounce[Math.min(ball.bounces, f.bounce.length - 1)]; if (ball.vy > 150 && ball.bounces < 3) { ball.vy = -ball.vy * b; ball.bounces++; ball.vx *= .82; } else { ball.vy = 0; ball.vx -= ball.vx * Math.min(1, f.friction * dt); if (Math.abs(ball.vx) < 12) { ball.vx = 0; ball.state = 'rest'; } } }
  }
  function throwBall(vx, vy, fromX) { const m = CFG.fetch.maxThrow, sp = Math.hypot(vx, vy); if (sp > m) { vx *= m / sp; vy *= m / sp; } ball.vx = vx; ball.vy = vy; ball.bounces = 0; ball.state = 'air'; ball.throwX = fromX === undefined ? ball.x : fromX; brain.interacted('throw'); ask('fetch', fetch); }

  // ---- pointer
  const ptr = { x: 0, y: 0, vx: 0, down: false, mode: null, sx: 0, sy: 0, t0: 0, trail: [], moved: false, ox: 0, oy: 0 };
  const hitBall = (x, y) => (ball.state === 'rest' || ball.state === 'air') && Math.hypot(x - ball.x, y - ball.y) < ball.r + 16;
  function dogBox() { const s = SPR[dog.pose], k = s ? K(dog.pose) : 1; if (!s || !s.w) return null; const w = s.w * k, h = s.h * k, left = dog.face > 0 ? dog.x - s.ax * w : dog.x - (1 - s.ax) * w; return { x: left + w * .08, y: W.ground - dog.z - dog.lift - h * .96, w: w * .84, h: h * .96 }; }
  const hitDog = (x, y) => { const b = dogBox(); return b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; };
  cv.addEventListener('pointerdown', e => {
    if (e.button === 2) { if (hitDog(e.clientX, e.clientY)) post('menu'); return; }
    if (W.paused || W.hidden) return; if (dog.placing) { dog.placing = false; dog.carried = false; post('capture', { on: false }); return; }
    ptr.down = true; ptr.x = ptr.sx = e.clientX; ptr.y = ptr.sy = e.clientY; ptr.t0 = performance.now(); ptr.moved = false; ptr.trail = [{ x: ptr.x, y: ptr.y, t: ptr.t0 }];
    if (hitBall(ptr.x, ptr.y)) { ptr.mode = 'ball'; ptr.ox = ball.x - ptr.x; ptr.oy = ball.y - ptr.y; ptr.wasRest = ball.state === 'rest'; }
    else if (hitDog(ptr.x, ptr.y)) { ptr.mode = 'dog'; ptr.ox = dog.x - ptr.x; }
    else { ptr.mode = null; ptr.down = false; return; }
    try { cv.setPointerCapture(e.pointerId); } catch (_) { } post('capture', { on: true });
  });
  cv.addEventListener('pointermove', e => {
    const now = performance.now(), px = ptr.x; ptr.x = e.clientX; ptr.y = e.clientY; ptr.vx = lerp(ptr.vx, (ptr.x - px) / Math.max(.004, W.dt), .3); if (!ptr.down) return;
    ptr.trail.push({ x: ptr.x, y: ptr.y, t: now }); while (ptr.trail.length > 2 && now - ptr.trail[0].t > 100) ptr.trail.shift();
    if (!ptr.moved && Math.hypot(ptr.x - ptr.sx, ptr.y - ptr.sy) > 6) {
      ptr.moved = true;
      if (ptr.mode === 'ball') { ball.state = 'held'; brain.interacted('grab'); if (brain.canInterrupt()) ask('fetch', fetch); }
      if (ptr.mode === 'dog' && brain.canInterrupt()) { dog.carried = true; queued = null; start('carried', carried()); }
    }
    if (ptr.mode === 'ball' && ball.state === 'held') { ball.x = clamp(ptr.x + ptr.ox * .3, W.left + ball.r, W.right - ball.r); ball.y = Math.min(W.ground - ball.r, ptr.y + ptr.oy * .3); }
    if (ptr.mode === 'dog' && dog.carried) { dog.x = ptr.x + ptr.ox; dog.lift = Math.max(0, W.ground - ptr.y - 80 * S() * 2); }
  });
  function up() {
    if (!ptr.down) return; ptr.down = false; post('capture', { on: false });
    if (ptr.mode === 'ball') {
      if (ball.state === 'held') { const a = ptr.trail[0], b = ptr.trail[ptr.trail.length - 1], dt = Math.max(.016, (b.t - a.t) / 1000); throwBall((b.x - a.x) / dt, (b.y - a.y) / dt, ball.x); }
      else if (ptr.wasRest) { const dir = ball.x < dog.x ? -1 : 1, room = dir > 0 ? W.right - ball.x : ball.x - W.left; const d = (room > 260 ? dir : -dir); throwBall(d * (700 + Math.random() * 500), -(820 + Math.random() * 260), ball.x); }      // a click throws it for you
    } else if (ptr.mode === 'dog') {
      if (dog.carried) dog.carried = false;
      else if (!ptr.moved) pet();
    }
    ptr.mode = null;
  }
  cv.addEventListener('contextmenu', e => e.preventDefault()); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  function pet() {
    if (currentName === 'pet' && W.t < petUntil + .4) { petUntil = W.t + 1.4; return; }
    if (brain.activity === 'leash') attended = true;
    if (stolen && stolen.away) { brain.interacted('pet'); ask('return', returnWindow); return; }      // attention gets the window back
    ask('pet', petted);
  }

  // ---- drawing
  function drawSprite(name, alpha, wagAmp) {
    const s = SPR[name]; let im = IMG[name]; const an = ANIMS[name];
    if (an && alpha >= 1) {      // living frames: panting, or the tail swaying from its root
      if (an.pant && dog.pant > 0) im = IMG[name + '_pant' + (Math.floor(dog.animT * 29) % an.pant)] || im;
      else if (an.wag && wagAmp > .1) im = IMG[name + '_wag' + (Math.floor(dog.wagPhase / (Math.PI * 2) * an.wag) % an.wag)] || im;
    }
    if (!im) return; const k = K(name); let ox = s.ax * s.w, oy = s.h - 6;
    if (s.cyc) { const c = CYC[s.cyc]; ox = c.frames[s.i].hx - 71 / c.k; oy = c.ground; }      // drawn cycles: one ground line, body held by the harness
    const an2 = ANCH[name];
    if (an2 && name.indexOf('run_') === 0) {      // run frames are pinned by the harness, so the body glides and only the legs change
      ox = an2.hx * s.w - 71; const ph = dog.stride % 1; oy = (s.h - an2.below) + 228 - 14 * Math.cos(ph * Math.PI * 4);
    }
    const br = 1 + (name === 'sleep' ? .016 : .011) * Math.sin(W.t * 2.3 * dog.breath);
    g.save(); g.globalAlpha = alpha * dog.alpha; g.translate(dog.x, W.ground - dog.z - dog.lift); g.rotate(dog.rot * dog.face);
    g.scale(dog.face * k * (1 - dog.sq * .55), k * (1 + dog.sq) * br);
    const tr = null;      // the old strip-shifting tail is gone; tails now move as their own layer
    if (!tr || wagAmp < .02) { g.drawImage(im, -ox, -oy); const ey = EYES[name]; if (ey && dog.blink > 0 && dog.pant <= 0 && IMG[name + '_eyes']) g.drawImage(IMG[name + '_eyes'], ey.x - ox, ey.y - oy); g.restore(); return; }
    const x0 = Math.floor(tr[0] * s.w), y0 = Math.floor(tr[1] * s.h), x1 = Math.ceil(tr[2] * s.w), y1 = Math.ceil(tr[3] * s.h), fromTop = tr[4] === 'top', hh = y1 - y0, step = 3;
    g.save(); g.beginPath(); g.rect(-ox, -oy, s.w, s.h); g.rect(x0 - ox, y0 - oy, x1 - x0, hh); g.clip('evenodd'); g.drawImage(im, -ox, -oy); g.restore();
    const amp = (fromTop ? 20 : 34) * wagAmp;
    for (let y = y0; y < y1; y += step) { const u = fromTop ? (y - y0) / hh : (y1 - y) / hh, dx = amp * Math.pow(u, 1.35) * Math.sin(dog.wagPhase - 1.7 * u); g.drawImage(im, x0, y, x1 - x0, Math.min(step, y1 - y), x0 - ox + dx, y - oy, x1 - x0, Math.min(step, y1 - y) + .7); }
    g.restore();
  }
  function drawBall() {
    if (ball.state === 'hidden' || ball.state === 'mouth') return; const r = ball.r, h = W.ground - ball.y - r;
    g.save(); g.globalAlpha = clamp(.22 - h / 2200, .04, .22); g.fillStyle = '#000'; g.beginPath(); g.ellipse(ball.x, W.ground + 1, r * (1.05 + h / 900), r * .28, 0, 0, 7); g.fill(); g.restore();
    g.save(); g.translate(ball.x, ball.y); g.rotate(ball.rot);
    const gr = g.createRadialGradient(-r * .35, -r * .4, r * .1, 0, 0, r); gr.addColorStop(0, '#eaf76a'); gr.addColorStop(.6, '#cfe53a'); gr.addColorStop(1, '#a9c41f');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.lineWidth = Math.max(1.2, r * .15); g.strokeStyle = '#6a4a2c'; g.stroke();
    g.save(); g.beginPath(); g.arc(0, 0, r - g.lineWidth / 2, 0, 7); g.clip(); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = Math.max(1, r * .14); g.beginPath(); g.arc(-r * 1.05, 0, r * .95, -1, 1); g.stroke(); g.beginPath(); g.arc(r * 1.05, 0, r * .95, Math.PI - 1, Math.PI + 1); g.stroke(); g.restore();
    g.restore();
  }
  function drawPillow(p) {
    if (!p || !p.show) return; const k = S() * 2.4, w = 118 * k, h = 50 * k; g.save(); g.globalAlpha = p.a; g.translate(p.x, p.y); g.rotate(p.rot || 0); g.scale(1 - (p.sq || 0) * .5, 1 + (p.sq || 0));
    g.fillStyle = 'rgba(0,0,0,.14)'; g.beginPath(); g.ellipse(0, 1, w * .5, 5 * k, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(-w * .5, -2 * k); g.quadraticCurveTo(-w * .42, -h * .55, -w * .46, -h); g.quadraticCurveTo(0, -h * .8, w * .46, -h); g.quadraticCurveTo(w * .42, -h * .5, w * .5, -2 * k); g.quadraticCurveTo(0, -8 * k, -w * .5, -2 * k); g.closePath();
    g.fillStyle = '#e8705f'; g.fill(); g.lineWidth = 2.2 * k; g.strokeStyle = '#7b3a2c'; g.lineJoin = 'round'; g.stroke();
    g.setLineDash([5 * k, 4 * k]); g.lineWidth = 1.4 * k; g.strokeStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.moveTo(-w * .4, -9 * k); g.quadraticCurveTo(0, -14 * k, w * .4, -9 * k); g.stroke(); g.setLineDash([]);
    if (p.torn) { g.fillStyle = '#fff'; g.strokeStyle = '#7b3a2c'; g.lineWidth = 1.6 * k; for (const [x, y, r] of [[-w * .2, -h * .92, 9], [-w * .08, -h * 1.02, 11], [w * .04, -h * .9, 8]]) { g.beginPath(); g.arc(x, y, r * k, 0, 7); g.fill(); g.stroke(); } }
    g.restore();
  }
  function drawTufts() { for (const q of props.tufts) { if (!q.rest) { q.vy += 900 * W.dt; q.vx *= 1 - 1.5 * W.dt; q.x += q.vx * W.dt; q.y += q.vy * W.dt * .55; q.rot += q.vx * W.dt * .02; if (q.y >= W.ground - q.r * .6) { q.y = W.ground - q.r * .6; q.rest = true; } } g.save(); g.globalAlpha = q.a; g.translate(q.x, q.y); g.rotate(q.rot); g.fillStyle = '#fffdf8'; g.strokeStyle = '#8a6a55'; g.lineWidth = 1.3; g.beginPath(); for (let i = 0; i < 5; i++) { const a = i * 1.257; g.moveTo(Math.cos(a) * q.r * .45 + q.r * .55, Math.sin(a) * q.r * .45); g.arc(Math.cos(a) * q.r * .45, Math.sin(a) * q.r * .45, q.r * .55, 0, 7); } g.stroke(); g.fill(); g.restore(); } }
  function drawFly(f) { if (!f || !IMG.butterfly) return; const im = IMG.butterfly, k = S() * 1.15, flap = .25 + .75 * Math.abs(Math.sin(W.t * 17)); g.save(); g.translate(f.x, f.y); g.rotate(Math.sin(W.t * 5) * .2); g.scale(k * flap * (f.tx < f.x ? -1 : 1), k); g.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight / 2); g.restore(); }
  // The patting hand: the five frames of the meme hand, cut from the owner's reference clip.
  const PAT = [-.02, -.07, -.09, -.05, -.02];      // how far he is squished on each of the five frames
  function drawHand(hd) {
    if (!hd) return; const im = IMG['hand' + hd.f]; if (!im) return; const s = SPR.sit_goofy, k = K('sit_goofy');
    const headW = 215 * k, w = headW * 1.85, h = w * im.naturalHeight / im.naturalWidth, top = W.ground - (s.h - 6) * k;
    const cx = dog.x + dog.face * (.66 - s.ax) * s.w * k;
    g.save(); g.globalAlpha = hd.a; g.translate(cx, top); g.scale(dog.face < 0 ? -1 : 1, 1); g.imageSmoothingEnabled = true;
    g.drawImage(im, -w * .68, -h * .405 - (1 - hd.a) * h * .3, w, h); g.restore();
  }
  function drawFakeWin(w) { if (!w) return; const x = w.x + (w.dx || 0); g.save(); g.fillStyle = '#fff'; g.strokeStyle = '#b9c0cc'; g.lineWidth = 1; g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 30; g.shadowOffsetY = 10; g.beginPath(); g.roundRect(x, w.y, w.w, w.h, 10); g.fill(); g.shadowColor = 'transparent'; g.stroke(); g.fillStyle = '#eceff3'; g.beginPath(); g.roundRect(x, w.y, w.w, 30, [10, 10, 0, 0]); g.fill(); ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(x + 18 + i * 20, w.y + 15, 6, 0, 7); g.fill(); }); g.restore(); }
  function draw() {
    const d = devicePixelRatio || 1; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W.w, W.h); if (W.hidden) return;
    if (W.debugBg) { g.fillStyle = W.debugBg; g.fillRect(0, 0, W.w, W.h); g.fillStyle = 'rgba(128,128,128,.25)'; g.fillRect(0, W.ground, W.w, 2); }
    drawFakeWin(props.fakeWin);
    const sh = SPR[dog.pose], wide = (sh && sh.w ? sh.w * K(dog.pose) : 500 * S()) * .42, hgt = dog.z + dog.lift;
    g.save(); g.globalAlpha = clamp(.2 - hgt / 1600, .05, .2) * dog.alpha; g.fillStyle = '#000'; g.beginPath(); g.ellipse(dog.x, W.ground + 1, wide * (1 + hgt / 700), 7 * S() * 2.4, 0, 0, 7); g.fill(); g.restore();
    drawPillow(props.pillow);
    if (dog.fade < 1 && dog.prev) { const k = ease(dog.fade); drawSprite(dog.prev, 1 - k, dog.wag); drawSprite(dog.pose, k, dog.wag); } else drawSprite(dog.pose, 1, dog.wag);
    drawBall(); drawTufts(); drawFly(props.fly); drawHand(props.hand);
  }

  // ---- telling the shell where clicks should land
  let lastHit = '';
  function publishHits() { const r = []; const b = dogBox(); if (b && !W.hidden) r.push([Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h)]); if (!W.hidden && (ball.state === 'rest' || ball.state === 'air')) r.push([Math.round(ball.x - ball.r - 16), Math.round(ball.y - ball.r - 16), Math.round(ball.r * 2 + 32), Math.round(ball.r * 2 + 32)]); const s = JSON.stringify(r); if (s !== lastHit) { lastHit = s; post('hit', { rects: r }); } }

  // ---- main loop
  let last = performance.now(), acc = 0;
  function frame(now) {
    requestAnimationFrame(frame); let dt = (now - last) / 1000; last = now; if (W.paused || W.hidden) { return; } if (dt > .1) dt = .016;
    if (W.low && !ptr.down) { acc += dt; if (acc < 1 / 20) return; dt = acc; acc = 0; }
    tick(dt);
  }
  function tick(dt) {
    W.dt = dt; W.t += dt; brain.tick(dt); stepSeq(); stepBall();
    dog.fade = Math.min(1, dog.fade + dt / Math.max(.01, dog.fadeDur));
    for (let left = dt; left > 0; left -= 1 / 120) { const h = Math.min(left, 1 / 120); dog.sqv += (-260 * dog.sq - 22 * dog.sqv) * h; dog.sq = clamp(dog.sq + dog.sqv * h, -.3, .3); }
    dog.rot = lerp(dog.rot, dog.rotTo, 1 - Math.pow(.0005, dt)); dog.wag = lerp(dog.wag, dog.wagTo, 1 - Math.pow(.02, dt)); dog.wagPhase += dt * dog.wagHz * Math.PI * 2; dog.animT += dt; if (dog.pant > 0) dog.pant -= dt; dog.blink -= dt; dog.nextBlink -= dt; if (dog.nextBlink < 0) { dog.nextBlink = 2.5 + Math.random() * 4; dog.blink = .13; }
    draw(); publishHits();
  }

  // ---- what the shell and the tests can call
  const Rio = window.Rio = {
    world: W, dog, ball, brain, props, SPR, tick, cfg: CFG, throwBall,
    init(o = {}) { native = o.native ? true : native; if (o.size) CFG.size = o.size; if (o.x !== undefined && o.x !== null) dog.homeX = o.x; if (o.reduced !== undefined) W.reduced = brain.reduced = !!o.reduced; if (o.mischief !== undefined) brain.mischief = !!o.mischief; Rio.bounds(o); },
    bounds(o) { if (o.ground !== undefined) W.ground = o.ground; if (o.left !== undefined) W.left = o.left; if (o.right !== undefined) W.right = o.right; resize(); },
    windows(n) { hasWindow = n > 0; },
    windowReply(r) { winReply = r; }, windowLost() { winLost = true; },
    cmd(c, v) {
      if (c === 'throw') { if (ball.state === 'rest') { ptr.wasRest = true; const d = dog.x > W.w / 2 ? -1 : 1; throwBall(d * (800 + Math.random() * 500), -900, ball.x); } }
      else if (c === 'pet') pet();
      else if (c === 'move') { if (brain.canInterrupt()) { dog.placing = true; dog.carried = true; ptr.x = dog.x; ptr.y = W.ground - 200; queued = null; start('carried', carried()); post('capture', { on: true }); } }
      else if (c === 'rest') { forced = 'sleep'; ask('rest', function* () { }); }
      else if (c === 'emote') { if (v === 'goofy') ask('goofy', function* () { yield* settle('sit_goofy'); dog.wagTo = 1; dog.rotTo = -.07; yield 2.5; dog.rotTo = 0; }); else if (ACT[v]) { forced = v; ask('emote', function* () { }); } }
      else if (c === 'size') { CFG.size = +v; resize(); }
      else if (c === 'reduced') { W.reduced = brain.reduced = !!v; }
      else if (c === 'mischief') { brain.mischief = !!v; }
      else if (c === 'pause') { W.paused = !!v; last = performance.now(); if (v && stolen) releaseWin(true); }
      else if (c === 'hide') { W.hidden = !!v; last = performance.now(); if (v) { if (stolen) releaseWin(true); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); post('hit', { rects: [] }); lastHit = ''; } }
      else if (c === 'quit') { if (stolen) releaseWin(true); }
    },
    current: () => currentName + ':' + brain.activity,
  };
  loaded.then(() => { resize(); dog.x = W.right + 400; Rio.ready = true; post('ready'); if (!window.RIO_MANUAL) requestAnimationFrame(frame); });
})();
