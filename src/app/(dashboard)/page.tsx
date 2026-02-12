"use client";

import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";

import type { AIModelId } from "~/db/schema/workspaces";
import { AI_MODELS, DEFAULT_AI_MODEL } from "~/db/schema/workspaces";

import { SearchableSelect } from "../components/SearchableSelect";
import { useCreateWorkspace, useBranches } from "../hooks/useApi";

// Available repositories
const REPOS = [
  {
    url: "https://github.com/runlightyear/lightyear-private",
    label: "lightyear-private",
  },
  {
    url: "https://github.com/runlightyear/lightyear",
    label: "lightyear",
  },
  {
    url: "https://github.com/runlightyear/lightyear-demo",
    label: "lightyear-demo",
  },
];

const DEFAULT_REPO = REPOS[0].url;
const DEFAULT_BRANCH = "main";

export default function NewSessionPage() {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [repoUrl, setRepoUrl] = useState(DEFAULT_REPO);
  const [branch, setBranch] = useState(DEFAULT_BRANCH);
  const [model, setModel] = useState(DEFAULT_AI_MODEL);

  const createWorkspace = useCreateWorkspace();
  const { data: branches, isLoading: branchesLoading } = useBranches(repoUrl);

  // Reset branch to main when repo changes (if main exists in the new repo)
  useEffect(() => {
    if (branches && branches.length > 0) {
      // If current branch doesn't exist in new repo, reset to first branch (usually main)
      if (!branches.includes(branch)) {
        setBranch(branches[0]);
      }
    }
  }, [branches, branch]);

  async function handleCreateWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;

    try {
      const workspace = await createWorkspace.mutateAsync({
        prompt: prompt.trim(),
        repoUrl,
        baseBranch: branch,
        model,
      });

      setPrompt("");
      router.push(`/workspace/${workspace.id}`);
    } catch {
      // Error is handled by mutation state
    }
  }

  return (
    <div className="new-session-panel">
      <h1 className="panel-title">New session</h1>

      <form onSubmit={handleCreateWorkspace} className="prompt-form">
        {createWorkspace.isError && (
          <div className="error">
            {createWorkspace.error?.message || "Failed to create workspace"}
          </div>
        )}

        <div className="repo-branch-selectors">
          <div className="selector-group">
            <label htmlFor="repo-select">Repository</label>
            <select
              id="repo-select"
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              className="repo-select"
            >
              {REPOS.map((repo) => (
                <option key={repo.url} value={repo.url}>
                  {repo.label}
                </option>
              ))}
            </select>
          </div>

          <div className="selector-group">
            <label htmlFor="branch-select">Branch</label>
            <SearchableSelect
              id="branch-select"
              value={branch}
              onChange={setBranch}
              options={branches ?? [DEFAULT_BRANCH]}
              placeholder="Select branch..."
              loading={branchesLoading}
            />
          </div>

          <div className="selector-group">
            <label htmlFor="model-select">Model</label>
            <select
              id="model-select"
              value={model}
              onChange={(e) => setModel(e.target.value as AIModelId)}
              className="repo-select"
            >
              {AI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <textarea
          placeholder="What would you like to work on?"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (prompt.trim() && !createWorkspace.isPending) {
                handleCreateWorkspace(e);
              }
            }
          }}
          rows={3}
          autoFocus
          className="prompt-input"
        />
        <div className="prompt-footer">
          <button
            type="submit"
            disabled={createWorkspace.isPending || !prompt.trim()}
            className="start-btn"
          >
            {createWorkspace.isPending ? "Starting..." : "Start"}
          </button>
        </div>
      </form>
    </div>
  );
}
