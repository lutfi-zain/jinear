import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isPluginDescriptor } from "@kaneo/plugin-sdk";
import { describe, expect, it } from "vitest";
import agile from "../src/index";

describe("kaneo-plugin-agile manifest & entrypoint", () => {
  it("keeps runtime dependencies empty and defines required Kaneo plugin exports", () => {
    const pkgPath = resolve(import.meta.dirname, "../package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
      name: string;
      keywords: string[];
      engines: Record<string, string>;
      dependencies: Record<string, string>;
      exports: Record<string, { default: string; types: string }>;
    };

    expect(pkg.name).toBe("kaneo-plugin-agile");
    expect(pkg.keywords).toContain("kaneo-plugin");
    expect(pkg.engines.kaneo).toBe(">=2.50.0 <3");
    expect(Object.keys(pkg.dependencies)).toHaveLength(0);
    expect(pkg.exports["."]).toEqual({ types: "./dist/index.d.ts", default: "./dist/index.js" });
    expect(pkg.exports["./server"]).toBe("./dist/server.js");
    expect(pkg.exports["./web"]).toBe("./dist/web/index.js");
  });

  it("exports a valid definePlugin factory producing a PluginDescriptor", () => {
    expect(typeof agile).toBe("function");
    const descriptor = agile();
    expect(isPluginDescriptor(descriptor)).toBe(true);
    expect(descriptor.kind).toBe("kaneo-plugin");
    expect(descriptor.url).toContain("src/index.ts");
  });

  it("verifies dist/web/ isolation, agile: CSS prefix, and zero host shared-module bundling when built", () => {
    const distWebDir = resolve(import.meta.dirname, "../dist/web");
    if (!existsSync(distWebDir)) {
      return;
    }

    const files = readdirSync(distWebDir);
    const jsFiles = files.filter((f) => f.endsWith(".js"));
    const cssFiles = files.filter((f) => f.endsWith(".css"));

    expect(jsFiles.length).toBeGreaterThan(0);
    expect(cssFiles.length).toBeGreaterThan(0);

    // Zero server code or secrets leaked into public dist/web/
    for (const file of jsFiles) {
      const content = readFileSync(join(distWebDir, file), "utf8");
      expect(content).not.toContain("registerAgileMcpTools");
      expect(content).not.toContain("registerAgileRoutes");
      expect(content).not.toContain("withEntityLock");
      expect(content).not.toContain("node:crypto");
      // Shared host modules must remain external imports, not bundled inline
      expect(content).not.toContain("react-dom.production.min");
      expect(content).not.toContain("SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED");
    }

    // Tailwind v4 CSS uses agile: prefix and excludes Preflight resets
    const combinedCss = cssFiles
      .map((f) => readFileSync(join(distWebDir, f), "utf8"))
      .join("\n");
    expect(combinedCss).toContain(".agile\\:");
    expect(combinedCss).not.toMatch(/::backdrop\s*\{[^}]*box-sizing:\s*border-box/);
  });
});
