import { useNavigate } from 'react-router-dom';
import AuthForm from '../components/AuthForm';
import { register } from '../api/auth';
import { getErrorMessage, setToken } from '../api/client';

export default function RegisterPage() {
  const navigate = useNavigate();

  async function handleRegister(email, password) {
    try {
      const { token } = await register(email, password);
      setToken(token);
      navigate('/', { replace: true });
      return null;
    } catch (err) {
      return getErrorMessage(err);
    }
  }

  return (
    <AuthForm
      title="Create an account"
      submitLabel="Register"
      onSubmit={handleRegister}
      footer="Already registered?"
      linkTo="/login"
      linkLabel="Log in"
    />
  );
}
