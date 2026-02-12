"use client";

import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import type { Workspace } from "../hooks/useApi";
import {
  useSession,
  useWorkspaces,
  useArchivedWorkspaces,
  useSignOut,
} from "../hooks/useApi";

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

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();

  // Extract workspace ID from pathname
  const workspaceIdMatch = pathname.match(/^\/workspace\/([^/]+)/);
  const selectedWorkspaceId = workspaceIdMatch ? workspaceIdMatch[1] : null;

  // Queries
  const {
    data: user,
    isLoading: sessionLoading,
    isError: sessionError,
  } = useSession();
  const { data: workspaces = [] } = useWorkspaces();
  const { data: archivedWorkspaces = [] } = useArchivedWorkspaces();

  // Local UI state
  const [showArchived, setShowArchived] = useState(false);

  // Mutations
  const signOut = useSignOut();

  // Redirect to sign-in if not authenticated
  useEffect(() => {
    if (!sessionLoading && (sessionError || !user)) {
      router.push("/sign-in");
    }
  }, [sessionLoading, sessionError, user, router]);

  async function handleSignOut() {
    await signOut.mutateAsync();
    router.push("/sign-in");
  }

  function selectWorkspace(ws: Workspace) {
    router.push(`/workspace/${ws.id}`);
  }

  function handleNewWorkspace() {
    router.push("/");
  }

  if (sessionLoading) {
    return (
      <div className="app-layout">
        <div className="sidebar">Loading...</div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="app-layout">
      {/* Sidebar */}
      <div className="sidebar">
        <div className="sidebar-header">
          <div className="sidebar-header-left">
            <div className="sidebar-title">Fab</div>
            <div className="sidebar-subtitle">{user.name ?? user.email}</div>
          </div>
          <div className="sidebar-header-actions">
            <a href="/settings" className="icon-btn" title="Settings">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </a>
            <button
              onClick={handleSignOut}
              className="icon-btn"
              title="Sign out"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </button>
          </div>
        </div>

        <button className="new-workspace-btn" onClick={handleNewWorkspace}>
          + New workspace
        </button>

        <div className="workspace-list">
          {workspaces.map((ws) => (
            <div
              key={ws.id}
              className={`workspace-item ${selectedWorkspaceId === ws.id ? "selected" : ""}`}
              onClick={() => selectWorkspace(ws)}
              title={ws.prompt}
            >
              <span
                className="status-dot"
                style={{ background: getStatusColor(ws.status) }}
              />
              <div className="workspace-item-content">
                <span className="workspace-name">{ws.name}</span>
                <span className="workspace-time">
                  {new Date(ws.createdAt).toLocaleString()}
                </span>
              </div>
            </div>
          ))}

          {archivedWorkspaces.length > 0 && (
            <>
              <button
                className="section-toggle"
                onClick={() => setShowArchived(!showArchived)}
              >
                {showArchived ? "▼" : "▶"} Archived (
                {archivedWorkspaces.length})
              </button>

              {showArchived &&
                archivedWorkspaces.map((ws) => (
                  <div
                    key={ws.id}
                    className="workspace-item archived"
                    onClick={() => selectWorkspace(ws)}
                    title={ws.prompt}
                  >
                    <span
                      className="status-dot"
                      style={{ background: "var(--muted)" }}
                    />
                    <div className="workspace-item-content">
                      <span className="workspace-name">{ws.name}</span>
                      <span className="workspace-time">
                        {new Date(ws.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
            </>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="main-content">{children}</div>
    </div>
  );
}
