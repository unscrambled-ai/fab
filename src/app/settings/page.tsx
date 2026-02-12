"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { Credential } from "../hooks/useApi";
import {
  useSession,
  useCredentials,
  useApiKeys,
  useCreateApiKey,
  useDeleteApiKey,
  useSaveCredential,
  useDeleteCredential,
} from "../hooks/useApi";

export default function SettingsPage() {
  const router = useRouter();

  // Queries
  const {
    data: user,
    isLoading: sessionLoading,
    isError: sessionError,
  } = useSession();
  const { data: credentials = [] } = useCredentials();
  const { data: apiKeys = [] } = useApiKeys();

  // Mutations
  const createApiKey = useCreateApiKey();
  const deleteApiKey = useDeleteApiKey();
  const saveCredential = useSaveCredential();
  const deleteCredential = useDeleteCredential();

  // Local form state
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyValue, setNewKeyValue] = useState<string | null>(null);
  const [githubToken, setGithubToken] = useState("");
  const [showGithubForm, setShowGithubForm] = useState(false);
  const [anthropicKey, setAnthropicKey] = useState("");
  const [showAnthropicForm, setShowAnthropicForm] = useState(false);
  // Track which credential form has an error to prevent cross-form error display
  const [githubError, setGithubError] = useState<string | null>(null);
  const [anthropicError, setAnthropicError] = useState<string | null>(null);

  // Derived state from credentials
  const githubCredential =
    credentials.find((c: Credential) => c.type === "github_token") ?? null;
  const anthropicCredential =
    credentials.find((c: Credential) => c.type === "anthropic_api_key") ?? null;
  const hasGithubToken = !!githubCredential;
  const hasAnthropicKey = !!anthropicCredential;

  // Redirect to sign-in if not authenticated
  useEffect(() => {
    if (!sessionLoading && (sessionError || !user)) {
      router.push("/sign-in");
    }
  }, [sessionLoading, sessionError, user, router]);

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    if (!newKeyName.trim()) return;

    try {
      const key = await createApiKey.mutateAsync(newKeyName.trim());
      setNewKeyValue(key.secret);
      setNewKeyName("");
    } catch {
      // Error handled by mutation state
    }
  }

  async function handleDeleteKey(keyId: string) {
    try {
      await deleteApiKey.mutateAsync(keyId);
    } catch {
      // Error handled by mutation state
    }
  }

  async function handleSaveGithubToken(e: React.FormEvent) {
    e.preventDefault();
    if (!githubToken.trim()) return;

    setGithubError(null);
    try {
      await saveCredential.mutateAsync({
        type: "github_token",
        value: githubToken.trim(),
        label: "GitHub Personal Access Token",
      });
      setGithubToken("");
      setShowGithubForm(false);
    } catch (err) {
      setGithubError(
        err instanceof Error ? err.message : "Failed to save GitHub token",
      );
    }
  }

  async function handleDeleteGithubToken() {
    try {
      await deleteCredential.mutateAsync("github_token");
    } catch {
      // Error handled by mutation state
    }
  }

  async function handleSaveAnthropicKey(e: React.FormEvent) {
    e.preventDefault();
    if (!anthropicKey.trim()) return;

    setAnthropicError(null);
    try {
      await saveCredential.mutateAsync({
        type: "anthropic_api_key",
        value: anthropicKey.trim(),
        label: "Anthropic API Key",
      });
      setAnthropicKey("");
      setShowAnthropicForm(false);
    } catch (err) {
      setAnthropicError(
        err instanceof Error ? err.message : "Failed to save Anthropic API key",
      );
    }
  }

  async function handleDeleteAnthropicKey() {
    try {
      await deleteCredential.mutateAsync("anthropic_api_key");
    } catch {
      // Error handled by mutation state
    }
  }

  if (sessionLoading) {
    return (
      <div className="settings-layout">
        <div className="settings-container">Loading...</div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  const githubLoading = saveCredential.isPending || deleteCredential.isPending;
  const anthropicLoading =
    saveCredential.isPending || deleteCredential.isPending;

  return (
    <div className="settings-layout">
      <div className="settings-container">
        <div className="settings-header">
          <a href="/" className="back-link">
            ← Back
          </a>
          <h1>Settings</h1>
        </div>

        <section className="settings-section">
          <h2>Account</h2>
          <div className="settings-card">
            <div className="setting-row">
              <span className="setting-label">Email</span>
              <span className="setting-value">{user.email}</span>
            </div>
            {user.name && (
              <div className="setting-row">
                <span className="setting-label">Name</span>
                <span className="setting-value">{user.name}</span>
              </div>
            )}
          </div>
        </section>

        <section className="settings-section">
          <h2>GitHub</h2>
          <div className="settings-card">
            <p className="setting-description">
              A GitHub Personal Access Token is required to clone private
              repositories and create pull requests.
            </p>

            {hasGithubToken && !showGithubForm ? (
              <div className="credential-status">
                <div className="credential-info">
                  <span className="credential-label">
                    {githubCredential?.label || "GitHub Token"}
                  </span>
                  <span className="credential-meta">
                    Updated{" "}
                    {githubCredential?.updatedAt
                      ? new Date(
                          githubCredential.updatedAt,
                        ).toLocaleDateString()
                      : "recently"}
                  </span>
                </div>
                <div className="credential-actions">
                  <button
                    onClick={() => setShowGithubForm(true)}
                    className="update-btn"
                    disabled={githubLoading}
                  >
                    Update
                  </button>
                  <button
                    onClick={handleDeleteGithubToken}
                    className="delete-key-btn"
                    disabled={githubLoading}
                  >
                    {deleteCredential.isPending ? "..." : "Remove"}
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSaveGithubToken}
                className="create-key-form"
              >
                {githubError && <div className="error">{githubError}</div>}
                <input
                  type="password"
                  placeholder="ghp_xxxxxxxxxxxx"
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  className="key-name-input"
                />
                <button
                  type="submit"
                  disabled={saveCredential.isPending || !githubToken.trim()}
                >
                  {saveCredential.isPending ? "Saving..." : "Save Token"}
                </button>
              </form>
            )}

            <p className="setting-hint">
              Create a token at{" "}
              <a
                href="https://github.com/settings/tokens"
                target="_blank"
                rel="noreferrer"
              >
                github.com/settings/tokens
              </a>{" "}
              with <code>repo</code> scope.
            </p>
          </div>
        </section>

        <section className="settings-section">
          <h2>AI Agent (Anthropic)</h2>
          <div className="settings-card">
            <p className="setting-description">
              An Anthropic API key is required to use the AI coding agent in
              your workspaces.
            </p>

            {hasAnthropicKey && !showAnthropicForm ? (
              <div className="credential-status">
                <div className="credential-info">
                  <span className="credential-label">
                    {anthropicCredential?.label || "Anthropic API Key"}
                  </span>
                  <span className="credential-meta">
                    Updated{" "}
                    {anthropicCredential?.updatedAt
                      ? new Date(
                          anthropicCredential.updatedAt,
                        ).toLocaleDateString()
                      : "recently"}
                  </span>
                </div>
                <div className="credential-actions">
                  <button
                    onClick={() => setShowAnthropicForm(true)}
                    className="update-btn"
                    disabled={anthropicLoading}
                  >
                    Update
                  </button>
                  <button
                    onClick={handleDeleteAnthropicKey}
                    className="delete-key-btn"
                    disabled={anthropicLoading}
                  >
                    {deleteCredential.isPending ? "..." : "Remove"}
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSaveAnthropicKey}
                className="create-key-form"
              >
                {anthropicError && (
                  <div className="error">{anthropicError}</div>
                )}
                <input
                  type="password"
                  placeholder="sk-ant-xxxxxxxxxxxx"
                  value={anthropicKey}
                  onChange={(e) => setAnthropicKey(e.target.value)}
                  className="key-name-input"
                />
                <button
                  type="submit"
                  disabled={saveCredential.isPending || !anthropicKey.trim()}
                >
                  {saveCredential.isPending ? "Saving..." : "Save Key"}
                </button>
              </form>
            )}

            <p className="setting-hint">
              Get your API key at{" "}
              <a
                href="https://console.anthropic.com/settings/keys"
                target="_blank"
                rel="noreferrer"
              >
                console.anthropic.com
              </a>
              . This key will be securely stored and used by the AI agent.
            </p>
          </div>
        </section>

        <section className="settings-section">
          <h2>API Keys</h2>
          <div className="settings-card">
            {newKeyValue && (
              <div className="new-key-alert">
                <p>
                  <strong>Save this key now!</strong> You won&apos;t be able to
                  see it again.
                </p>
                <code className="key-value">{newKeyValue}</code>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(newKeyValue);
                  }}
                  className="copy-btn"
                >
                  Copy
                </button>
                <button
                  onClick={() => setNewKeyValue(null)}
                  className="dismiss-btn"
                >
                  Dismiss
                </button>
              </div>
            )}

            <form onSubmit={handleCreateKey} className="create-key-form">
              {createApiKey.isError && (
                <div className="error">
                  {createApiKey.error?.message || "Failed to create API key"}
                </div>
              )}
              <input
                type="text"
                placeholder="Key name (e.g., Development)"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                className="key-name-input"
              />
              <button
                type="submit"
                disabled={createApiKey.isPending || !newKeyName.trim()}
              >
                {createApiKey.isPending ? "Creating..." : "Create Key"}
              </button>
            </form>

            {apiKeys.length > 0 && (
              <div className="keys-list">
                {apiKeys.map((key) => (
                  <div key={key.id} className="key-row">
                    <div className="key-info">
                      <span className="key-name">{key.name}</span>
                      <span className="key-prefix">{key.keyPrefix}...</span>
                    </div>
                    <button
                      onClick={() => handleDeleteKey(key.id)}
                      className="delete-key-btn"
                      disabled={deleteApiKey.isPending}
                    >
                      {deleteApiKey.isPending &&
                      deleteApiKey.variables === key.id
                        ? "..."
                        : "Revoke"}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {apiKeys.length === 0 && !newKeyValue && (
              <p className="no-keys">No API keys yet.</p>
            )}

            <p className="setting-hint">
              Use with CLI:{" "}
              <code>pnpm fab create &quot;prompt&quot; --api-key YOUR_KEY</code>
              <br />
              Or set <code>FAB_API_KEY</code> environment variable.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
