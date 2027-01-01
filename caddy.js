// The bag and the virtual caddy. Distances are yards, as the player enters them.
window.Caddy = (() => {
  const CLUBS = ['Driver', '3 wood', '5 wood', 'Hybrid', '4 iron', '5 iron', '6 iron', '7 iron', '8 iron', '9 iron', 'Pitching wedge', 'Gap wedge', 'Sand wedge', 'Lob wedge'];
  const SHARE = [1, .92, .87, .83, .8, .76, .72, .67, .62, .57, .52, .45, .38, .3];
  const drive = hcp => Math.max(130, Math.round(245 - 3.5 * hcp));
  const guess = hcp => Object.fromEntries(CLUBS.map((c, i) => [c, Math.round(drive(hcp) * SHARE[i] / 5) * 5]));
  // Nearest club to the distance. The driver is only offered from the tee.
  function pick(bag, yards, tee) {
    const l = CLUBS.filter(c => bag[c] && (tee || c !== 'Driver')).map(c => ({ c, d: bag[c] })); if (!l.length) return null;
    const max = l.reduce((a, b) => b.d > a.d ? b : a), min = l.reduce((a, b) => b.d < a.d ? b : a);
    if (yards > max.d + 10) return { ...max, far: true, left: yards - max.d };
    if (yards < min.d * .7) return { c: min.c, d: min.d, chip: true };
    return l.reduce((a, b) => Math.abs(b.d - yards) < Math.abs(a.d - yards) ? b : a);
  }
  // What each club has really done, from shots logged with a good GPS fix at both ends.
  function actual(log) { const o = {}; log.forEach(s => { if (s.d) (o[s.c] = o[s.c] || []).push(s.d); });
    return Object.fromEntries(Object.entries(o).map(([c, l]) => [c, { n: l.length, avg: Math.round(l.reduce((a, b) => a + b, 0) / l.length) }])); }
  return { CLUBS, drive, guess, pick, actual };
})();
