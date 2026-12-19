import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
});
