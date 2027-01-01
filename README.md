# Three Off The Tee

A phone web app for John O'Gaunt and Carthagena: hole maps, front/middle/back distances, Stableford and net
leaderboards, skins, twos, grudge matches, club distances with a caddy, tree and bunker counts, a handicap calculator,
jokes and opt-in airhorns. Plain files, no build step.

With `config.js` empty it is a demo: made-up players, nothing leaves the phone. To go live:

1. **Database:** make a new free Supabase project (Europe). In SQL Editor, paste `setup.sql` and run it.
   Copy the project URL and publishable key into `config.js`.
   A database made before version 2 needs `upgrade-2.sql` run once instead.
   Free projects pause after about a week without use, so open the app the day before a round.
2. **Satellite photo (optional):** put a Mapbox public token (`pk...`) in `config.js`. Without it, or if a photo fails to load, the app draws its own map.
   The app uses the Static Tiles API. A Mapbox account with no card gets 20,000 tiles a month, roughly 60 a player a round (an estimate).
   Mapbox asks for a standard account before production use.
3. **Hosting:** put these files in a public GitHub repository and turn on Pages. GPS needs the https address Pages gives.

## What to know

- Hole positions were plotted by eye from Esri World Imagery on 1 Jan 2027. 35 of 36 tee-to-green lengths are within 8% of the
  white-tee scorecard. Carthagena 3's tee is a guess; the greens on John O'Gaunt 15 and Carthagena 15 are under trees in the photo.
  "Green's wrong" lets a player correct a green for everyone.
- Pars, stroke indexes and yardages are the men's card from golfpass.com and need checking against the club's card.
- "For my handicap" rounds turn off club advice, jokes and horns (Rule 4.3 bars club advice from a device). Scores are copied
  into My EG by hand: England Golf's score service is only open to software it has approved.
- GPS positions are never sent anywhere. Names, handicaps, scores and tree and bunker counts can be read by anyone with the round code. Rounds are deleted
  after 90 days, when the next round is created.
