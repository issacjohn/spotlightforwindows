import { describe, expect, it } from "vitest";
import {
  convertCurrencyWithRates,
  detectConversion,
  tryCalculate,
} from "./math";

describe("calculator", () => {
  it("evaluates precedence and parentheses", () => {
    expect(tryCalculate("2+2*3")?.value).toBe(8);
    expect(tryCalculate("(2+2)*3")?.value).toBe(12);
    expect(tryCalculate("10 / 4")?.value).toBe(2.5);
  });

  it("supports powers, unary minus and functions", () => {
    expect(tryCalculate("2^3^2")?.value).toBe(512);
    expect(tryCalculate("-2^2")?.value).toBe(-4);
    expect(tryCalculate("sqrt(16)")?.value).toBe(4);
    expect(tryCalculate("log(1000)")?.value).toBe(3);
    expect(tryCalculate("round(3.6)")?.value).toBe(4);
  });

  it("supports percentages", () => {
    expect(tryCalculate("50%")?.value).toBeCloseTo(0.5);
    expect(tryCalculate("1200 * 15%")?.value).toBeCloseTo(180);
  });

  it("forces plain numbers with a leading equals sign", () => {
    expect(tryCalculate("=42")?.value).toBe(42);
    expect(tryCalculate("42")).toBeNull();
  });

  it("rejects words, malformed input and division by zero", () => {
    expect(tryCalculate("hello world")).toBeNull();
    expect(tryCalculate("2 +")).toBeNull();
    expect(tryCalculate("1 / 0")).toBeNull();
    expect(tryCalculate("2026-12-24")).toBeNull();
    expect(tryCalculate("sqrt(hello)")).toBeNull();
  });
});

describe("unit conversions", () => {
  it("converts length and mass", () => {
    const km = detectConversion("10 km to mi");
    expect(km?.kind).toBe("conversion");
    if (km?.kind === "conversion") {
      expect(km.value).toBeCloseTo(6.2137119, 5);
      expect(km.category).toBe("Length");
      expect(km.fromLabel).toBe("km");
      expect(km.toLabel).toBe("mi");
    }
    const kg = detectConversion("1 kg to lb");
    if (kg?.kind === "conversion") expect(kg.value).toBeCloseTo(2.2046226, 5);
  });

  it("converts temperatures with offsets", () => {
    const boiling = detectConversion("100 c to f");
    if (boiling?.kind === "conversion") expect(boiling.value).toBeCloseTo(212);
    const freezing = detectConversion("32 f in c");
    if (freezing?.kind === "conversion") expect(freezing.value).toBeCloseTo(0);
    const kelvin = detectConversion("0 k to c");
    if (kelvin?.kind === "conversion") expect(kelvin.value).toBeCloseTo(-273.15);
  });

  it("converts data, time, speed and angles", () => {
    const data = detectConversion("1 gb to mb");
    if (data?.kind === "conversion") expect(data.value).toBe(1024);
    const time = detectConversion("10 s to ms");
    if (time?.kind === "conversion") expect(time.value).toBe(10000);
    const speed = detectConversion("100 kmh to mph");
    if (speed?.kind === "conversion") expect(speed.value).toBeCloseTo(62.1371, 3);
    const angle = detectConversion("90 deg to rad");
    if (angle?.kind === "conversion") expect(angle.value).toBeCloseTo(Math.PI / 2, 6);
  });

  it("detects currency pairs and converts with supplied rates", () => {
    const req = detectConversion("10 usd to inr");
    expect(req?.kind).toBe("currency");
    if (req?.kind === "currency") {
      const converted = convertCurrencyWithRates(req, { INR: 83.5 });
      expect(converted?.value).toBeCloseTo(835);
      expect(converted?.toLabel).toBe("INR");
    }
  });

  it("rejects cross-category and unknown inputs", () => {
    expect(detectConversion("10 usd to kg")).toBeNull();
    expect(detectConversion("10 km to kg")).toBeNull();
    expect(detectConversion("just some text")).toBeNull();
  });
});
