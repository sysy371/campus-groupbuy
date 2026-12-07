import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth.jsx';
import { useSubmit } from '../hooks.js';
import { ErrorMessage } from '../components/Message.jsx';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { pending, error, submit } = useSubmit();
  const [form, setForm] = useState({ username: '', password: '' });

  // 로그인이 필요한 화면에서 넘어왔으면 로그인 후 그 화면으로 돌아간다.
  const from = location.state?.from ?? '/';

  async function handleSubmit(event) {
    event.preventDefault();
    const result = await submit(() => login(form.username.trim(), form.password));
    if (result.ok) navigate(from, { replace: true });
  }

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  return (
    <section className="card form-narrow">
      <h1>로그인</h1>
      <form className="form" onSubmit={handleSubmit}>
        <ErrorMessage error={error} />
        <div className="field">
          <label htmlFor="username">아이디</label>
          <input id="username" autoComplete="username" value={form.username} onChange={update('username')} />
        </div>
        <div className="field">
          <label htmlFor="password">비밀번호</label>
          <input id="password" type="password" autoComplete="current-password" value={form.password} onChange={update('password')} />
        </div>
        <button className="button" disabled={pending}>{pending ? '로그인 중…' : '로그인'}</button>
        <p className="hint">계정이 없나요? <Link to="/signup" state={location.state}>회원가입</Link></p>
      </form>
    </section>
  );
}
