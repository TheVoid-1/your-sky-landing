# your-sky-landing

**Firstnight**: enter a date, a time and a town, and the screen turns into the real sky of that night. Add your own words and save it as a print-size poster.

A portfolio concept. Nothing is for sale.

## Run it

```sh
npm install
npm run dev      # local server
npm run build    # static site in dist/
npm test         # accuracy, time zones, town search
```

Link previews need the public address. On Vercel the build finds it by itself; elsewhere set `SITE_URL=https://example.com`.

It is a static site: no server, no keys, no tracking. The date, the names and the town stay in the visitor's browser.

## How accurate it is

`npm test` compares the page's own code with independent sources, saved in `tests/reference.json`.

Against JPL Horizons, for eight moments from 1950 to 2026 in Samarkand, Sydney, Reykjavik, Quito, Buenos Aires, New York, Cape Town and Tashkent. Largest difference, in arcminutes (the full Moon is about 31 wide):

| Moon | Sun | Mercury | Venus | Mars | Jupiter | Saturn |
| --- | --- | --- | --- | --- | --- | --- |
| 0.14 | 0.14 | 0.17 | 0.18 | 0.12 | 0.15 | 0.30 |

- Lit part of the Moon: at most 0.72 percentage points out.
- The 200 brightest stars against Astropy/ERFA: at most 0.54 arcminutes out, 0.25 to 0.31 on average.
- Clock history: 4,704 checks over 392 time zones against the IANA database. No differences from 1970 on. 108 before 1970, because browsers merge some zones there.

Drawn for the eye: the Moon is larger than life, and clouds, street lights and hills are left out.

## Where things are

- `src/astro.js` positions, `src/time.js` clocks, `src/view.js` camera
- `src/gl.js` WebGL2 sky, `src/paint.js` the same sky in Canvas 2D (posters, and screens without WebGL)
- `src/posters.js` the four poster designs, `src/fields.js` date, time and town input, `src/words.js` the sentences about the sky
- `scripts/build-data.py`, `scripts/milkyway.py`, `scripts/fonts.sh` rebuild `public/` from the original downloads
- `tests/make_reference.py` fetches the reference positions again

Sources and licences: [CREDITS.md](CREDITS.md).
