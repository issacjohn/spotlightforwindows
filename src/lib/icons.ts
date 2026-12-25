import { useEffect, useState } from "react";
import { invoke } from "./bridge";

type IconKind = "app" | "path";

const cache = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();
const MAX_CACHED = 600;
const clipImageCache = new Map<string, string>();
const clipImageInflight = new Map<string, Promise<string | null>>();
const MAX_CLIP_IMAGES = 12;

function remember(key: string, value: string | null) {
  if (cache.size >= MAX_CACHED && !cache.has(key)) {
    cache.clear();
  }
  cache.set(key, value);
}

function loadIcon(kind: IconKind, key: string): Promise<string | null> {
  const cacheKey = `${kind}:${kind === "path" ? key.toLowerCase() : key}`;
  const cached = cache.get(cacheKey);
  if (cached !== undefined) return Promise.resolve(cached);
  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  const command = kind === "app" ? "get_app_icon" : "get_path_icon";
  const args = kind === "app" ? { appId: key } : { path: key };
  const request = invoke<string | null>(command, args)
    .then((src) =>
      typeof src === "string" && src.startsWith("data:image/png;base64,") ? src : null,
    )
    .catch(() => null)
    .then((src) => {
      remember(cacheKey, src);
      inflight.delete(cacheKey);
      return src;
    });
  inflight.set(cacheKey, request);
  return request;
}

export function cachedAppIcon(appId: string): string | null | undefined {
  return cache.get(`app:${appId}`);
}

/** Resolve a Start Menu app's real Windows icon (cached per session). */
export function loadAppIcon(appId: string): Promise<string | null> {
  return loadIcon("app", appId);
}

/** Resolve the real Windows shell icon for a file, folder or executable. */
export function loadPathIcon(path: string): Promise<string | null> {
  return loadIcon("path", path);
}

function useIconSource(kind: IconKind | null, key?: string | null): string | null {
  const cacheKey = kind && key ? `${kind}:${kind === "path" ? key.toLowerCase() : key}` : "";
  const [src, setSrc] = useState<string | null>(() =>
    cacheKey ? cache.get(cacheKey) ?? null : null,
  );

  useEffect(() => {
    if (!kind || !key || !cacheKey) {
      setSrc(null);
      return;
    }
    const cached = cache.get(cacheKey);
    if (cached !== undefined) {
      setSrc(cached);
      return;
    }
    let alive = true;
    setSrc(null);
    void loadIcon(kind, key).then((value) => {
      if (alive) setSrc(value);
    });
    return () => {
      alive = false;
    };
    // cacheKey fully identifies kind + key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  return src;
}

export function useAppIcon(appId?: string | null): string | null {
  return useIconSource(appId ? "app" : null, appId);
}

export function usePathIcon(path?: string | null): string | null {
  return useIconSource(path ? "path" : null, path);
}

/** Load the full PNG for one clipboard image entry (preview pane only). */
export function useClipImage(entryId?: string | null): string | null {
  const [src, setSrc] = useState<string | null>(() =>
    entryId ? clipImageCache.get(entryId) ?? null : null,
  );

  useEffect(() => {
    if (!entryId) {
      setSrc(null);
      return;
    }
    const cached = clipImageCache.get(entryId);
    if (cached) {
      setSrc(cached);
      return;
    }
    let alive = true;
    setSrc(null);
    let request = clipImageInflight.get(entryId);
    if (!request) {
      request = invoke<string>("get_clip_entry_image", { id: entryId })
        .then((dataUrl) => {
          if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) return null;
          if (clipImageCache.size >= MAX_CLIP_IMAGES) clipImageCache.clear();
          clipImageCache.set(entryId, dataUrl);
          return dataUrl;
        })
        .catch(() => null)
        .finally(() => {
          clipImageInflight.delete(entryId);
        });
      clipImageInflight.set(entryId, request);
    }
    void request.then((value) => {
      if (alive) setSrc(value);
    });
    return () => {
      alive = false;
    };
  }, [entryId]);

  return src;
}
