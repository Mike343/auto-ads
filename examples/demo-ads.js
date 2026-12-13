// The demo's ads and how it picks them. The local example server answers ad requests with this, and the GitHub Pages demo runs it in the browser, since Pages
// can't run a server.

export const CAMPAIGNS = [
  { id: "spring-sale-728", width: 728, height: 90, color: "#0f766e", text: "Spring sale, 20% off everything" },
  { id: "spring-sale-468", width: 468, height: 60, color: "#0f766e", text: "Spring sale, 20% off" },
  { id: "app-320", width: 320, height: 100, color: "#7c3aed", text: "Get the app" },
  { id: "app-320-50", width: 320, height: 50, color: "#7c3aed", text: "Get the app" },
  { id: "course-336", width: 336, height: 280, color: "#b45309", text: "Learn to fly, first lesson free" },
  { id: "course-300", width: 300, height: 250, color: "#b45309", text: "Learn to fly" },
  { id: "html-300", width: 300, height: 250, html: true }
];

export function bannerSvg(campaign) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${campaign.width}" height="${campaign.height}" viewBox="0 0 ${campaign.width} ${campaign.height}"><rect width="100%" height="100%" rx="6" fill="${campaign.color}"/><text x="50%" y="50%" fill="#fff" font-family="system-ui,sans-serif" font-size="${Math.min(22, campaign.height / 3)}" font-weight="600" text-anchor="middle" dominant-baseline="middle">${campaign.text}</text></svg>`;
}

const HTML_AD = `<div style="font:600 18px system-ui;background:#1e293b;color:#fff;height:250px;display:grid;place-items:center;border-radius:6px">An HTML ad, sandboxed</div>`;

// Picks an ad for each spot: the first campaign whose size the spot takes, skipping any already on the page. creative gives the address of a banner, and track the
// address of a tracking pixel, or nothing to leave pixels out.
export function decide(request, { creative, track }) {
  const taken = new Set(request.exclude ?? []);
  const ads = [];

  for (const spot of request.spots ?? []) {
    const sizes = spot.sizes.length > 0 ? spot.sizes : [[spot.width, 250]];
    const campaign = CAMPAIGNS.find((c) => !taken.has(c.id) && sizes.some(([w, h]) => w === c.width && h === c.height));

    if (!campaign) {
      continue;
    }

    taken.add(campaign.id);

    const pixel = (event) => track?.(event, campaign, spot);
    const trackers = track ? { impression: [pixel("impression")], viewable: [pixel("viewable")], click: [pixel("click")] } : undefined;
    const base = { spot: spot.id, id: campaign.id, width: campaign.width, height: campaign.height, trackers };

    ads.push(
      campaign.html
        ? { ...base, type: "html", html: HTML_AD }
        : { ...base, type: "image", src: creative(campaign), href: "https://github.com/Mike343/auto-ads", alt: campaign.text }
    );
  }

  return { ads };
}
