// Distances and the hole map. Everything is in metres from the course origin.
window.Geo = (() => {
  const O = COURSES.origin, YD = 1 / 0.9144;
  const toXY = (lat, lon) => [(lon - O.lon) * O.kx, (lat - O.lat) * O.ky];
  const toLL = (x, y) => [O.lat + y / O.ky, O.lon + x / O.kx];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), yards = (a, b) => Math.round(dist(a, b) * YD);
  // Front and back are where the straight line from the player through the middle crosses the green's edge.
  function green(from, g) {
    const c = [g.x, g.y], d = dist(from, c), t = g.t * Math.PI / 180;
    const ang = Math.atan2(c[1] - from[1], c[0] - from[0]) - t;
    const r = 1 / Math.sqrt((Math.cos(ang) / g.a) ** 2 + (Math.sin(ang) / g.b) ** 2);
    return { on: d <= r, front: Math.round(Math.abs(d - r) * YD), mid: Math.round(d * YD), back: Math.round((d + r) * YD) };
  }
  // Distance along the hole from the nearest point on its line, used to tell what is still ahead.
  function along(line, p) {
    let best = [1e9, 0], run = 0;
    for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], L = dist(a, b);
      const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L)));
      const d = dist(p, [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])]); if (d < best[0]) best = [d, run + k * L]; run += L; }
    return { off: best[0], at: best[1], total: run };
  }
  const ahead = (hole, from) => { const me = along(hole.line, from).at; return hole.hazards
    .map(([kind, x, y]) => ({ kind, x, y, yards: yards(from, [x, y]), at: along(hole.line, [x, y]).at }))
    .filter(h => h.at > me + 15).sort((a, b) => a.at - b.at); };
  return { toXY, toLL, dist, yards, green, along, ahead };
})();

