import { Link } from 'react-router';
import EmptyState from '../components/EmptyState.jsx';
import notFound from '../assets/images/not-found.svg';
import PageTitle from '../components/PageTitle.jsx';

export default function NotFoundPage() {
  return (
    <EmptyState image={notFound}>
      <PageTitle>페이지를 찾을 수 없음</PageTitle>
      <h1>페이지를 찾을 수 없습니다</h1>
      <p>주소를 다시 확인해 주세요.</p>
      <Link to="/" className="button">공구 목록으로</Link>
    </EmptyState>
  );
}
