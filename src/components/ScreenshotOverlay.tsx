import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import {
  ArrowUpRight,
  Circle,
  Copy,
  Download,
  Grid2X2,
  Highlighter,
  Minus,
  MousePointer2,
  Pencil,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { invoke } from "../lib/bridge";

interface PendingCapture {
  dataUrl: string;
  width: number;
  height: number;
}

interface Pt {
  x: number;
  y: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Tool =
  | "select"
  | "pen"
  | "line"
  | "arrow"
  | "rect"
  | "ellipse"
  | "highlighter"
  | "text"
  | "pixelate";

interface BaseAnn {
  color: string;
  size: number;
}

interface StrokeAnn extends BaseAnn {
  tool: "pen" | "line" | "arrow" | "highlighter";
  points: Pt[];
}

interface RectAnn extends BaseAnn {
  tool: "rect" | "ellipse" | "pixelate";
  rect: Rect;
}

interface TextAnn extends BaseAnn {
  tool: "text";
  x: number;
  y: number;
  text: string;
  fontSize: number;
}

type Annotation = StrokeAnn | RectAnn | TextAnn;

interface HoverPoint {
  cx: number;
  cy: number;
  ix: number;
  iy: number;
}

const COLORS = [
  { name: "Red", value: "#ff453a" },
  { name: "Amber", value: "#ffb62e" },
  { name: "Green", value: "#32d74b" },
  { name: "Blue", value: "#4da3ff" },
  { name: "White", value: "#ffffff" },
  { name: "Black", value: "#0a0b10" },
];

const TOOLS: Array<{ id: Tool; label: string; hint: string; icon: typeof Pencil }> = [
  { id: "select", label: "Pointer", hint: "V", icon: MousePointer2 },
  { id: "pen", label: "Pencil", hint: "P", icon: Pencil },
  { id: "line", label: "Line", hint: "L", icon: Minus },
  { id: "arrow", label: "Arrow", hint: "A", icon: ArrowUpRight },
  { id: "rect", label: "Rectangle", hint: "R", icon: Square },
  { id: "ellipse", label: "Ellipse", hint: "E", icon: Circle },
  { id: "highlighter", label: "Highlighter", hint: "H", icon: Highlighter },
  { id: "text", label: "Text", hint: "T", icon: Type },
  { id: "pixelate", label: "Pixelate", hint: "B", icon: Grid2X2 },
];

const TOOL_KEYS: Record<string, Tool> = {
  v: "select",
  p: "pen",
  l: "line",
  a: "arrow",
  r: "rect",
  e: "ellipse",
  h: "highlighter",
  t: "text",
  b: "pixelate",
};

function normRect(a: Pt, b: Pt): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
}

function clampRect(rect: Rect, maxW: number, maxH: number): Rect {
  const x = Math.max(0, Math.min(maxW, rect.x));
  const y = Math.max(0, Math.min(maxH, rect.y));
  const right = Math.max(x, Math.min(maxW, rect.x + rect.w));
  const bottom = Math.max(y, Math.min(maxH, rect.y + rect.h));
  return { x, y, w: right - x, h: bottom - y };
}

function pointInRect(pt: Pt, rect: Rect): boolean {
  return pt.x >= rect.x && pt.x <= rect.x + rect.w && pt.y >= rect.y && pt.y <= rect.y + rect.h;
}

function distance(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawMosaic(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  rect: Rect,
  imgW: number,
  imgH: number,
) {
  const r = clampRect(rect, imgW, imgH);
  if (r.w < 2 || r.h < 2) return;
  const block = Math.max(5, Math.min(24, Math.round(Math.min(r.w, r.h) / 10)));
  const sw = Math.max(1, Math.ceil(r.w / block));
  const sh = Math.max(1, Math.ceil(r.h / block));
  const tmp = document.createElement("canvas");
  tmp.width = sw;
  tmp.height = sh;
  const tctx = tmp.getContext("2d");
  if (!tctx) return;
  tctx.imageSmoothingEnabled = false;
  tctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, sw, sh);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp, 0, 0, sw, sh, r.x, r.y, r.w, r.h);
  ctx.restore();
}

