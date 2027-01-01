(() => {
  const $ = s => document.querySelector(s), app = $('#app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cfg = window.GOLF_CONFIG || {}, store = makeStore(cfg), KEY = 'golf-app-' + (store.live ? 'live' : 'demo');
  const blank = { code: null, me: [], hole: 1, tab: 'hole', tee: 'yellow', level: 'pub', quali: false, drive: 0, seen: 0, grudge: [], mode: 'pts', feed: [], state: null, awake: true };
  let S = { ...blank }; try { S = { ...blank, ...JSON.parse(localStorage.getItem(KEY)) }; } catch (e) { /* private mode */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
  let gps = null, gpsErr = '', seat = null, target = null, map = null, trail = false, moving = false, form = { course: 'jog' }, offline = false;

  // ---- course with any corrected greens applied ----
  function holes() {
    const hs = COURSES.list[S.state.course].holes, fx = S.state.fixes || [];
    return hs.map(h => { const f = fx.find(f => f.hole === h.n); if (!f) return h;
      return { ...h, unsure: '', green: { ...h.green, x: f.x, y: f.y }, line: h.line.slice(0, -1).concat([[f.x, f.y]]) }; });
  }
  const mine = id => S.me.some(m => m.id === id);
  // My own cards on this phone win over the server's copy until they have been sent.
  const players = () => S.state.players.map(p => { const m = S.me.find(m => m.id === p.id); return m ? { ...p, scores: m.scores, hcp: m.hcp, horn: m.horn } : p; });
  const MSG = { NO_ROUND: "No round with that code. Check it and try again.", NOT_YOU: 'This phone is no longer in that round.', HORN_OFF: "They've turned the airhorn off. Coward.",
    NO_HORNS: "You've used your three horns.", TOO_SOON: 'They were horned in the last two minutes. Let them recover.', FULL: 'That round is full.', NAME: 'Add a name first.', NET: 'No signal. Try again in a moment.' };
  let tt; const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('show'), 3800); };
  const oops = e => toast(MSG[e.code] || 'That did not work. Try again.');

  // ---- sync ----
  let busy = false, again = false, sending = false;
  async function refresh() {
    if (!S.code) return; if (busy) { again = true; return; } busy = true; const code = S.code;
    try {
      const st = await store.state(code); if (S.code !== code) return;
      if (!st) { toast('That round has gone.'); quit(); return; }
      offline = false; news(S.state, st); S.state = st;
      S.me.filter(m => !st.players.some(p => p.id === m.id)).forEach(m => { S.me = S.me.filter(x => x !== m); });
      if (!S.me.length) { quit(); return; }
      horns(st); keep(); soft();
    } catch (e) { offline = true; soft(); } finally { busy = false; if (again) { again = false; refresh(); } }
  }
  async function push() {
    if (sending) return; sending = true;
    try { for (const m of S.me) while (m.dirty) { const v = m.dirty; await store.save(m); if (m.dirty === v) m.dirty = 0; keep(); } offline = false; }
    catch (e) { if (e.code === 'NET') offline = true; else if (e.code !== 'NOT_YOU') oops(e); } finally { sending = false; soft(); }
  }
  const touch = m => { m.dirty = (m.dirty || 0) + 1; keep(); push(); };
  function news(a, b) {
    const hs = COURSES.list[b.course].holes, out = [];
    b.players.forEach(p => { const was = a && a.players.find(q => q.id === p.id), ns = Scoring.played(p);
      (was ? ns.filter(n => was.scores[n] !== p.scores[n]) : ns.slice(-1)).forEach(n => { const t = Banter.score(p, hs[n - 1], S.level); if (t) out.push(t); }); });
    const name = id => (b.players.find(p => p.id === id) || {}).name || 'Someone', top = a ? Math.max(0, ...a.horns.map(h => h.id)) : 0;
    b.horns.filter(h => h.id > top).forEach(h => out.push(Banter.say('horned', 'h' + h.id, { n: name(h.to), f: name(h.from) }, S.level)));
    if (out.length) S.feed = out.reverse().concat(S.feed).filter((t, i, l) => l.indexOf(t) === i).slice(0, 25);
  }

  // ---- airhorn ----
  let ac; const unlock = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch (e) { /* no audio */ } };
  document.addEventListener('pointerdown', unlock);
  function honk() {
    if (!ac) return; const t = ac.currentTime, out = ac.createGain(), f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3200; f.connect(out).connect(ac.destination);
    [[0, .28], [.36, .28], [.72, 1.3]].forEach(([s, d]) => { out.gain.setValueAtTime(0.0001, t + s); out.gain.exponentialRampToValueAtTime(.55, t + s + .02); out.gain.setValueAtTime(.55, t + s + d - .05); out.gain.exponentialRampToValueAtTime(.0001, t + s + d);
      [311, 392, 466, 314].forEach(h => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(h * .93, t + s); o.frequency.linearRampToValueAtTime(h, t + s + .05); const g = ac.createGain(); g.gain.value = .3; o.connect(g).connect(f); o.start(t + s); o.stop(t + s + d); }); });
  }
  function horns(st) {
    const fresh = st.horns.filter(h => h.id > S.seen && mine(h.to)); S.seen = Math.max(S.seen, ...st.horns.map(h => h.id));
    const h = fresh.pop(); if (!h || h.age > 90 || S.quali) return;
    const m = S.me.find(m => m.id === h.to); if (!m.horn) return;
    const from = (st.players.find(p => p.id === h.from) || {}).name || 'Someone', b = $('#blast');
    b.innerHTML = `<div class="big">HOOONK</div><p>${esc(m.name)}, that was from ${esc(from)}.</p><button data-a="unblast">Very funny</button>`; b.hidden = false; b.querySelector('button').focus();
    honk(); try { navigator.vibrate && navigator.vibrate([250, 80, 250, 80, 900]); } catch (e) { /* not supported */ }
  }

  // ---- position ----
  let watch = null, lock = null;
  function startGps() {
    if (watch !== null) return; if (!navigator.geolocation) { gpsErr = 'none'; return; }
    watch = navigator.geolocation.watchPosition(p => { gpsErr = ''; gps = { at: Geo.toXY(p.coords.latitude, p.coords.longitude), acc: Math.round(p.coords.accuracy / .9144), t: Date.now() }; if (S.tab === 'hole') paint(); },
      e => { gpsErr = e.code === 1 ? 'denied' : 'lost'; if (S.tab === 'hole') paint(); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  }
  const here = () => gps && gpsErr !== 'denied' && Math.hypot(...gps.at) < 1600;
  async function wake() { try { if (S.code && S.awake && document.visibilityState === 'visible' && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); } else if (!S.awake && lock) { lock.release(); lock = null; } } catch (e) { /* low battery or unsupported */ } }

  // ---- screens ----
  const scene = `<svg viewBox="0 0 390 120" aria-hidden="true"><path d="M0 62C80 20 170 40 230 58S350 70 390 40V120H0Z" fill="#16793f"/><path d="M0 92C90 62 190 112 390 78V120H0Z" fill="#63b559"/><ellipse cx="292" cy="86" rx="58" ry="11" fill="#a5e07c"/><path d="M300 84V14" stroke="#fff" stroke-width="4"/><path d="M300 14l38 13-38 13z" fill="#ffd21f"/><ellipse cx="206" cy="98" rx="36" ry="9" fill="#f3e2ac"/><circle cx="204" cy="95" r="5" fill="#fff"/><ellipse cx="62" cy="92" rx="44" ry="8" fill="#3c8fc4"/><path d="M58 88q4-10 8 0" stroke="#fff" stroke-width="3" fill="none"/></svg>`;
  function home() {
    const j = (location.hash.match(/^#join-([A-Za-z0-9]{4,8})$/) || [])[1] || '';
    app.innerHTML = `<div class="hero"><h1>Sh1t House Golf</h1><p>Distances, live scores and no sympathy whatsoever.</p>${scene}</div><div class="pane">
      ${store.live ? '' : '<p class="note">This is the demo. The other players are made up and nothing leaves your phone.</p>'}
      <form id="f"><div class="two"><div><label for="name">Your name</label><input id="name" maxlength="20" autocomplete="nickname" value="${esc(form.name)}"></div>
      <div><label for="hcp">Shots today</label><input id="hcp" inputmode="numeric" maxlength="3" value="${esc(form.hcp)}" placeholder="e.g. 18"></div></div>
      <p class="small">Use your playing handicap for the course and tees, from the board in the clubhouse.</p>
      ${j ? `<button class="go" data-a="join" data-code="${esc(j.toUpperCase())}">Join round ${esc(j.toUpperCase())}</button><button type="button" class="quiet" data-a="nojoin">Start a different round</button>` : `
      <h2>Start a round</h2><div class="pick">${Object.entries(COURSES.list).map(([k, c]) => `<button type="button" data-a="course" data-v="${k}" aria-pressed="${form.course === k}">${esc(c.name)}</button>`).join('')}</div>
      <label for="rname">What's it called?</label><input id="rname" maxlength="40" placeholder="Wednesday swindle" value="${esc(form.rname)}">
      <p><button class="go" data-a="create">Start round</button></p>
      ${store.live ? `<h2>Join one</h2><div class="two"><input id="code" maxlength="6" autocapitalize="characters" autocomplete="off" aria-label="Round code" placeholder="Round code" value="${esc(form.code)}"><button type="button" data-a="join">Join</button></div>` : ''}`}</form>
      <p class="small">Your position stays on your phone. Names, handicaps and scores are shared with the people in your round.</p></div>`;
  }
  const TABS = { hole: 'Hole', board: 'Board', horn: 'Airhorn', more: 'More' };
  function round() {
    app.innerHTML = `<div class="round"><header class="top"></header><div class="body"></div><nav class="tabs">${Object.entries(TABS).map(([k, t]) => `<button data-a="tab" data-v="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav></div>`;
    map = null; ({ hole: holeTab, board: boardTab, horn: hornTab, more: moreTab })[S.tab]();
  }
  const title = t => { $('.top').innerHTML = `<div class="mid" style="justify-content:flex-start;padding:6px 12px"><h1 style="font-size:24px">${esc(t)}</h1></div>`; };
  function render() { if (S.code && S.state) round(); else home(); }
  // A background refresh must never wipe what someone is typing or throw them back up the page.
  function soft() { if (!S.code || !S.state || !$('.round')) { if (S.code && S.state) render(); return; } if (/INPUT|SELECT/.test((document.activeElement || {}).tagName)) return;
    if (S.tab === 'hole' && map) { paint(); cards(); return; } const b = $('.body'), y = b.scrollTop; round(); $('.body').scrollTop = y; }

  function holeTab() {
    $('.body').innerHTML = `<div class="holeview"><div class="map"><svg></svg><div class="dists"></div><div class="ctl"><button data-a="zoom"></button><button data-a="fix">Green's wrong</button></div><div class="haz" hidden></div><div class="gps"></div></div><div class="says"></div><div class="scores"></div></div>`;
    map = new HoleMap($('.map'), cfg.mapboxToken, p => { if (moving) { setFix(p); return; } target = p; paint(); }, p => { seat = p; paint(); });
    cards(); paint();
  }
  function paint() {
    if (!map) return; const hs = holes(), h = hs[S.hole - 1], on = here(), me = on ? gps.at : seat || h.line[0], d = Geo.green(me, h.green);
    $('.top').innerHTML = `<button data-a="step" data-v="-1" aria-label="Previous hole">&#8249;</button><div class="mid"><div class="big">${h.n}</div><span>Par ${h.par}, SI ${h.si}<br>${h.yards[S.tee]} yards ${S.tee}</span></div><button data-a="step" data-v="1" aria-label="Next hole">&#8250;</button>`;
    const far = on && Geo.along(h.line, me).off > 120;
    map.zoom = !!map.wantZoom || moving; map.draw({ hole: h, holes: hs, me, target: moving ? null : target, movable: !on && !moving, trail: on && !far });
    $('.dists').innerHTML = d.on ? '<div class="big">On</div><div><span>the green</span></div>' : `<div><span>Back</span>${d.back}</div><div class="big">${d.mid}</div><div><span>Front</span>${d.front}</div>`;
    $('[data-a=zoom]').textContent = map.zoom ? 'Whole hole' : 'Zoom green'; $('[data-a=fix]').textContent = moving ? 'Cancel' : "Green's wrong";
    const hz = Geo.ahead(h, me), m = S.me[0], drive = S.drive || Math.max(130, Math.round(245 - 3.5 * m.hcp));
    $('.haz').hidden = !hz.length || map.zoom; $('.haz').innerHTML = hz.slice(0, 3).map(z => `${z.kind[0].toUpperCase() + z.kind.slice(1)} ${z.yards}`).join('<br>');
    const credit = map.token ? ' © Mapbox © Maxar' : '';
    $('.gps').textContent = (moving ? 'Tap the middle of the green. It changes for everyone in the round.' : on ? (Date.now() - gps.t > 30000 || gpsErr ? 'GPS has gone quiet. Distances may be old.' : `GPS good to about ${gps.acc} yards. Tap the map to measure.`)
      : !store.live && !(gps && !gpsErr) ? 'Demo: drag the blue dot to walk about. Tap the map to measure.' : gps && !gpsErr ? "You're not at the course. Drag the blue dot to try it out." : gpsErr === 'denied' ? 'Location is blocked, so drag the blue dot. Allow location for this site in your phone settings.' : gpsErr === 'lost' ? 'Waiting for GPS. Drag the blue dot meanwhile.' : gpsErr === 'none' ? 'No GPS here. Drag the blue dot to try it out.' : 'Finding you. Drag the blue dot meanwhile.')
      + (h.unsure && !moving ? ` Not checked: ${h.unsure}` : '') + (offline ? ' No signal: scores are saved here and will send later.' : '') + credit;
    const ex = Scoring.shots(m.hcp, h.si), atTee = Geo.dist(me, h.line[0]) < 40, v = { y: d.mid, c: m.hcp, x: ex === 1 ? 'a shot' : ex + ' shots' }, k = h.n + m.id + Math.floor(d.mid / 30);
    let line; const z = hz.find(z => z.yards > drive - 15);
    if (S.quali) line = 'Qualifier mode. Jokes and horns are off.';
    else if (d.on) line = ['green', v]; else if (d.mid <= 60) line = ['close', v];
    else if (z && z.yards < 330) line = [z.yards > drive ? 'carry' : 'reach', { ...v, y: z.yards, z: z.kind, m: z.yards - drive }];
    else if (atTee) line = h.par === 3 ? ['par3', { ...v, y: d.mid }] : ex > 0 && h.n % 2 ? ['shots', v] : ['tee', v]; else line = ['fairway', v];
    $('.says').textContent = Array.isArray(line) ? Banter.say(line[0], k, line[1], S.level) : line;
  }
  function cards() {
    const h = holes()[S.hole - 1], all = S.me.every(m => h.n in m.scores);
    $('.scores').innerHTML = S.me.map((m, i) => { const g = m.scores[h.n], has = h.n in m.scores, ex = Scoring.shots(m.hcp, h.si);
      return `<div class="sc"><div class="who"><b>${esc(m.name)}</b><small>${has ? Scoring.points(h, m.hcp, g) + ' pts' : ex > 0 ? '+' + ex + (ex === 1 ? ' shot' : ' shots') : ex < 0 ? 'Gives one back' : 'No shots'}</small></div>
        <button class="pu" data-a="blob" data-i="${i}" aria-pressed="${g === 0}">Blob</button><button data-a="dec" data-i="${i}" aria-label="One fewer for ${esc(m.name)}">&minus;</button><div class="val">${has ? g || 'X' : '&ndash;'}</div><button data-a="inc" data-i="${i}" aria-label="One more for ${esc(m.name)}">+</button></div>`; }).join('')
      + (all ? `<button class="go" data-a="step" data-v="1">On to the ${Banter.ord(h.n % 18 + 1)}</button>` : '');
  }
  const sign = n => n > 0 ? '+' + n : n === 0 ? 'Level' : '\u2212' + -n;
  function boardTab() {
    title(S.state.name); const hs = holes(), ps = players(), b = Scoring.board(ps, hs, S.mode), sk = Scoring.skins(ps, hs), tw = Scoring.twos(ps), nm = id => esc((ps.find(p => p.id === id) || {}).name);
    const g = S.grudge.map(id => ps.find(p => p.id === id)), opt = i => `<select id="g${i}" data-g="${i}" aria-label="Player ${i + 1}"><option value="">Pick someone</option>${ps.map(p => `<option value="${p.id}" ${S.grudge[i] === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
    let gm = ''; if (g[0] && g[1] && g[0] !== g[1]) { const r = Scoring.match(g[0], g[1], hs), w = r.up > 0 ? g[0] : g[1], n = Math.abs(r.up);
      gm = !r.thru ? 'Not started' : !r.up ? `All square${r.over ? '' : ' after ' + r.thru}` : r.over ? `${esc(w.name)} wins ${r.left ? n + ' and ' + r.left : n + ' up'}` : `${esc(w.name)} ${n} up after ${r.thru}`; }
    $('.body').innerHTML = `<div class="pane"><div class="seg"><button data-a="mode" data-v="pts" aria-pressed="${S.mode === 'pts'}">Stableford</button><button data-a="mode" data-v="net" aria-pressed="${S.mode === 'net'}">Net strokes</button></div>
      <div class="row hd"><span></span><span>Player</span><span>Holes</span><span>${S.mode === 'pts' ? 'Points' : 'To par'}</span></div>
      ${b.map((c, i) => `<div class="row ${!i && c.thru ? 'lead' : ''} ${mine(c.p.id) ? 'mine' : ''}"><span class="pos">${c.thru ? (c.tied ? 'T' : '') + c.pos : ''}</span><div><b>${esc(c.p.name)}</b><small>Off ${c.p.hcp}${S.mode === 'pts' && c.thru ? ', ' + (c.vs ? Math.abs(c.vs) + (c.vs > 0 ? ' up' : ' down') + ' on handicap' : 'level with handicap') : ''}</small></div><span>${c.thru || '&ndash;'}</span><span class="pts">${!c.thru ? '&ndash;' : S.mode === 'pts' ? c.pts : c.picked ? 'NR' : sign(c.netPar)}</span></div>`).join('')}
      <p class="small">${S.mode === 'pts' ? 'Ranked against two points a hole, so groups further back compare fairly. Ties at the end go to countback.' : 'Anyone who has picked up is NR.'}</p>
      <h2>The abuse</h2>${S.quali ? '<p class="small">Off in qualifier mode.</p>' : `<ul class="feed">${S.feed.slice(0, 8).map(t => `<li>${esc(t)}</li>`).join('') || '<li>Nobody has embarrassed themselves yet.</li>'}</ul>`}
      <h2>Grudge match</h2><div class="two">${opt(0)}${opt(1)}</div>${gm ? `<div class="big score">${gm}</div>` : ''}<p class="small">Match play with the full handicap difference.</p>
      <h2>Skins</h2>${Object.entries(sk.won).map(([id, n]) => `<div class="item"><div>${nm(id)}</div><b>${n}</b></div>`).join('') || '<p>None won yet.</p>'}<p class="small">${sk.pot > 1 ? `The next one is worth ${sk.pot}. ` : ''}Lowest net score outright, once everyone has played the hole.</p>
      <h2>Twos club</h2>${tw.map(t => `<div class="item"><div>${esc(t.p.name)}</div>${Banter.ord(t.hole)}</div>`).join('') || '<p>Empty, predictably.</p>'}</div>`;
  }
  function hornTab() {
    title('Airhorn'); const me = S.me[0], used = S.state.horns.filter(h => h.from === me.id).length, left = Math.max(0, 3 - used);
    $('.body').innerHTML = `<div class="pane">${S.quali ? '<p class="note">Qualifier mode is on, so horns are off on this phone.</p>' : ''}
      ${S.me.map((m, i) => `<button class="switch" data-a="horn" data-i="${i}" aria-pressed="${!!m.horn}">${esc(m.name)} can be horned</button>`).join('')}
      <p class="small">It only goes off if the app is open on screen with the sound up. On an iPhone, check the silent switch too.</p><button data-a="test">Test the horn on this phone</button>
      ${store.live ? '' : ' <button data-a="bot">Let Dave horn you</button>'}
      <h2>${left ? `You have ${left} left` : 'All out of horns'}</h2>
      ${players().filter(p => p.id !== me.id).map(p => `<div class="item"><div>${esc(p.name)}<br><small>${p.horn ? 'Fair game' : 'Horn is off'}</small></div><button class="horn" data-a="honk" data-id="${esc(p.id)}" ${p.horn && left && !S.quali ? '' : 'disabled'}>Horn</button></div>`).join('') || '<p>Nobody else has joined yet.</p>'}</div>`;
  }
  function moreTab() {
    title('More'); const link = location.href.split('#')[0] + '#join-' + S.code;
    $('.body').innerHTML = `<div class="pane">${store.live ? `<h2>Get the others in</h2><p class="big" style="font-size:40px;letter-spacing:.06em">${esc(S.code)}</p><button class="go" data-a="share" data-link="${esc(link)}">Share the link</button>` : '<p class="note">In the live version this page has the code and link for your mates.</p>'}
      <h2>Mark someone else's card</h2><p class="small">Add anyone in your group who isn't using the app.</p>
      ${S.me.map((m, i) => `<div class="item"><div>${esc(m.name)}<br><small>Off ${m.hcp}</small></div>${i ? `<button data-a="drop" data-i="${i}">${m.sure ? 'Tap again to remove' : 'Remove'}</button>` : ''}</div>`).join('')}
      <form id="add"><div class="two"><div><label for="aname">Name</label><input id="aname" maxlength="20" autocomplete="off"></div><div><label for="ahcp">Shots today</label><input id="ahcp" inputmode="numeric" maxlength="3"></div></div><p><button data-a="add">Add player</button></p></form>
      <h2>Settings</h2><label for="tee">Tees</label><select id="tee">${['white', 'yellow', 'red'].map(t => `<option ${t === S.tee ? 'selected' : ''} value="${t}">${t[0].toUpperCase() + t.slice(1)}</option>`).join('')}</select>
      <label for="drive">How far you really drive it (yards)</label><input id="drive" inputmode="numeric" maxlength="3" value="${S.drive || ''}" placeholder="Guessing ${Math.max(130, Math.round(245 - 3.5 * S.me[0].hcp))} from your handicap">
      <button class="switch" data-a="clean" aria-pressed="${S.level === 'clean'}">Mind the language</button><button class="switch" data-a="quali" aria-pressed="${S.quali}">Qualifier mode (no jokes or horns)</button><button class="switch" data-a="awake" aria-pressed="${S.awake}">Keep the screen on</button>
      <p class="small">Pars and stroke indexes are the men's card. Hole positions were plotted from satellite photos, so check distances against the markers. In a competition, check the club allows distance apps.</p>
      <p><button data-a="quit">${form.sure ? 'Tap again to leave' : 'Leave this round'}</button></p><p class="small">Your scores stay on the board.</p></div>`;
  }

  // ---- actions ----
  const val = id => ($(id) || {}).value || '';
  function who(n, h) { const name = val(n).trim(), t = val(h).trim(), hcp = Number(t.replace(/^\+/, '-')); // a plus handicap gives shots back
    if (!name) { toast('Add a name first.'); return null; } if (!/^[+-]?\d{1,2}$/.test(t) || hcp < -8 || hcp > 54) { toast('Shots should be a whole number, 54 at most.'); return null; } return { name, hcp }; }
  async function enter(code, w) {
    const id = await store.join(code, w.name, w.hcp), st = await store.state(code);
    S = { ...S, code, me: [{ ...id, ...w, scores: {}, horn: false, dirty: 0 }], hole: 1, tab: 'hole', seen: 0, grudge: [], feed: [], state: null };
    news(null, st); S.state = st; S.seen = Math.max(0, ...st.horns.map(h => h.id)); target = seat = null; keep(); if (/^#join/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
    begin(); render();
  }
  function begin() { store.watch(S.code, refresh); startGps(); wake(); }
  function quit() { S = { ...S, code: null, me: [], state: null, feed: [], tab: 'hole' }; form.sure = false; store.watch('-', () => {}); keep(); render(); }
  const go = n => { S.hole = (n + 17) % 18 + 1; target = seat = null; moving = false; if (map) map.wantZoom = false; keep(); paint(); cards(); };
  async function setFix(p) {
    const h = holes()[S.hole - 1]; if (Geo.dist(p, [h.green.x, h.green.y]) > 150) { toast('That is too far from the green.'); return; }
    moving = false; try { await store.fix(S.me[0], S.hole, +p[0].toFixed(1), +p[1].toFixed(1)); toast('Green moved for everyone. Cheers.'); await refresh(); } catch (e) { oops(e); } paint();
  }
  const A = {
    course(b) { stash(); form.course = b.dataset.v; home(); },
    nojoin() { stash(); history.replaceState(null, '', location.pathname + location.search); home(); },
    async create() { const w = who('#name', '#hcp'); if (w) await enter(await store.create(val('#rname'), form.course), w); },
    async join(b) { const w = who('#name', '#hcp'), c = (b.dataset.code || val('#code')).trim().toUpperCase(); if (!w) return; if (!c) { toast('Add the round code.'); return; } await enter(c, w); },
    tab(b) { S.tab = b.dataset.v; form.sure = false; S.me.forEach(m => delete m.sure); moving = false; keep(); round(); },
    step(b) { go(S.hole + Number(b.dataset.v)); }, zoom() { map.wantZoom = !map.zoom; moving = false; target = null; paint(); }, fix() { moving = !moving; target = null; paint(); },
    inc(b) { bump(b, 1); }, dec(b) { bump(b, -1); },
    blob(b) { const m = S.me[b.dataset.i]; if (m.scores[S.hole] === 0) delete m.scores[S.hole]; else m.scores[S.hole] = 0; touch(m); cards(); paint(); },
    mode(b) { S.mode = b.dataset.v; keep(); soft(); },
    horn(b) { const m = S.me[b.dataset.i]; m.horn = !m.horn; touch(m); soft(); }, test() { unlock(); honk(); },
    bot() { if (!S.me[0].horn) { toast('Turn on "can be horned" first.'); return; } store.demoHorn(S.me[0].id); },
    async honk(b) { const n = players().find(p => p.id === b.dataset.id).name; b.disabled = true; try { await store.horn(S.me[0], b.dataset.id); toast(`Horn sent to ${n}. Look innocent.`); } finally { await refresh(); } },
    unblast() { $('#blast').hidden = true; },
    async share(b) { const t = `Get in the round: ${b.dataset.link}`; if (navigator.share) { try { await navigator.share({ text: t }); } catch (e) { /* they closed the sheet */ } } else { await navigator.clipboard.writeText(b.dataset.link); toast('Link copied.'); } },
    async add() { if (S.me.length >= 4) { toast('Four cards is the limit on one phone.'); return; } const w = who('#aname', '#ahcp'); if (!w) return; const id = await store.join(S.code, w.name, w.hcp); S.me.push({ ...id, ...w, scores: {}, horn: false, dirty: 0 }); keep(); document.activeElement.blur(); await refresh(); round(); },
    async drop(b) { const m = S.me[b.dataset.i]; if (!m.sure) { m.sure = true; round(); return; } await store.leave(m); S.me = S.me.filter(x => x !== m); keep(); await refresh(); round(); },
    clean() { S.level = S.level === 'clean' ? 'pub' : 'clean'; S.feed = []; news(null, S.state); keep(); soft(); }, quali() { S.quali = !S.quali; keep(); soft(); }, awake() { S.awake = !S.awake; keep(); wake(); soft(); },
    quit() { if (!form.sure) { form.sure = true; soft(); return; } if (S.me.some(m => m.dirty)) { toast('Some scores have not sent yet. Wait for signal first.'); push(); return; } quit(); }
  };
  function bump(b, d) { const m = S.me[b.dataset.i], h = holes()[S.hole - 1], g = m.scores[h.n]; m.scores[h.n] = !g ? h.par : Math.max(1, Math.min(20, g + d)); touch(m); cards(); paint(); }
  function stash() { ['name', 'hcp', 'rname', 'code'].forEach(k => { const e = $('#' + k); if (e) form[k] = e.value; }); }
  let acting = false;
  document.addEventListener('click', async e => {
    $('#toast').classList.remove('show'); const b = e.target.closest('[data-a]'); if (!b) return; e.preventDefault(); const slow = /create|join|^add$|drop/.test(b.dataset.a); if (slow && acting) return;
    try { if (slow) acting = true; await A[b.dataset.a](b); } catch (x) { if (!x.code) console.error(x); oops(x); } finally { if (slow) acting = false; }
  });
  document.addEventListener('submit', e => e.preventDefault());
  document.addEventListener('change', e => { const t = e.target; if (t.dataset.g) { S.grudge[t.dataset.g] = t.value; keep(); t.blur(); soft(); } else if (t.id === 'tee') { S.tee = t.value; keep(); } else if (t.id === 'drive') { const n = parseInt(t.value, 10); S.drive = n >= 50 && n <= 400 ? n : 0; keep(); } });
  window.addEventListener('resize', () => { if (map) paint(); }); window.addEventListener('online', () => { push(); refresh(); });
  window.addEventListener('hashchange', () => { if (/^#join-/.test(location.hash)) { if (S.code) toast('You are already in a round. Leave it first under More.'); else home(); } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { wake(); push(); refresh(); } });
  setInterval(() => { if (document.visibilityState === 'visible' && S.code && store.live) { push(); refresh(); } }, 15000);

  render(); if (S.code) { begin(); push(); refresh(); }
  if ('serviceWorker' in navigator && location.protocol === 'https:' && store.live) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
