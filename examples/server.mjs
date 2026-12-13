import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { CAMPAIGNS, bannerSvg, decide } from "./demo-ads.js";

// A small ad server to try auto ads against: it serves the demo page and the built script, answers ad requests in the format auto ads sends, counts impressions,
// views and clicks, and keeps what auto ads learns about each spot. Everything is in memory, so a restart starts over. Run it with npm run demo.

const root = fileURLToPath(new URL("..", import.meta.url));
const port = Number(process.env.PORT ?? 4310);

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".map": "application/json", ".css": "text/css", ".svg": "image/svg+xml" };

const counts = new Map();
const arms = new Map();

function count(key) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function send(response, status, body, type = "application/json") {
  response.writeHead(status, { "content-type": type, "access-control-allow-origin": "*", "cache-control": "no-store" });
  response.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function body(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  return Buffer.concat(chunks).toString("utf8");
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
  const origin = `http://${request.headers.host}`;

  try {
    if (request.method === "OPTIONS") {
      response.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET, POST" });
      response.end();

      return;
    }

    if (url.pathname === "/ads/decide" && request.method === "POST") {
      const decision = decide(JSON.parse(await body(request)), {
        creative: (campaign) => `${origin}/ads/creative/${campaign.id}.svg`,
        track: (event, campaign, spot) => `${origin}/ads/track?event=${event}&ad=${campaign.id}&spot=${encodeURIComponent(spot.slot)}&cb={cachebuster}`
      });

      // A short wait, like a real ad server on the other side of the world.
      setTimeout(() => send(response, 200, decision), 120);

      return;
    }

    if (url.pathname.startsWith("/ads/creative/")) {
      const campaign = CAMPAIGNS.find((c) => `/ads/creative/${c.id}.svg` === url.pathname);

      return campaign ? send(response, 200, bannerSvg(campaign), TYPES[".svg"]) : send(response, 404, "");
    }

    if (url.pathname === "/ads/track") {
      count(`${url.searchParams.get("event")}:${url.searchParams.get("ad")}`);

      return send(response, 204, "");
    }

    if (url.pathname === "/ads/stats" && request.method === "GET") {
      const prefix = `${url.searchParams.get("site")}|${url.searchParams.get("template")}|`;

      return send(response, 200, { arms: [...arms.entries()].filter(([key]) => key.startsWith(prefix)).map(([, stat]) => stat) });
    }

    if (url.pathname === "/ads/events" && request.method === "POST") {
      const batch = JSON.parse(await body(request));

      for (const [arm, kind] of batch.events ?? []) {
        const key = `${batch.site}|${batch.template}|${arm}`;
        const stat = arms.get(key) ?? { arm, shown: 0, viewable: 0, filled: 0 };

        stat[{ s: "shown", v: "viewable", f: "filled" }[kind]] += 1;
        arms.set(key, stat);
      }

      return send(response, 204, "");
    }

    if (url.pathname === "/ads/report") {
      return send(response, 200, { tracking: Object.fromEntries(counts), arms: Object.fromEntries(arms) });
    }

    const path = normalize(join(root, url.pathname === "/" ? "examples/index.html" : url.pathname));

    if (!path.startsWith(root)) {
      return send(response, 403, "");
    }

    send(response, 200, await readFile(path), TYPES[extname(path)] ?? "application/octet-stream");
  } catch (error) {
    if (error.code === "ENOENT") {
      send(response, 404, "Not found", "text/plain");
    } else {
      console.error(error);
      send(response, 500, "Server error", "text/plain");
    }
  }
});

server.listen(port, () => {
  console.log(`Demo on http://localhost:${port} (add ?ad_debug=1 to see how the gaps were picked, /ads/report for what was counted)`);
});