function drawAnnotation(
  ctx: CanvasRenderingContext2D,
  ann: Annotation,
  img: HTMLImageElement,
  imgW: number,
  imgH: number,
) {
  ctx.save();
  if (ann.tool === "pen" || ann.tool === "highlighter") {
    const pts = ann.points;
    if (pts.length === 0) {
      ctx.restore();
      return;
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = ann.color;
    ctx.globalAlpha = ann.tool === "highlighter" ? 0.35 : 1;
    ctx.lineWidth = ann.size;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 1) {
      ctx.lineTo(pts[0].x + 0.01, pts[0].y + 0.01);
    } else {
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
  } else if (ann.tool === "line" || ann.tool === "arrow") {
    if (ann.points.length < 2) {
      ctx.restore();
      return;
    }
    const a = ann.points[0];
    const b = ann.points[ann.points.length - 1];
    ctx.strokeStyle = ann.color;
    ctx.fillStyle = ann.color;
    ctx.lineWidth = ann.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (ann.tool === "line") {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    } else {
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const head = Math.max(12, ann.size * 4.2);
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      const baseX = b.x - ux * head * 0.72;
      const baseY = b.y - uy * head * 0.72;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(baseX, baseY);
      ctx.stroke();
      const wing = head * 0.46;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - ux * head - uy * wing, b.y - uy * head + ux * wing);
      ctx.lineTo(b.x - ux * head + uy * wing, b.y - uy * head - ux * wing);
      ctx.closePath();
      ctx.fill();
    }
  } else if (ann.tool === "rect") {
    ctx.strokeStyle = ann.color;
    ctx.lineWidth = ann.size;
    ctx.lineJoin = "round";
    const r = ann.rect;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
  } else if (ann.tool === "ellipse") {
    const r = ann.rect;
    if (r.w < 1 || r.h < 1) {
      ctx.restore();
      return;
    }
    ctx.strokeStyle = ann.color;
    ctx.lineWidth = ann.size;
    ctx.beginPath();
    ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (ann.tool === "pixelate") {
    ctx.restore();
    drawMosaic(ctx, img, ann.rect, imgW, imgH);
    return;
  } else if (ann.tool === "text") {
    ctx.fillStyle = ann.color;
    ctx.textBaseline = "top";
    ctx.font = `600 ${ann.fontSize}px "Geist Variable", "Geist", "Segoe UI", sans-serif`;
    ctx.fillText(ann.text, ann.x, ann.y);
  }
  ctx.restore();
}

function drawSizeLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, viewW: number) {
  ctx.save();
  ctx.font = '600 11px "Geist Variable", "Geist", "Segoe UI", sans-serif';
  const textWidth = ctx.measureText(text).width;
  const boxW = Math.ceil(textWidth) + 16;
  const boxH = 22;
  const bx = Math.min(Math.max(6, x), Math.max(6, viewW - boxW - 6));
  let by = y - boxH - 8;
  if (by < 6) by = y + 8;
  roundRectPath(ctx, bx, by, boxW, boxH, 6);
  ctx.fillStyle = "rgba(12, 13, 20, 0.92)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 182, 46, 0.55)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#f4f4f7";
  ctx.textBaseline = "middle";
  ctx.fillText(text, bx + 8, by + boxH / 2 + 0.5);
  ctx.restore();
}

function drawLoupe(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  hover: HoverPoint,
  viewW: number,
  viewH: number,
) {
  const imgW = img.naturalWidth;
  const imgH = img.naturalHeight;
  const radius = 62;
  const pad = 24;
  const zoom = 3;
  let dx = hover.cx + pad;
  let dy = hover.cy + pad;
  if (dx + radius * 2 > viewW - 8) dx = hover.cx - pad - radius * 2;
  if (dy + radius * 2 > viewH - 8) dy = hover.cy - pad - radius * 2;
  dx = Math.max(8, Math.min(viewW - radius * 2 - 8, dx));
  dy = Math.max(8, Math.min(viewH - radius * 2 - 8, dy));
  const cx = dx + radius;
  const cy = dy + radius;
  const srcCss = (radius * 2) / zoom;
  const sx = hover.ix - (srcCss / 2) * (imgW / viewW);
  const sy = hover.iy - (srcCss / 2) * (imgH / viewH);
  const sw = srcCss * (imgW / viewW);
  const sh = srcCss * (imgH / viewH);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, radius * 2, radius * 2);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "#ffb62e";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 11, cy);
  ctx.lineTo(cx + 11, cy);
  ctx.moveTo(cx, cy - 11);
  ctx.lineTo(cx, cy + 11);
  ctx.stroke();
  ctx.strokeStyle = "rgba(0,0,0,0.65)";
  ctx.strokeRect(cx - 2.5, cy - 2.5, 5, 5);
  ctx.restore();
}

