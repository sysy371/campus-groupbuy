import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;

/** 비밀번호 규칙: 8~64자, 영문과 숫자를 모두 포함. 회원가입과 시연 계정(DEMO_PASSWORD)이 같은 규칙을 쓴다. */
export const PASSWORD_LENGTH = { min: 8, max: 64 };
export const hasLetterAndDigit = (password) => /[A-Za-z]/.test(password) && /\d/.test(password);

/**
 * 비밀번호를 해시한다. 사용자마다 다른 무작위 salt를 쓰기 때문에
 * 같은 비밀번호라도 저장되는 해시 값이 다르다.
 */
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt, KEY_LENGTH)).toString('hex');
  return { salt, hash };
}

/**
 * 입력한 비밀번호가 저장된 해시와 같은지 확인한다.
 * timingSafeEqual은 비교 시간이 일치 여부에 따라 달라지지 않게 한다.
 */
export async function verifyPassword(password, salt, expectedHex) {
  const actual = await scrypt(password, salt, KEY_LENGTH);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * 없는 아이디로 로그인할 때도 해시 계산 시간을 똑같이 쓴다.
 * 응답 시간 차이로 아이디가 존재하는지 알아내지 못하게 하기 위함이다.
 */
export async function spendHashTime(password) {
  await scrypt(password, 'no-such-user-salt', KEY_LENGTH);
}
