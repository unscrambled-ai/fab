"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

// Types
export interface User {
  id: string;
  email: string;
  name: string | null;
}

export interface Repo {
  id: string;
  name: string;
  githubUrl: string;
}

export interface WorkspaceServer {
  name: string;
  description?: string;
  internalPort: number;
  externalPort: number;
  url: string;
}

export interface Workspace {
  id: string;
  name: string;
  prompt: string;
  status: string;
  model: string | null;
  repoId: string | null;
  baseBranch: string | null;
  workingBranch: string | null;
  previewUrl: string | null;
  opencodeServerUrl: string | null;
  opencodePort: number | null;
  activeSessionId: string | null;
  archivedAt: string | null;
  createdAt: string;
  repo: Repo | null;
  vmLogs: string | null;
  errorMessage: string | null;
  servers: string | null; // JSON string of WorkspaceServer[]
}

interface SessionResponse {
  session: {
    id: string;
    userId: string;
  };
  user: User;
}

// Query keys
export const queryKeys = {
  session: ["session"] as const,
  workspaces: ["workspaces"] as const,
  archivedWorkspaces: ["workspaces", "archived"] as const,
  workspace: (id: string) => ["workspace", id] as const,
  serverLogs: (workspaceId: string, serverName: string) =>
    ["serverLogs", workspaceId, serverName] as const,
  branches: (repoUrl: string) => ["branches", repoUrl] as const,
};

// Fetch helpers
async function fetchApi<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    ...options,
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: "Request failed" }));
    throw new Error(error.error || "Request failed");
  }
  return res.json();
}

// Session hook
export function useSession() {
  return useQuery({
    queryKey: queryKeys.session,
    queryFn: async () => {
      const data = await fetchApi<SessionResponse | null>(
        "/api/auth/get-session",
      );
      return data?.user ?? null;
    },
    retry: false,
  });
}

// Workspaces hooks
export function useWorkspaces() {
  return useQuery({
    queryKey: queryKeys.workspaces,
    queryFn: async () => {
      const data = await fetchApi<{ workspaces: Workspace[] }>(
        "/api/workspaces",
      );
      return data.workspaces;
    },
  });
}

export function useArchivedWorkspaces() {
  return useQuery({
    queryKey: queryKeys.archivedWorkspaces,
    queryFn: async () => {
      const data = await fetchApi<{ workspaces: Workspace[] }>(
        "/api/workspaces?archivedOnly=true",
      );
      return data.workspaces;
    },
  });
}

export function useWorkspace(
  id: string | null,
  options?: { polling?: boolean },
) {
  return useQuery({
    queryKey: queryKeys.workspace(id ?? ""),
    queryFn: async () => {
      if (!id) return null;
      const data = await fetchApi<{ workspace: Workspace }>(
        `/api/workspaces/${id}`,
      );
      return data.workspace;
    },
    enabled: !!id,
    // Only poll while workspace is in "starting" state
    refetchInterval: (query) => {
      if (!options?.polling) return false;
      const workspace = query.state.data;
      // Stop polling once workspace reaches terminal state
      if (workspace && workspace.status !== "starting") return false;
      return 2000;
    },
  });
}

// Branches hook - fetches branches for a GitHub repo
export function useBranches(repoUrl: string | null) {
  return useQuery({
    queryKey: queryKeys.branches(repoUrl ?? ""),
    queryFn: async () => {
      if (!repoUrl) return [];
      const data = await fetchApi<{ branches: string[] }>(
        `/api/github/branches?repoUrl=${encodeURIComponent(repoUrl)}`,
      );
      return data.branches;
    },
    enabled: !!repoUrl,
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });
}

// Create workspace mutation
export function useCreateWorkspace() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      prompt: string;
      repoUrl: string;
      baseBranch: string;
      model?: string;
      repoId?: string | null;
      name?: string;
      provision?: boolean;
    }) => {
      const res = await fetchApi<{ workspace: Workspace }>("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repoId: null,
          provision: true,
          ...data,
        }),
      });
      return res.workspace;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
    },
  });
}

