import { Router } from 'express';
import { hashPassword, verifyPassword, spendHashTime, PASSWORD_LENGTH, hasLetterAndDigit } from '../auth/password.js';
import { issueToken } from '../auth/tokens.js';
import { isUniqueViolation } from '../db.js';
import { conflict, badInput, unauthorized } from '../errors.js';
import { readBody, stringField } from '../validate.js';

const USERNAME_RULE = { label: '아이디', min: 4, max: 20, pattern: /^[a-z0-9_]+$/, patternMessage: '영소문자, 숫자, _만 사용할 수 있습니다.' };
const PASSWORD_RULE = { label: '비밀번호', ...PASSWORD_LENGTH, trim: false };
const NAME_RULE = { label: '이름', min: 1, max: 20 };

export const publicUser = (user) => ({ id: user.id, username: user.username, name: user.name });

export function authRouter({ db, jwtSecret, jwtTtlSeconds }) {
  const router = Router();
  const findByUsername = db.prepare('SELECT * FROM users WHERE username = ?');
  const insertUser = db.prepare('INSERT INTO users (username, name, salt, password_hash) VALUES (?, ?, ?, ?)');

  // 회원가입: 비밀번호는 salt와 scrypt 해시로만 저장한다.
  router.post('/signup', async (req, res) => {
    const body = readBody(req.body, ['username', 'password', 'name']);
    const username = stringField(body, 'username', USERNAME_RULE);
    const password = stringField(body, 'password', PASSWORD_RULE);
    const name = stringField(body, 'name', NAME_RULE);
    if (!hasLetterAndDigit(password)) {
      throw badInput('비밀번호: 영문과 숫자를 모두 포함해야 합니다.');
    }

    if (findByUsername.get(username)) throw conflict('USERNAME_TAKEN', '이미 사용 중인 아이디입니다.');

    const { salt, hash } = await hashPassword(password);
    let result;
    try {
      result = insertUser.run(username, name, salt, hash);
    } catch (error) {
      // 해시를 계산하는 사이에 같은 아이디가 먼저 가입한 경우: UNIQUE 제약이 막는다.
      if (isUniqueViolation(error)) throw conflict('USERNAME_TAKEN', '이미 사용 중인 아이디입니다.');
      throw error;
    }

    res.status(201).json(publicUser({ id: Number(result.lastInsertRowid), username, name }));
  });

  // 로그인: 아이디가 없을 때와 비밀번호가 틀렸을 때 같은 응답을 돌려준다.
  router.post('/login', async (req, res) => {
    const body = readBody(req.body, ['username', 'password']);
    const username = stringField(body, 'username', { label: '아이디', min: 1, max: 100 });
    const password = stringField(body, 'password', { label: '비밀번호', min: 1, max: 200, trim: false });

    const user = findByUsername.get(username);
    let valid = false;
    if (user) valid = await verifyPassword(password, user.salt, user.password_hash);
    else await spendHashTime(password);
    if (!valid) throw unauthorized('INVALID_CREDENTIALS', '아이디 또는 비밀번호가 올바르지 않습니다.');

    res.json({
      accessToken: issueToken(user.id, { secret: jwtSecret, ttlSeconds: jwtTtlSeconds }),
      tokenType: 'Bearer',
      expiresIn: jwtTtlSeconds,
      user: publicUser(user)
    });
  });

  return router;
}
