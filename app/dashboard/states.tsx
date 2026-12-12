export function Loading({ rows = 4 }: { rows?: number }) {
  return (
    <div className="skel" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <span key={i} />)}
    </div>
  );
}

export function Failed({ what, onRetry }: { what: string; onRetry?: () => void }) {
  return (
    <div className="state state--error" role="alert">
      <h3>Could not load {what}.</h3>
      <p>The server did not answer. It retries every few seconds on its own.</p>
      {onRetry && <button type="button" className="btn btn--card" onClick={onRetry}>Retry now</button>}
    </div>
  );
}

export function Empty({ title, body }: { title: string; body: React.ReactNode }) {
  return (
    <div className="state">
      <h3>{title}</h3>
      <p>{body}</p>
    </div>
  );
}
