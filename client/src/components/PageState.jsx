// The body of a page (or column) that has nothing to show yet: loading, empty, or
// failed to load. One card style for all three.
export default function PageState({ loading = false, error = false, children }) {
  const className = error ? 'card page-state page-state-error' : 'card page-state';
  return (
    <div className={className} role={error ? 'alert' : 'status'}>
      {loading && <span className="spinner" aria-hidden="true" />}
      <div className="stack">{children}</div>
    </div>
  );
}