export default function ScreenshotOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const viewRef = useRef({ w: 0, h: 0, dpr: 1 });
  const selRef = useRef<Rect | null>(null);
  const selectingRef = useRef<{ start: Pt } | null>(null);
  const originRef = useRef<Pt | null>(null);
  const draftRef = useRef<StrokeAnn | RectAnn | null>(null);
  const annotationsRef = useRef<Annotation[]>([]);
  const hoverRef = useRef<HoverPoint | null>(null);
  const rafRef = useRef<number | null>(null);
  const textDraftRef = useRef<{ x: number; y: number; color: string; fontSize: number } | null>(null);
  const textCancelRef = useRef(false);
  const busyRef = useRef(false);
  const toolRef = useRef<Tool>("select");
  const colorRef = useRef(COLORS[0].value);

  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [hasSelection, setHasSelection] = useState(false);
  const [tool, setTool] = useState<Tool>("select");
  const [color, setColor] = useState(COLORS[0].value);
  const [annotationCount, setAnnotationCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [textDraft, setTextDraft] = useState<{
    x: number;
    y: number;
    value: string;
    color: string;
    fontSize: number;
    cssLeft: number;
    cssTop: number;
    cssFont: number;
  } | null>(null);
  const textInputRef = useRef<HTMLInputElement>(null);

  toolRef.current = tool;
  colorRef.current = color;
  textDraftRef.current = textDraft
    ? { x: textDraft.x, y: textDraft.y, color: textDraft.color, fontSize: textDraft.fontSize }
    : null;

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const view = viewRef.current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const imgW = img.naturalWidth;
    const imgH = img.naturalHeight;

    ctx.setTransform(canvas.width / imgW, 0, 0, canvas.height / imgH, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, 0, 0, imgW, imgH);

    let activeRect = selRef.current;
    if (!activeRect && selectingRef.current && hoverRef.current) {
      activeRect = normRect(selectingRef.current.start, { x: hoverRef.current.ix, y: hoverRef.current.iy });
    }

    ctx.fillStyle = "rgba(5, 6, 10, 0.56)";
    if (!activeRect) {
      ctx.fillRect(0, 0, imgW, imgH);
    } else {
      const r = clampRect(activeRect, imgW, imgH);
      ctx.fillRect(0, 0, imgW, r.y);
      ctx.fillRect(0, r.y + r.h, imgW, imgH - (r.y + r.h));
      ctx.fillRect(0, r.y, r.x, r.h);
      ctx.fillRect(r.x + r.w, r.y, imgW - (r.x + r.w), r.h);
    }

    const sel = selRef.current;
    if (sel) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(sel.x, sel.y, sel.w, sel.h);
      ctx.clip();
      for (const ann of annotationsRef.current) drawAnnotation(ctx, ann, img, imgW, imgH);
      if (draftRef.current) drawAnnotation(ctx, draftRef.current, img, imgW, imgH);
      ctx.restore();

      const u = Math.max(0.8, imgW / 1920);
      ctx.save();
      ctx.strokeStyle = "rgba(0,0,0,0.55)";
      ctx.lineWidth = Math.max(3, 3 * u);
      ctx.strokeRect(sel.x, sel.y, sel.w, sel.h);
      ctx.strokeStyle = "#ffb62e";
      ctx.lineWidth = Math.max(1.5, 1.5 * u);
      ctx.strokeRect(sel.x, sel.y, sel.w, sel.h);
      ctx.restore();
    }

    // CSS-space overlays (labels and magnifier)
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (activeRect) {
      const r = clampRect(activeRect, imgW, imgH);
      drawSizeLabel(
        ctx,
        `${Math.round(r.w)} × ${Math.round(r.h)}`,
        (r.x / imgW) * view.w,
        (r.y / imgH) * view.h,
        view.w,
      );
    } else if (hoverRef.current && !textDraftRef.current) {
      drawLoupe(ctx, img, hoverRef.current, view.w, view.h);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }, []);

  const scheduleDraw = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      draw();
    });
  }, [draw]);

  const syncCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dpr = window.devicePixelRatio || 1;
    viewRef.current = { w, h, dpr };
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    scheduleDraw();
  }, [scheduleDraw]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const pending = await invoke<PendingCapture>("get_pending_capture");
        if (!alive) return;
        const img = new Image();
        img.onload = () => {
          if (!alive) return;
          imgRef.current = img;
          setReady(true);
        };
        img.onerror = () => {
          if (alive) setError("Could not load the captured image.");
        };
        img.src = pending.dataUrl;
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Could not load the capture.");
      }
    })();
    return () => {
      alive = false;
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    syncCanvasSize();
    window.addEventListener("resize", syncCanvasSize);
    return () => window.removeEventListener("resize", syncCanvasSize);
  }, [ready, syncCanvasSize]);

  const hasTextDraft = textDraft !== null;
  useEffect(() => {
    if (!hasTextDraft) return;
    const raf = window.requestAnimationFrame(() => {
      textInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [hasTextDraft]);

  const toImagePoint = useCallback((event: { clientX: number; clientY: number }): Pt | null => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((event.clientX - rect.left) / rect.width) * img.naturalWidth,
      y: ((event.clientY - rect.top) / rect.height) * img.naturalHeight,
    };
  }, []);

  const makeHover = useCallback(
    (event: { clientX: number; clientY: number }, pt: Pt): HoverPoint | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      return { cx: event.clientX - rect.left, cy: event.clientY - rect.top, ix: pt.x, iy: pt.y };
    },
    [],
  );

  const resetSelection = useCallback(() => {
    selRef.current = null;
    selectingRef.current = null;
    originRef.current = null;
    draftRef.current = null;
    annotationsRef.current = [];
    setAnnotationCount(0);
    setHasSelection(false);
    scheduleDraw();
  }, [scheduleDraw]);

  const undo = useCallback(() => {
    if (annotationsRef.current.length === 0) return;
    annotationsRef.current = annotationsRef.current.slice(0, -1);
    setAnnotationCount(annotationsRef.current.length);
    scheduleDraw();
  }, [scheduleDraw]);

  const clearAnnotations = useCallback(() => {
    annotationsRef.current = [];
    setAnnotationCount(0);
    scheduleDraw();
  }, [scheduleDraw]);

  const cancel = useCallback(() => {
    void invoke("cancel_screenshot").catch(() => {});
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (busyRef.current || !imgRef.current) return;
    if (event.button === 2) {
      event.preventDefault();
      if (selRef.current) resetSelection();
      return;
    }
    if (event.button !== 0) return;
    if (textDraftRef.current) return;
    const pt = toImagePoint(event);
    if (!pt) return;
    event.preventDefault();
    const hover = makeHover(event, pt);
    if (hover) hoverRef.current = hover;

    if (!selRef.current) {
      selectingRef.current = { start: pt };
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
      scheduleDraw();
      return;
    }

    const sel = selRef.current;
    if (!pointInRect(pt, sel)) return;
    const currentTool = toolRef.current;
    if (currentTool === "select") return;
    const img = imgRef.current;
    const u = Math.max(0.8, img.naturalWidth / 1920);
    const view = viewRef.current;

    if (currentTool === "text") {
      const fontSize = Math.max(16, Math.round(22 * u));
      setTextDraft({
        x: pt.x,
        y: pt.y,
        value: "",
        color: colorRef.current,
        fontSize,
        cssLeft: (pt.x / img.naturalWidth) * view.w,
        cssTop: (pt.y / img.naturalHeight) * view.h,
        cssFont: Math.max(12, (fontSize / img.naturalWidth) * view.w),
      });
      return;
    }

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    const size =
      currentTool === "highlighter"
        ? Math.max(12, Math.round(16 * u))
        : Math.max(2, Math.round(4 * u));
    if (currentTool === "rect" || currentTool === "ellipse" || currentTool === "pixelate") {
      originRef.current = pt;
      draftRef.current = {
        tool: currentTool,
        color: colorRef.current,
        size,
        rect: { x: pt.x, y: pt.y, w: 0, h: 0 },
      };
    } else if (currentTool === "line" || currentTool === "arrow") {
      draftRef.current = {
        tool: currentTool,
        color: colorRef.current,
        size,
        points: [pt, pt],
      };
    } else {
      draftRef.current = {
        tool: currentTool,
        color: colorRef.current,
        size,
        points: [pt],
      };
    }
    scheduleDraw();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (busyRef.current || !imgRef.current) return;
    const pt = toImagePoint(event);
    if (!pt) return;
    const hover = makeHover(event, pt);

    if (selectingRef.current) {
      if (hover) hoverRef.current = hover;
      scheduleDraw();
      return;
    }
    const draft = draftRef.current;
    if (draft) {
      if (hover) hoverRef.current = hover;
      if ("rect" in draft) {
        if (originRef.current) draft.rect = normRect(originRef.current, pt);
      } else if (draft.tool === "line" || draft.tool === "arrow") {
        draft.points = [draft.points[0], pt];
      } else {
        const last = draft.points[draft.points.length - 1];
        const minStep = Math.max(1, imgRef.current.naturalWidth / 1600);
        if (!last || distance(last, pt) >= minStep) {
          draft.points.push(pt);
          if (draft.points.length > 900) draft.points.shift();
        }
      }
      scheduleDraw();
      return;
    }
    if (!selRef.current) {
      if (hover) hoverRef.current = hover;
      scheduleDraw();
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!imgRef.current) return;
    const pt = toImagePoint(event);
    if (!pt) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }

    if (selectingRef.current) {
      const img = imgRef.current;
      const r = clampRect(normRect(selectingRef.current.start, pt), img.naturalWidth, img.naturalHeight);
      selectingRef.current = null;
      const hover = makeHover(event, pt);
      if (hover) hoverRef.current = hover;
      if (r.w >= 6 && r.h >= 6) {
        selRef.current = r;
        annotationsRef.current = [];
        draftRef.current = null;
        originRef.current = null;
        setAnnotationCount(0);
        setHasSelection(true);
        setTool("select");
      }
      scheduleDraw();
      return;
    }

    const draft = draftRef.current;
    if (!draft) return;
    let valid = false;
    if ("rect" in draft) {
      if (originRef.current) draft.rect = normRect(originRef.current, pt);
      valid = draft.rect.w >= 4 && draft.rect.h >= 4;
    } else if (draft.tool === "line" || draft.tool === "arrow") {
      draft.points = [draft.points[0], pt];
      valid = distance(draft.points[0], pt) >= 5;
    } else {
      valid = draft.points.length >= 1;
    }
    draftRef.current = null;
    originRef.current = null;
    if (valid) {
      annotationsRef.current = [...annotationsRef.current, draft];
      setAnnotationCount(annotationsRef.current.length);
    }
    scheduleDraw();
  };

  const onPointerLeave = () => {
    if (selectingRef.current || draftRef.current) return;
    hoverRef.current = null;
    scheduleDraw();
  };

  const buildExport = useCallback(async (): Promise<string | null> => {
    const img = imgRef.current;
    const sel = selRef.current;
    if (!img || !sel) return null;
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(sel.w));
    out.height = Math.max(1, Math.round(sel.h));
    const ctx = out.getContext("2d");
    if (!ctx) return null;
    const imgW = img.naturalWidth;
    const imgH = img.naturalHeight;
    ctx.translate(-sel.x, -sel.y);
    ctx.save();
    ctx.beginPath();
    ctx.rect(sel.x, sel.y, sel.w, sel.h);
    ctx.clip();
    ctx.drawImage(img, 0, 0, imgW, imgH);
    for (const ann of annotationsRef.current) drawAnnotation(ctx, ann, img, imgW, imgH);
    ctx.restore();
    return out.toDataURL("image/png");
  }, []);

  const finish = useCallback(
    async (save: boolean, copy: boolean) => {
      if (busyRef.current || !selRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError("");
      try {
        const dataUrl = await buildExport();
        if (!dataUrl) throw new Error("Select an area first.");
        await invoke("finish_screenshot", { pngBase64: dataUrl, save, copy });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not finish the screenshot.");
        busyRef.current = false;
        setBusy(false);
      }
    },
    [buildExport],
  );

  const handleCopy = useCallback(() => finish(false, true), [finish]);
  const handleSave = useCallback(() => finish(true, false), [finish]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (textDraftRef.current) return;
        event.preventDefault();
        cancel();
        return;
      }
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === "c") {
        event.preventDefault();
        void handleCopy();
        return;
      }
      if (mod && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void handleSave();
        return;
      }
      if (mod && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undo();
        return;
      }
      if (!mod && !event.altKey && selRef.current) {
        const picked = TOOL_KEYS[event.key.toLowerCase()];
        if (picked) {
          event.preventDefault();
          setTool(picked);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancel, handleCopy, handleSave, undo]);

  const commitText = () => {
    const td = textDraftRef.current;
    const value = textDraft;
    textDraftRef.current = null;
    setTextDraft(null);
    if (td && value && !textCancelRef.current) {
      const text = value.value.trim();
      if (text) {
        annotationsRef.current = [
          ...annotationsRef.current,
          {
            tool: "text",
            color: td.color,
            size: td.fontSize,
            x: td.x,
            y: td.y,
            text,
            fontSize: td.fontSize,
          },
        ];
        setAnnotationCount(annotationsRef.current.length);
      }
    }
    textCancelRef.current = false;
    scheduleDraw();
  };

  let toolbarStyle: CSSProperties | undefined;
  const sel = selRef.current;
  if (hasSelection && sel && ready) {
    const rect = canvasRef.current?.getBoundingClientRect();
    const vw = rect?.width || window.innerWidth;
    const vh = rect?.height || window.innerHeight;
    const img = imgRef.current;
    if (img) {
      const sx = (sel.x / img.naturalWidth) * vw;
      const sy = (sel.y / img.naturalHeight) * vh;
      const sh = (sel.h / img.naturalHeight) * vh;
      const barW = Math.min(720, vw - 16);
      const left = Math.min(Math.max(8, sx), Math.max(8, vw - barW - 8));
      let top = sy + sh + 10;
      if (top + 52 > vh - 8) top = Math.max(8, sy - 56);
      toolbarStyle = { left, top };
    }
  }

  return (
    <div className="shot-root">
      <canvas
        ref={canvasRef}
        className="shot-canvas"
        aria-label="Screenshot capture area. Drag to select a region."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
        onContextMenu={(event) => event.preventDefault()}
      />
      {!ready && !error && <div className="shot-center">Preparing screenshot…</div>}
      {error && (
        <div className="shot-center">
          <div className="shot-error-card">
            <strong>Screenshot error</strong>
            <span>{error}</span>
            <button type="button" className="shot-action-btn" onClick={cancel}>
              Close
            </button>
          </div>
        </div>
      )}
      {ready && !hasSelection && (
        <div className="shot-hint">
          Drag to select an area · Esc to cancel
        </div>
      )}
      {textDraft && (
        <input
          ref={textInputRef}
          className="shot-text-input"
          style={{
            left: textDraft.cssLeft,
            top: textDraft.cssTop,
            color: textDraft.color,
            fontSize: textDraft.cssFont,
          }}
          value={textDraft.value}
          onChange={(event) =>
            setTextDraft((draft) => (draft ? { ...draft, value: event.target.value } : draft))
          }
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              textCancelRef.current = true;
              event.currentTarget.blur();
            }
          }}
          onBlur={commitText}
          placeholder="Type…"
          spellCheck={false}
          aria-label="Annotation text"
        />
      )}
      {hasSelection && toolbarStyle && (
        <div
          className="shot-toolbar"
          style={toolbarStyle}
          role="toolbar"
          aria-label="Screenshot tools"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="shot-tools">
            {TOOLS.map(({ id, label, hint, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={`shot-tool-btn${tool === id ? " shot-tool-btn--active" : ""}`}
                title={`${label} (${hint})`}
                aria-label={label}
                aria-pressed={tool === id}
                onClick={() => setTool(id)}
              >
                <Icon size={15} strokeWidth={2.1} />
              </button>
            ))}
          </div>
          <span className="shot-divider" />
          <div className="shot-colors" aria-label="Color">
            {COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                className={`shot-color${color === c.value ? " shot-color--active" : ""}`}
                style={{ background: c.value }}
                title={c.name}
                aria-label={`Color ${c.name}`}
                aria-pressed={color === c.value}
                onClick={() => setColor(c.value)}
              />
            ))}
          </div>
          <span className="shot-divider" />
          <div className="shot-actions">
            <button
              type="button"
              className="shot-icon-btn"
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              disabled={annotationCount === 0}
              onClick={undo}
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              className="shot-icon-btn"
              title="Clear annotations"
              aria-label="Clear annotations"
              disabled={annotationCount === 0}
              onClick={clearAnnotations}
            >
              <Trash2 size={15} />
            </button>
            <button
              type="button"
              className="shot-action-btn shot-action-btn--primary"
              title="Copy to clipboard (Ctrl+C)"
              aria-label="Copy screenshot to clipboard"
              disabled={busy}
              onClick={() => void handleCopy()}
            >
              <Copy size={14} />
              Copy
            </button>
            <button
              type="button"
              className="shot-action-btn"
              title="Save PNG to Pictures\Screenshots (Ctrl+S)"
              aria-label="Save screenshot"
              disabled={busy}
              onClick={() => void handleSave()}
            >
              <Download size={14} />
              Save
            </button>
            <button
              type="button"
              className="shot-icon-btn"
              title="Close (Esc)"
              aria-label="Close screenshot"
              onClick={cancel}
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
