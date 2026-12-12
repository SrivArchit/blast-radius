import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { me } from '../api/auth';
import { clearToken } from '../api/client';

// App name, "Signed in as <email>" from GET /api/auth/me, and Log out.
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
      <h1>Blast Radius</h1>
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
