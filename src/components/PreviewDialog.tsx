import { ExternalLink, FileText, FolderOpen, X } from "lucide-react";
import type { Spotlight } from "../hooks/useSpotlight";
import { formatBytes, formatDateFull } from "../lib/fuzzy";
import { ModalShell } from "./Modal";

export default function PreviewDialog({ spot }: { spot: Spotlight }) {
  const preview = spot.preview;
  if (!preview) return null;
  const { file, loading, error, data } = preview;

  return (
    <ModalShell
      label={`Preview of ${file.name}`}
      onClose={spot.closePreview}
      className="modal-card--preview"
    >
      <div className="preview-modal-head">
        <span className="preview-modal-icon">
          <FileText size={18} />
        </span>
        <div className="preview-modal-title">
          <h2>{file.name}</h2>
          <span>
            {file.isDir ? "Folder" : formatBytes(file.size)}
            {file.modified > 0 ? ` · ${formatDateFull(file.modified)}` : ""}
          </span>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close preview"
          title="Close preview"
          onClick={spot.closePreview}
        >
          <X size={16} />
        </button>
      </div>

      <div className={`file-preview-body${loading ? " file-preview-body--loading" : ""}`}>
        {loading && <div className="file-preview-loading">Loading preview…</div>}
        {!loading && error && (
          <div className="file-preview-message">
            <strong>Preview unavailable</strong>
            <span>{error}</span>
          </div>
        )}
        {!loading && !error && data && data.kind === "text" && (
          <>
            <pre className="file-preview-text">{data.text || "(empty file)"}</pre>
            {data.truncated && (
              <div className="file-preview-truncated">
                Showing the first 64 KB of this file. Open it to see everything.
              </div>
            )}
          </>
        )}
        {!loading && !error && data && data.kind === "image" && data.dataUrl && (
          <div className="file-preview-image-wrap">
            <img className="file-preview-image" src={data.dataUrl} alt={data.name} />
          </div>
        )}
        {!loading && !error && data && data.kind === "pdf" && data.dataUrl && (
          <>
            <iframe className="file-preview-pdf" title={data.name} src={data.dataUrl} />
            {data.note && <div className="file-preview-truncated">{data.note}</div>}
          </>
        )}
        {!loading && !error && data && (data.kind === "unsupported" || (!data.dataUrl && data.kind !== "text")) && (
          <div className="file-preview-message">
            <strong>No inline preview</strong>
            <span>{data.note ?? "Open this file in its default app to view it."}</span>
          </div>
        )}
      </div>

      <div className="preview-modal-foot">
        <span className="preview-modal-path" title={file.path}>
          {file.path}
        </span>
        <div className="preview-modal-actions">
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => {
              spot.closePreview();
              void spot.revealFile(file);
            }}
          >
            <FolderOpen size={14} />
            Reveal
          </button>
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => {
              spot.closePreview();
              void spot.openFile(file);
            }}
          >
            <ExternalLink size={14} />
            Open
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
