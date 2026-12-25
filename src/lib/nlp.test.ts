import { describe, expect, it } from "vitest";
import { formatDurationWords, parseDuration, parseNlpIntent } from "./nlp";

describe("parseDuration", () => {
  it("parses common duration formats", () => {
    expect(parseDuration("20m")).toBe(1200);
    expect(parseDuration("1h 30m")).toBe(5400);
    expect(parseDuration("90 seconds")).toBe(90);
    expect(parseDuration("2 days")).toBe(172800);
    expect(parseDuration("nonsense")).toBeNull();
    expect(parseDuration("0m")).toBeNull();
  });

  it("formats durations in words", () => {
    expect(formatDurationWords(1200)).toBe("20 minutes");
    expect(formatDurationWords(3600)).toBe("1 hour");
    expect(formatDurationWords(90)).toBe("90 seconds");
  });
});

describe("parseNlpIntent", () => {
  it("parses delayed power actions", () => {
    const intent = parseNlpIntent("shutdown in 30 minutes");
    expect(intent?.kind).toBe("power");
    if (intent?.kind === "power") {
      expect(intent.action).toBe("shutdown");
      expect(intent.seconds).toBe(1800);
      expect(intent.label).toBe("Shut down in 30 minutes");
    }
    expect(parseNlpIntent("restart in 1h")?.kind).toBe("power");
    expect(parseNlpIntent("sleep in 20m")?.kind).toBe("power");
    expect(parseNlpIntent("chrome in 5m")).toBeNull();
  });

  it("parses timers", () => {
    const intent = parseNlpIntent("timer 5m");
    expect(intent?.kind).toBe("timer");
    if (intent?.kind === "timer") {
      expect(intent.seconds).toBe(300);
      expect(intent.body).toContain("5 minutes");
      expect(intent.label).toBe("Start a 5-minute timer");
    }
    expect(parseNlpIntent("timer for 1h 30m")?.seconds).toBe(5400);
  });

  it("parses reminders with and without a task", () => {
    const withTask = parseNlpIntent("remind me in 20 minutes to stretch");
    expect(withTask?.kind).toBe("reminder");
    if (withTask?.kind === "reminder") {
      expect(withTask.seconds).toBe(1200);
      expect(withTask.body).toBe("stretch");
    }
    const bare = parseNlpIntent("remind me in 1h");
    if (bare?.kind === "reminder") {
      expect(bare.seconds).toBe(3600);
      expect(bare.body).toBe("Reminder");
    }
    expect(parseNlpIntent("remind me of something")).toBeNull();
  });
});
