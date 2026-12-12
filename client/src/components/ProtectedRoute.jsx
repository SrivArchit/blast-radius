import { Navigate } from 'react-router-dom';
import { getToken } from '../api/client';

// No token -> /login. A token that is present but no longer valid (expired, or
// its user deleted) fails on the first API call with 401, and the axios
// interceptor clears it and sends the user to /login.
export default function ProtectedRoute({ children }) {
  if (!getToken()) return <Navigate to="/login" replace />;
  return children;
}
