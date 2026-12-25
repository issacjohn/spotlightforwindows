import { describe, expect, it } from "vitest";
import { allowsScope, hasFileFilters, parseSearchScopes } from "./searchScopes";

describe("parseSearchScopes", () => {
  it("parses category prefixes and keeps the rest as text", () => {
    const p = parseSearchScopes("app:chrome");
    expect(p.scopes.has("app")).toBe(true);
    expect(p.text).toBe("chrome");
    expect(allowsScope(p, "file")).toBe(false);
    expect(parseSearchScopes("clip:").scopes.has("clip")).toBe(true);
    expect(parseSearchScopes("clip:").text).toBe("");
  });

  it("parses file filters and implicitly limits results to files", () => {
    const p = parseSearchScopes("ext:pdf in:downloads type:doc modified:7d report");
    expect(p.scopes.has("file")).toBe(true);
    expect(p.file).toEqual({ ext: "pdf", folder: "downloads", type: "doc", modifiedDays: 7 });
    expect(p.text).toBe("report");
    expect(hasFileFilters(p.file)).toBe(true);
  });

  it("ignores invalid filters and preserves them as search text", () => {
    const p = parseSearchScopes("ext: report");
    expect(p.file.ext).toBeUndefined();
    expect(p.text).toBe("ext: report");
    expect(parseSearchScopes("type:nonsense").text).toBe("type:nonsense");
  });

  it("recognizes process queries", () => {
    const p = parseSearchScopes("ps chrome");
    expect(p.scopes.has("process")).toBe(true);
    expect(p.text).toBe("chrome");
    expect(parseSearchScopes("ps").text).toBe("");
    expect(parseSearchScopes("process:code").text).toBe("code");
  });
});
