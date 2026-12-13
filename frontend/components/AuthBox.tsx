"use client";

import { FormEvent, useState } from "react";
import type { Session } from "../lib/useAuth";

export function AuthBox({ session, ready, signIn, signUp, signOut }: {
  session: Session | null;
  ready: boolean;
  signIn: (identifier: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signingIn = mode === "login";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await (signingIn ? signIn(identifier, password) : signUp(identifier, password));
      setPassword("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <div className="authbox muted" role="status">Loading account…</div>;

  if (session) {
    return (
      <div className="authbox">
        <h1 className="page-title">Your account</h1>
        <div className="auth-profile">
          <div className="auth-identity">
            <span className="avatar" aria-hidden="true">{session.user.username[0]?.toUpperCase()}</span>
            <div>
              <b>{session.user.username}</b>
              {session.user.email && session.user.email !== session.user.username && <small>{session.user.email}</small>}
            </div>
          </div>
          <button type="button" className="text-button" onClick={signOut}>Sign out</button>
        </div>
      </div>
    );
  }

  return (
    <form className="authbox authform" onSubmit={submit}>
      <div className="auth-head">
        <h1 className="page-title">{signingIn ? "Sign in" : "Create an account"}</h1>
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => {
            setMode(signingIn ? "register" : "login");
            setError("");
          }}
        >
          {signingIn ? "Sign up" : "Sign in"}
        </button>
      </div>
      <label className="form-field">
        <span>{signingIn ? "Email or username" : "Email address"}</span>
        <input
          type={signingIn ? "text" : "email"}
          autoComplete={signingIn ? "username" : "email"}
          value={identifier}
          onChange={e => setIdentifier(e.target.value)}
          autoCapitalize="none"
          spellCheck={false}
          required
        />
      </label>
      <label className="form-field">
        <span>Password</span>
        <input
          type="password"
          autoComplete={signingIn ? "current-password" : "new-password"}
          placeholder={signingIn ? undefined : "At least 8 characters"}
          value={password}
          onChange={e => setPassword(e.target.value)}
          minLength={signingIn ? undefined : 8}
          required
        />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-dark" disabled={busy}>
        {busy ? "Please wait…" : signingIn ? "Sign in" : "Create account"}
      </button>
    </form>
  );
}
