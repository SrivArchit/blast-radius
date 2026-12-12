import { useNavigate } from 'react-router-dom';
import AuthForm from '../components/AuthForm';
import { login } from '../api/auth';
import { getErrorMessage, setToken } from '../api/client';

export default function LoginPage() {
  const navigate = useNavigate();

  async function handleLogin(email, password) {
    try {
      const { token } = await login(email, password);
      setToken(token);
      navigate('/', { replace: true });
      return null;
    } catch (err) {
      return getErrorMessage(err);
    }
  }

  return (
    <AuthForm
      title="Log in"
      submitLabel="Log in"
      onSubmit={handleLogin}
      footer="No account yet?"
      linkTo="/register"
      linkLabel="Register"
    />
  );
}
