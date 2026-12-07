import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../auth.jsx';

/** 로그인이 필요한 화면. 로그인하지 않았으면 로그인 화면으로 보내고, 로그인 후 돌아오게 한다. */
export default function RequireAuth({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}
