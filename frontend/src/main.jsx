import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { AuthProvider } from './auth.jsx';
import App from './App.jsx';
import './styles.css';

// useTransitions={false}: 주소 변경을 로그인 상태 변경과 같은 순서로 바로 반영한다.
// 기본값(true)이면 주소 변경만 늦게 반영되어, 내 공구함에서 로그아웃할 때 '/'로 가기 전에
// 로그인 필요 화면이 먼저 그려지고 로그인 화면으로 튕기는 문제가 있었다.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter useTransitions={false}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
