import { build, context } from "esbuild";
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

// Builds dist/*.js and *.d.ts for bundlers (one file per module, so a bundle only takes what it uses), and the drop in scripts for a plain <script> tag:
// dist/auto-ads.min.js with every provider, a slim one per network with only that network and house ads (dist/auto-ads.gpt.min.js and so on), and
// dist/auto-ads.debug.min.js. To make the main script with only the providers you pick: npm run build -- --providers=gpt,house
const root = fileURLToPath(new URL("..", import.meta.url));
const watch = process.argv.includes("--watch");
const PROVIDERS = ["adsense", "gpt", "house", "nitropay", "server", "tag"];
const SLIM = { gpt: ["gpt", "house"], adsense: ["adsense", "house"], nitropay: ["nitropay", "house"], server: ["server", "house"] };
const only = process.argv.find((arg) => arg.startsWith("--providers="))?.slice("--providers=".length).split(",").filter(Boolean);

for (const name of only ?? []) {
  if (!PROVIDERS.includes(name)) {
    console.error(`Unknown provider ${name}. Pick from ${PROVIDERS.join(", ")}.`);
    process.exit(1);
  }
}

// Swaps the list of built in providers for one with only the ones given.
const pickProviders = (names) => ({
  name: "pick-providers",
  setup(builder) {
    builder.onLoad({ filter: /providers[\\/]index\.ts$/ }, () => ({
      loader: "ts",
      resolveDir: fileURLToPath(new URL("../src/providers", import.meta.url)),
      contents: [
        ...names.map((name) => `import { ${name} } from "./${name}.js";`),
        "export const builtInProviders = {",
        ...names.map((name) => `  ${name}: (options: any) => ${name}(options),`),
        "};"
      ].join("\n")
    }));
  }
});
const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const banner = `/*! auto-ads ${pkg.version} | MIT */`;

const slim = watch || only ? [] : Object.entries(SLIM).map(([name, names]) => ({ name, names }));
const scripts = [
  { entryPoints: ["src/standalone.ts"], outfile: "dist/auto-ads.min.js", names: only },
  ...slim.map(({ name, names }) => ({ entryPoints: ["src/standalone.ts"], outfile: `dist/auto-ads.${name}.min.js`, names })),
  { entryPoints: ["src/debug/standalone.ts"], outfile: "dist/auto-ads.debug.min.js" }
].map(({ names, ...entry }) => ({
  ...entry,
  absWorkingDir: root,
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2020",
  legalComments: "none",
  banner: { js: banner },
  sourcemap: true,
  metafile: true,
  plugins: names ? [pickProviders(names)] : []
}));

if (watch) {
  for (const options of scripts) {
    const ctx = await context(options);

    await ctx.watch();
  }

  console.log("Watching src for changes");
} else {
  rmSync(new URL("../dist", import.meta.url), { recursive: true, force: true });
  execFileSync(process.execPath, [require.resolve("typescript/bin/tsc"), "-p", "tsconfig.json"], { cwd: root, stdio: "inherit" });

  for (const options of scripts) {
    await build(options);

    const file = new URL(`../${options.outfile}`, import.meta.url);
    const bytes = statSync(file).size;
    const gzip = gzipSync(readFileSync(file)).length;

    console.log(`${options.outfile}: ${(bytes / 1024).toFixed(1)} KB, ${(gzip / 1024).toFixed(1)} KB gzipped`);
  }
}
