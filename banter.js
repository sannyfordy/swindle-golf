// All the jokes. {n} player, {h} hole, {y} yards, {m} yards short, {x} shots, {c} handicap, {z} hazard.
window.Banter = (() => {
  const L = {
    carry: ["It's {y} to clear the {z}. You'd need another {m} and a following wind.", "{y} over the {z}. Off {c}. Behave yourself.",
      "The {z} is {y} away. Your ball already knows.", "Carry the {z}? {m} yards short on your best day, and this isn't it.",
      "{y} to clear it. Lovely dream. Lay up.", "Your drive plus a decent walk might get past that {z}."],
    reach: ["{y} to clear the {z}. You can reach it, which has never stopped you finding it.", "You've got the legs for the {z}. Have you got the swing?",
      "{y} over the {z}. Smooth one. So not your usual."],
    tee: ["{y} yards of fresh disappointment.", "Everyone's watching. No pressure.", "Aim at the trees. You never hit what you aim at.",
      "Tee it high, watch it die.", "Fairway's the short grass, in case it's been a while.", "New hole, same swing. Good luck.", "Breathe out. Swing easy. Shout fore."],
    par3: ["Par 3. One good swing needed. We'll wait.", "Nearest the pin is on. Nearest the car park is also on.", "{y} yards. Everyone take one more club than their ego says."],
    shots: ["You get {x} here and you'll need the lot.", "{x} on this one. That's not a handicap, that's a head start."],
    fairway: ["{y} to the middle. That's two of your specials.", "{y} out. Don't look up. You looked up, didn't you.", "{y} left. Somewhere in that bag is a club you can hit."],
    close: ["{y} yards. This is where you usually take three.", "Chip and a putt. Or four chips. Up to you.", "{y} to go. Hands soft, expectations softer."],
    green: ["You're on the green. Yes, really.", "Lag it. Nobody believes you're holing that.", "Putter time. Same number of putts as usual?"],
    blob: ["{n} blobs the {h}. Thoughts and prayers.", "{n} has picked up on the {h}. The ball is relieved.", "Nul points for {n} on the {h}."],
    bad: ["{n} takes {g} on the {h}. Somebody check the card, then check on {n}.", "{g} on the {h} for {n}. A full and varied experience.", "{n}: {g} on the {h}. Value for money, that."],
    bogey: ["{n} is solidly average on the {h}.", "{n} bogeys the {h}. Nobody is surprised."],
    par: ["{n} pars the {h}. Steward's enquiry to follow.", "Par for {n} on the {h}. Showing off now."],
    birdie: ["Birdie for {n} on the {h}! Handicap review pending.", "{n} birdies the {h}. Cut them. Cut them now."],
    eagle: ["{n} with {g} on the {h}. Drinks are on {n}.", "{g} on the {h} for {n}. Who is this and what have they done with {n}?"],
    big: ["Four points for {n} on the {h}. Bandit alert.", "{n} has robbed the {h}. Off {c}, apparently."],
    tree: ["{n} has found timber. That's {k} today.", "{n} 1, woodland {k}.", "Tree trouble for {n}. Trees are 90% air, apparently.", "{n} is conducting a tree survey. {k} inspected so far."],
    bunker: ["{n} is at the beach. Visit number {k}.", "{n} has gone in the sand. Bucket and spade are on their way.", "Bunker for {n}. See you in three shots."],
    horned: ["{n} has been horned by {f}.", "{f} lets one off at {n}. Classy as ever."]
  };
  const CLUB = {
    driver: ["Driver. Warn the next fairway.", "Driver, because sensible was never on the cards."],
    wood: ["Off the deck? You brave, brave soul.", "{c}. Thin it low and call it a stinger."],
    hybrid: ["Hybrid. Half wood, half iron, all hope.", "The rescue club. It has a lot to rescue."],
    long: ["{c}. That thing's only ever come out for cleaning.", "{c}. Ambitious. We'll get the search party ready."],
    mid: ["{c}. Says {d} in the bag. Said by who?", "{c}. Flush it and nobody will believe you.", "{d} with a {c}. Once. Downwind. In 2014."],
    short: ["{c}. No excuses from here. You'll find one.", "{c}. Even you can hit this. Probably."],
    wedge: ["{c}. Hit the ball first this time, then the planet.", "{c}. Try not to send it over the back.", "{c}. Skull it and we all go home."],
    far: ["Nothing in your bag reaches. {c}, then another, then another.", "{y} to go and {d} is your best. Get comfortable."],
    chip: ["Too close for a full one. Chip it, and no, not with the putter. All right, with the putter."]
  };
  const pub = {
    carry: ["Not a chance in hell. {y} over the {z} and you're off {c}.", "{y} to carry the {z}. Put the bloody driver away."],
    tee: ["Grip it, rip it, swear loudly."], close: ["{y} yards. Don't you bloody dare duff this."],
    bad: ["{n} has had an absolute shocker: {g} on the {h}.", "{g} on the {h}. Bloody hell, {n}."],
    blob: ["{n} has made a right arse of the {h}."], par: ["{n} pars the {h}. Jammy sod."], birdie: ["{n} birdies the {h}, the lucky git."]
  };
  const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  // The same key always gives the same line, so every phone shows the same joke.
  function say(kind, key, v = {}, level = 'pub') {
    const all = L[kind].concat(level === 'pub' && pub[kind] || []);
    return all[hash(kind + key) % all.length].replace(/\{(\w)\}/g, (_, k) => v[k] ?? '');
  }
  const ord = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  function score(p, hole, level) {
    const g = p.scores[hole.n], d = g - hole.par, pts = Scoring.points(hole, p.hcp, g);
    const kind = g === 0 ? 'blob' : d <= -2 ? 'eagle' : d === -1 ? 'birdie' : pts >= 4 ? 'big' : d === 0 ? 'par' : d >= 4 ? 'bad' : d === 1 ? 'bogey' : null;
    return kind && say(kind, p.id + hole.n + g, { n: p.name, h: ord(hole.n), g, c: p.hcp }, level);
  }
  const family = c => c === 'Driver' ? 'driver' : /wood/.test(c) ? 'wood' : /ybrid/.test(c) ? 'hybrid' : /wedge/.test(c) ? 'wedge' : /[2345] iron/.test(c) ? 'long' : /[67] iron/.test(c) ? 'mid' : 'short';
  const club = (kind, key, v) => { const l = CLUB[kind === 'club' ? family(v.c) : kind]; return l[hash('club' + key) % l.length].replace(/\{(\w)\}/g, (_, k) => v[k] ?? ''); };
  return { say, score, ord, club };
})();
