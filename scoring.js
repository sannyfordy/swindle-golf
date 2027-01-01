// Scoring rules. A score of 0 means "picked up".
window.Scoring = (() => {
  const shots = (hcp, si) => hcp >= 0 ? Math.floor(hcp / 18) + (si <= hcp % 18 ? 1 : 0) : (si > 18 + hcp ? -1 : 0);
  const points = (hole, hcp, gross) => gross ? Math.max(0, hole.par + shots(hcp, hole.si) - gross + 2) : 0;
  const net = (hole, hcp, gross) => gross ? gross - shots(hcp, hole.si) : null;
  const played = p => Object.keys(p.scores).map(Number).sort((a, b) => a - b);

  function card(p, holes) {
    const thru = played(p); let pts = 0, netPar = 0, gross = 0, picked = 0;
    thru.forEach(n => { const h = holes[n - 1], g = p.scores[n];
      pts += points(h, p.hcp, g); if (g) { gross += g; netPar += net(h, p.hcp, g) - h.par; } else picked++; });
    const back = k => thru.filter(n => n > 18 - k).reduce((t, n) => t + points(holes[n - 1], p.hcp, p.scores[n]), 0);
    return { p, thru: thru.length, pts, vs: pts - 2 * thru.length, netPar, gross, picked, cb: [9, 6, 3, 1].map(back) };
  }
  // Ranked against "two points a hole" so groups that are behind on the course compare fairly.
  // With every card complete this is the same order as total points, then countback 9, 6, 3, 1.
  function board(players, holes, mode) {
    const cs = players.map(p => card(p, holes)), done = cs.length && cs.every(c => c.thru === 18);
    const cmp = (a, b) => {
      if (!a.thru !== !b.thru) return a.thru ? -1 : 1;
      if (mode === 'net') return (a.picked > 0) - (b.picked > 0) || a.netPar - b.netPar;
      return b.vs - a.vs || (done ? a.cb.reduce((r, v, i) => r || b.cb[i] - v, 0) : 0);
    };
    cs.sort(cmp);
    cs.forEach((c, i) => { c.pos = i && cmp(cs[i - 1], c) === 0 ? cs[i - 1].pos : i + 1; });
    cs.forEach(c => { c.tied = cs.filter(d => d.pos === c.pos).length > 1; });
    return cs;
  }
  // A skin needs the outright lowest net score once everybody has played the hole. Ties carry over.
  function skins(players, holes) {
    const won = {}; let pot = 1; const log = [];
    if (players.length < 2) return { won, log, pot };
    for (const h of holes) {
      if (!players.every(p => h.n in p.scores)) continue;
      const nets = players.map(p => ({ p, v: net(h, p.hcp, p.scores[h.n]) })).filter(o => o.v !== null).sort((a, b) => a.v - b.v);
      if (nets.length && (nets.length === 1 || nets[0].v < nets[1].v)) {
        won[nets[0].p.id] = (won[nets[0].p.id] || 0) + pot; log.push({ hole: h.n, id: nets[0].p.id, worth: pot }); pot = 1;
      } else pot++;
    }
    return { won, log, pot };
  }
  const twos = players => players.flatMap(p => played(p).filter(n => p.scores[n] === 2 || p.scores[n] === 1).map(n => ({ p, hole: n })));
  // Match play, full handicap difference given to the higher handicap.
  function match(a, b, holes) {
    const lo = Math.min(a.hcp, b.hcp); let up = 0, thru = 0, res = null;
    for (const h of holes) {
      if (!(h.n in a.scores) || !(h.n in b.scores)) continue;
      const v = p => p.scores[h.n] ? p.scores[h.n] - shots(p.hcp - lo, h.si) : 99;
      up += Math.sign(v(b) - v(a)); thru++;
      if (!res && Math.abs(up) > 18 - thru) res = { up, left: 18 - thru };
    }
    return res ? { ...res, thru, over: true } : { up, thru, left: 18 - thru, over: thru === 18 };
  }
  // World Handicap System sums, as England Golf has used them since April 2024.
  const courseHcp = (index, cr, slope, par) => index * slope / 113 + (cr - par);
  const round = n => Math.sign(n) * Math.round(Math.abs(n) + 1e-9) || 0;
  const playing = (index, cr, slope, par, pct) => Math.floor(courseHcp(index, cr, slope, par) * pct / 100 + .5 + 1e-9);
  const diff = (adjusted, cr, slope) => round((adjusted - cr) * 113 / slope * 10) / 10;
  // How many of your best rounds count, and the adjustment, for 3 to 20 rounds (Rule 5.2a).
  const COUNT = { 3: [1, -2], 4: [1, -1], 5: [1, 0], 6: [2, -1], 7: [2, 0], 8: [2, 0], 9: [3, 0], 10: [3, 0], 11: [3, 0], 12: [4, 0], 13: [4, 0], 14: [4, 0], 15: [5, 0], 16: [5, 0], 17: [6, 0], 18: [6, 0], 19: [7, 0], 20: [8, 0] };
  function index(diffs) { const d = diffs.slice(-20), c = COUNT[d.length]; if (!c) return null;
    const best = [...d].sort((a, b) => a - b).slice(0, c[0]); return Math.min(54, round((best.reduce((a, b) => a + b, 0) / c[0] + c[1]) * 10) / 10); }
  // Gross score with each hole capped at net double bogey; a picked-up hole counts as the cap.
  const adjusted = (p, holes) => holes.reduce((t, h) => { const cap = h.par + 2 + shots(p.hcp, h.si), g = p.scores[h.n]; return t + (g ? Math.min(g, cap) : cap); }, 0);
  return { courseHcp, playing, diff, index, adjusted, shots, points, net, card, board, skins, twos, match, played };
})();
