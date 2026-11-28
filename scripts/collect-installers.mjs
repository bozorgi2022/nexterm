// Copies the bundles of the last `tauri build` into ./release/ with a variant suffix
// (online / offline / linux) and writes SHA256SUMS.txt for integrity checks.
//   node scripts/collect-installers.mjs <variant>
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const variant = process.argv[2] ?? "build";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bundleDir = join(root, "target", "release", "bundle");
const outDir = join(root, "release");
mkdirSync(outDir, { recursive: true });

const wanted = [".exe", ".msi", ".deb", ".rpm", ".AppImage"];
const found = [];
const walk = (dir) => {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (wanted.includes(extname(name))) found.push(p);
  }
};
walk(bundleDir);
if (!found.length) {
  console.error(`no installers found under ${bundleDir}`);
  process.exit(1);
}

const sumsPath = join(outDir, "SHA256SUMS.txt");
const sums = new Map(
  existsSync(sumsPath)
    ? readFileSync(sumsPath, "utf8")
        .split(/\r?\n/)
        .filter(Boolean)
        .map((l) => [l.slice(66), l.slice(0, 64)])
    : [],
);
for (const src of found) {
  const ext = extname(src);
  const name = `${basename(src, ext)}-${variant}${ext}`;
  const dst = join(outDir, name);
  copyFileSync(src, dst);
  sums.set(name, createHash("sha256").update(readFileSync(dst)).digest("hex"));
  console.log(`release/${name}  (${(statSync(dst).size / 1048576).toFixed(1)} MiB)`);
}
writeFileSync(sumsPath, [...sums].map(([n, h]) => `${h}  ${n}`).join("\n") + "\n");
console.log("release/SHA256SUMS.txt updated");
