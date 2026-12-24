import { useEffect, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Binary,
  Braces,
  Check,
  Clock,
  Copy,
  Fingerprint,
  Hash,
  KeyRound,
  ListChecks,
  Palette,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  Type,
  Wrench,
} from "lucide-react";
import type { Spotlight } from "../hooks/useSpotlight";
import type { ToolId } from "../lib/types";
import { formatNumber } from "../lib/fuzzy";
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
  type CaseMode,
  type HashAlgorithm,
  type PasswordOptions,
} from "../lib/tools";
import { PanelHeader } from "./ui";

const TOOL_DEFS: Array<{ id: ToolId; name: string; hint: string; icon: LucideIcon }> = [
  { id: "uuid", name: "UUID Generator", hint: "Random v4 IDs", icon: Fingerprint },
  { id: "base64", name: "Base64", hint: "Encode / decode", icon: Binary },
  { id: "hash", name: "Hash Text", hint: "SHA digests", icon: Hash },
  { id: "json", name: "JSON Formatter", hint: "Format / minify", icon: Braces },
  { id: "timestamp", name: "Timestamp", hint: "Unix ↔ date", icon: Clock },
  { id: "color", name: "Color Converter", hint: "HEX / RGB / HSL", icon: Palette },
  { id: "password", name: "Password Generator", hint: "Strong & random", icon: KeyRound },
  { id: "jwt", name: "JWT Decoder", hint: "Inspect tokens", icon: ShieldCheck },
  { id: "case", name: "Case Converter", hint: "camel, snake…", icon: Type },
  { id: "stats", name: "Text Statistics", hint: "Counts & reading time", icon: ListChecks },
];

function CopyButton({
  value,
  spot,
  label = "Copy",
  small = false,
}: {
  value: string;
  spot: Spotlight;
  label?: string;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      className={`btn btn-ghost btn-small${small ? " btn-icon-only" : ""}`}
      disabled={!value}
      onClick={() => void spot.copyPlain(value)}
      aria-label={label}
      title={label}
    >
      <Copy size={14} />
      {!small && label}
    </button>
  );
}

function ToolHeading({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div className="tool-heading">
      <span className="tool-heading-icon">
        <Icon size={20} />
      </span>
      <div>
        <h2 className="tool-title">{title}</h2>
        <p className="tool-desc">{description}</p>
      </div>
    </div>
  );
}

