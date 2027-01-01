// Where a round lives. Live: a Supabase project. Demo: this browser, with made-up players.
window.makeStore = (cfg) => {
  const live = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase);
  const err = e => { const m = String(e && e.message || e), code = (m.match(/NO_ROUND|NOT_YOU|HORN_OFF|NO_HORNS|TOO_SOON|NO_PLAYER|FULL|NAME|SCORES/) || [])[0]; const x = new Error(m); x.code = code || 'NET'; return x; };
  if (live) {
    const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: false } });
    const rpc = async (f, a) => { const { data, error } = await sb.rpc('golf_' + f, a); if (error) throw err(error); return data; };
    let ch = null;
    const ping = () => { try { ch && ch.send({ type: 'broadcast', event: 'ping', payload: {} }); } catch (e) { /* the timed refresh covers it */ } };
    const then = p => p.then(r => { ping(); return r; });
    return { live, create: (n, c) => rpc('create', { p_name: n, p_course: c }),
      join: (c, n, h) => then(rpc('join', { p_code: c, p_name: n, p_hcp: h })),
      save: m => then(rpc('save', { p_id: m.id, p_secret: m.secret, p_scores: m.scores, p_horn: m.horn, p_hcp: m.hcp, p_stats: m.stats || {} })),
      leave: m => then(rpc('leave', { p_id: m.id, p_secret: m.secret })),
      horn: (m, to) => then(rpc('horn', { p_id: m.id, p_secret: m.secret, p_to: to })),
      fix: (m, hole, x, y) => then(rpc('fix', { p_id: m.id, p_secret: m.secret, p_hole: hole, p_x: x, p_y: y })),
      state: c => rpc('state', { p_code: c }),
      watch(code, cb) { if (ch) sb.removeChannel(ch); ch = sb.channel('golf:' + code); ch.on('broadcast', { event: 'ping' }, cb).subscribe(); } };
  }
  // ---- demo ----
  const KEY = 'golf-demo'; let mem = null, cb = null;
  const get = () => { if (mem) return mem; try { mem = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* private mode */ } return mem = mem || { rounds: {}, n: 1 }; };
  const put = () => { try { localStorage.setItem(KEY, JSON.stringify(get())); } catch (e) { /* private mode */ } if (cb) setTimeout(cb, 0); };
  const BOTS = [['Shanker Steve', 24, 1], ['Dave the Bandit', 19, -.9], ['Big Trev', 14, .2], ['Provisional Pete', 28, .5]];
  const find = id => { for (const r of Object.values(get().rounds)) { const p = r.players.find(p => p.id === id); if (p) return [r, p]; } throw err('NOT_YOU'); };
  const addBots = r => BOTS.forEach(([name, hcp, skill], i) => {
    const scores = {}, holes = COURSES.list[r.course].holes;
    holes.slice(0, [7, 9, 6, 8][i]).forEach(h => { const k = Math.sin((i + 2) * 12.9 + h.n * 78.2) * 43758.5, u = k - Math.floor(k);
      const g = h.par + Scoring.shots(hcp, h.si) + Math.round(skill + (u - .5) * 3.6); scores[h.n] = g > h.par + 4 ? 0 : Math.max(2, g); });
    r.players.push({ id: 'bot' + i + r.code, secret: '', name, hcp, scores, horn: true, stats: { tree: [4, 1, 2, 6][i], bunker: [2, 1, 3, 3][i] } });
  });
  return { live,
    async create(n, c) { const s = get(), code = 'DEMO' + (s.n++); s.rounds[code] = { code, name: n || 'Swindle', course: c, players: [], horns: [], fixes: [] }; addBots(s.rounds[code]); put(); return code; },
    async join(c, name, hcp) { const r = get().rounds[c]; if (!r) throw err('NO_ROUND'); const p = { id: 'me' + get().n++, secret: 'x', name, hcp, scores: {}, horn: false, stats: {} }; r.players.push(p); put(); return { id: p.id, secret: 'x' }; },
    async save(m) { const [, p] = find(m.id); Object.assign(p, { scores: { ...m.scores }, horn: m.horn, hcp: m.hcp, stats: { ...m.stats } }); put(); },
    async leave(m) { const [r, p] = find(m.id); r.players.splice(r.players.indexOf(p), 1); put(); },
    async horn(m, to) { const [r] = find(m.id); const t = r.players.find(p => p.id === to);
      if (!t.horn) throw err('HORN_OFF'); if (r.horns.filter(h => h.from === m.id).length >= 3) throw err('NO_HORNS');
      if (r.horns.some(h => h.to === to && Date.now() - h.at < 12e4)) throw err('TOO_SOON');
      r.horns.push({ id: get().n++, from: m.id, to, at: Date.now() }); put(); },
    demoHorn(to) { const [r] = find(to); r.horns.push({ id: get().n++, from: r.players[1].id, to, at: Date.now() }); put(); },
    async fix(m, hole, x, y) { const [r] = find(m.id); r.fixes = r.fixes.filter(f => f.hole !== hole).concat({ hole, x, y }); put(); },
    async state(c) { const r = get().rounds[c]; if (!r) return null; return JSON.parse(JSON.stringify({ ...r, horns: r.horns.map(h => ({ ...h, age: (Date.now() - h.at) / 1000 })) })); },
    watch(c, f) { cb = f; } };
};
