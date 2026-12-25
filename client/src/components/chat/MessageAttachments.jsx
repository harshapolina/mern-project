import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import api from "../../services/api";

function formatSize(bytes) {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  const mb = size / (1024 * 1024);
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

async function fetchFile(basePath, fileId) {
  const response = await api.get(`${basePath}/attachments/${fileId}`, { responseType: "blob" });
  const blob = response.data;
  const contentType = String(response.headers?.["content-type"] || blob?.type || "");
  // Axios blob responses can hide JSON API errors (e.g. legacy R2 STORAGE_NOT_CONFIGURED).
  if (contentType.includes("application/json")) {
    const text = await blob.text();
    let message = "Attachment unavailable.";
    try {
      const parsed = JSON.parse(text);
      if (parsed?.message) message = parsed.message;
    } catch {
      if (text.trim()) message = text.trim().slice(0, 180);
    }
    const error = new Error(message);
    error.response = { data: { message }, status: response.status };
    throw error;
  }
  return blob;
}

function ChatImage({ basePath, file }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState("");

  useEffect(() => {
    let objectUrl = "";
    let cancelled = false;
    setFailed("");
    fetchFile(basePath, file.id)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((err) => {
        if (!cancelled) {
          setFailed(err?.response?.data?.message || err?.message || "Image could not be loaded.");
        }
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [basePath, file.id]);

  if (failed) return <p className="msg-muted">{failed}</p>;
  if (!url) return <p className="msg-muted">Loading image…</p>;
  return <img className="msg-attachment-image" src={url} alt={file.fileName} />;
}

function FileCard({ basePath, file }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function download() {
    setBusy(true);
    setFailed(false);
    try {
      const blob = await fetchFile(basePath, file.id);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = file.fileName || "download";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const typeLabel = String(file.fileName || "").split(".").pop()?.toUpperCase() || "FILE";
  return (
    <div className="msg-file-card">
      <FileText size={18} aria-hidden="true" />
      <span className="msg-file-copy">
        <strong>{file.fileName}</strong>
        <span>{typeLabel} · {formatSize(file.size)}</span>
      </span>
      <button type="button" className="btn-secondary btn-sm" onClick={download} disabled={busy}>
        {busy ? "Downloading…" : "Download"}
      </button>
      {failed ? <span className="msg-file-error">Download failed.</span> : null}
    </div>
  );
}

/** @param {{ basePath: string, files?: object[] }} props basePath is the API path that owns the files. */
export default function MessageAttachments({ basePath, files }) {
  if (!files?.length) return null;
  return (
    <div className="msg-attachments">
      {files.map((file) => (
        String(file.mimeType || "").startsWith("image/")
          ? <ChatImage key={file.id} basePath={basePath} file={file} />
          : <FileCard key={file.id} basePath={basePath} file={file} />
      ))}
    </div>
  );
}

export function formatAttachmentSize(bytes) {
  return formatSize(bytes);
}
