import { useState } from 'react';
import { Link } from 'react-router-dom';

// Email + password form shared by the login and register pages.
// onSubmit(email, password) resolves to an error message, or null on success.
export default function AuthForm({ title, submitLabel, onSubmit, footer, linkTo, linkLabel }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const message = await onSubmit(email, password);
    // On success the page has already navigated away.
    if (message) {
      setError(message);
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="card stack auth-card" onSubmit={handleSubmit}>
        <h1>Blast Radius</h1>
        <h2>{title}</h2>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={submitLabel === 'Log in' ? 'current-password' : 'new-password'}
            required
          />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? 'Please wait…' : submitLabel}
        </button>
        <p className="muted">
          {footer} <Link to={linkTo}>{linkLabel}</Link>
        </p>
      </form>
    </div>
  );
}
