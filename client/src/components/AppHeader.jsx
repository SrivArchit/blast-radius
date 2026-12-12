import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { me } from '../api/auth';
import { clearToken } from '../api/client';

// Every protected page. "end" on "/" so Architecture is not active on every path;
// Incidents has no "end", so it stays active on /incidents/:id too.
const NAV_LINKS = [
  { to: '/', label: 'Architecture', end: true },
  { to: '/incidents', label: 'Incidents' },
  { to: '/analytics', label: 'Analytics' },
];

// App name, navigation, "Signed in as <email>" from GET /api/auth/me, and Log out.
// A stale token (expired, or its user deleted by a reseed) gets 401 here, and the
// axios interceptor sends the user to /login.
export default function AppHeader() {
  const navigate = useNavigate();
  const [email, setEmail] = useState(null);
  const [meFailed, setMeFailed] = useState(false);

  useEffect(() => {
    let active = true;
    me()
      .then((data) => active && setEmail(data.user.email))
      .catch(() => active && setMeFailed(true));
    return () => {
      active = false;
    };
  }, []);

  function logout() {
    clearToken();
    navigate('/login', { replace: true });
  }

  return (
    <header className="app-header">
      <div className="header-left">
        <h1>Blast Radius</h1>
        <nav className="main-nav">
          {NAV_LINKS.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end}>
              {link.label}
            </NavLink>
          ))}
        </nav>
      </div>
      <div className="header-right">
        {email && (
          <span>
            Signed in as <strong>{email}</strong>
          </span>
        )}
        {!email && meFailed && <span>Signed in</span>}
        <button type="button" onClick={logout}>
          Log out
        </button>
      </div>
    </header>
  );
}
