/*
 * 서버 API 호출.
 * 주소는 항상 같은 사이트의 /api로 보낸다. 배포 환경에서는 Express가 화면과 API를 한 주소에서
 * 함께 제공하므로, 브라우저는 localhost가 아니라 접속한 배포 주소의 API를 부른다.
 */

const AUTH_KEY = 'campus-groupbuy.auth';

/** 서버가 보낸 { code, message } 오류. message는 그대로 화면에 보여 준다. */
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// ── 로그인 정보 저장 (새로고침해도 로그인이 유지되도록 localStorage 사용) ──

export function loadAuth() {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY));
  } catch {
    return null;
  }
}

export function saveAuth(auth) {
  localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
}

export function clearAuth() {
  localStorage.removeItem(AUTH_KEY);
}

// 토큰이 만료되거나 잘못되어 401을 받았을 때 부를 함수 (AuthProvider가 등록)
let onUnauthorized = null;
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

/**
 * API를 호출하고 응답 본문(JSON)을 돌려준다. 실패하면 ApiError를 던진다.
 * 저장된 토큰이 있으면 Authorization 헤더에 붙인다.
 */
export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = loadAuth()?.token;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
  }

  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const error = new ApiError(
      response.status,
      data?.code ?? 'UNKNOWN_ERROR',
      data?.message ?? '요청을 처리하지 못했습니다.'
    );
    // 토큰을 보냈는데 401이면 로그인이 만료된 것이다. (로그인 실패 401은 토큰 없이 보내므로 해당 없음)
    if (response.status === 401 && token) onUnauthorized?.(error);
    throw error;
  }
  return data;
}