/* ------------------------------- UUID ------------------------------- */
function UuidTool({ spot }: { spot: Spotlight }) {
  const [items, setItems] = useState<string[]>(() => [uuidv4(), uuidv4(), uuidv4()]);
  const generate = () => {
    setItems((prev) => [uuidv4(), ...prev].slice(0, 8));
  };
  return (
    <div className="tool-panel-inner">
      <ToolHeading
        icon={Fingerprint}
        title="UUID Generator"
        description="Generate random RFC 4122 version 4 UUIDs using your system's secure random source."
      />
      <div className="tool-btn-row">
        <button type="button" className="btn btn-primary btn-small" onClick={generate}>
          <RefreshCw size={14} />
          Generate new
        </button>
      </div>
      <div className="tool-result-list">
        {items.map((id, index) => (
          <div className={`tool-result-row${index === 0 ? " tool-result-row--primary" : ""}`} key={`${id}-${index}`}>
            <code className="tool-code">{id}</code>
            <CopyButton value={id} spot={spot} small label="Copy UUID" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------ Base64 ------------------------------ */
function Base64Tool({ spot }: { spot: Spotlight }) {
  const [mode, setMode] = useState<"encode" | "decode">("encode");
  const [input, setInput] = useState("");
  const result = useMemo(() => {
    if (!input) return { output: "", error: "" };
    try {
      return {
        output: mode === "encode" ? encodeBase64(input) : decodeBase64(input),
        error: "",
      };
    } catch {
      return { output: "", error: "That doesn't look like valid Base64 text." };
    }
  }, [input, mode]);
  return (
    <div className="tool-panel-inner">
      <ToolHeading
        icon={Binary}
        title="Base64 Encoder / Decoder"
        description="Encode UTF-8 text to Base64 or decode Base64 back to readable text. Runs entirely offline."
      />
      <div className="segmented segmented--compact" role="tablist" aria-label="Base64 mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "encode"}
          className={`segmented-item${mode === "encode" ? " segmented-item--active" : ""}`}
          onClick={() => setMode("encode")}
        >
          Encode
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "decode"}
          className={`segmented-item${mode === "decode" ? " segmented-item--active" : ""}`}
          onClick={() => setMode("decode")}
        >
          Decode
        </button>
      </div>
      <label className="field-label" htmlFor="b64-input">
        Input
      </label>
      <textarea
        id="b64-input"
        className="tool-textarea"
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder={mode === "encode" ? "Type text to encode…" : "Paste Base64 to decode…"}
        spellCheck={false}
      />
      <div className="field-head">
        <span className="field-label">Output</span>
        <CopyButton value={result.output} spot={spot} label="Copy output" />
      </div>
      {result.error ? (
        <div className="tool-error">
          <TriangleAlert size={14} />
          {result.error}
        </div>
      ) : (
        <pre className="tool-output">{result.output || "Output appears here…"}</pre>
      )}
    </div>
  );
}

/* ------------------------------- Hash ------------------------------- */
const HASH_ALGORITHMS: HashAlgorithm[] = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"];

function HashTool({ spot }: { spot: Spotlight }) {
  const [text, setText] = useState("");
  const [hashes, setHashes] = useState<Partial<Record<HashAlgorithm, string>>>({});
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    if (!text) {
      setHashes({});
      setError("");
      return;
    }
    (async () => {
      try {
        const pairs = await Promise.all(
          HASH_ALGORITHMS.map(async (alg) => [alg, await hashText(alg, text)] as const),
        );
        if (cancelled) return;
        const next: Partial<Record<HashAlgorithm, string>> = {};
        for (const [alg, digest] of pairs) next[alg] = digest;
        setHashes(next);
        setError("");
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Hashing failed.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [text]);

  return (
    <div className="tool-panel-inner">
      <ToolHeading
        icon={Hash}
        title="Hash Text"
        description="Compute cryptographic digests locally. Nothing is sent anywhere."
      />
      <label className="field-label" htmlFor="hash-input">
        Text to hash
      </label>
      <textarea
        id="hash-input"
        className="tool-textarea tool-textarea--short"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Type or paste text to hash…"
        spellCheck={false}
      />
      {error && (
        <div className="tool-error">
          <TriangleAlert size={14} />
          {error}
        </div>
      )}
      <div className="tool-result-list">
        {HASH_ALGORITHMS.map((alg) => (
          <div className="tool-result-row tool-result-row--wrap" key={alg}>
            <span className="tool-result-label">{alg}</span>
            <code className="tool-code tool-code--wrap">{hashes[alg] ?? "—"}</code>
            <CopyButton value={hashes[alg] ?? ""} spot={spot} small label={`Copy ${alg}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------- JSON ------------------------------- */
function JsonTool({ spot }: { spot: Spotlight }) {
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [error, setError] = useState("");

  const run = (minify: boolean) => {
    const result = minify ? minifyJson(input) : formatJson(input);
    if (result.ok) {
      setOutput(result.output);
      setError("");
    } else {
      setError(result.error);
      setOutput("");
    }
  };

  return (
    <div className="tool-panel-inner">
      <ToolHeading
        icon={Braces}
        title="JSON Formatter"
        description="Validate, pretty-print or minify JSON without leaving your PC."
      />
      <label className="field-label" htmlFor="json-input">
        JSON input
      </label>
      <textarea
        id="json-input"
        className="tool-textarea"
        value={input}
        onChange={(event) => {
          setInput(event.target.value);
          setError("");
        }}
        placeholder='{"hello":"world","items":[1,2,3]}'
        spellCheck={false}
      />
      <div className="tool-btn-row">
        <button type="button" className="btn btn-primary btn-small" onClick={() => run(false)}>
          Format
        </button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => run(true)}>
          Minify
        </button>
        <CopyButton value={output} spot={spot} label="Copy output" />
      </div>
      {error ? (
        <div className="tool-error">
          <TriangleAlert size={14} />
          {error}
        </div>
      ) : (
        <pre className="tool-output">{output || "Formatted JSON appears here…"}</pre>
      )}
    </div>
  );
}

/* ----------------------------- Timestamp ---------------------------- */
function TimestampTool({ spot }: { spot: Spotlight }) {
  const [input, setInput] = useState(() => String(Math.floor(Date.now() / 1000)));
  const info = useMemo(() => describeTimestamp(input), [input]);

  return (
    <div className="tool-panel-inner">
      <ToolHeading
        icon={Clock}
        title="Timestamp Converter"
        description="Convert Unix timestamps (seconds or milliseconds) to local, UTC and ISO dates — and back."
      />
      <div className="field-row">
        <input
          className="tool-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="1766700000 or 2026-12-24T12:00:00Z"
          spellCheck={false}
          aria-label="Timestamp or date"
        />
        <button
          type="button"
          className="btn btn-ghost btn-small"
          onClick={() => setInput(String(Math.floor(Date.now() / 1000)))}
        >
          Use now
        </button>
      </div>
      {!info.valid ? (
        <div className="tool-error">
          <TriangleAlert size={14} />
          {info.error ?? "Could not parse that value."}
        </div>
      ) : (
        <div className="tool-result-list">
          <div className="tool-result-row">
            <span className="tool-result-label">Local</span>
            <code className="tool-code">{info.local}</code>
            <CopyButton value={info.local ?? ""} spot={spot} small label="Copy local" />
          </div>
          <div className="tool-result-row tool-result-row--wrap">
            <span className="tool-result-label">ISO 8601</span>
            <code className="tool-code tool-code--wrap">{info.iso}</code>
            <CopyButton value={info.iso ?? ""} spot={spot} small label="Copy ISO" />
          </div>
          <div className="tool-result-row tool-result-row--wrap">
            <span className="tool-result-label">UTC</span>
            <code className="tool-code tool-code--wrap">{info.utc}</code>
            <CopyButton value={info.utc ?? ""} spot={spot} small label="Copy UTC" />
          </div>
          <div className="tool-result-row">
            <span className="tool-result-label">Relative</span>
            <code className="tool-code">{info.relative}</code>
          </div>
          <div className="tool-result-row">
            <span className="tool-result-label">Unix seconds</span>
            <code className="tool-code">{String(info.unixSeconds ?? "")}</code>
            <CopyButton value={String(info.unixSeconds ?? "")} spot={spot} small label="Copy seconds" />
          </div>
          <div className="tool-result-row">
            <span className="tool-result-label">Unix millis</span>
            <code className="tool-code">{String(info.unixMillis ?? "")}</code>
            <CopyButton value={String(info.unixMillis ?? "")} spot={spot} small label="Copy millis" />
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------- Color ------------------------------ */
function ColorTool({ spot }: { spot: Spotlight }) {
  const [input, setInput] = useState("#FFB62E");
  const info = useMemo(() => parseColor(input), [input]);
  return (
    <div className="tool-panel-inner">
      <ToolHeading
        icon={Palette}
        title="Color Converter"
        description="Enter a HEX or RGB color to see its HEX, RGB and HSL values."
      />
      <div className="field-row">
        <input
          className="tool-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="#FFB62E or rgb(255, 182, 46)"
          spellCheck={false}
          aria-label="Color value"
        />
      </div>
      {info ? (
        <>
          <div className="tool-swatch" style={{ background: info.hex }} />
          <div className="tool-result-list">
            <div className="tool-result-row">
              <span className="tool-result-label">HEX</span>
              <code className="tool-code">{info.hex}</code>
              <CopyButton value={info.hex} spot={spot} small label="Copy HEX" />
            </div>
            <div className="tool-result-row">
              <span className="tool-result-label">RGB</span>
              <code className="tool-code">{info.rgbString}</code>
              <CopyButton value={info.rgbString} spot={spot} small label="Copy RGB" />
            </div>
            <div className="tool-result-row">
              <span className="tool-result-label">HSL</span>
              <code className="tool-code">{info.hslString}</code>
              <CopyButton value={info.hslString} spot={spot} small label="Copy HSL" />
            </div>
          </div>
        </>
      ) : (
        <div className="tool-error">
          <TriangleAlert size={14} />
          Enter a valid hex color (#FFB62E) or rgb() value.
        </div>
      )}
    </div>
  );
}

/* ----------------------------- Password ----------------------------- */
function PasswordTool({ spot }: { spot: Spotlight }) {
  const [options, setOptions] = useState<PasswordOptions>({
    length: 20,
    lower: true,
    upper: true,
    digits: true,
    symbols: true,
  });
  const [password, setPassword] = useState(() => generatePassword({
    length: 20,
    lower: true,
    upper: true,
    digits: true,
    symbols: true,
  }));

  useEffect(() => {
    setPassword(generatePassword(options));
  }, [options]);

  const poolSize =
    (options.lower ? 25 : 0) +
    (options.upper ? 24 : 0) +
    (options.digits ? 8 : 0) +
    (options.symbols ? 22 : 0);
  const entropy = poolSize > 0 ? Math.round(options.length * Math.log2(poolSize)) : 0;
  const strengthLabel =
    entropy >= 120
      ? "Very strong"
      : entropy >= 90
        ? "Strong"
        : entropy >= 60
          ? "Good"
          : entropy >= 40
            ? "Fair"
            : "Weak";
  const strengthPct = Math.min(100, Math.round((entropy / 128) * 100));
  const noneSelected = poolSize === 0;

  return (
    <div className="tool-panel-inner">
      <ToolHeading
        icon={KeyRound}
        title="Password Generator"
        description="Create strong random passwords with your system's secure random generator. Nothing is stored."
      />
      <div className="tool-password-box">
        <code className="tool-code tool-code--password">{password || "Select at least one character set"}</code>
        <div className="tool-btn-row">
          <button
            type="button"
            className="btn btn-primary btn-small"
            disabled={noneSelected}
            onClick={() => setPassword(generatePassword(options))}
          >
            <RefreshCw size={14} />
            Generate
          </button>
          <CopyButton value={password} spot={spot} label="Copy password" />
        </div>
      </div>
      <div className="field-row">
        <label className="field-label" htmlFor="pw-length">
          Length: <strong>{options.length}</strong>
        </label>
        <input
          id="pw-length"
          type="range"
          min={6}
          max={64}
          value={options.length}
          onChange={(event) =>
            setOptions((o) => ({ ...o, length: Number(event.target.value) }))
          }
          className="tool-slider"
        />
      </div>
      <div className="check-row">
        {(
          [
            ["lower", "a-z"],
            ["upper", "A-Z"],
            ["digits", "0-9"],
            ["symbols", "!@#$"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="checkbox"
            aria-checked={options[key]}
            className={`check-chip${options[key] ? " check-chip--on" : ""}`}
            onClick={() => setOptions((o) => ({ ...o, [key]: !o[key] }))}
          >
            {options[key] && <Check size={13} />}
            {label}
          </button>
        ))}
      </div>
      <div className="strength-meter" aria-label={`Password strength: ${strengthLabel}`}>
        <div className="strength-bar-track">
          <div className="strength-bar-fill" style={{ width: `${strengthPct}%` }} />
        </div>
        <div className="strength-meta">
          <span>{strengthLabel}</span>
          <span>{entropy} bits of entropy</span>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- JWT ------------------------------- */
function JwtTool({ spot }: { spot: Spotlight }) {
  const [token, setToken] = useState("");
  const info = useMemo(() => decodeJwt(token), [token]);
  return (
    <div className="tool-panel-inner">
      <ToolHeading
        icon={ShieldCheck}
        title="JWT Decoder"
        description="Inspect the header and payload of a JSON Web Token locally. Signatures are not verified."
      />
      <label className="field-label" htmlFor="jwt-input">
        Token
      </label>
      <textarea
        id="jwt-input"
        className="tool-textarea tool-textarea--short"
        value={token}
        onChange={(event) => setToken(event.target.value)}
        placeholder="Paste a token: eyJhbGciOi… . eyJzdWIiOi… . signature"
        spellCheck={false}
      />
      {!token.trim() ? (
        <div className="tool-hint">Paste a JWT above to decode its header and payload.</div>
      ) : !info.ok ? (
        <div className="tool-error">
          <TriangleAlert size={14} />
          {info.error}
        </div>
      ) : (
        <>
          {info.expiresAt && (
            <div className={`tool-badge${info.expired ? " tool-badge--danger" : " tool-badge--ok"}`}>
              {info.expired ? "Expired" : "Valid"} · expires {info.expiresAt}
            </div>
          )}
          <div className="field-head">
            <span className="field-label">Header</span>
            <CopyButton value={info.header ?? ""} spot={spot} label="Copy header" />
          </div>
          <pre className="tool-output tool-output--short">{info.header}</pre>
          <div className="field-head">
            <span className="field-label">Payload</span>
            <CopyButton value={info.payload ?? ""} spot={spot} label="Copy payload" />
          </div>
          <pre className="tool-output">{info.payload}</pre>
          <div className="field-head">
            <span className="field-label">Signature</span>
            <CopyButton value={info.signature ?? ""} spot={spot} label="Copy signature" />
          </div>
          <pre className="tool-output tool-output--short tool-code-wrap">{info.signature}</pre>
        </>
      )}
    </div>
  );
}

/* ------------------------------- Case ------------------------------- */
const CASE_MODES: Array<{ mode: CaseMode; label: string }> = [
  { mode: "upper", label: "UPPERCASE" },
  { mode: "lower", label: "lowercase" },
  { mode: "title", label: "Title Case" },
  { mode: "sentence", label: "Sentence case" },
  { mode: "camel", label: "camelCase" },
  { mode: "pascal", label: "PascalCase" },
  { mode: "snake", label: "snake_case" },
  { mode: "kebab", label: "kebab-case" },
  { mode: "constant", label: "CONSTANT_CASE" },
];

function CaseTool({ spot }: { spot: Spotlight }) {
  const [text, setText] = useState("");
  return (
    <div className="tool-panel-inner">
      <ToolHeading
        icon={Type}
        title="Case Converter"
        description="Convert text between common code and writing conventions."
      />
      <label className="field-label" htmlFor="case-input">
        Text
      </label>
      <textarea
        id="case-input"
        className="tool-textarea tool-textarea--short"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Type or paste text…"
        spellCheck={false}
      />
      <div className="tool-result-list">
        {CASE_MODES.map(({ mode, label }) => {
          const value = convertCase(mode, text);
          return (
            <div className="tool-result-row tool-result-row--wrap" key={mode}>
              <span className="tool-result-label">{label}</span>
              <code className="tool-code tool-code--wrap">{value || "—"}</code>
              <CopyButton value={value} spot={spot} small label={`Copy ${label}`} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------- Stats ------------------------------ */
function StatsTool({ spot }: { spot: Spotlight }) {
  const [text, setText] = useState("");
  const stats = textStats(text);
  const reading =
    stats.readingSeconds < 60
      ? `${stats.readingSeconds}s`
      : `${Math.floor(stats.readingSeconds / 60)}m ${stats.readingSeconds % 60}s`;
  const cards: Array<[string, string]> = [
    ["Characters", formatNumber(stats.characters, 0)],
    ["No spaces", formatNumber(stats.charactersNoSpaces, 0)],
    ["Words", formatNumber(stats.words, 0)],
    ["Lines", formatNumber(stats.lines, 0)],
    ["Sentences", formatNumber(stats.sentences, 0)],
    ["Reading time", reading],
  ];
  return (
    <div className="tool-panel-inner">
      <ToolHeading
        icon={ListChecks}
        title="Text Statistics"
        description="Count characters, words, lines and estimate reading time as you type."
      />
      <label className="field-label" htmlFor="stats-input">
        Text
      </label>
      <textarea
        id="stats-input"
        className="tool-textarea"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Type or paste text to analyze…"
        spellCheck={false}
      />
      <div className="stat-grid">
        {cards.map(([label, value]) => (
          <div className="stat-card" key={label}>
            <div className="stat-value">{value}</div>
            <div className="stat-label">{label}</div>
          </div>
        ))}
      </div>
      <div className="tool-btn-row">
        <CopyButton
          value={`${stats.words} words · ${stats.characters} characters · ${stats.lines} lines`}
          spot={spot}
          label="Copy summary"
        />
      </div>
    </div>
  );
}

export default function ToolboxView({ spot }: { spot: Spotlight }) {
  const [active, setActive] = useState<ToolId>(spot.view.tool ?? "uuid");
  const activeDef = TOOL_DEFS.find((t) => t.id === active) ?? TOOL_DEFS[0];

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (document.querySelector("[data-modal-open]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        spot.backToLauncher();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  return (
    <div className="panel-view">
      <PanelHeader
        title="Developer Toolbox"
        subtitle={`${TOOL_DEFS.length} offline utilities · nothing leaves this PC`}
        icon={<Wrench size={18} />}
        onBack={spot.backToLauncher}
      />
      <div className="toolbox-body">
        <aside className="toolbox-nav" aria-label="Tools">
          {TOOL_DEFS.map((tool) => {
            const Icon = tool.icon;
            const isActive = tool.id === active;
            return (
              <button
                key={tool.id}
                type="button"
                className={`toolbox-nav-item${isActive ? " toolbox-nav-item--active" : ""}`}
                onClick={() => setActive(tool.id)}
              >
                <Icon size={16} strokeWidth={2} />
                <span className="toolbox-nav-text">
                  <span className="toolbox-nav-name">{tool.name}</span>
                  <span className="toolbox-nav-hint">{tool.hint}</span>
                </span>
              </button>
            );
          })}
        </aside>
        <section className="toolbox-content" aria-label={activeDef.name}>
          {active === "uuid" && <UuidTool spot={spot} />}
          {active === "base64" && <Base64Tool spot={spot} />}
          {active === "hash" && <HashTool spot={spot} />}
          {active === "json" && <JsonTool spot={spot} />}
          {active === "timestamp" && <TimestampTool spot={spot} />}
          {active === "color" && <ColorTool spot={spot} />}
          {active === "password" && <PasswordTool spot={spot} />}
          {active === "jwt" && <JwtTool spot={spot} />}
          {active === "case" && <CaseTool spot={spot} />}
          {active === "stats" && <StatsTool spot={spot} />}
        </section>
      </div>
    </div>
  );
}
