import { useEffect, useState } from "react";
import { invoke } from "./bridge";

const cache = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

export function cachedAppIcon(appId: string): string | null | undefined {
  return cache.get(appId);
}

/**
 * Resolve a Start Menu app's real Windows icon (a PNG data URL) from the Rust
 * shell backend. Results are cached per session, including misses, and
 * concurrent requests for the same app share one lookup.
 */
export function loadAppIcon(appId: string): Promise<string | null> {
  const cached = cache.get(appId);
  if (cached !== undefined) return Promise.resolve(cached);
  const existing = inflight.get(appId);
  if (existing) return existing;

  const request = invoke<string | null>("get_app_icon", { appId })
    .then((src) =>
      typeof src === "string" && src.startsWith("data:image/png;base64,") ? src : null,
    )
    .catch(() => null)
    .then((src) => {
      cache.set(appId, src);
      inflight.delete(appId);
      return src;
    });
  inflight.set(appId, request);
  return request;
}

export function useAppIcon(appId?: string | null): string | null {
  const [src, setSrc] = useState<string | null>(() =>
    appId ? cache.get(appId) ?? null : null,
  );

  useEffect(() => {
    if (!appId) {
      setSrc(null);
      return;
    }
    const cached = cache.get(appId);
    if (cached !== undefined) {
      setSrc(cached);
      return;
    }
    let alive = true;
    setSrc(null);
    void loadAppIcon(appId).then((value) => {
      if (alive) setSrc(value);
    });
    return () => {
      alive = false;
    };
  }, [appId]);

  return src;
}
