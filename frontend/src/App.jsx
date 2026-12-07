import { Route, Routes } from 'react-router';
import Layout from './components/Layout.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

/** 화면 주소와 페이지 연결 */
export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<p>공구 목록 (준비 중)</p>} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
