import { useCallback, useEffect, useState } from "react";
import type { AuthState, ProjectSnapshot, ProjectState } from "../../shared/types";

const POLL_MS = 60_000;

export function App() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  useEffect(() => {
    window.workspace.auth.get().then((r) => r.ok && setAuth(r.value));
    return window.workspace.auth.onChange(setAuth);
  }, []);

  if (!auth) return <div className="center muted">Starting…</div>;
  if (auth.status !== "signed-in") return <SignIn auth={auth} />;
  return <Workspace user={auth.user} />;
}

function SignIn({ auth }: { auth: Exclude<AuthState, { status: "signed-in" }> }) {
  return (
    <div className="center">
      <div className="panel signin">
        <h1>Claude Team Workspace</h1>
        {auth.status === "not-configured" && <p className="error">{auth.message}</p>}
        {auth.status === "signed-out" && (
          <>
            <p>Sign in with your GitHub account to open the team project.</p>
            {auth.message && <p className="error">{auth.message}</p>}
            <button className="primary" onClick={() => window.workspace.auth.start()}>
              Sign in with GitHub
            </button>
          </>
        )}
        {auth.status === "waiting-for-approval" && (
          <>
            <p>Enter this code on GitHub to approve the sign-in:</p>
            <div className="code">{auth.prompt.userCode}</div>
            <div className="row">
              <button className="primary" onClick={() => window.workspace.openGitHub(auth.prompt.verificationUri)}>
                Open GitHub
              </button>
              <button onClick={() => navigator.clipboard.writeText(auth.prompt.userCode)}>Copy code</button>
              <button onClick={() => window.workspace.auth.cancel()}>Cancel</button>
            </div>
            <p className="muted small">Waiting for approval. This window updates by itself.</p>
          </>
        )}
      </div>
    </div>
  );
}

function Workspace({ user }: { user: { login: string; name: string | null; avatarUrl: string } }) {
  const [snap, setSnap] = useState<ProjectSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [local, setLocal] = useState<ProjectState>({ status: "idle" });

  const refresh = useCallback(async () => {
    setLoading(true);
    const r = await window.workspace.project.snapshot();
    setLoading(false);
    if (r.ok) {
      setSnap(r.value);
      setError(null);
    } else setError(r.error);
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, POLL_MS);
    window.workspace.project.get().then((r) => r.ok && setLocal(r.value));
    const off = window.workspace.project.onChange(setLocal);
    return () => {
      clearInterval(t);
      off();
    };
  }, [refresh]);

  const busy = local.status === "cloning" || local.status === "fetching";

  return (
    <div className="layout">
      <header className="toolbar">
        <strong>{snap ? `${snap.repo.owner}/${snap.repo.name}` : "Loading project…"}</strong>
        <span className="muted small">{snap ? `Updated ${time(snap.fetchedAt)}` : ""}</span>
        <span className="spacer" />
        <button onClick={refresh} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
        <span className="user">
          <img src={user.avatarUrl} alt="" /> {user.name ?? user.login}
        </span>
        <button onClick={() => window.workspace.auth.signOut()}>Sign out</button>
      </header>

      {error && <div className="banner error">{error}</div>}

      <aside className="sidebar">
        <h2>Branches</h2>
        {!snap && !error && <p className="muted">Loading…</p>}
        {snap?.branches.length === 0 && <p className="muted">No branches yet.</p>}
        <ul className="list">
          {snap?.branches
            .slice()
            .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || (b.lastCommit?.date ?? "").localeCompare(a.lastCommit?.date ?? ""))
            .map((b) => (
              <li key={b.name}>
                <div>
                  <strong>{b.name}</strong> {b.isDefault && <span className="badge">approved version</span>}
                </div>
                {b.lastCommit && (
                  <div className="muted small">
                    {b.lastCommit.author} · {time(b.lastCommit.date)} · {b.lastCommit.message}
                  </div>
                )}
              </li>
            ))}
        </ul>
      </aside>

      <main className="main">
        <section className="panel">
          <h2>This Mac</h2>
          <p className="small">
            {local.status === "idle" && "The project isn't downloaded to this Mac yet."}
            {busy && "message" in local && local.message}
            {local.status === "ready" && (
              <>
                Downloaded to <code>{local.localPath}</code>, checked {time(local.lastFetchedAt)}.
              </>
            )}
            {local.status === "error" && <span className="error">{local.message}</span>}
          </p>
          <button className="primary" disabled={busy} onClick={() => window.workspace.project.sync()}>
            {local.status === "idle" ? "Download project" : "Check for updates"}
          </button>
          <p className="muted small">Live previews of each branch come in the next stage.</p>
        </section>

        <section className="panel">
          <h2>Recent changes on {snap?.repo.defaultBranch ?? "main"}</h2>
          <ul className="list">
            {snap?.commits.map((c) => (
              <li key={c.sha}>
                <div>{c.message}</div>
                <div className="muted small">
                  {c.author} · {time(c.date)} · <a onClick={() => window.workspace.openGitHub(c.url)}>{c.shortSha}</a>
                </div>
              </li>
            ))}
            {snap?.commits.length === 0 && <li className="muted">No changes yet.</li>}
          </ul>
        </section>
      </main>

      <aside className="sidebar right">
        <h2>Merge requests</h2>
        <ul className="list">
          {snap?.pullRequests.map((p) => (
            <li key={p.number}>
              <div>
                <a onClick={() => window.workspace.openGitHub(p.url)}>{p.title}</a>
              </div>
              <div className="muted small">
                <span className={`badge ${p.state}`}>{p.draft ? "draft" : p.state}</span> {p.sourceBranch} → {p.targetBranch} · {p.author} ·{" "}
                {time(p.updatedAt)}
              </div>
            </li>
          ))}
          {snap?.pullRequests.length === 0 && <li className="muted">No merge requests yet.</li>}
        </ul>
      </aside>
    </div>
  );
}

const time = (iso: string) => (iso ? new Date(iso).toLocaleString() : "");
