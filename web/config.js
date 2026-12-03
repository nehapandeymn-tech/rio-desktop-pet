// Every tunable number for Rio lives here. Times are in seconds.
(function (root) {
  const CONFIG = {
    size: 150,                       // standing height in logical pixels (96 / 150 / 192 from the menu)
    dayparts: { morning: [7, 11], midday: [11, 17], evening: [17, 22] },   // anything else is night
    dwell: {                         // [min, max] time an activity is held before the next choice
      sit: [12, 30], stand: [8, 18], look: [5, 9], lie: [20, 45], pant: [14, 22],
      sleep: [120, 480], leash: [16, 24], stretch: [2, 3],
    },
    cooldown: { butterfly: 240, pillow: 420, leash: 300, steal: 600, sleep: 90, look: 20, stretch: 60 },
    fetch: { restAfter: [3, 5], maxThrow: 2600, gravity: 2600, bounce: [0.52, 0.34], friction: 2.4 },
    ignore: { askForWalkAfter: 150, stealAfterIgnoredLeash: 1 },   // seconds without attention before he asks
    steal: { keepVisible: 150, holdFor: 35, pull: 26 },
    needs: { boredomPerMin: 0.09, energyDrainFetch: 0.07, energyGainSleepPerMin: 0.12, energyDrainIdlePerMin: 0.004 },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = CONFIG; else root.RIO_CONFIG = CONFIG;
})(typeof self !== 'undefined' ? self : this);
