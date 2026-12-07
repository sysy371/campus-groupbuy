import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

/**
 * GET 요청으로 화면 데이터를 불러온다.
 * key가 바뀌면(예: 로그인한 사용자가 바뀜) 다시 불러오고, reload()로도 다시 불러올 수 있다.
 * 다시 불러오는 동안에는 이전 데이터를 그대로 보여 준다.
 */
export function useApiData(path, key = null) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true; // 응답이 오기 전에 화면을 떠나면 결과를 버린다.
    setState((prev) => ({ ...prev, loading: true }));
    api(path)
      .then((data) => active && setState({ data, error: null, loading: false }))
      .catch((error) => active && setState({ data: null, error, loading: false }));
    return () => { active = false; };
  }, [path, key, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}

/**
 * 버튼·폼으로 보내는 변경 요청을 처리한다.
 * 처리 중에는 같은 요청을 다시 보내지 않는다 (버튼 연타 방지). 서버도 중복을 막지만,
 * 화면에서도 불필요한 요청을 줄인다. 실패하면 서버가 보낸 이유를 error에 담는다.
 */
export function useSubmit() {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  const submit = useCallback(async (action) => {
    if (busy.current) return { ok: false };
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      return { ok: true, data: await action() };
    } catch (e) {
      setError(e);
      return { ok: false };
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, []);

  return { pending, error, submit, clearError: useCallback(() => setError(null), []) };
}
