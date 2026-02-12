"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, useCallback } from "react";


import type { WorkspaceServer } from "../../../hooks/useApi";
import {
  useWorkspace,
  useArchiveWorkspace,
  useUnarchiveWorkspace,
  useRestartServers,
  useRestartOpenCode,
  queryKeys,
} from "../../../hooks/useApi";

import { AI_MODELS } from "~/db/schema/workspaces";

function getModelLabel(modelId: string | null): string {
  if (!modelId) return "Default";
  const model = AI_MODELS.find((m) => m.id === modelId);
  return model?.label ?? modelId;
}

function getStatusColor(status: string) {
  switch (status) {
    case "running":
      return "var(--success)";
    case "starting":
      return "var(--accent)";
    case "failed":
      return "var(--danger)";
    default:
      return "var(--muted)";
  }
}

export default function WorkspacePage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const workspaceId = params.id as string;

  // Local UI state
  const [showVmLogs, setShowVmLogs] = useState(false);
  const [copied, setCopied] = useState(false);
  const [expandedServerLogs, setExpandedServerLogs] = useState<Set<string>>(
    new Set(),
  );
  const [serverLogs, setServerLogs] = useState<Record<string, string>>({});
  const [loadingLogs, setLoadingLogs] = useState<Set<string>>(new Set());
  const [restartResult, setRestartResult] = useState<{
    status: "success" | "error" | "partial";
    message: string;
  } | null>(null);
  const [opencodeRestartResult, setOpencodeRestartResult] = useState<{
    status: "success" | "error";
    message: string;
  } | null>(null);

  // Query with polling
  const {
    data: workspace,
    isLoading,
    isError,
  } = useWorkspace(workspaceId, {
    polling: true,
  });

  // Invalidate workspace list when workspace status changes from starting
  useEffect(() => {
    if (workspace && workspace.status !== "starting") {
      queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
    }
  }, [workspace, queryClient]);

  // Mutations
  const archiveWorkspace = useArchiveWorkspace();
  const unarchiveWorkspace = useUnarchiveWorkspace();
  const restartServers = useRestartServers();
  const restartOpenCode = useRestartOpenCode();

  const fetchServerLogs = useCallback(
    async (serverName: string) => {
      if (!workspaceId) return;

      setLoadingLogs((prev) => new Set(prev).add(serverName));

      try {
        const res = await fetch(
          `/api/workspaces/${workspaceId}/server-logs?server=${encodeURIComponent(serverName)}&lines=200`,
          { credentials: "include" },
        );
        const data = await res.json();

        if (res.ok) {
          setServerLogs((prev) => ({ ...prev, [serverName]: data.logs }));
        } else {
          setServerLogs((prev) => ({
            ...prev,
            [serverName]: `[Error: ${data.error || "Failed to fetch logs"}]`,
          }));
        }
      } catch (err) {
        setServerLogs((prev) => ({
          ...prev,
          [serverName]: `[Error: ${err instanceof Error ? err.message : "Unknown error"}]`,
        }));
      } finally {
        setLoadingLogs((prev) => {
          const next = new Set(prev);
          next.delete(serverName);
          return next;
        });
      }
    },
    [workspaceId],
  );

  const toggleServerLogs = useCallback(
    (serverName: string) => {
      setExpandedServerLogs((prev) => {
        const next = new Set(prev);
        if (next.has(serverName)) {
          next.delete(serverName);
        } else {
          next.add(serverName);
          fetchServerLogs(serverName);
        }
        return next;
      });
    },
    [fetchServerLogs],
  );

  const handleRestartServers = useCallback(async () => {
    if (!workspaceId || restartServers.isPending) return;

    setRestartResult(null);

    try {
      const data = await restartServers.mutateAsync(workspaceId);

      if (data.success) {
        setRestartResult({
          status: "success",
          message: "All servers restarted successfully",
        });
      } else if (data.partialSuccess) {
        const failed = data.results?.filter((r) => !r.success) ?? [];
        setRestartResult({
          status: "partial",
          message: `Some servers failed: ${failed.map((r) => r.name).join(", ")}`,
        });
      } else {
        setRestartResult({
          status: "error",
          message: "Failed to restart servers",
        });
      }
    } catch (err) {
      setRestartResult({
        status: "error",
        message: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setTimeout(() => setRestartResult(null), 4000);
    }
  }, [workspaceId, restartServers]);

  const handleRestartOpenCode = useCallback(async () => {
    if (!workspaceId || restartOpenCode.isPending) return;

    setOpencodeRestartResult(null);

    try {
      const data = await restartOpenCode.mutateAsync(workspaceId);

      if (data.success) {
        setOpencodeRestartResult({
          status: "success",
          message: data.message || "OpenCode restarted successfully",
        });
      } else {
        setOpencodeRestartResult({
          status: "error",
          message: data.error || "Failed to restart OpenCode",
        });
      }
    } catch (err) {
      setOpencodeRestartResult({
        status: "error",
        message: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setTimeout(() => setOpencodeRestartResult(null), 4000);
    }
  }, [workspaceId, restartOpenCode]);

  async function handleArchive() {
    if (!workspace) return;
    try {
      await archiveWorkspace.mutateAsync(workspace.id);
      router.push("/");
    } catch {
      // Error is handled by mutation state
    }
  }

  async function handleUnarchive() {
    if (!workspace) return;
    try {
      await unarchiveWorkspace.mutateAsync(workspace.id);
    } catch {
      // Error is handled by mutation state
    }
  }

  if (isLoading) {
    return (
      <div className="empty-panel">
        <p className="muted">Loading workspace...</p>
      </div>
    );
  }

  if (isError || !workspace) {
    return (
      <div className="empty-panel">
        <p className="muted">Workspace not found</p>
      </div>
    );
  }

  const actionLoading =
    archiveWorkspace.isPending || unarchiveWorkspace.isPending;

  return (
    <div className="workspace-panel">
      <div className="workspace-header">
        <div className="workspace-status">
          <span
            className="status-dot large"
            style={{
              background: getStatusColor(workspace.status),
            }}
          />
          <span className="status-text">{workspace.status}</span>
        </div>
        <div className="workspace-actions">
          {workspace.archivedAt ? (
            <button
              onClick={handleUnarchive}
              disabled={actionLoading}
              className="action-btn"
            >
              {actionLoading ? "..." : "Unarchive"}
            </button>
          ) : (
            <button
              onClick={handleArchive}
              disabled={actionLoading}
              className="action-btn danger"
            >
              {actionLoading ? "..." : "Archive"}
            </button>
          )}
        </div>
      </div>

      <h2 className="workspace-title">{workspace.name}</h2>

      <div className="workspace-meta">
        <span className="meta-label">Prompt</span>
        <span className="meta-value workspace-prompt-text">
          {workspace.prompt}
        </span>
      </div>

      {workspace.repo && (
        <div className="workspace-meta">
          <span className="meta-label">Repository</span>
          <span className="meta-value">{workspace.repo.name}</span>
        </div>
      )}

      {workspace.baseBranch && (
        <div className="workspace-meta">
          <span className="meta-label">Branch</span>
          <span className="meta-value">
            {workspace.baseBranch}
            {workspace.workingBranch && ` → ${workspace.workingBranch}`}
          </span>
        </div>
      )}

      <div className="workspace-meta">
        <span className="meta-label">Model</span>
        <span className="meta-value">{getModelLabel(workspace.model)}</span>
      </div>

      <div className="workspace-meta">
        <span className="meta-label">Created</span>
        <span className="meta-value">
          {new Date(workspace.createdAt).toLocaleString()}
        </span>
      </div>

      <div className="workspace-meta">
        <span className="meta-label">ID</span>
        <span className="meta-value workspace-id">{workspace.id}</span>
      </div>

      {workspace.activeSessionId && (
        <div className="workspace-meta">
          <span className="meta-label">OpenCode Session</span>
          <span className="meta-value workspace-id">
            {workspace.activeSessionId}
          </span>
        </div>
      )}

      {workspace.errorMessage && (
        <div className="workspace-error">
          <span className="error-label">Error</span>
          <span className="error-message">{workspace.errorMessage}</span>
        </div>
      )}

      {workspace.status === "running" && (
        <div className="connect-section">
          <span className="connect-label">Connect to container</span>
          <div className="connect-command-wrapper">
            <code className="connect-command">
              docker exec -it fab-{workspace.id} bash
            </code>
            <button
              className={`copy-btn ${copied ? "copied" : ""}`}
              onClick={() => {
                navigator.clipboard.writeText(
                  `docker exec -it fab-${workspace.id} bash`,
                );
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              title="Copy to clipboard"
            >
              {copied ? (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Servers Section */}
      {workspace.status === "running" && workspace.servers && (
        <div className="servers-section">
          <div className="section-header">
            <h3 className="section-title">Servers</h3>
            <button
              className={`restart-servers-btn ${restartResult?.status || ""}`}
              onClick={handleRestartServers}
              disabled={restartServers.isPending}
              title="Restart all servers"
            >
              {restartServers.isPending ? (
                <span className="restart-spinner" />
              ) : restartResult?.status === "success" ? (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : restartResult?.status === "error" ? (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              ) : (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M23 4v6h-6" />
                  <path d="M1 20v-6h6" />
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </svg>
              )}
              <span>Restart</span>
            </button>
          </div>
          {restartResult && (
            <div className={`restart-result ${restartResult.status}`}>
              {restartResult.message}
            </div>
          )}
          <div className="servers-list">
            {(JSON.parse(workspace.servers) as WorkspaceServer[]).map(
              (server) => (
                <div
                  key={server.name}
                  className={`server-item ${expandedServerLogs.has(server.name) ? "expanded" : ""}`}
                >
                  <div className="server-header">
                    <a
                      href={server.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="server-link"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="server-name">{server.name}</span>
                      {server.description && (
                        <span className="server-description">
                          {server.description}
                        </span>
                      )}
                      <span className="server-url">{server.url}</span>
                    </a>
                    <button
                      className={`server-logs-toggle ${expandedServerLogs.has(server.name) ? "active" : ""}`}
                      onClick={() => toggleServerLogs(server.name)}
                      title={
                        expandedServerLogs.has(server.name)
                          ? "Hide logs"
                          : "Show logs"
                      }
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="16" y1="13" x2="8" y2="13" />
                        <line x1="16" y1="17" x2="8" y2="17" />
                      </svg>
                      <span>Logs</span>
                      <span className="toggle-chevron">
                        {expandedServerLogs.has(server.name) ? "▲" : "▼"}
                      </span>
                    </button>
                  </div>
                  {expandedServerLogs.has(server.name) && (
                    <div className="server-logs-panel">
                      <div className="server-logs-header">
                        <span className="server-logs-title">Server Logs</span>
                        <button
                          className="server-logs-refresh"
                          onClick={() => fetchServerLogs(server.name)}
                          disabled={loadingLogs.has(server.name)}
                          title="Refresh logs"
                        >
                          {loadingLogs.has(server.name) ? (
                            <span className="refresh-spinner" />
                          ) : (
                            <svg
                              width="12"
                              height="12"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <path d="M23 4v6h-6" />
                              <path d="M1 20v-6h6" />
                              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                            </svg>
                          )}
                        </button>
                      </div>
                      <pre className="server-logs-content">
                        {loadingLogs.has(server.name) &&
                        !serverLogs[server.name]
                          ? "Loading logs..."
                          : serverLogs[server.name] || "No logs available"}
                      </pre>
                    </div>
                  )}
                </div>
              ),
            )}
          </div>
        </div>
      )}

      {/* AI Agent Section */}
      {workspace.status === "running" && (
        <div className="ai-agent-section">
          <div className="section-header">
            <h3 className="section-title">AI Agent</h3>
            {workspace.opencodeServerUrl && (
              <button
                className={`restart-servers-btn ${opencodeRestartResult?.status || ""}`}
                onClick={handleRestartOpenCode}
                disabled={restartOpenCode.isPending}
                title="Restart OpenCode server"
              >
                {restartOpenCode.isPending ? (
                  <span className="restart-spinner" />
                ) : opencodeRestartResult?.status === "success" ? (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                ) : opencodeRestartResult?.status === "error" ? (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                ) : (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M23 4v6h-6" />
                    <path d="M1 20v-6h6" />
                    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                  </svg>
                )}
                <span>Restart</span>
              </button>
            )}
          </div>
          {opencodeRestartResult && (
            <div className={`restart-result ${opencodeRestartResult.status}`}>
              {opencodeRestartResult.message}
            </div>
          )}
          {!workspace.opencodeServerUrl ? (
            <div className="ai-not-configured">
              <p>OpenCode AI agent is not configured for this workspace.</p>
              <p className="muted">
                Add your Anthropic API key in <a href="/settings">Settings</a>{" "}
                to enable AI assistance.
              </p>
            </div>
          ) : (
            <div className="ai-agent-options">
              {/* Open in Browser Tab with iframe wrapper */}
              <div className="ai-option">
                <a
                  href={`/workspace/${workspace.id}/ai`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ai-open-btn"
                >
                  Open AI Agent
                </a>
              </div>

              {/* TUI Command */}
              <div className="ai-option">
                <div className="ai-command-wrapper">
                  <code className="ai-command">
                    opencode attach {workspace.opencodeServerUrl}
                  </code>
                  <button
                    className={`copy-btn ${copied ? "copied" : ""}`}
                    onClick={() => {
                      navigator.clipboard.writeText(
                        `opencode attach ${workspace.opencodeServerUrl}`,
                      );
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    title="Copy command"
                  >
                    {copied ? "✓" : "⎘"}
                  </button>
                </div>
                <p className="muted">Or run in terminal for full features</p>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="vm-logs-section">
        <button
          className="vm-logs-toggle"
          onClick={() => setShowVmLogs(!showVmLogs)}
        >
          <span className="toggle-icon">{showVmLogs ? "▼" : "▶"}</span>
          <span>VM Logs</span>
          {workspace.status === "starting" && (
            <span className="loading-indicator" />
          )}
        </button>
        {showVmLogs && (
          <pre className="vm-logs-content">
            {workspace.vmLogs ||
              "No VM logs yet. Logs will appear once the container is provisioned."}
          </pre>
        )}
        {workspace.status === "starting" && (
          <div className="provisioning-status">
            <span className="loading-spinner" />
            <span>Provisioning in progress...</span>
          </div>
        )}
      </div>
    </div>
  );
}
