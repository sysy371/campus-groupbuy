import { Route, Routes } from 'react-router';
import Layout from './components/Layout.jsx';
import GroupBuyListPage from './pages/GroupBuyListPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SignupPage from './pages/SignupPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

/** 화면 주소와 페이지 연결 */
export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<GroupBuyListPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="signup" element={<SignupPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