window.HoleMap = class {
  constructor(box, token, onTarget, onMe) {
    this.box = box; this.token = token; this.onTarget = onTarget; this.onMe = onMe; this.zoom = false;
    box.addEventListener('pointerdown', e => { if (e.target.closest('button,a')) return; const p = this.pick(e);
      this.drag = this.movable && this.me && Geo.dist(p, this.me) < this.mpp * 30 ? 'me' : 'target';
      this.start = [e.clientX, e.clientY]; try { box.setPointerCapture(e.pointerId); } catch (x) { /* already released */ } });
    box.addEventListener('pointermove', e => { if (this.drag !== 'me') return; this.onMe(this.pick(e)); });
    box.addEventListener('pointerup', e => { if (this.drag === 'target' && Math.hypot(e.clientX - this.start[0], e.clientY - this.start[1]) < 12) this.onTarget(this.pick(e)); this.drag = null; });
    // No photo (no signal, or the month's allowance used up): show the drawn map and try the photo again in a minute.
    box.addEventListener('error', e => { if (e.target.tagName !== 'image' || this.off > Date.now()) return; this.off = Date.now() + 6e4; this.again && this.again(); }, true);
    box.addEventListener('pointercancel', () => { this.drag = null; });
  }
  pick(e) { const r = this.box.getBoundingClientRect(), u = this.cx + (e.clientX - r.left - r.width / 2) * this.mpp, v = this.cy + (e.clientY - r.top - r.height / 2) * this.mpp;
    const c = Math.cos(-this.rot), s = Math.sin(-this.rot); return [u * c - v * s, -(u * s + v * c)]; }
  get photo() { return !!this.token && !(this.off > Date.now()); }
  // Mapbox Static Tiles: free accounts get 20,000 a month. Each is 1024 pixels wide, so few are needed.
  tiles(hw, hh, c) {
    const z = this.zoom ? 18 : 16, n = 2 ** z, R = Math.hypot(hw, hh), rad = Math.PI / 180;
    const tx = lon => (lon + 180) / 360 * n, ty = lat => (1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) / 2 * n;
    const lon = x => x / n * 360 - 180, lat = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) / rad;
    const [la0, lo0] = Geo.toLL(c[0] - R, c[1] - R), [la1, lo1] = Geo.toLL(c[0] + R, c[1] + R); let s = '';
    for (let x = Math.floor(tx(lo0)); x <= tx(lo1); x++) for (let y = Math.floor(ty(la1)); y <= ty(la0); y++) {
      const a = Geo.toXY(lat(y), lon(x)), b = Geo.toXY(lat(y + 1), lon(x + 1)), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], h = (b[0] - a[0]) * .71;
      const q = Math.cos(this.rot), w = Math.sin(this.rot), u = m[0] * q + m[1] * w - this.cx, v = m[0] * w - m[1] * q - this.cy;
      if (Math.abs(u) > hw + h || Math.abs(v) > hh + h) continue;
      s += `<image href="https://api.mapbox.com/styles/v1/mapbox/satellite-v9/tiles/512/${z}/${x}/${y}@2x?access_token=${encodeURIComponent(this.token)}" x="${a[0]}" y="${-a[1]}" width="${b[0] - a[0] + .3}" height="${a[1] - b[1] + .3}" preserveAspectRatio="none"/>`; }
    return s;
  }
  draw({ hole, me, target, movable, trail }) {
    Object.assign(this, { me, movable });
    const W = this.box.clientWidth, H = this.box.clientHeight; if (!W || !H) return;
    const g = hole.green, G = [g.x, g.y], T = hole.line[0];
    this.rot = Math.atan2(G[0] - T[0], G[1] - T[1]) * -1;
    const c = Math.cos(this.rot), s = Math.sin(this.rot), R = p => [p[0] * c + p[1] * s, p[0] * s - p[1] * c];
    const pts = this.zoom ? [[g.x - 28, g.y - 28], [g.x + 28, g.y - 28], [g.x - 28, g.y + 28], [g.x + 28, g.y + 28]] : hole.line.concat([[g.x, g.y]], me && trail ? [me] : []);
    const q = pts.map(R), xs = q.map(p => p[0]), ys = q.map(p => p[1]), pad = this.zoom ? 0 : 30;
    const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
    this.mpp = Math.max((x1 - x0) / W, (y1 - y0) / H); this.cx = (x0 + x1) / 2; this.cy = (y0 + y1) / 2;
    const hw = W * this.mpp / 2, hh = H * this.mpp / 2, u = this.mpp, deg = this.rot * 180 / Math.PI;
    const poly = l => l.map(p => `${p[0].toFixed(1)},${(-p[1]).toFixed(1)}`).join(' ');
    const mid = [this.cx * c + this.cy * s, this.cx * s - this.cy * c];
    const ell = (h, cls) => `<ellipse cx="${h.green.x}" cy="${-h.green.y}" rx="${h.green.a}" ry="${h.green.b}" transform="rotate(${-h.green.t} ${h.green.x} ${-h.green.y})" class="${cls}"/>`;
    const art = () => [hole].map(h => `<polyline points="${poly(h.line)}" class="rough"/>` + (h.par === 3 ? '' : `<polyline points="${poly(h.line)}" class="fw"/>`)).join('') +
      [hole].map(h => ell(h, 'apron') + ell(h, 'gr') + `<rect x="${h.line[0][0] - 4}" y="${-h.line[0][1] - 5}" width="8" height="10" rx="1" transform="rotate(${-deg} ${h.line[0][0]} ${-h.line[0][1]})" class="teebox"/>` +
        h.hazards.map(([k, x, y]) => k === 'bunker' ? `<ellipse cx="${x}" cy="${-y}" rx="7" ry="5" class="bunker"/>` : `<ellipse cx="${x}" cy="${-y}" rx="${k === 'water' ? 28 : 16}" ry="${k === 'water' ? 11 : 3}" transform="rotate(-25 ${x} ${-y})" class="water"/>`).join('')).join('');
    const dot = (p, r, cls) => `<circle cx="${p[0]}" cy="${-p[1]}" r="${r * u}" class="${cls}"/>`;
    const tag = (p, t, dx = 14) => { const [a, b] = R(p); return `<g transform="translate(${a + dx * u} ${b}) scale(${u})" class="tag"><rect x="0" y="-13" width="${t.length * 10 + 14}" height="26" rx="13"/><text x="7" y="5.5">${t}</text></g>`; };
    const path = me ? (target ? [me, target, G] : [me, G]) : [];
    let over = ''; if (me && target) { const near = p => R(p)[0] > this.cx + hw - 75 * u ? -75 : 14; over = tag(target, Geo.yards(me, target) + '', near(target)) + tag([(target[0] + G[0]) / 2, (target[1] + G[1]) / 2], Geo.yards(target, G) + '', near(G)); }
    const fl = R(G);
    const sat = this.photo, vb = `${this.cx - hw} ${this.cy - hh} ${hw * 2} ${hh * 2}`, spin = `transform="rotate(${deg})"`;
    const base = sat ? this.tiles(hw, hh, mid) + ell(hole, 'ring') : art(), key = hole.n + vb + base;
    // Only the base needs the photo, so leave it alone unless the view has changed. That stops it flickering as you walk.
    if (key !== this.key) { this.key = key; this.box.querySelector('svg').outerHTML = `<svg viewBox="${vb}" aria-label="Map of hole ${hole.n}" role="img" class="${sat ? 'sat' : 'art'}"><g ${spin}>${base}</g><g class="over"></g></svg>`; }
    this.box.querySelector('.over').innerHTML = `<g ${spin}>
      ${path.length ? `<polyline points="${poly(path)}" class="aim" style="stroke-width:${2.5 * u};stroke-dasharray:${7 * u} ${5 * u}"/>` : ''}
      ${target ? dot(target, 9, 'target') + dot(target, 2, 'pip') : ''}${me ? dot(me, 17, 'halo') + dot(me, 8, 'me') : ''}</g>
      <g transform="translate(${fl[0]} ${fl[1]}) scale(${u})"><path d="M0 0V-26" class="pole"/><path d="M0 -26L14 -21L0 -16Z" class="flag"/></g>${over}`;
  }
};
