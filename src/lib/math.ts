import { formatNumber } from "./fuzzy";

/* ------------------------------------------------------------------ */
/*  Calculator                                                         */
/* ------------------------------------------------------------------ */

interface Token {
  type: "num" | "ident" | "op" | "lparen" | "rparen";
  value: string;
  num?: number;
}

export interface CalcResult {
  input: string;
  value: number;
  display: string;
}

const FUNCTIONS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  log: Math.log10,
  log10: Math.log10,
  log2: Math.log2,
  ln: Math.log,
  exp: Math.exp,
};

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};

function tokenize(raw: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const match = raw.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
      if (!match) return null;
      const num = Number(match[0]);
      if (!Number.isFinite(num)) return null;
      tokens.push({ type: "num", value: match[0], num });
      i += match[0].length;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      const match = raw.slice(i).match(/^[a-zA-Z]+/);
      if (!match) return null;
      tokens.push({ type: "ident", value: match[0].toLowerCase() });
      i += match[0].length;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen", value: ch });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen", value: ch });
      i++;
      continue;
    }
    if ("+-*/^%".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    return null;
  }
  return tokens;
}

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private next(): Token | undefined {
    return this.tokens[this.pos++];
  }

  parse(): number | null {
    const value = this.parseAddSub();
    if (value === null || !Number.isFinite(value)) return null;
    if (this.pos !== this.tokens.length) return null;
    return value;
  }

  private parseAddSub(): number | null {
    let left = this.parseMulDiv();
    if (left === null) return null;
    while (true) {
      const tok = this.peek();
      if (tok?.type === "op" && (tok.value === "+" || tok.value === "-")) {
        this.next();
        const right = this.parseMulDiv();
        if (right === null) return null;
        left = tok.value === "+" ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  private parseMulDiv(): number | null {
    let left = this.parseUnary();
    if (left === null) return null;
    while (true) {
      const tok = this.peek();
      if (tok?.type === "op" && (tok.value === "*" || tok.value === "/")) {
        this.next();
        const right = this.parseUnary();
        if (right === null) return null;
        if (tok.value === "/" && right === 0) return null;
        left = tok.value === "*" ? left * right : left / right;
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): number | null {
    const tok = this.peek();
    if (tok?.type === "op" && (tok.value === "+" || tok.value === "-")) {
      this.next();
      const val = this.parseUnary();
      if (val === null) return null;
      return tok.value === "-" ? -val : val;
    }
    return this.parsePower();
  }

  private parsePower(): number | null {
    const base = this.parsePostfix();
    if (base === null) return null;
    const tok = this.peek();
    if (tok?.type === "op" && tok.value === "^") {
      this.next();
      const exponent = this.parseUnary();
      if (exponent === null) return null;
      return Math.pow(base, exponent);
    }
    return base;
  }

  private parsePostfix(): number | null {
    let value = this.parsePrimary();
    if (value === null) return null;
    while (true) {
      const tok = this.peek();
      if (tok?.type === "op" && tok.value === "%") {
        this.next();
        value = value / 100;
      } else {
        break;
      }
    }
    return value;
  }

  private parsePrimary(): number | null {
    const tok = this.next();
    if (!tok) return null;
    if (tok.type === "num") return tok.num ?? null;
    if (tok.type === "lparen") {
      const value = this.parseAddSub();
      if (value === null) return null;
      const close = this.next();
      if (!close || close.type !== "rparen") return null;
      return value;
    }
    if (tok.type === "ident") {
      if (tok.value in CONSTANTS) return CONSTANTS[tok.value];
      const fn = FUNCTIONS[tok.value];
      if (!fn) return null;
      const open = this.next();
      if (!open || open.type !== "lparen") return null;
      const arg = this.parseAddSub();
      if (arg === null) return null;
      const close = this.next();
      if (!close || close.type !== "rparen") return null;
      return fn(arg);
    }
    return null;
  }
}

export function tryCalculate(rawInput: string): CalcResult | null {
  let input = rawInput.trim();
  if (!input || input.length > 160) return null;
  const forced = input.startsWith("=");
  if (forced) input = input.slice(1).trim();
  if (!input) return null;

  // Leave date-like strings alone so they can be handled elsewhere.
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(input)) return null;

  input = input
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/π/g, "pi")
    .replace(/√/g, "sqrt")
    .replace(/,(?=\d{3}\b)/g, "");

  // A lone plain number is not a calculation unless prefixed with "=".
  if (!forced && /^[0-9.\s]+$/.test(input)) return null;

  const hasDigit = /\d/.test(input);
  const hasOp = /[+\-*/^()%]/.test(input);
  if (!hasDigit && !hasOp) return null;

  const tokens = tokenize(input);
  if (!tokens || tokens.length === 0) return null;

  // Reject unknown identifiers before evaluation for cleaner negatives.
  for (const tok of tokens) {
    if (tok.type === "ident" && !(tok.value in CONSTANTS) && !(tok.value in FUNCTIONS)) {
      return null;
    }
  }

  const parser = new Parser(tokens);
  const value = parser.parse();
  if (value === null || !Number.isFinite(value)) return null;
  return {
    input: rawInput.trim(),
    value,
    display: formatNumber(value, 10),
  };
}

/* ------------------------------------------------------------------ */
/*  Unit conversions                                                   */
/* ------------------------------------------------------------------ */

export type ConversionOutcome = StaticConversion | CurrencyConversion;

export interface StaticConversion {
  kind: "conversion";
  input: string;
  amount: number;
  fromLabel: string;
  toLabel: string;
  value: number;
  display: string;
  category: string;
}

export interface CurrencyConversion {
  kind: "currency";
  amount: number;
  from: string;
  to: string;
}

interface UnitAlias {
  category: string;
  factor: number;
  label: string;
}

const LENGTH: Record<string, [number, string]> = {
  nm: [1e-9, "nm"],
  um: [1e-6, "µm"],
  mm: [0.001, "mm"],
  cm: [0.01, "cm"],
  m: [1, "m"],
  meter: [1, "m"],
  meters: [1, "m"],
  metre: [1, "m"],
  metres: [1, "m"],
  km: [1000, "km"],
  kilometer: [1000, "km"],
  kilometers: [1000, "km"],
  kilometre: [1000, "km"],
  kilometres: [1000, "km"],
  in: [0.0254, "in"],
  inch: [0.0254, "in"],
  inches: [0.0254, "in"],
  ft: [0.3048, "ft"],
  foot: [0.3048, "ft"],
  feet: [0.3048, "ft"],
  yd: [0.9144, "yd"],
  yard: [0.9144, "yd"],
  yards: [0.9144, "yd"],
  mi: [1609.344, "mi"],
  mile: [1609.344, "mi"],
  miles: [1609.344, "mi"],
  nmi: [1852, "nmi"],
};

const MASS: Record<string, [number, string]> = {
  mg: [1e-6, "mg"],
  g: [0.001, "g"],
  gram: [0.001, "g"],
  grams: [0.001, "g"],
  kg: [1, "kg"],
  kilogram: [1, "kg"],
  kilograms: [1, "kg"],
  t: [1000, "t"],
  tonne: [1000, "t"],
  tonnes: [1000, "t"],
  ton: [907.18474, "ton"],
  oz: [0.028349523125, "oz"],
  ounce: [0.028349523125, "oz"],
  ounces: [0.028349523125, "oz"],
  lb: [0.45359237, "lb"],
  lbs: [0.45359237, "lb"],
  pound: [0.45359237, "lb"],
  pounds: [0.45359237, "lb"],
  st: [6.35029318, "st"],
  stone: [6.35029318, "st"],
};

const DATA: Record<string, [number, string]> = {
  bit: [0.125, "bit"],
  bits: [0.125, "bit"],
  b: [1, "B"],
  byte: [1, "B"],
  bytes: [1, "B"],
  kb: [1024, "KB"],
  kib: [1024, "KiB"],
  mb: [1024 ** 2, "MB"],
  mib: [1024 ** 2, "MiB"],
  gb: [1024 ** 3, "GB"],
  gib: [1024 ** 3, "GiB"],
  tb: [1024 ** 4, "TB"],
  tib: [1024 ** 4, "TiB"],
  pb: [1024 ** 5, "PB"],
  kbit: [128, "kbit"],
  mbit: [131072, "Mbit"],
  gbit: [134217728, "Gbit"],
};

const SPEED: Record<string, [number, string]> = {
  mps: [1, "m/s"],
  "m/s": [1, "m/s"],
  kmh: [1 / 3.6, "km/h"],
  kph: [1 / 3.6, "km/h"],
  "km/h": [1 / 3.6, "km/h"],
  mph: [0.44704, "mph"],
  knot: [0.514444444, "kn"],
  knots: [0.514444444, "kn"],
  kn: [0.514444444, "kn"],
  fps: [0.3048, "ft/s"],
};

const TIME: Record<string, [number, string]> = {
  ms: [0.001, "ms"],
  s: [1, "s"],
  sec: [1, "s"],
  secs: [1, "s"],
  second: [1, "s"],
  seconds: [1, "s"],
  min: [60, "min"],
  mins: [60, "min"],
  minute: [60, "min"],
  minutes: [60, "min"],
  h: [3600, "h"],
  hr: [3600, "h"],
  hrs: [3600, "h"],
  hour: [3600, "h"],
  hours: [3600, "h"],
  d: [86400, "d"],
  day: [86400, "d"],
  days: [86400, "d"],
  wk: [604800, "wk"],
  week: [604800, "wk"],
  weeks: [604800, "wk"],
  month: [2629800, "mo"],
  months: [2629800, "mo"],
  yr: [31557600, "yr"],
  year: [31557600, "yr"],
  years: [31557600, "yr"],
};

const AREA: Record<string, [number, string]> = {
  m2: [1, "m²"],
  km2: [1e6, "km²"],
  cm2: [1e-4, "cm²"],
  ft2: [0.09290304, "ft²"],
  in2: [0.00064516, "in²"],
  yd2: [0.83612736, "yd²"],
  mi2: [2589988.110336, "mi²"],
  acre: [4046.8564224, "ac"],
  acres: [4046.8564224, "ac"],
  ha: [10000, "ha"],
  hectare: [10000, "ha"],
  hectares: [10000, "ha"],
};

const VOLUME: Record<string, [number, string]> = {
  ml: [0.001, "mL"],
  l: [1, "L"],
  liter: [1, "L"],
  liters: [1, "L"],
  litre: [1, "L"],
  litres: [1, "L"],
  m3: [1000, "m³"],
  gal: [3.785411784, "gal"],
  gallon: [3.785411784, "gal"],
  gallons: [3.785411784, "gal"],
  qt: [0.946352946, "qt"],
  pt: [0.473176473, "pt"],
  cup: [0.2365882365, "cup"],
  cups: [0.2365882365, "cup"],
  floz: [0.0295735295625, "fl oz"],
  tbsp: [0.01478676478, "tbsp"],
  tsp: [0.00492892159, "tsp"],
};

const ENERGY: Record<string, [number, string]> = {
  j: [1, "J"],
  joule: [1, "J"],
  joules: [1, "J"],
  kj: [1000, "kJ"],
  mj: [1e6, "MJ"],
  cal: [4.184, "cal"],
  kcal: [4184, "kcal"],
  wh: [3600, "Wh"],
  kwh: [3.6e6, "kWh"],
  btu: [1055.05585262, "BTU"],
};

const PRESSURE: Record<string, [number, string]> = {
  pa: [1, "Pa"],
  kpa: [1000, "kPa"],
  mpa: [1e6, "MPa"],
  bar: [100000, "bar"],
  psi: [6894.757293, "psi"],
  atm: [101325, "atm"],
  mmhg: [133.322387415, "mmHg"],
  torr: [133.322368421, "torr"],
};

const POWER: Record<string, [number, string]> = {
  w: [1, "W"],
  watt: [1, "W"],
  watts: [1, "W"],
  kw: [1000, "kW"],
  mw: [1e6, "MW"],
  hp: [745.699871582, "hp"],
  ps: [735.49875, "PS"],
};

const ANGLE: Record<string, [number, string]> = {
  deg: [1, "°"],
  degree: [1, "°"],
  degrees: [1, "°"],
  rad: [57.29577951308232, "rad"],
  radians: [57.29577951308232, "rad"],
  grad: [0.9, "grad"],
  turn: [360, "turn"],
  turns: [360, "turn"],
};

const FREQUENCY: Record<string, [number, string]> = {
  hz: [1, "Hz"],
  khz: [1e3, "kHz"],
  mhz: [1e6, "MHz"],
  ghz: [1e9, "GHz"],
};

const UNIT_ALIASES: Record<string, UnitAlias> = {};
function register(
  category: string,
  table: Record<string, [number, string]>,
): void {
  for (const [alias, [factor, label]] of Object.entries(table)) {
    UNIT_ALIASES[alias] = { category, factor, label };
  }
}
register("Length", LENGTH);
register("Mass", MASS);
register("Data", DATA);
register("Speed", SPEED);
register("Time", TIME);
register("Area", AREA);
register("Volume", VOLUME);
register("Energy", ENERGY);
register("Pressure", PRESSURE);
register("Power", POWER);
register("Angle", ANGLE);
register("Frequency", FREQUENCY);

const TEMP_ALIASES: Record<string, { label: string; toC: (v: number) => number; fromC: (v: number) => number }> = {
  c: { label: "°C", toC: (v) => v, fromC: (v) => v },
  celsius: { label: "°C", toC: (v) => v, fromC: (v) => v },
  centigrade: { label: "°C", toC: (v) => v, fromC: (v) => v },
  f: {
    label: "°F",
    toC: (v) => ((v - 32) * 5) / 9,
    fromC: (v) => (v * 9) / 5 + 32,
  },
  fahrenheit: {
    label: "°F",
    toC: (v) => ((v - 32) * 5) / 9,
    fromC: (v) => (v * 9) / 5 + 32,
  },
  k: { label: "K", toC: (v) => v - 273.15, fromC: (v) => v + 273.15 },
  kelvin: { label: "K", toC: (v) => v - 273.15, fromC: (v) => v + 273.15 },
};

const CURRENCIES: Record<string, string> = {
  usd: "USD",
  "$": "USD",
  dollar: "USD",
  dollars: "USD",
  eur: "EUR",
  "€": "EUR",
  euro: "EUR",
  euros: "EUR",
  gbp: "GBP",
  "£": "GBP",
  pound: "GBP",
  pounds: "GBP",
  inr: "INR",
  "₹": "INR",
  rupee: "INR",
  rupees: "INR",
  jpy: "JPY",
  "¥": "JPY",
  yen: "JPY",
  cad: "CAD",
  aud: "AUD",
  chf: "CHF",
  cny: "CNY",
  yuan: "CNY",
  aed: "AED",
  sgd: "SGD",
  nzd: "NZD",
  sek: "SEK",
  nok: "NOK",
  dkk: "DKK",
  pln: "PLN",
  czk: "CZK",
  huf: "HUF",
  ron: "RON",
  bgn: "BGN",
  try: "TRY",
  ils: "ILS",
  zar: "ZAR",
  brl: "BRL",
  mxn: "MXN",
  krw: "KRW",
  hkd: "HKD",
  twd: "TWD",
  thb: "THB",
  myr: "MYR",
  idr: "IDR",
  php: "PHP",
  vnd: "VND",
  pkr: "PKR",
  bdt: "BDT",
  lkr: "LKR",
  npr: "NPR",
  rub: "RUB",
  uah: "UAH",
  sar: "SAR",
  qar: "QAR",
  kwd: "KWD",
  bhd: "BHD",
  omr: "OMR",
  egp: "EGP",
  ngn: "NGN",
  kes: "KES",
  ghs: "GHS",
  mad: "MAD",
  ars: "ARS",
  clp: "CLP",
  cop: "COP",
  pen: "PEN",
};

function normalizeUnit(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[°º]/g, "")
    .replace(/℃/g, "c")
    .replace(/℉/g, "f")
    .replace(/²/g, "2")
    .replace(/³/g, "3")
    .replace(/μ/g, "u")
    .replace(/µ/g, "u")
    .replace(/\.$/, "");
}

export function detectConversion(rawInput: string): ConversionOutcome | null {
  const input = rawInput.trim();
  if (!input || input.length > 80) return null;
  const match = input.match(
    /^(?:convert\s+)?(-?(?:\d+(?:\.\d+)?|\.\d+))\s*([a-zA-Z°ºµμ$€£¥₹/²³]+)\s+(?:to|in|as|->|=>)\s+([a-zA-Z°ºµμ$€£¥₹/²³]+)\.?$/i,
  );
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return null;
  const rawFrom = match[2];
  const rawTo = match[3];
  const fromKey = normalizeUnit(rawFrom);
  const toKey = normalizeUnit(rawTo);
  if (!fromKey || !toKey) return null;

  const fromCurrency = CURRENCIES[fromKey] ?? CURRENCIES[rawFrom.trim().toLowerCase()];
  const toCurrency = CURRENCIES[toKey] ?? CURRENCIES[rawTo.trim().toLowerCase()];
  if (fromCurrency && toCurrency) {
    if (fromCurrency === toCurrency) return null;
    return { kind: "currency", amount, from: fromCurrency, to: toCurrency };
  }
  if (fromCurrency || toCurrency) return null;

  const fromTemp = TEMP_ALIASES[fromKey];
  const toTemp = TEMP_ALIASES[toKey];
  if (fromTemp && toTemp) {
    const celsius = fromTemp.toC(amount);
    const value = toTemp.fromC(celsius);
    return {
      kind: "conversion",
      input,
      amount,
      fromLabel: fromTemp.label,
      toLabel: toTemp.label,
      value,
      display: `${formatNumber(amount, 6)} ${fromTemp.label} = ${formatNumber(value, 4)} ${toTemp.label}`,
      category: "Temperature",
    };
  }

  const fromUnit = UNIT_ALIASES[fromKey];
  const toUnit = UNIT_ALIASES[toKey];
  if (!fromUnit || !toUnit || fromUnit.category !== toUnit.category) return null;
  const value = (amount * fromUnit.factor) / toUnit.factor;
  return {
    kind: "conversion",
    input,
    amount,
    fromLabel: fromUnit.label,
    toLabel: toUnit.label,
    value,
    display: `${formatNumber(amount, 6)} ${fromUnit.label} = ${formatNumber(value, 6)} ${toUnit.label}`,
    category: fromUnit.category,
  };
}

export function convertCurrencyWithRates(
  request: CurrencyConversion,
  rates: Record<string, number>,
): StaticConversion | null {
  const fromRate = request.from === "USD" ? 1 : rates[request.from];
  const toRate = request.to === "USD" ? 1 : rates[request.to];
  if (!fromRate || !toRate) return null;
  const value = (request.amount / fromRate) * toRate;
  return {
    kind: "conversion",
    input: `${request.amount} ${request.from} to ${request.to}`,
    amount: request.amount,
    fromLabel: request.from,
    toLabel: request.to,
    value,
    display: `${formatNumber(request.amount, 2)} ${request.from} = ${formatNumber(value, 2)} ${request.to}`,
    category: "Currency",
  };
}

const currencyCacheKey = "sfw:currency-rates:v1";

export async function fetchCurrencyRates(): Promise<Record<string, number>> {
  try {
    const cached = localStorage.getItem(currencyCacheKey);
    if (cached) {
      const parsed = JSON.parse(cached) as { at: number; rates: Record<string, number> };
      if (parsed?.rates && Date.now() - parsed.at < 12 * 60 * 60 * 1000) {
        return parsed.rates;
      }
    }
  } catch {
    /* ignore corrupt cache */
  }
  const res = await fetch("https://open.er-api.com/v6/latest/USD", {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Currency service returned ${res.status}`);
  const data = (await res.json()) as { rates?: Record<string, number> };
  if (!data.rates) throw new Error("Currency rates unavailable");
  const rates = { ...data.rates, USD: 1 };
  try {
    localStorage.setItem(
      currencyCacheKey,
      JSON.stringify({ at: Date.now(), rates }),
    );
  } catch {
    /* ignore quota errors */
  }
  return rates;
}

/* ------------------------------------------------------------------ */
/*  Inline smart detections                                            */
/* ------------------------------------------------------------------ */

export function looksLikeColor(raw: string): string | null {
  const input = raw.trim();
  const hex = input.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    return normaliseHex(hex[1]);
  }
  return null;
}

function normaliseHex(value: string): string {
  const hex =
    value.length === 3
      ? value
          .split("")
          .map((c) => c + c)
          .join("")
      : value;
  return `#${hex.toUpperCase()}`;
}

export function looksLikeUnixTimestamp(raw: string): number | null {
  const input = raw.trim();
  if (!/^\d{10}$/.test(input)) return null;
  const value = Number(input);
  // Only accept plausible 2001-2033 second timestamps.
  if (value < 1_000_000_000 || value > 2_000_000_000) return null;
  return value * 1000;
}
