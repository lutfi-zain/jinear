#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT_DIR = resolve(import.meta.dirname, "../..");
const SANDBOX_DIR = resolve(import.meta.dirname);
const PROJECT_DIR = join(SANDBOX_DIR, "kaneo-project");
const VENDOR_DIR = join(ROOT_DIR, "vendor");

const envExample = join(SANDBOX_DIR, ".env.example");
const envFile = join(SANDBOX_DIR, ".env");
if (!existsSync(envFile) && existsSync(envExample)) {
  copyFileSync(envExample, envFile);
}

console.log("Building kaneo-plugin-agile...");
execFileSync("npm", ["run", "build"], { cwd: ROOT_DIR, stdio: "inherit" });

console.log("Packing kaneo-plugin-agile into sandbox...");
execFileSync("npm", ["pack", "--pack-destination", PROJECT_DIR], {
  cwd: ROOT_DIR,
  stdio: "inherit",
});

copyFileSync(
  join(VENDOR_DIR, "kaneo-plugin-sdk-0.1.0-b589f20c.tgz"),
  join(PROJECT_DIR, "kaneo-plugin-sdk-0.1.0-b589f20c.tgz"),
);
copyFileSync(
  join(VENDOR_DIR, "kaneo-config-0.1.0-b589f20c.tgz"),
  join(PROJECT_DIR, "kaneo-config-0.1.0-b589f20c.tgz"),
);

console.log("Installing sandbox dependencies offline...");
rmSync(join(PROJECT_DIR, "node_modules", "kaneo-plugin-agile"), { recursive: true, force: true });
rmSync(join(PROJECT_DIR, "package-lock.json"), { force: true });
execFileSync("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], {
  cwd: PROJECT_DIR,
  stdio: "inherit",
});

console.log("Sandbox prepared cleanly at", PROJECT_DIR);
