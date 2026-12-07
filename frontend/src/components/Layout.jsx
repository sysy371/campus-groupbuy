import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '../auth.jsx';

/** 모든 화면에 공통으로 들어가는 머리글(메뉴·로그인 상태)과 본문 영역 */
export default function Layout() {
  const { user, logout, notice, clearNotice } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/');
  }

  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand">캠퍼스 공동구매</Link>
          <nav className="nav">
            <NavLink to="/" end>공구 목록</NavLink>
            {user && <NavLink to="/group-buys/new">공구 열기</NavLink>}
            {user && <NavLink to="/me">내 공구함</NavLink>}
          </nav>
          <div className="account">
            {user ? (
              <>
                <span className="account-name">{user.name}님</span>
                <button type="button" className="button button-small button-ghost" onClick={handleLogout}>로그아웃</button>
              </>
            ) : (
              <>
                <Link to="/login" className="button button-small button-ghost">로그인</Link>
                <Link to="/signup" className="button button-small">회원가입</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="container main">
        {notice && (
          <div className="message message-info" role="status">
            {notice}
            <button type="button" className="message-close" onClick={clearNotice} aria-label="닫기">×</button>
          </div>
        )}
        <Outlet />
      </main>
    </>
  );
}
