export interface PowerIntent {
  kind: "power";
  action: "shutdown" | "restart" | "signout" | "sleep" | "lock";
  seconds: number;
  label: string;
  query: string;
}

export interface ReminderIntent {
  kind: "reminder" | "timer";
  seconds: number;
  title: string;
  body: string;
  label: string;
  query: string;
}

export type NlpIntent = PowerIntent | ReminderIntent;

export function formatDurationWords(totalSeconds: number): string {
  const seconds = Math.max(1, Math.round(totalSeconds));
  if (seconds % 86400 === 0) return `${seconds / 86400} day${seconds === 86400 ? "" : "s"}`;
  if (seconds % 3600 === 0) return `${seconds / 3600} hour${seconds === 3600 ? "" : "s"}`;
  if (seconds % 60 === 0) return `${seconds / 60} minute${seconds === 60 ? "" : "s"}`;
  return `${seconds} second${seconds === 1 ? "" : "s"}`;
}

/** Hyphenated adjective form used in labels, e.g. "5-minute" or "1-hour". */
export function formatDurationAdjective(totalSeconds: number): string {
  const seconds = Math.max(1, Math.round(totalSeconds));
  if (seconds % 86400 === 0) return `${seconds / 86400}-day`;
  if (seconds % 3600 === 0) return `${seconds / 3600}-hour`;
  if (seconds % 60 === 0) return `${seconds / 60}-minute`;
  return `${seconds}-second`;
}

/** Parse durations like "20m", "1h 30m", "90 seconds" or "2 days". */
export function parseDuration(input: string): number | null {
  const re = /(\d+(?:\.\d+)?)\s*(days?|d|hours?|hrs?|hr|h|minutes?|mins?|min|m|seconds?|secs?|sec|s)\b/gi;
  let total = 0;
  let matched = false;
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    matched = true;
    const value = Number.parseFloat(match[1]);
    if (!Number.isFinite(value) || value <= 0) continue;
    const unit = match[2].toLowerCase();
    if (unit.startsWith("d")) total += value * 86400;
    else if (unit.startsWith("h")) total += value * 3600;
    else if (unit.startsWith("m")) total += value * 60;
    else total += value;
  }
  if (!matched) return null;
  const seconds = Math.round(total);
  return seconds >= 1 && seconds <= 2_592_000 ? seconds : null;
}

const POWER_ACTIONS: Array<[RegExp, PowerIntent["action"], string]> = [
  [/^(?:shutdown|shut down|power off|turn off)(?:\s+(?:the\s+)?(?:pc|computer|windows))?$/i, "shutdown", "Shut down"],
  [/^(?:restart|reboot)(?:\s+(?:the\s+)?(?:pc|computer|windows))?$/i, "restart", "Restart"],
  [/^(?:sign out|signout|log off|logoff)(?:\s+(?:the\s+)?(?:pc|computer|windows))?$/i, "signout", "Sign out"],
  [/^(?:sleep|suspend)(?:\s+(?:the\s+)?(?:pc|computer|windows))?$/i, "sleep", "Sleep"],
  [/^(?:lock)(?:\s+(?:the\s+)?(?:pc|computer|windows))?$/i, "lock", "Lock"],
];

export function parseNlpIntent(query: string): NlpIntent | null {
  const q = query.trim();
  if (!q) return null;
  const lower = q.toLowerCase();

  // "shutdown in 30 minutes" / "restart in 1h" / "sleep in 20m"
  const powerIn = /^(.+?)\s+in\s+(.+)$/i.exec(q);
  if (powerIn) {
    const head = powerIn[1].trim();
    const seconds = parseDuration(powerIn[2]);
    if (seconds) {
      for (const [re, action, verb] of POWER_ACTIONS) {
        if (re.test(head)) {
          return {
            kind: "power",
            action,
            seconds,
            label: `${verb} in ${formatDurationWords(seconds)}`,
            query: q,
          };
        }
      }
    }
  }

  // "timer 5m" / "timer for 1h 30m" / "set timer 10 minutes"
  const timer = /^(?:set\s+)?timer(?:\s+for)?\s+(.+)$/i.exec(q);
  if (timer) {
    const seconds = parseDuration(timer[1]);
    if (seconds) {
      return {
        kind: "timer",
        seconds,
        title: "Timer",
        body: `${formatDurationWords(seconds)} timer finished`,
        label: `Start a ${formatDurationAdjective(seconds)} timer`,
        query: q,
      };
    }
  }

  // "remind me in 20 minutes to stretch" / "remind me in 1h"
  const remind = /^remind\s+me\s+in\s+(.+?)(?:\s+to\s+(.+))?$/i.exec(q);
  if (remind) {
    const seconds = parseDuration(remind[1]);
    if (seconds) {
      const task = (remind[2] ?? "").trim();
      return {
        kind: "reminder",
        seconds,
        title: "Reminder",
        body: task || "Reminder",
        label: task
          ? `Remind me in ${formatDurationWords(seconds)} to ${task}`
          : `Remind me in ${formatDurationWords(seconds)}`,
        query: q,
      };
    }
  }

  // "cancel shutdown" as an easy power cancel intent handled by commands; not here.
  void lower;
  return null;
}
