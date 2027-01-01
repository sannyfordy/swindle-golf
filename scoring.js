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
  return { shots, points, net, card, board, skins, twos, match, played };
})();
