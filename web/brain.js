// Rio's inner life. Pure logic: no drawing, no timers. The clock and the dice are passed in,
// so a test can replay a particular morning or evening exactly.
(function (root) {
  function mulberry32(seed) { let a = seed >>> 0; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Things that must finish before anything else may start.
  const LOCKED = new Set(['pickup', 'drop', 'steal', 'return-window', 'pillow', 'enter', 'wake']);

  class Brain {
    constructor(config, opts = {}) {
      this.cfg = config;
      this.now = opts.now || (() => Date.now() / 1000);          // seconds
      this.hour = opts.hour || (() => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; });
      this.rand = opts.random || Math.random;
      this.energy = 0.8; this.playfulness = 0.6; this.social = 0.5; this.boredom = 0.2;
      this.activity = 'enter'; this.recent = []; this.lastUsed = {};
      this.lastInteraction = this.now(); this.fetchStreak = 0; this.restAt = this._restTarget();
      this.leashIgnored = 0; this.mischief = true; this.reduced = false;
    }
    _restTarget() { const [a, b] = this.cfg.fetch.restAfter; return a + Math.floor(this.rand() * (b - a + 1)); }
    daypart() { const h = this.hour(), d = this.cfg.dayparts; for (const k in d) if (h >= d[k][0] && h < d[k][1]) return k; return 'night'; }
    canInterrupt(activity) { return !LOCKED.has(activity || this.activity); }
    dwell(activity) { const r = this.cfg.dwell[activity]; if (!r) return 0; let t = r[0] + this.rand() * (r[1] - r[0]); if (activity === 'sleep' && this.daypart() === 'night') t *= 1.5; return t; }

    // Passive drift. dt in seconds.
    tick(dt) {
      const n = this.cfg.needs, m = dt / 60;
      if (this.activity === 'sleep') { this.energy = clamp(this.energy + n.energyGainSleepPerMin * m, 0, 1); this.boredom = clamp(this.boredom - 0.02 * m, 0, 1); }
      else { this.energy = clamp(this.energy - n.energyDrainIdlePerMin * m, 0, 1); this.boredom = clamp(this.boredom + n.boredomPerMin * m, 0, 1); }
      this.social = clamp(this.social + 0.03 * m, 0, 1);
      this.playfulness = clamp(this.playfulness + (this.energy - 0.4) * 0.05 * m, 0, 1);
    }
    interacted(kind) {
      this.lastInteraction = this.now(); this.leashIgnored = 0;
      if (kind === 'pet') { this.social = clamp(this.social - 0.25, 0, 1); this.boredom = clamp(this.boredom - 0.1, 0, 1); }
      if (kind === 'throw') { this.boredom = clamp(this.boredom - 0.2, 0, 1); }
    }
    fetched() {
      this.fetchStreak++; this.energy = clamp(this.energy - this.cfg.needs.energyDrainFetch, 0, 1);
      this.boredom = clamp(this.boredom - 0.25, 0, 1); this.social = clamp(this.social - 0.1, 0, 1);
      if (this.fetchStreak >= this.restAt) { this.fetchStreak = 0; this.restAt = this._restTarget(); return 'pant'; }
      return null;
    }
    began(activity) { this.activity = activity; this.lastUsed[activity] = this.now(); this.recent.push(activity); if (this.recent.length > 6) this.recent.shift(); }
    ended(activity, attended) { if (activity === 'leash') this.leashIgnored = attended ? 0 : this.leashIgnored + 1; }
    _cool(a) { const c = this.cfg.cooldown[a]; if (!c) return true; const t = this.lastUsed[a]; return t === undefined || this.now() - t >= c; }

    // Decide what to do when the current activity has run its course.
    next(ctx = {}) {
      const part = this.daypart(), quiet = this.now() - this.lastInteraction, last = this.recent[this.recent.length - 1];
      // He asked for a walk and was ignored: the window gets it.
      if (this.leashIgnored >= this.cfg.ignore.stealAfterIgnoredLeash && this.mischief && ctx.hasWindow && this._cool('steal') && part !== 'night') { this.leashIgnored = 0; return 'steal'; }
      const w = { sit: 6, stand: 0.8, look: 0.8, lie: 1.6, sleep: 0.3, butterfly: 0, pillow: 0, leash: 0, stretch: 0.4 };
      if (part === 'morning') { w.leash += 1.6; w.stretch += 1; w.stand += 1; w.sleep = 0.1; }
      if (part === 'midday') { w.butterfly += 0.9; w.lie += 0.5; if (this.boredom > 0.6 && this.energy > 0.5) w.pillow += 1.4; }
      if (part === 'evening') { w.leash += 1.0; w.lie += 1.5; w.sit += 1; w.butterfly += 0.2; }
      if (part === 'night') { w.sleep += 9; w.lie += 2; w.sit = 0.6; w.stand = 0.2; w.look = 0.2; w.stretch = 0; }
      if (this.energy < 0.3) { w.sleep += 4; w.lie += 2; w.butterfly = 0; w.pillow = 0; }
      if (quiet > this.cfg.ignore.askForWalkAfter && part !== 'night') w.leash += 2.5 * this.social + 1;
      if (quiet > 240 && this.energy < 0.6) w.sleep += 1.5;
      if (this.boredom > 0.7 && this.energy > 0.6 && part !== 'night') { w.butterfly += 0.8; w.pillow += 0.8; }
      if (this.reduced) { w.butterfly *= 0.4; w.pillow *= 0.4; }
      if (last === 'sleep') { w.stretch += 6; w.sleep *= (part === 'night' ? 1 : 0.1); }
      for (const a in w) { if (!this._cool(a)) w[a] = 0; }
      if (last && last !== 'sleep' && w[last] !== undefined) w[last] = 0;          // no immediate repeats
      if (part === 'night' && last === 'sleep') { w.sleep = 12; }                    // nights are for sleeping through
      let total = 0; for (const a in w) total += w[a];
      if (total <= 0) return 'sit';
      let r = this.rand() * total;
      for (const a in w) { r -= w[a]; if (r <= 0) return a; }
      return 'sit';
    }
  }
  const api = { Brain, mulberry32, LOCKED };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RioBrain = api;
})(typeof self !== 'undefined' ? self : this);
