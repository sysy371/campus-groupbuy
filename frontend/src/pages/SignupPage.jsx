import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth.jsx';
import { useSubmit } from '../hooks.js';
import { ErrorMessage } from '../components/Message.jsx';
import campusTicket from '../assets/images/campus-ticket.svg';
import PageTitle from '../components/PageTitle.jsx';

/**
 * 회원가입 후 바로 로그인한다.
 * 입력 규칙은 안내만 하고, 최종 검사는 서버가 한다 (실패 이유를 그대로 보여 줌).
 */
export default function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { pending, error, submit } = useSubmit();
  const [form, setForm] = useState({ username: '', password: '', name: '' });

  async function handleSubmit(event) {
    event.preventDefault();
    const result = await submit(() => signup({ ...form, username: form.username.trim() }));
    if (result.ok) navigate(location.state?.from ?? '/', { replace: true });
  }

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  return (
    <section className="card form-narrow">
      <PageTitle>회원가입</PageTitle>
      <div className="form-head form-head-auth">
        <img src={campusTicket} alt="" className="auth-illustration" width="160" height="92" />
        <h1>회원가입</h1>
      </div>
      <form className="form" onSubmit={handleSubmit}>
        <ErrorMessage error={error} />
        <div className="field">
          <label htmlFor="username">아이디</label>
          <input id="username" autoComplete="username" value={form.username} onChange={update('username')} />
          <p className="hint">4~20자, 영문 소문자·숫자·밑줄(_)</p>
        </div>
        <div className="field">
          <label htmlFor="password">비밀번호</label>
          <input id="password" type="password" autoComplete="new-password" value={form.password} onChange={update('password')} />
          <p className="hint">8~64자, 영문과 숫자를 모두 포함</p>
        </div>
        <div className="field">
          <label htmlFor="name">이름</label>
          <input id="name" autoComplete="name" value={form.name} onChange={update('name')} />
          <p className="hint">다른 회원과 개설자에게 보이는 이름 (1~20자)</p>
        </div>
        <button className="button button-block" disabled={pending}>{pending ? '가입 중…' : '가입하기'}</button>
        <p className="form-footer">이미 계정이 있나요? <Link to="/login" state={location.state}>로그인</Link></p>
      </form>
    </section>
  );
}
