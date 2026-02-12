"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password, rememberMe: true }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.message ?? "Sign in failed");
        return;
      }

      router.push("/");
    } catch {
      setError("An error occurred");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container">
      <div className="top">
        <div>
          <div className="brand">Fab</div>
          <div className="muted">Sign in to manage workspaces</div>
        </div>
      </div>

      {error && <div className="error">{error}</div>}

      <div className="grid">
        <div className="card">
          <h2>Sign in</h2>
          <form onSubmit={handleSubmit}>
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button type="submit" disabled={loading}>
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>
          <p className="muted" style={{ marginTop: 16 }}>
            Don&apos;t have an account? <Link href="/sign-up">Create one</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
