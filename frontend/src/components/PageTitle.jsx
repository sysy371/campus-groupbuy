const SITE_NAME = '캠퍼스 공동구매';

/**
 * 브라우저 탭 제목 ("라면 5개입 묶음 · 캠퍼스 공동구매").
 * React 19는 어느 컴포넌트에서 그린 <title>이든 문서 <head>로 옮겨 주고, 화면을 떠나면 지운다.
 * children은 글자 하나로 넘긴다. 없으면 사이트 이름만 쓴다.
 */
export default function PageTitle({ children }) {
  return <title>{children ? `${children} · ${SITE_NAME}` : SITE_NAME}</title>;
}
