"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import "./ai.css";

import type { WorkspaceServer } from "../../../hooks/useApi";
import {
  useWorkspace,
  useRestartServers,
  useRestartOpenCode,
} from "../../../hooks/useApi";

type RestartStatus = "idle" | "restarting" | "success" | "error";

export default function WorkspaceAiPage() {
  const params = useParams();
  const router = useRouter();
  const workspaceId = params.id as string;

  const {
    data: workspace,
    isLoading,
    isError,
    error,
  } = useWorkspace(workspaceId);
  const restartServers = useRestartServers();
  const restartOpenCode = useRestartOpenCode();

  const [restartStatus, setRestartStatus] = useState<RestartStatus>("idle");
  const [restartMessage, setRestartMessage] = useState<string | null>(null);
  const [opencodeRestartStatus, setOpencodeRestartStatus] =
    useState<RestartStatus>("idle");
  const [opencodeRestartMessage, setOpencodeRestartMessage] = useState<
    string | null
  >(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (workspace?.name) {
      document.title = workspace.name;
    }
  }, [workspace?.name]);

  function handleCopyDockerCommand() {
    if (!workspace) return;
    navigator.clipboard.writeText(`docker exec -it fab-${workspace.id} bash`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleRestartServers() {
    if (!workspace || restartStatus === "restarting") return;

    setRestartStatus("restarting");
    setRestartMessage(null);

    try {
      const data = await restartServers.mutateAsync(workspace.id);

      if (data.success) {
        setRestartStatus("success");
        setRestartMessage("All servers restarted successfully");
      } else if (data.partialSuccess) {
        setRestartStatus("success");
        const failed = data.results?.filter((r) => !r.success) ?? [];
        setRestartMessage(
          `Some servers failed to restart: ${failed.map((r) => r.name).join(", ")}`,
        );
      } else {
        setRestartStatus("error");
        setRestartMessage("Failed to restart servers");
      }
    } catch (err) {
      setRestartStatus("error");
      setRestartMessage(err instanceof Error ? err.message : "Unknown error");
    }

    // Reset status after a delay
    setTimeout(() => {
      setRestartStatus("idle");
      setRestartMessage(null);
    }, 3000);
  }

  async function handleRestartOpenCode() {
    if (!workspace || opencodeRestartStatus === "restarting") return;

    setOpencodeRestartStatus("restarting");
    setOpencodeRestartMessage(null);

    try {
      const data = await restartOpenCode.mutateAsync(workspace.id);

      if (data.success) {
        setOpencodeRestartStatus("success");
        setOpencodeRestartMessage(
          data.message || "OpenCode restarted successfully",
        );
      } else {
        setOpencodeRestartStatus("error");
        setOpencodeRestartMessage(data.error || "Failed to restart OpenCode");
      }
    } catch (err) {
      setOpencodeRestartStatus("error");
      setOpencodeRestartMessage(
        err instanceof Error ? err.message : "Unknown error",
      );
    }

    // Reset status after a delay
    setTimeout(() => {
      setOpencodeRestartStatus("idle");
      setOpencodeRestartMessage(null);
    }, 3000);
  }

  if (isLoading) {
    return (
      <div className="ai-page-loading">
        <div className="spinner" />
        <span>Loading workspace...</span>
      </div>
    );
  }

  if (isError || !workspace) {
    return (
      <div className="ai-page-error">
        <p>{error?.message || "Workspace not found"}</p>
        <button onClick={() => router.push("/")}>Back to Dashboard</button>
      </div>
    );
  }

  if (!workspace.opencodeServerUrl) {
    return (
      <div className="ai-page-error">
        <p>AI Agent is not configured for this workspace.</p>
        <p className="muted">
          Add your Anthropic API key in Settings to enable AI assistance.
        </p>
        <button onClick={() => router.push("/")}>Back to Dashboard</button>
      </div>
    );
  }

  return (
    <div className="ai-page">
      <header className="ai-page-header">
        <div className="ai-page-info">
          <span className="ai-page-label">AI Agent</span>
          <span className="ai-page-separator">|</span>
          <span className="ai-page-workspace">{workspace.name}</span>
        </div>
        <div className="ai-page-actions">
          <button
            className={`ai-page-action-btn ${copied ? "copied" : ""}`}
            onClick={handleCopyDockerCommand}
            title={`docker exec -it fab-${workspace.id} bash`}
          >
            {copied ? "✓ Copied" : "Docker Exec"}
          </button>
          {workspace.servers &&
            (JSON.parse(workspace.servers) as WorkspaceServer[]).map(
              (server) => (
                <a
                  key={server.name}
                  href={server.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ai-page-action-btn"
                  title={server.description || server.name}
                >
                  {server.name}
                </a>
              ),
            )}
          <button
            className={`ai-page-action-btn ${restartStatus}`}
            onClick={handleRestartServers}
            disabled={restartStatus === "restarting"}
            title={restartMessage || "Restart all servers"}
          >
            {restartStatus === "restarting" ? (
              <span className="restart-spinner" />
            ) : restartStatus === "success" ? (
              "✓ Restarted"
            ) : restartStatus === "error" ? (
              "✗ Failed"
            ) : (
              "Restart Servers"
            )}
          </button>
          <button
            className={`ai-page-action-btn ${opencodeRestartStatus}`}
            onClick={handleRestartOpenCode}
            disabled={opencodeRestartStatus === "restarting"}
            title={opencodeRestartMessage || "Restart OpenCode server"}
          >
            {opencodeRestartStatus === "restarting" ? (
              <span className="restart-spinner" />
            ) : opencodeRestartStatus === "success" ? (
              "✓ Restarted"
            ) : opencodeRestartStatus === "error" ? (
              "✗ Failed"
            ) : (
              "Restart OpenCode"
            )}
          </button>
        </div>
      </header>
      <iframe
        src={workspace.opencodeServerUrl}
        className="ai-page-iframe"
        title={`OpenCode AI Agent - ${workspace.name}`}
      />
    </div>
  );
}
