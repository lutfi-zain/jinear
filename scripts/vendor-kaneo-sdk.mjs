#!/usr/bin/env node
import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const COMMIT = "b589f20c07c3c2ffcd3938d0abf93b3403dcef59";
const SHORT_SHA = "b589f20c";
const TARBALL_URL = `https://github.com/usekaneo/kaneo/archive/${COMMIT}.tar.gz`;

const ROOT_DIR = resolve(import.meta.dirname, "..");
const VENDOR_DIR = join(ROOT_DIR, "vendor");
const SDK_TGZ = join(VENDOR_DIR, `kaneo-plugin-sdk-0.1.0-${SHORT_SHA}.tgz`);
const CONFIG_TGZ = join(VENDOR_DIR, `kaneo-config-0.1.0-${SHORT_SHA}.tgz`);
const FORCE = process.argv.includes("--force");

function hasBuiltEntry(tgzPath) {
  if (!existsSync(tgzPath)) return false;
  try {
    const out = execFileSync("tar", ["-tzf", tgzPath], { encoding: "utf8" });
    return out.split(/\r?\n/).includes("package/dist/index.js");
  } catch {
    return false;
  }
}

if (!FORCE && hasBuiltEntry(SDK_TGZ) && hasBuiltEntry(CONFIG_TGZ)) {
  console.log(`Vendored tarballs already present and valid (${SHORT_SHA}).`);
  process.exit(0);
}

mkdirSync(VENDOR_DIR, { recursive: true });
const workDir = mkdtempSync(join(tmpdir(), `kaneo-vendor-${SHORT_SHA}-`));

try {
  const archivePath = join(workDir, "kaneo.tar.gz");
  console.log(`Downloading usekaneo/kaneo@${SHORT_SHA}...`);
  execFileSync("curl", ["-sfL", TARBALL_URL, "-o", archivePath], { stdio: "inherit" });

  console.log("Extracting source archive...");
  execFileSync("tar", ["-xzf", archivePath, "-C", workDir], { stdio: "inherit" });

  const srcDir = join(workDir, `kaneo-${COMMIT}`);
  console.log("Installing workspace dependencies for @kaneo/plugin-sdk and @kaneo/config...");
  execSync(
    "pnpm install --filter @kaneo/plugin-sdk... --filter @kaneo/config... --ignore-scripts",
    { cwd: srcDir, stdio: "inherit" },
  );

  console.log("Building @kaneo/plugin-sdk and @kaneo/config...");
  execSync("pnpm --filter @kaneo/plugin-sdk build && pnpm --filter @kaneo/config build", {
    cwd: srcDir,
    stdio: "inherit",
  });

  console.log("Packing tarballs...");
  execFileSync(
    "pnpm",
    ["--filter", "@kaneo/plugin-sdk", "pack", "--pack-destination", VENDOR_DIR],
    { cwd: srcDir, stdio: "inherit" },
  );
  execFileSync(
    "pnpm",
    ["--filter", "@kaneo/config", "pack", "--pack-destination", VENDOR_DIR],
    { cwd: srcDir, stdio: "inherit" },
  );

  const rawSdk = join(VENDOR_DIR, "kaneo-plugin-sdk-0.1.0.tgz");
  const rawConfig = join(VENDOR_DIR, "kaneo-config-0.1.0.tgz");
  if (!existsSync(rawSdk) || !existsSync(rawConfig)) {
    throw new Error("Expected packed tarballs were not produced by pnpm pack.");
  }

  renameSync(rawSdk, SDK_TGZ);
  renameSync(rawConfig, CONFIG_TGZ);

  if (!hasBuiltEntry(SDK_TGZ) || !hasBuiltEntry(CONFIG_TGZ)) {
    throw new Error("Packed tarballs are missing package/dist/index.js.");
  }
  console.log(`Successfully vendored:\n  - ${SDK_TGZ}\n  - ${CONFIG_TGZ}`);
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
