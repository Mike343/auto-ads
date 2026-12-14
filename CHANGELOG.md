# Changelog

Every release is listed here, newest first. Versions follow [semantic versioning](https://semver.org): until 1.0.0 a minor version can change the config.

## Unreleased

- The spot on the opening screen is placed and its ad asked for as soon as the script starts, instead of after the page settles. The rest of the spots still wait for the page to settle, and the first one counts toward their quota.
- `fallbackAfterMs` is 3000 by default, down from 5000.
- A page whose opening screen spot is placed early sends two `placed` events, one for that spot and one for the rest.

## 0.1.1

- Slim drop in scripts with one network and house ads, attached to every release and on npm: `auto-ads.gpt.min.js`, `auto-ads.adsense.min.js`, `auto-ads.nitropay.min.js` and `auto-ads.server.min.js`.
- The debug overlay loads next to whichever script you use.

## 0.1.0

The first release, taken out of the auto ads on [Hangar Addons](https://hangaraddons.com).

- Finds the gaps in a page from its layout and places ads by page length, spacing and a density cap.
- Slots by device, size, position, page, spot number and a limit per page, with room held on the first screen, labels, fallbacks and refresh.
- Providers for Google Ad Manager, AdSense, NitroPay, any network's tag, house ads and your own ad server.
- An ad server adapter that batches spots into one request, times out slow answers, sandboxes HTML ads and fires impression, viewable and click pixels.
- Extra scripts loaded straight away, when idle or when needed, by device, page and consent.
- IAB consent (TCF) support, single page app support, optional learning, and a debug overlay with `?ad_debug=1`.
- A drop in script, plus ES modules with types for bundlers.
