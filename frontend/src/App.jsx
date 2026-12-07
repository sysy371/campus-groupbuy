import { Route, Routes } from 'react-router';
import Layout from './components/Layout.jsx';
import RequireAuth from './components/RequireAuth.jsx';
import GroupBuyListPage from './pages/GroupBuyListPage.jsx';
import GroupBuyDetailPage from './pages/GroupBuyDetailPage.jsx';
import NewGroupBuyPage from './pages/NewGroupBuyPage.jsx';
import EditGroupBuyPage from './pages/EditGroupBuyPage.jsx';
import MyPage from './pages/MyPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SignupPage from './pages/SignupPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

/** 화면 주소와 페이지 연결 */
export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<GroupBuyListPage />} />
        <Route path="group-buys/new" element={<RequireAuth><NewGroupBuyPage /></RequireAuth>} />
        <Route path="group-buys/:id" element={<GroupBuyDetailPage />} />
        <Route path="group-buys/:id/edit" element={<RequireAuth><EditGroupBuyPage /></RequireAuth>} />
        <Route path="me" element={<RequireAuth><MyPage /></RequireAuth>} />
        <Route path="login" element={<LoginPage />} />
        <Route path="signup" element={<SignupPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