// Archive workspace mutation
export function useArchiveWorkspace() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (workspaceId: string) => {
      await fetchApi(`/api/workspaces/${workspaceId}/archive`, {
        method: "POST",
      });
      return workspaceId;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
      queryClient.invalidateQueries({ queryKey: queryKeys.archivedWorkspaces });
    },
  });
}

// Unarchive workspace mutation
export function useUnarchiveWorkspace() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (workspaceId: string) => {
      await fetchApi(`/api/workspaces/${workspaceId}/unarchive`, {
        method: "POST",
      });
      return workspaceId;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
      queryClient.invalidateQueries({ queryKey: queryKeys.archivedWorkspaces });
    },
  });
}

// Restart servers mutation
export function useRestartServers() {
  return useMutation({
    mutationFn: async (workspaceId: string) => {
      const data = await fetchApi<{
        success: boolean;
        partialSuccess?: boolean;
        results?: Array<{ name: string; success: boolean }>;
      }>(`/api/workspaces/${workspaceId}/restart-servers`, {
        method: "POST",
      });
      return data;
    },
  });
}

// Restart OpenCode mutation
export function useRestartOpenCode() {
  return useMutation({
    mutationFn: async (workspaceId: string) => {
      const data = await fetchApi<{
        success: boolean;
        message?: string;
        error?: string;
      }>(`/api/workspaces/${workspaceId}/restart-opencode`, {
        method: "POST",
      });
      return data;
    },
  });
}

// Server logs query
export function useServerLogs(
  workspaceId: string | null,
  serverName: string | null,
) {
  return useQuery({
    queryKey: queryKeys.serverLogs(workspaceId ?? "", serverName ?? ""),
    queryFn: async () => {
      if (!workspaceId || !serverName) return null;
      const data = await fetchApi<{ logs: string }>(
        `/api/workspaces/${workspaceId}/server-logs?server=${encodeURIComponent(serverName)}&lines=200`,
      );
      return data.logs;
    },
    enabled: !!workspaceId && !!serverName,
  });
}

// Sign out mutation
export function useSignOut() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      await fetch("/api/auth/sign-out", {
        method: "POST",
        credentials: "include",
      });
    },
    onSuccess: () => {
      queryClient.clear();
    },
  });
}

// Credentials types and hooks
export interface Credential {
  id: string;
  type: string;
  label: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  expiresAt: string | null;
}

export const credentialKeys = {
  all: ["credentials"] as const,
  apiKeys: ["apiKeys"] as const,
};

export function useCredentials() {
  return useQuery({
    queryKey: credentialKeys.all,
    queryFn: async () => {
      const data = await fetchApi<{ credentials: Credential[] }>(
        "/api/credentials",
      );
      return data.credentials;
    },
  });
}

export function useApiKeys() {
  return useQuery({
    queryKey: credentialKeys.apiKeys,
    queryFn: async () => {
      const data = await fetchApi<{ keys: ApiKey[] }>("/api/keys");
      return data.keys;
    },
  });
}

export function useCreateApiKey() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (name: string) => {
      const data = await fetchApi<{ key: ApiKey & { secret: string } }>(
        "/api/keys",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        },
      );
      return data.key;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: credentialKeys.apiKeys });
    },
  });
}

export function useDeleteApiKey() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (keyId: string) => {
      await fetchApi(`/api/keys/${keyId}`, { method: "DELETE" });
      return keyId;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: credentialKeys.apiKeys });
    },
  });
}

export function useSaveCredential() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      type: string;
      value: string;
      label: string;
    }) => {
      const res = await fetchApi<{ credential: Credential }>(
        "/api/credentials",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
      );
      return res.credential;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: credentialKeys.all });
    },
  });
}

export function useDeleteCredential() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (type: string) => {
      await fetchApi(`/api/credentials/${type}`, { method: "DELETE" });
      return type;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: credentialKeys.all });
    },
  });
}
