import { ArrowDownToLine, ExternalLink, RefreshCw, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api, errorMessage, isTauri } from "../lib/ipc";
import { useApp } from "../store/useApp";
import type { UpdateInfo, UpdateProgress } from "../types";

function formatBytes(bytes: number): string {
  if (!bytes) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

/**
 * Automatic startup update checker + sleek floating update banner.
 * Checks GitHub releases once on startup when `autoUpdateEnabled` is on,
 * and allows one-click download, SHA-256 verification, in-place replacement & restart.
 */
export function UpdateNotifier() {
  const settings = useApp((s) => s.settings);
  const unlocked = useApp((s) => s.vault?.unlocked ?? false);
  const fa = (settings.language ?? "fa") === "fa";
  const autoEnabled = settings.autoUpdateEnabled !== false;

  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauri || !unlocked || !autoEnabled) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void api
        .updateCheck()
        .then((info) => {
          if (!cancelled && info.available) {
            setUpdate(info);
          }
        })
        .catch(() => {
          /* silent on offline / air-gapped networks */
        });
    }, 4500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [unlocked, autoEnabled]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    void api.on<UpdateProgress>("update-progress", (p) => {
      setProgress(p);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  if (!update || !update.available || dismissed) return null;

  const startInstall = async () => {
    if (!update.assetUrl || !update.assetName) return;
    setInstalling(true);
    setErr(null);
    try {
      await api.updateInstall(update.assetUrl, update.assetName, update.checksumsUrl);
    } catch (e) {
      setErr(errorMessage(e));
      setInstalling(false);
    }
  };

  const card = (
    <div
      dir={fa ? "rtl" : "ltr"}
      className={`fixed bottom-4 ${fa ? "left-4 text-right" : "right-4 text-left"} z-[95] w-80 sm:w-96 rounded-xl border border-cyan-500/40 bg-navy-900/95 p-3.5 shadow-2xl backdrop-blur-md`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="rounded-lg bg-cyan-500/15 p-1.5 text-cyan-300 ring-1 ring-cyan-400/30 shrink-0">
            <Sparkles size={15} />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-100">
              {fa ? "نسخه جدید NexTerm آماده است!" : "New NexTerm Update Available!"}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-cyan-300" dir="ltr">
              v{update.currentVersion} → v{update.latestVersion}
              {update.assetSize > 0 ? ` · ${formatBytes(update.assetSize)}` : ""}
            </div>
          </div>
        </div>
        {!installing && (
          <button
            type="button"
            className="icon-btn shrink-0"
            onClick={() => setDismissed(true)}
            title={fa ? "بستن" : "Dismiss"}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {installing && progress && (
        <div className="mt-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-300">
            <span className="truncate">{progress.message}</span>
            <span className="font-mono text-cyan-300 shrink-0" dir="ltr">
              {progress.percent}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-navy-800">
            <div
              className="h-full rounded-full bg-cyan-400 transition-all duration-200"
              style={{ width: `${Math.max(4, progress.percent)}%` }}
            />
          </div>
        </div>
      )}

      {err && <div className="mt-2 text-[11px] text-red-300 break-words">{err}</div>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {update.assetUrl && update.assetName ? (
          <button
            type="button"
            disabled={installing}
            onClick={startInstall}
            className="btn-primary flex-1 justify-center py-1.5 text-xs"
          >
            {installing ? (
              <>
                <RefreshCw size={12} className="animate-spin" />
                <span>{fa ? "در حال نصب..." : "Installing..."}</span>
              </>
            ) : (
              <>
                <ArrowDownToLine size={13} />
                <span>{fa ? "دانلود و نصب خودکار" : "Download & Install"}</span>
              </>
            )}
          </button>
        ) : (
          <a
            href={update.htmlUrl}
            target="_blank"
            rel="noreferrer"
            className="btn-primary flex-1 justify-center py-1.5 text-xs"
          >
            <ExternalLink size={12} />
            <span>{fa ? "مشاهده در گیت‌هاب" : "View on GitHub"}</span>
          </a>
        )}
        {!installing && (
          <button type="button" className="btn py-1.5 text-xs" onClick={() => setDismissed(true)}>
            {fa ? "بعداً" : "Later"}
          </button>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(card, document.body) : card;
}
