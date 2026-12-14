# auto-ads

[![CI](https://github.com/Mike343/auto-ads/actions/workflows/ci.yml/badge.svg)](https://github.com/Mike343/auto-ads/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/auto-ads)](https://www.npmjs.com/package/auto-ads)

Auto ads for any site. It reads the page the way a visitor sees it, finds the natural gaps between paragraphs, sections and cards, and puts ads in the best of them. You decide which ads can go where: per device, per size, per page, first screen or lower down. The ads themselves come from whatever you already use: Google Ad Manager, AdSense, NitroPay, any network that gives you a tag, your own ad server, or plain house ads.

[See it on a demo page](https://mike343.github.io/auto-ads/), and add `?ad_debug=1` there to see how it picked the gaps.

It started as the auto ads on [Hangar Addons](https://hangaraddons.com) and still places the ads there. This has had a positive effect on viewability and CTR.

No dependencies. The drop in script is about 16 KB gzipped with every provider in it, and you can build a smaller one with only the providers you use.

## What it does

- Finds gaps from the layout, not the markup. Grids, flex boxes and reordered columns are read from where things are drawn. It never puts an ad right under a heading, against a button or field, inside a list, table, nav or form, or on top of the page's own title.
- Picks how many ads a page gets from its length. Two on a very short page, three or four on most, five on a very long one, never more than 28% of the page (Chrome's Better Ads Standards draw the line at 30% on mobile). One goes on the opening screen and the rest are spread evenly down the page.
- Doesn't move what people are reading. Spots on the first screen hold their room until the ad arrives. Spots further down open where nobody is looking. Nothing is ever added above where the visitor has scrolled to.
- Matches the page's spacing. An ad gets the same room above and below it as the page leaves between its own sections, and keeps to the width of the content next to it.
- Falls back without leaving holes. Each slot lists sources best first. If the first has nothing, the next one is asked. On the first screen the last source shows at once and a better ad takes over when it arrives.
- Loads ads as they come near. An ad is only asked for when its spot is about to scroll into view, and spots that come near together go to your ad server in one request.
- Learns, if you let it. Give it somewhere to store what it sees and it learns which spots on each kind of page get seen and filled, and leans toward those.
- Works in single page apps. It places ads again after each client side navigation and when the layout changes size.

## Quick start

Add the script and a config to your page:

```html
<script type="application/json" id="auto-ads-config">
  {
    "providers": {
      "gam": { "type": "gpt", "adUnitPath": "/1234567/site/auto" },
      "house": { "type": "house", "ads": [{ "type": "image", "src": "/ads/our-app.png", "href": "/app", "width": 728, "height": 90 }] }
    },
    "slots": [
      { "name": "top", "position": "first", "sources": ["gam", "house"], "sizes": [[728, 90], [468, 60], [320, 100], [320, 50]] },
      { "name": "inline", "position": "rest", "sources": ["gam", "house"], "sizes": [[336, 280], [300, 250]] }
    ]
  }
</script>
<script async src="https://cdn.jsdelivr.net/npm/auto-ads@0.1/dist/auto-ads.min.js"></script>
```

You can also point the script at a JSON file with `data-config="/ads.json"`, or push a config like most ad tags do:

```html
<script>
  window.autoAds = window.autoAds || [];
  autoAds.push({ slots: [/* ... */], providers: { /* ... */ } });
</script>
<script async src="https://cdn.jsdelivr.net/npm/auto-ads@0.1/dist/auto-ads.min.js"></script>
```

`@0.1` gets fixes but nothing that could break your config. The same file is on [unpkg](https://unpkg.com/auto-ads/dist/auto-ads.min.js) and attached to every [GitHub release](https://github.com/Mike343/auto-ads/releases), or you can host it yourself. Keep `auto-ads.debug.min.js` next to it if you do, since the debug overlay is loaded from the same folder.

If you only use one network, a slim script with just that network and house ads is a little smaller:

| Script | Providers | Gzipped |
| --- | --- | --- |
| `auto-ads.min.js` | all of them | 16.0 KB |
| `auto-ads.gpt.min.js` | Google Ad Manager, house | 13.5 KB |
| `auto-ads.adsense.min.js` | AdSense, house | 13.4 KB |
| `auto-ads.nitropay.min.js` | NitroPay, house | 14.1 KB |
| `auto-ads.server.min.js` | your ad server, house | 13.9 KB |

They take the same config. A provider type that isn't in the script you load is left out with a warning in the console.

Add `?ad_debug=1` to any page's address to see every gap it found and why each one did or didn't get an ad.

### From a bundler

```js
import { createAutoAds, gpt, house } from "auto-ads";

const ads = createAutoAds({
  providers: {
    gam: gpt({ adUnitPath: "/1234567/site/auto" }),
    house: house({ ads: [{ type: "html", html: "<a href='/pro'>Go Pro</a>" }] })
  },
  slots: [{ name: "inline", sources: ["gam", "house"], sizes: [[300, 250]] }],
  onEvent: (event) => console.log(event)
});

ads.start();
```

Only the providers you import end up in your bundle. `ads.refresh()` places the ads again, `ads.destroy()` takes them all off, and `ads.on(listener)` gives you every event.

## Slots

A slot says what can go in a spot. Each spot the page gets is given the first slot in the list that takes it, so put the most specific ones first.

| Option | What it does |
| --- | --- |
| `name` | Your name for it. Sent to providers and your ad server. |
| `sources` | Provider names, best first. |
| `devices` | `mobile`, `tablet`, `desktop`. Leave it out for all three. |
| `sizes` | Sizes this slot shows, best first, as `[width, height]`. Only the ones that fit the spot's width are asked for, and a spot nothing fits is skipped. |
| `maxHeight` | The tallest ad it takes, so a banner spot never gets a tall rectangle. |
| `minWidth`, `maxWidth` | The spot widths it takes. `minWidth` defaults to its narrowest size. |
| `position` | `first` for the screen the visitor sees when the page opens, `rest` for anything below, `any` for both. |
| `spots` | Which ads on the page it can be, counted from 1 at the top, like `[1]` or `[2, 3]`. |
| `pages` | `{ "include": [...], "exclude": [...] }` path patterns. `*` stays in one part of the path, `**` crosses them, so `/blog/**` is the blog and everything in it. |
| `maxPerPage` | The most spots this slot fills on one page. |
| `reserve` | The room held on the first screen until the ad arrives. Defaults to the height of the first size that fits. |
| `fallbackAfterMs` | How long a source gets once the spot is on the screen before the next one is asked. 3000 by default. |
| `instantFallback` | On the first screen, show the last source at once. On by default. |
| `refreshSeconds` | Ask for a new ad after this long in view. Never less than 30. Sources that don't allow refreshing (AdSense, NitroPay) are left alone. |
| `label` | Text shown above the ad, like `Advertisement`. Style it with `[data-auto-ads-label]`. |
| `targeting` | Key values passed to the provider and your ad server. |

## Scripts

Every provider brings the scripts it needs, and you can add your own (a consent tool, Prebid, analytics) with `scripts`:

```json
"scripts": [
  { "src": "https://cdn.example.com/prebid.js", "load": "eager" },
  { "src": "https://cdn.example.com/heavy-thing.js", "load": "idle", "devices": ["desktop"] },
  { "inline": "window.myStub = window.myStub || []", "id": "my-stub" },
  { "src": "https://tracker.example.com/t.js", "consent": true, "pages": { "exclude": ["/checkout/**"] } }
]
```

`load` is `eager` (straight away, the default), `idle` (once the browser has nothing else to do) or `lazy` (a provider's script, loaded when its first ad is asked for). Each script loads once however many times it's asked for, the connection to its host is opened as soon as auto ads starts, and `consent: true` holds it back until the visitor agrees.

## Providers

| Type | For |
| --- | --- |
| `gpt` | Google Ad Manager. `adUnitPath`, optional `targeting`. Each spot gets its own slot, destroyed again when the spot goes, so it's safe in single page apps. Prebid and Amazon bids work on top as usual. |
| `adsense` | AdSense. `client`, `slot`, optional `format`. Unfilled units are hidden, the way Google suggests. |
| `nitropay` | NitroPay. `scriptUrl`, optional `maxPerPage` (4) and `adOptions`. Spots far off the screen hand their unit to spots coming near. |
| `tag` | Any network that gives you a snippet. `html` with `{id}`, `{width}`, `{height}`, `{slot}` and `{index}` filled in per spot, plus its `scripts`. |
| `server` | Your own ad server, or any other with an HTTP API. See below. |
| `house` | Your own ads straight from the config: `image`, `html` or `iframe`. A good last source so a spot never stays empty. |

In code you can also hand in any object with a `render(container, spot, done, env)` function. Call `done.filled(height)` when an ad shows, `done.empty()` when there isn't one, and `done.lost()` if a showing ad goes away. Return `{ destroy }`. Set `maxPerPage` if the network limits units per page and `refreshable: false` if it doesn't allow refreshing.

## Your own ad server

The `server` provider sends one POST for every spot that comes near the screen at the same moment:

```json
{
  "site": "example.com",
  "page": { "url": "https://example.com/blog/post", "path": "/blog/post", "referrer": "", "template": "blog/*", "language": "en-US" },
  "device": { "type": "mobile", "width": 390, "height": 844, "pixelRatio": 3 },
  "consent": { "granted": true, "gdpr": true, "tcString": "CP..." },
  "user": { "key": "4b0c..." },
  "targeting": { "section": "blog" },
  "spots": [{ "id": "auto-ads-1-2", "slot": "inline", "index": 2, "sizes": [[300, 250]], "width": 358, "firstScreen": false, "targeting": {} }],
  "exclude": ["creative-41"]
}
```

and expects:

```json
{
  "ads": [
    {
      "spot": "auto-ads-1-2",
      "id": "creative-77",
      "type": "image",
      "src": "https://ads.example.com/c/77.png",
      "href": "https://ads.example.com/click/77",
      "width": 300,
      "height": 250,
      "trackers": { "impression": ["https://ads.example.com/i/77?cb={cachebuster}"], "viewable": ["..."], "click": ["..."] }
    }
  ]
}
```

`type` is `image`, `html` or `iframe`. A spot with nothing is just left out (or `null` if you key `ads` by spot id), and a 204 means nothing for any of them. `exclude` lists the ads already on the page so you can skip repeats. `user.key` is a random id kept on the visitor's device for frequency caps, and is only sent with `userKey: true` and consent.

How it behaves:

- One request per batch of spots, so a page doesn't hit your server once per ad. `batchMs` waits a little longer to catch more.
- A hard timeout (`timeoutMs`, 1500 by default). A slow answer is dropped and the spot moves to its next source.
- No cookies on the decision request unless you set `credentials`. Use the user key instead.
- HTML ads run sandboxed in a frame that can't touch your page, and size themselves. Use `htmlMode: "inline"` only for HTML you wrote.
- Pixels fire the way the IAB counts them: impression when the ad starts to render, viewable once half of it has been on screen for a second (30% for very large ads), click on click. `{cachebuster}`, `[timestamp]` and `%%CACHEBUSTER%%` are filled in.

Any other system is two functions away. `mapRequest` turns the request into whatever that system wants and `mapResponse` turns its answer back into the list above. Here's a sketch for Kevel's decision API (check the field names against their docs before you use it):

```js
server({
  endpoint: "https://e-12345.adzerk.net/api/v2",
  mapRequest: (request) => ({
    url: "https://e-12345.adzerk.net/api/v2",
    init: {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        placements: request.spots.map((spot) => ({ divName: spot.id, siteId: 1, adTypes: [5] })),
        user: request.user && { key: request.user.key }
      })
    }
  }),
  mapResponse: (body) =>
    Object.entries(body.decisions ?? {}).flatMap(([spot, list]) =>
      (list ?? []).map((d) => ({ spot, id: String(d.adId), type: "image", src: d.contents[0].data.imageUrl, href: d.clickUrl, width: d.width, height: d.height, trackers: { impression: [d.impressionUrl] } }))
    )
});
```

`examples/server.mjs` is a small working ad server in this format. `npm run demo` starts it with the demo page on http://localhost:4310. The [online demo](https://mike343.github.io/auto-ads/) has no server behind it, so it answers through `mapRequest` in the browser with the same ads.

## Learning

Without anything set, the rules alone place the ads. To have it learn which spots work best on each kind of page, give it somewhere to keep what it sees:

```json
"learning": { "statsUrl": "/ads/stats", "eventsUrl": "/ads/events" }
```

It sends small batches to `eventsUrl` as plain text JSON, `{ "site", "template", "events": [["d:1x2k3:2", "s"], ...] }`, where `s` means a spot was reached, `v` an ad in it was seen and `f` its first source filled it. `statsUrl` is asked `?site=&template=&device=` and answers `{ "arms": [{ "arm", "shown", "viewable", "filled" }] }` with the totals. Over time spots that get seen and filled win out over ones that don't, while new spots still get tried now and then. In code, `load` and `send` replace the two addresses.

`loadSteps: [-1, 0, 1]` also lets each kind of page try one ad fewer and one more, and settle on the count that gets the most ads seen over a whole visit.

## Everything else

| Option | Default | |
| --- | --- | --- |
| `site` | the hostname | Sent to providers and learning. |
| `root` | `body` | Where the content is, like `main`. Only gaps inside it are used. |
| `exclude` | none | Selectors that never get an ad inside them. `[data-no-ads]` always works. |
| `existingAds` | AdSense, Ad Manager and `[data-ad]` | Ads the page already has. They count toward the page's ads and keep their distance. |
| `pages` | all | Pages that get auto ads at all. Skip logins, checkouts and other pages with nothing of your own on them, which networks don't allow ads on anyway. |
| `template` | from the path | What kind of page this is, for learning. `/blog/a-post` is `blog/*`. |
| `breakpoints` | `{ tablet: 768, desktop: 1024 }` | Where each device starts. |
| `rules` | see `src/core/rules.ts` | How many ads, how far apart, how much of the page. `cap` is a hard limit per page, `load` adds or takes ads from what the length asks for. |
| `settle` | `{ quietMs: 300, longestMs: 2500 }` | How long the page has to stop changing before the gaps are read. The spot on the opening screen doesn't wait for this: it's placed and asked for as soon as the script starts. |
| `nearMargin` | `800` | How close to the screen, in pixels, a spot is before its ad is asked for. |
| `consent` | `none` | `tcf` waits for an IAB consent tool (a page without one is taken as not needing it), or pass a function that returns `true`, `false` or `{ granted, gdpr, tcString, gpp }`. Ad Manager and AdSense are asked for non personalized ads without consent. |
| `spa` | `true` | Places ads again after client side navigation. |
| `debug` | `false` | Same as `?ad_debug=1`. |
| `onEvent` | | Every event: `placed`, `request`, `filled`, `empty`, `viewable`, `refresh`, `error`. |

## Building

```
npm install
npm run check
```

`npm run build` writes `dist/` for bundlers, the drop in script `dist/auto-ads.min.js`, the slim scripts next to it and `dist/auto-ads.debug.min.js` (the overlay, only loaded with `?ad_debug=1`). For a main script with only the providers you pick:

```
npm run build -- --providers=gpt,house
```

## Releasing

1. Add what changed to `CHANGELOG.md`.
2. Bump the version: `npm version patch` (or `minor`, `major`). This updates `package.json` and makes the matching `v` tag.
3. Push it: `git push --follow-tags`.

The release workflow checks the tag matches `package.json`, runs every check, makes a GitHub release with the drop in scripts attached, and publishes to npm with provenance. Publishing needs an `NPM_TOKEN` secret in the repository settings; without it you get the GitHub release only and can run `npm publish` yourself. A version with a dash in it, like `0.2.0-beta.1`, goes out as a prerelease under npm's `next` tag.

## License

MIT
