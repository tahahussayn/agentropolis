// Regenerates art/*.png. Needs web/node_modules (npm ci in web/) and Chromium.
// Usage: node art/render.mjs   (set CHROME=/path/to/chrome if it is not called "chromium")
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const { buildSync } = createRequire(join(here, "../web/package.json"))("esbuild");
const sizes = { banner: "1280,420", "social-preview": "1280,640", cast: "1280,330", city: "1536,896" };
const tmp = mkdtempSync(join(tmpdir(), "agentropolis-art-"));

try {
  for (const [scene, size] of Object.entries(sizes)) {
    buildSync({
      entryPoints: [join(here, "src/scenes.ts")],
      bundle: true,
      outfile: join(tmp, `${scene}.js`),
      define: { SCENE: JSON.stringify(scene) },
      loader: { ".woff": "dataurl", ".woff2": "dataurl" },
    });
    const page = join(tmp, `${scene}.html`);
    writeFileSync(page, `<!doctype html><link rel="stylesheet" href="${scene}.css"><body><script src="${scene}.js"></script>`);
    execFileSync(process.env.CHROME ?? "chromium", [
      "--headless", "--hide-scrollbars", "--force-device-scale-factor=1", "--virtual-time-budget=3000",
      `--user-data-dir=${join(tmp, "profile")}`, `--window-size=${size}`,
      `--screenshot=${join(here, `${scene}.png`)}`, `file://${page}`,
    ], { stdio: "ignore" });
    console.log(`art/${scene}.png`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
