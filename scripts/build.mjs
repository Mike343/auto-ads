import { build, context } from "esbuild";
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

// Builds two things: dist/*.js and *.d.ts for bundlers (one file per module, so a bundle only takes what it uses), and the drop in scripts dist/auto-ads.min.js and
// dist/auto-ads.debug.min.js for a plain <script> tag.
// The drop in script carries every provider. To make a smaller one with only the ones you use: npm run build -- --providers=gpt,house
const root = fileURLToPath(new URL("..", import.meta.url));
const watch = process.argv.includes("--watch");
const PROVIDERS = { adsense: "adsense", gpt: "gpt", house: "house", nitropay: "nitropay", server: "server", tag: "tag" };
const only = process.argv.find((arg) => arg.startsWith("--providers="))?.slice("--providers=".length).split(",").filter(Boolean);

for (const name of only ?? []) {
  if (!PROVIDERS[name]) {
    console.error(`Unknown provider ${name}. Pick from ${Object.keys(PROVIDERS).join(", ")}.`);
    process.exit(1);
  }
}

// Swaps the list of built in providers for one with only the ones asked for.
const pickProviders = {
  name: "pick-providers",
  setup(builder) {
    builder.onLoad({ filter: /providers[\\/]index\.ts$/ }, () => ({
      loader: "ts",
      resolveDir: fileURLToPath(new URL("../src/providers", import.meta.url)),
      contents: [
        ...only.map((name) => `import { ${name} } from "./${PROVIDERS[name]}.js";`),
        "export const builtInProviders = {",
        ...only.map((name) => `  ${name}: (options: any) => ${name}(options),`),
        "};"
      ].join("\n")
    }));
  }
};
const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const banner = `/*! auto-ads ${pkg.version} | MIT */`;

const scripts = [
  { entryPoints: ["src/standalone.ts"], outfile: "dist/auto-ads.min.js" },
  { entryPoints: ["src/debug/standalone.ts"], outfile: "dist/auto-ads.debug.min.js" }
].map((entry) => ({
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
  plugins: only ? [pickProviders] : []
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
