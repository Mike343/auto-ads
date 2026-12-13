import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";

// Puts the demo together in _site for GitHub Pages: the page, the drop in scripts it loads and the module that picks its ads. Run npm run build first.
const site = new URL("../_site/", import.meta.url);
const copy = (from, to) => cpSync(new URL(`../${from}`, import.meta.url), new URL(to, site));

rmSync(site, { recursive: true, force: true });
mkdirSync(new URL("dist/", site), { recursive: true });
mkdirSync(new URL("examples/", site), { recursive: true });

copy("examples/index.html", "index.html");
copy("examples/demo-ads.js", "examples/demo-ads.js");

for (const file of readdirSync(new URL("../dist/", import.meta.url)).filter((name) => /^auto-ads.*\.min\.js(\.map)?$/.test(name))) {
  copy(`dist/${file}`, `dist/${file}`);
}

writeFileSync(new URL(".nojekyll", site), "");
console.log("_site is ready");
