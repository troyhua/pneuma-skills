import { useCallback, useEffect, useRef, useState } from "react";
import { useStore } from "../store.js";
import { getApiBase } from "../utils/api.js";
import ContentSetSelector from "./ContentSetSelector.js";

function ShareDropdown() {
  const [open, setOpen] = useState(false);
  const [r2Status, setR2Status] = useState<{ configured: boolean; publicUrl: string | null } | null>(null);
  const [shareStatus, setShareStatus] = useState<"idle" | "sharing" | "done" | "error">("idle");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Vercel deploy state
  const [vercelStatus, setVercelStatus] = useState<{ installed: boolean; authenticated: boolean; username?: string } | null>(null);
  const [vercelState, setVercelState] = useState<"idle" | "building" | "ready" | "deploying" | "done" | "error">("idle");
  const [vercelUrl, setVercelUrl] = useState<string | null>(null);
  const [vercelError, setVercelError] = useState<string | null>(null);

  // Check R2 + Vercel status when dropdown opens
  useEffect(() => {
    if (open && !r2Status) {
      fetch(`${getApiBase()}/api/r2/status`)
        .then((r) => r.json())
        .then(setR2Status)
        .catch(() => setR2Status({ configured: false, publicUrl: null }));
    }
    if (open && !vercelStatus) {
      fetch(`${getApiBase()}/api/deploy/vercel/status`)
        .then((r) => r.json())
        .then(setVercelStatus)
        .catch(() => setVercelStatus({ installed: false, authenticated: false }));
    }
  }, [open]);

  // Close on click outside
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const handleShare = async (type: "result" | "process") => {
    setShareStatus("sharing");
    setShareError(null);
    try {
      const resp = await fetch(`${getApiBase()}/api/share/${type}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: `Shared ${type}` }),
      });
      const data = await resp.json();
      if (data.error) throw new Error(data.error);
      setShareUrl(data.url);
      setShareStatus("done");
    } catch (err: any) {
      setShareError(err.message || "Share failed");
      setShareStatus("error");
    }
  };

  const handleExportLocal = async () => {
    setShareStatus("sharing");
    try {
      const resp = await fetch(`${getApiBase()}/api/history/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await resp.json();
      if (data.error) throw new Error(data.error);
      setShareUrl(data.outputPath);
      setShareStatus("done");
    } catch (err: any) {
      setShareError(err.message || "Export failed");
      setShareStatus("error");
    }
  };

  const copyUrl = () => {
    if (shareUrl) navigator.clipboard.writeText(shareUrl);
  };

  const reset = () => {
    setShareStatus("idle");
    setShareUrl(null);
    setShareError(null);
    setVercelState("idle");
    setVercelUrl(null);
    setVercelError(null);
  };

  const handleVercelPreview = async () => {
    setVercelState("building");
    setVercelError(null);
    try {
      const cs = useStore.getState().activeContentSet;
      const resp = await fetch(`${getApiBase()}/api/deploy/vercel/build`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentSet: cs || undefined }),
      });
      const data = await resp.json();
      if (data.error) throw new Error(data.error);
      setVercelState("ready");
      // Open preview in new tab
      window.open(`${getApiBase()}/api/deploy/vercel/preview`, "_blank");
    } catch (err: any) {
      setVercelError(err.message || "Build failed");
      setVercelState("error");
    }
  };

  const handleVercelDeploy = async () => {
    setVercelState("deploying");
    setVercelError(null);
    try {
      // Build first if not already built
      if (vercelState !== "ready") {
        const cs = useStore.getState().activeContentSet;
        const buildResp = await fetch(`${getApiBase()}/api/deploy/vercel/build`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contentSet: cs || undefined }),
        });
        const buildData = await buildResp.json();
        if (buildData.error) throw new Error(buildData.error);
      }
      const resp = await fetch(`${getApiBase()}/api/deploy/vercel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await resp.json();
      if (data.error) throw new Error(data.details || data.error);
      setVercelUrl(data.url);
      setVercelState("done");
    } catch (err: any) {
      setVercelError(err.message || "Deploy failed");
      setVercelState("error");
    }
  };

  return (
    <div className="relative shrink-0" ref={dropdownRef}>
      <button
        onClick={() => { setOpen(!open); if (!open) reset(); }}
        title="Share"
        className="flex items-center justify-center w-7 h-7 rounded text-cc-muted hover:text-cc-primary hover:bg-cc-hover transition-colors cursor-pointer"
      >
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4">
          <circle cx="4" cy="8" r="2" />
          <circle cx="12" cy="4" r="2" />
          <circle cx="12" cy="12" r="2" />
          <path d="M6 7l4-2M6 9l4 2" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1 w-72 rounded-lg border border-cc-border bg-cc-surface shadow-xl z-[100] overflow-hidden">
          <div className="px-3 py-2 border-b border-cc-border">
            <div className="text-xs font-semibold text-cc-fg">Share</div>
          </div>

          {shareStatus === "idle" && (
            <div className="p-2 space-y-1">
              {r2Status?.configured ? (
                <>
                  <button
                    onClick={() => handleShare("result")}
                    className="w-full px-3 py-2.5 text-left rounded hover:bg-cc-hover transition-colors group"
                  >
                    <div className="text-xs font-medium text-cc-fg group-hover:text-cc-primary">Share Result</div>
                    <div className="text-[10px] text-cc-muted mt-0.5">Upload current files (no history)</div>
                  </button>
                  <button
                    onClick={() => handleShare("process")}
                    className="w-full px-3 py-2.5 text-left rounded hover:bg-cc-hover transition-colors group"
                  >
                    <div className="text-xs font-medium text-cc-fg group-hover:text-cc-primary">Share Process</div>
                    <div className="text-[10px] text-cc-muted mt-0.5">Upload with chat history & checkpoints</div>
                  </button>
                  <div className="border-t border-cc-border my-1" />
                  <button
                    onClick={handleExportLocal}
                    className="w-full px-3 py-2 text-left rounded hover:bg-cc-hover transition-colors"
                  >
                    <div className="text-xs text-cc-muted">Export to local file</div>
                  </button>
                </>
              ) : (
                <div className="px-3 py-3 space-y-2">
                  <div className="text-xs text-cc-muted">Cloud sharing requires R2 storage configuration.</div>
                  <div className="text-[10px] text-cc-muted/60">Configure R2 credentials in the Launcher settings to enable cloud sharing.</div>
                  <div className="border-t border-cc-border my-2" />
                  <button
                    onClick={handleExportLocal}
                    className="w-full px-3 py-2 text-left rounded hover:bg-cc-hover transition-colors"
                  >
                    <div className="text-xs text-cc-fg">Export to local file</div>
                    <div className="text-[10px] text-cc-muted mt-0.5">Save as .tar.gz without cloud upload</div>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Vercel Deploy section */}
          {shareStatus === "idle" && (
            <div className="border-t border-cc-border">
              <div className="px-3 py-2">
                <div className="text-[10px] font-semibold text-cc-muted uppercase tracking-wider mb-1.5">Deploy</div>
                {!vercelStatus ? (
                  <div className="text-[10px] text-cc-muted animate-pulse">Checking Vercel CLI...</div>
                ) : !vercelStatus.installed ? (
                  <div className="space-y-1.5">
                    <div className="text-xs text-cc-muted">Vercel CLI not installed. Run:</div>
                    <div
                      onClick={() => navigator.clipboard.writeText("npm i -g vercel")}
                      className="flex items-center gap-2 px-2.5 py-1.5 bg-cc-bg rounded border border-cc-border cursor-pointer hover:border-cc-primary/40 transition-colors group"
                      title="Click to copy"
                    >
                      <code className="flex-1 text-[11px] text-cc-fg font-mono">npm i -g vercel</code>
                      <span className="text-[10px] text-cc-muted/40 group-hover:text-cc-primary transition-colors">Copy</span>
                    </div>
                    <button
                      onClick={() => { setVercelStatus(null); }}
                      className="text-[10px] text-cc-muted/50 hover:text-cc-fg"
                    >
                      Re-check
                    </button>
                  </div>
                ) : !vercelStatus.authenticated ? (
                  <div className="space-y-1.5">
                    <div className="text-xs text-cc-muted">Vercel CLI not authenticated. Run:</div>
                    <div
                      onClick={() => navigator.clipboard.writeText("vercel login")}
                      className="flex items-center gap-2 px-2.5 py-1.5 bg-cc-bg rounded border border-cc-border cursor-pointer hover:border-cc-primary/40 transition-colors group"
                      title="Click to copy"
                    >
                      <code className="flex-1 text-[11px] text-cc-fg font-mono">vercel login</code>
                      <span className="text-[10px] text-cc-muted/40 group-hover:text-cc-primary transition-colors">Copy</span>
                    </div>
                    <button
                      onClick={() => { setVercelStatus(null); }}
                      className="text-[10px] text-cc-muted/50 hover:text-cc-fg"
                    >
                      Re-check
                    </button>
                  </div>
                ) : vercelState === "building" ? (
                  <div className="text-xs text-cc-muted animate-pulse">Building Reveal.js site...</div>
                ) : vercelState === "deploying" ? (
                  <div className="text-xs text-cc-muted animate-pulse">Deploying to Vercel...</div>
                ) : vercelState === "done" && vercelUrl ? (
                  <div className="space-y-2">
                    <div className="text-xs text-cc-primary font-medium">Deployed!</div>
                    <div className="flex items-center gap-1">
                      <input
                        readOnly
                        value={vercelUrl}
                        className="flex-1 text-[10px] bg-cc-bg border border-cc-border rounded px-2 py-1 text-cc-muted truncate"
                        onClick={(e) => (e.target as HTMLInputElement).select()}
                      />
                      <button
                        onClick={() => { if (vercelUrl) navigator.clipboard.writeText(vercelUrl); }}
                        className="px-2 py-1 text-[10px] rounded border border-cc-border hover:border-cc-primary hover:text-cc-primary text-cc-muted transition-colors"
                      >
                        Copy
                      </button>
                    </div>
                    <button
                      onClick={() => window.open(vercelUrl!, "_blank")}
                      className="text-[10px] text-cc-primary/70 hover:text-cc-primary"
                    >
                      Open in browser
                    </button>
                  </div>
                ) : vercelState === "error" ? (
                  <div className="space-y-1">
                    <div className="text-xs text-red-400">{vercelError || "Deploy failed"}</div>
                    <button onClick={() => setVercelState("idle")} className="text-[10px] text-cc-muted/50 hover:text-cc-fg">
                      Try again
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleVercelPreview}
                      className="flex-1 px-3 py-2 text-left rounded hover:bg-cc-hover transition-colors group"
                    >
                      <div className="text-xs font-medium text-cc-fg group-hover:text-cc-primary">Preview</div>
                      <div className="text-[10px] text-cc-muted mt-0.5">Reveal.js presentation</div>
                    </button>
                    <button
                      onClick={handleVercelDeploy}
                      className="px-3 py-2 rounded bg-cc-primary/10 hover:bg-cc-primary/20 transition-colors"
                    >
                      <div className="text-xs font-medium text-cc-primary">Deploy</div>
                      <div className="text-[10px] text-cc-muted mt-0.5">{vercelStatus.username}</div>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {shareStatus === "sharing" && (
            <div className="px-3 py-4 text-center">
              <div className="text-xs text-cc-muted animate-pulse">Sharing...</div>
            </div>
          )}

          {shareStatus === "done" && shareUrl && (
            <div className="p-3 space-y-2">
              <div className="text-xs text-cc-primary font-medium">Shared successfully!</div>
              <div className="flex items-center gap-1">
                <input
                  readOnly
                  value={shareUrl}
                  className="flex-1 text-[10px] bg-cc-bg border border-cc-border rounded px-2 py-1 text-cc-muted truncate"
                  onClick={(e) => (e.target as HTMLInputElement).select()}
                />
                <button
                  onClick={copyUrl}
                  className="px-2 py-1 text-[10px] rounded border border-cc-border hover:border-cc-primary hover:text-cc-primary text-cc-muted transition-colors"
                >
                  Copy
                </button>
              </div>
              <button onClick={reset} className="text-[10px] text-cc-muted/50 hover:text-cc-fg">
                Share again
              </button>
            </div>
          )}

          {shareStatus === "error" && (
            <div className="p-3 space-y-2">
              <div className="text-xs text-red-400">{shareError || "Share failed"}</div>
              <button onClick={reset} className="text-[10px] text-cc-muted/50 hover:text-cc-fg">
                Try again
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

type Tab = "chat" | "editor" | "diff" | "terminal" | "processes" | "context" | "schedules";

const TABS: { id: Tab; label: string }[] = [
  { id: "chat", label: "Chat" },
  { id: "editor", label: "Editor" },
  { id: "diff", label: "Diffs" },
  { id: "terminal", label: "Terminal" },
  { id: "processes", label: "Processes" },
  { id: "context", label: "Context" },
  { id: "schedules", label: "Schedules" },
];

export default function TopBar() {
  const activeTab = useStore((s) => s.activeTab);
  const setActiveTab = useStore((s) => s.setActiveTab);
  const backendType = useStore((s) => s.session?.backend_type);
  const gitAvailable = useStore((s) => s.gitAvailable);
  const cronJobCount = useStore((s) => s.cronJobs.length);
  const contentSets = useStore((s) => s.contentSets);
  const activeContentSet = useStore((s) => s.activeContentSet);
  const contentSetUnread = useStore((s) => s.contentSetUnread);
  const workspaceItems = useStore((s) => s.workspaceItems);
  const activeFile = useStore((s) => s.activeFile);
  const topBarNav = useStore((s) => s.modeViewer?.workspace?.topBarNavigation);
  const createEmpty = useStore((s) => s.modeViewer?.workspace?.createEmpty);
  const replayMode = useStore((s) => s.replayMode);
  const replayMetadata = useStore((s) => s.replayMetadata);
  const scheduleAvailable = !backendType || backendType === "claude-code";
  const visibleTabs = scheduleAvailable ? TABS : TABS.filter((tab) => tab.id !== "schedules");

  const showItemSelector = topBarNav && contentSets.length <= 1 && workspaceItems.length > 1;

  useEffect(() => {
    if (!scheduleAvailable && activeTab === "schedules") {
      setActiveTab("chat");
    }
  }, [activeTab, scheduleAvailable, setActiveTab]);

  // Auto-switch to Chat when entering replay mode
  useEffect(() => {
    if (replayMode && activeTab !== "chat") {
      setActiveTab("chat");
    }
  }, [replayMode, activeTab, setActiveTab]);

  const handleCreateEmpty = useCallback(async () => {
    if (!createEmpty) return;
    const store = useStore.getState();
    const rawFiles = store.files;
    const hasContentSets = store.contentSets.length >= 1;

    // When mode has content sets, createEmpty creates a new content set (pass all raw files).
    // Otherwise, it creates an item within the current workspace.
    const prefix = hasContentSets ? null : store.activeContentSet;
    const files = prefix
      ? rawFiles.filter((f) => f.path.startsWith(prefix + "/")).map((f) => ({ path: f.path.slice(prefix.length + 1), content: f.content }))
      : rawFiles.map((f) => ({ path: f.path, content: f.content }));
    const result = createEmpty(files);
    if (!result || result.length === 0) return;

    // Re-add content set prefix for non-content-set modes
    const diskFiles = prefix
      ? result.map((f) => ({ path: `${prefix}/${f.path}`, content: f.content }))
      : result;
    try {
      const res = await fetch(`${getApiBase()}/api/workspace/scaffold`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clear: [], files: diskFiles }),
      });
      const data = await res.json();
      if (data.success) {
        setTimeout(() => {
          if (hasContentSets) {
            // Auto-select the new content set by extracting prefix from result paths
            const firstPath = result[0].path;
            const slashIdx = firstPath.indexOf("/");
            if (slashIdx > 0) {
              store.setActiveContentSet(firstPath.slice(0, slashIdx));
            }
          } else {
            store.setActiveFile(result[0].path);
          }
        }, 300);
      }
    } catch {
      // Network error — ignore, file watcher will catch up
    }
  }, [createEmpty]);

  return (
    <div className="flex items-center px-4 pt-4 pb-2 bg-transparent text-sm select-none z-20 relative">
      {/* Left: logo + selectors */}
      <div className="flex items-center gap-3 bg-cc-surface/50 border border-white/5 backdrop-blur-md px-4 py-1.5 rounded-full shadow-sm min-w-0 shrink-0">
        <div className="flex items-center gap-1.5">
          <img src="/logo.png" alt="" className="w-5 h-5 rounded" />
          <span className="font-logo text-sm text-cc-fg tracking-tight">Pneuma</span>
        </div>
        {contentSets.length > 1 && (
          <ContentSetSelector
            items={contentSets.map((cs) => ({ id: cs.prefix, label: cs.label }))}
            activeId={activeContentSet}
            onSelect={(id) => useStore.getState().setActiveContentSet(id)}
            unread={contentSetUnread}
          />
        )}
        {showItemSelector && (
          <ContentSetSelector
            items={workspaceItems.map((wi) => ({ id: wi.path, label: wi.label }))}
            activeId={activeFile}
            onSelect={(id) => useStore.getState().setActiveFile(id)}
            icon="file"
          />
        )}
        {createEmpty && !replayMode && (
          <button
            onClick={handleCreateEmpty}
            title="New empty content"
            className="flex items-center justify-center w-5 h-5 rounded text-cc-muted
              hover:text-cc-fg hover:bg-cc-hover transition-colors cursor-pointer"
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-3.5 h-3.5">
              <path d="M8 3v10M3 8h10" />
            </svg>
          </button>
        )}
      </div>

      {/* Center: tabs */}
      <div className="flex items-center gap-1 mx-auto bg-cc-bg/80 border border-cc-border/50 rounded-full p-1 shadow-inner">
        {visibleTabs.map((tab) => {
          const disabledByReplay = replayMode && tab.id !== "chat";
          const disabledByGit = tab.id === "diff" && gitAvailable === false;
          const disabled = disabledByReplay || disabledByGit;
          const badge = tab.id === "schedules" && cronJobCount > 0 ? cronJobCount : 0;
          return (
            <button
              key={tab.id}
              onClick={() => !disabled && setActiveTab(tab.id)}
              title={disabledByReplay ? "Not available in replay mode" : disabledByGit ? "Diffs require a git repository. Run `git init` in the workspace." : undefined}
              className={`relative px-4 py-1.5 rounded-full text-xs font-semibold transition-all duration-300 ${disabled
                ? "text-cc-muted/30 cursor-not-allowed"
                : activeTab === tab.id
                  ? "bg-cc-primary text-cc-bg shadow-[0_0_12px_rgba(249,115,22,0.4)]"
                  : "text-cc-muted hover:text-cc-fg hover:bg-cc-hover"
                }`}
            >
              {tab.label}
              {badge > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-cc-primary text-cc-bg text-[10px] font-bold leading-none">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Right: share dropdown or replay badge */}
      {replayMode ? (
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cc-primary/10 border border-cc-primary/20 text-cc-primary text-xs font-medium">
            <svg viewBox="0 0 16 16" fill="currentColor" className="w-3 h-3">
              <path d="M4 2l10 6-10 6V2z"/>
            </svg>
            Replay
          </span>
          {replayMetadata?.title && (
            <span className="text-cc-muted/60 text-xs truncate max-w-[200px]">{replayMetadata.title}</span>
          )}
        </div>
      ) : (
        <ShareDropdown />
      )}
    </div>
  );
}
