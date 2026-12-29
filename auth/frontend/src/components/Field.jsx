export default function Field({ label, name, error, children, hint, ...input }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children || <input name={name} aria-invalid={!!error} {...input} />}
      {hint && !error && <small className="muted">{hint}</small>}
      {error && <small className="error">{error}</small>}
    </label>
  );
}

export function Alert({ type = 'error', children }) {
  if (!children) return null;
  return <div className={`alert ${type}`} role={type === 'error' ? 'alert' : 'status'}>{children}</div>;
}
