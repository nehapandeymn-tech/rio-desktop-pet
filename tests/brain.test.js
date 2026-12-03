const test = require('node:test'); const assert = require('node:assert');
const CONFIG = require('../web/config.js'); const { Brain, mulberry32 } = require('../web/brain.js');
function make(hour, seed = 7) { const clock = { t: 1000 }; const b = new Brain(CONFIG, { now: () => clock.t, hour: () => hour, random: mulberry32(seed) }); return { b, clock }; }
// Runs the brain for `minutes`, taking each activity for its dwell time. Returns the list of activities.
function live(b, clock, minutes, ctx = {}) { const out = []; const end = clock.t + minutes * 60; b.began('sit'); while (clock.t < end) { const a = b.next(ctx); b.began(a); out.push({ a, t: clock.t }); const d = b.dwell(a) || 20; b.tick(d); clock.t += d; b.ended(a, false); } return out; }

test('morning shows leash interest, night does not', () => {
  const m = make(8), n = make(2);
  const am = live(m.b, m.clock, 240).filter(x => x.a === 'leash').length;
  const pm = live(n.b, n.clock, 240).filter(x => x.a === 'leash').length;
  assert.ok(am >= 2, 'leash in the morning: ' + am); assert.strictEqual(pm, 0);
});
test('night is uninterrupted rest: no butterfly, pillow or window', () => {
  const { b, clock } = make(1); const acts = live(b, clock, 300, { hasWindow: true }).map(x => x.a);
  assert.ok(!acts.includes('butterfly') && !acts.includes('pillow') && !acts.includes('steal'));
  assert.ok(acts.filter(a => a === 'sleep').length / acts.length > 0.5, 'mostly asleep');
});
test('afternoon mixes quiet company with play', () => {
  const { b, clock } = make(14); const acts = live(b, clock, 360).map(x => x.a);
  assert.ok(acts.includes('butterfly') || acts.includes('pillow')); assert.ok(acts.includes('sit') && acts.includes('lie'));
});
test('rests after three to five brisk fetches', () => {
  const { b } = make(15); let n = 0, r = null; while (!r && n < 10) { r = b.fetched(); n++; }
  assert.strictEqual(r, 'pant'); assert.ok(n >= 3 && n <= 5, 'rested after ' + n);
});
test('pillow and butterfly obey their cooldowns', () => {
  const { b, clock } = make(14, 3); b.boredom = 1; b.energy = 1; const acts = live(b, clock, 600);
  for (const k of ['pillow', 'butterfly']) { const ts = acts.filter(x => x.a === k).map(x => x.t); for (let i = 1; i < ts.length; i++) assert.ok(ts[i] - ts[i - 1] >= CONFIG.cooldown[k], k + ' too soon'); assert.ok(ts.length >= 1, k + ' happened'); }
});
test('nothing repeats back to back while awake', () => {
  const { b, clock } = make(13, 11); const acts = live(b, clock, 300).map(x => x.a);
  for (let i = 1; i < acts.length; i++) if (acts[i] !== 'sleep') assert.notStrictEqual(acts[i], acts[i - 1]);
});
test('pickup, drop and a borrowed window cannot be interrupted', () => {
  const { b } = make(12); for (const a of ['pickup', 'drop', 'steal', 'pillow']) assert.strictEqual(b.canInterrupt(a), false); assert.strictEqual(b.canInterrupt('sit'), true);
});
test('an ignored walk request leads to the window, and only with mischief on', () => {
  const a = make(9); a.b.began('leash'); a.b.ended('leash', false); assert.strictEqual(a.b.next({ hasWindow: true }), 'steal');
  const c = make(9); c.b.mischief = false; c.b.began('leash'); c.b.ended('leash', false); assert.notStrictEqual(c.b.next({ hasWindow: true }), 'steal');
  const d = make(9); d.b.began('leash'); d.b.ended('leash', true); assert.notStrictEqual(d.b.next({ hasWindow: true }), 'steal');
});
test('same seed, same day', () => { const x = make(10, 42), y = make(10, 42); assert.deepStrictEqual(live(x.b, x.clock, 120).map(v => v.a), live(y.b, y.clock, 120).map(v => v.a)); });
