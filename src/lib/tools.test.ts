import { describe, expect, it } from "vitest";
import {
  convertCase,
  decodeBase64,
  decodeJwt,
  describeTimestamp,
  encodeBase64,
  formatJson,
  generatePassword,
  hashText,
  minifyJson,
  parseColor,
  textStats,
  uuidv4,
} from "./tools";

describe("uuid", () => {
  it("generates RFC 4122 v4 ids", () => {
    const id = uuidv4();
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(uuidv4()).not.toBe(id);
  });
});

describe("base64", () => {
  it("round-trips ASCII and unicode text", () => {
    expect(encodeBase64("hello")).toBe("aGVsbG8=");
    expect(decodeBase64("aGVsbG8=")).toBe("hello");
    const text = "héllo 🚀 world";
    expect(decodeBase64(encodeBase64(text))).toBe(text);
    expect(decodeBase64(encodeBase64("hello", true))).toBe("hello");
  });

  it("throws on invalid base64", () => {
    expect(() => decodeBase64("!!!not-base64!!!")).toThrow();
  });
});

describe("json", () => {
  it("formats and minifies valid json", () => {
    const pretty = formatJson('{"a":1,"b":[1,2]}');
    expect(pretty.ok).toBe(true);
    if (pretty.ok) expect(pretty.output).toContain('\n  "a": 1');
    const mini = minifyJson('{ "a" : 1 , "b" : [1, 2] }');
    expect(mini.ok).toBe(true);
    if (mini.ok) expect(mini.output).toBe('{"a":1,"b":[1,2]}');
  });

  it("reports parse errors", () => {
    const bad = formatJson("{not json");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.length).toBeGreaterThan(0);
  });
});

describe("timestamps", () => {
  it("converts unix seconds and ISO strings", () => {
    const fromUnix = describeTimestamp("1700000000");
    expect(fromUnix.valid).toBe(true);
    expect(fromUnix.unixSeconds).toBe(1700000000);
    expect(fromUnix.iso).toBe("2023-11-14T22:13:20.000Z");

    const fromIso = describeTimestamp("2023-11-14T22:13:20.000Z");
    expect(fromIso.valid).toBe(true);
    expect(fromIso.unixSeconds).toBe(1700000000);
  });

  it("handles invalid values", () => {
    expect(describeTimestamp("definitely not a date").valid).toBe(false);
    expect(describeTimestamp("").valid).toBe(false);
  });
});

describe("colors", () => {
  it("parses hex and rgb values", () => {
    const amber = parseColor("#FFB62E");
    expect(amber?.rgb).toEqual({ r: 255, g: 182, b: 46 });
    expect(amber?.hex).toBe("#FFB62E");
    expect(amber?.rgbString).toBe("rgb(255, 182, 46)");
    expect(parseColor("#f00")?.hex).toBe("#FF0000");
    expect(parseColor("rgb(255, 182, 46)")?.hex).toBe("#FFB62E");
    expect(parseColor("not-a-color")).toBeNull();
  });
});

describe("password generator", () => {
  it("respects length and selected character sets", () => {
    const pwd = generatePassword({
      length: 24,
      lower: true,
      upper: true,
      digits: true,
      symbols: false,
    });
    expect(pwd).toHaveLength(24);
    expect(pwd).toMatch(/^[a-zA-Z0-9]+$/);
    expect(pwd).toMatch(/[a-z]/);
    expect(pwd).toMatch(/[A-Z]/);
    expect(pwd).toMatch(/[0-9]/);
    expect(
      generatePassword({
        length: 12,
        lower: false,
        upper: false,
        digits: true,
        symbols: false,
      }),
    ).toMatch(/^[0-9]{12}$/);
    expect(
      generatePassword({
        length: 12,
        lower: false,
        upper: false,
        digits: false,
        symbols: false,
      }),
    ).toBe("");
  });
});

describe("case conversion", () => {
  it("converts common code styles", () => {
    expect(convertCase("camel", "hello world test")).toBe("helloWorldTest");
    expect(convertCase("pascal", "hello world test")).toBe("HelloWorldTest");
    expect(convertCase("snake", "helloWorld test")).toBe("hello_world_test");
    expect(convertCase("kebab", "helloWorld test")).toBe("hello-world-test");
    expect(convertCase("constant", "hello world test")).toBe("HELLO_WORLD_TEST");
    expect(convertCase("title", "hello world")).toBe("Hello World");
    expect(convertCase("sentence", "HELLO WORLD")).toBe("Hello world");
    expect(convertCase("upper", "abc")).toBe("ABC");
    expect(convertCase("lower", "ABC")).toBe("abc");
  });
});

describe("text stats", () => {
  it("counts characters, words and lines", () => {
    const stats = textStats("Hello world.\nSecond line!");
    expect(stats.words).toBe(4);
    expect(stats.lines).toBe(2);
    expect(stats.characters).toBe(25);
    expect(stats.charactersNoSpaces).toBe(22);
    expect(stats.sentences).toBe(2);
    expect(textStats("").words).toBe(0);
  });
});

describe("jwt decoder", () => {
  it("decodes header and payload", () => {
    const header = encodeBase64(JSON.stringify({ alg: "HS256", typ: "JWT" }), true);
    const payload = encodeBase64(
      JSON.stringify({ sub: "123", exp: Math.floor(Date.now() / 1000) + 3600 }),
      true,
    );
    const token = `${header}.${payload}.signature`;
    const decoded = decodeJwt(token);
    expect(decoded.ok).toBe(true);
    expect(decoded.header).toContain('"alg": "HS256"');
    expect(decoded.payload).toContain('"sub": "123"');
    expect(decoded.expired).toBe(false);
    expect(decodeJwt("only.two").ok).toBe(false);
  });
});

describe("hashing", () => {
  it("computes SHA-256", async () => {
    const digest = await hashText("SHA-256", "hello");
    expect(digest).toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
  });
});
