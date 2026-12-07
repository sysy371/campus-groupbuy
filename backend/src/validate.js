import { badInput } from './errors.js';

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * 요청 본문이 JSON 객체인지, 허용한 필드만 들어 있는지 확인한다.
 * authorId, status처럼 서버가 정해야 하는 값을 클라이언트가 보내면 400으로 거부한다.
 * allowEmpty: 본문이 필요 없는 요청(마감, 취소 등)은 본문 생략을 허용한다.
 */
export function readBody(body, allowedFields, { allowEmpty = false } = {}) {
  if (body === undefined && allowEmpty) return {};
  if (!isPlainObject(body)) throw badInput('요청 본문은 JSON 객체여야 합니다.');

  const extra = Object.keys(body).filter((key) => !allowedFields.includes(key));
  if (extra.length > 0) throw badInput(`허용하지 않는 필드가 있습니다: ${extra.join(', ')}`);
  return body;
}

/** URL 경로의 ID를 양의 정수로 바꾼다. "abc", "0", "1.5"는 400. */
export function parseId(raw, label = 'ID') {
  if (typeof raw !== 'string' || !/^[1-9]\d{0,15}$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
    throw badInput(`${label} 형식이 올바르지 않습니다.`);
  }
  return Number(raw);
}

/**
 * 문자열 필드를 검사한다. 기본적으로 앞뒤 공백을 제거한 길이로 판단한다.
 * required가 false이고 값이 없으면 undefined를 돌려준다 (부분 수정용).
 */
export function stringField(body, field, { label, min, max, trim = true, required = true, pattern, patternMessage }) {
  const value = body[field];
  if (value === undefined) {
    if (required) throw badInput(`${label}: 값을 입력해 주세요.`);
    return undefined;
  }
  if (typeof value !== 'string') throw badInput(`${label}: 문자열이어야 합니다.`);

  const text = trim ? value.trim() : value;
  if (text.length < min || text.length > max) {
    throw badInput(min === 0 ? `${label}: ${max}자 이하로 입력해 주세요.` : `${label}: ${min}~${max}자로 입력해 주세요.`);
  }
  if (pattern && !pattern.test(text)) throw badInput(`${label}: ${patternMessage}`);
  return text;
}

/**
 * 정수 필드를 검사한다. "3"처럼 문자열로 온 숫자, 1.5 같은 소수는 거부한다.
 */
export function intField(body, field, { label, min, max, required = true }) {
  const value = body[field];
  if (value === undefined) {
    if (required) throw badInput(`${label}: 값을 입력해 주세요.`);
    return undefined;
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) throw badInput(`${label}: 정수여야 합니다.`);
  if (value < min || value > max) throw badInput(`${label}: ${min}~${max} 사이로 입력해 주세요.`);
  return value;
}
