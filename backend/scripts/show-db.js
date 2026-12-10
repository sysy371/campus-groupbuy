// DB에 저장된 공구와 참여 기록을 그대로 보여 준다. 읽기 전용으로 열어 아무것도 바꾸지 않는다.
//
//   npm run db:show              공구 전체 요약
//   npm run db:show 6            6번 공구와 그 참여 기록
//   docker exec campus-groupbuy node scripts/show-db.js 6     (Docker 컨테이너 안에서)
//
// 화면·API를 거치지 않고 테이블 값을 직접 읽으므로, 마감 같은 작업 전후에 실행하면
// 공구 상태(group_buys)와 참여 상태(participations)가 함께 바뀌었는지 확인할 수 있다.
// 마지막 줄에서 "신청 수량 = 취소되지 않은 참여 수량의 합"이 지켜지는지도 검사한다.
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

// DB 위치는 서버와 같은 규칙 (config.js): DB_PATH가 없으면 backend/data/app.sqlite
const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dbPath = resolve(process.env.DB_PATH || resolve(backendRoot, 'data', 'app.sqlite'));

// 취소(CANCELLED)를 뺀 참여 수량의 합. 서버는 이 값과 reserved_quantity를 항상 같게 유지한다.
const ACTIVE_SUM = "COALESCE(SUM(CASE WHEN p.status <> 'CANCELLED' THEN p.quantity END), 0)";

const arg = process.argv[2];
if (arg !== undefined && !/^[1-9]\d*$/.test(arg)) fail(`공구 번호는 1 이상의 정수로 적어 주세요: ${arg}`);
if (!existsSync(dbPath)) fail(`DB 파일이 없습니다: ${dbPath}\n서버를 한 번 실행하면 만들어집니다.`);

const db = new DatabaseSync(dbPath, { readOnly: true });
try {
  if (arg === undefined) showAll();
  else showOne(Number(arg));
} finally {
  db.close();
}

function showAll() {
  const rows = db.prepare(`
    SELECT g.id, g.title, g.status, g.reserved_quantity, g.target_quantity, g.max_quantity,
           ${ACTIVE_SUM} AS active_sum, COUNT(p.id) AS participation_rows
      FROM group_buys g LEFT JOIN participations p ON p.group_buy_id = g.id
     GROUP BY g.id ORDER BY g.id`).all();

  console.log(`DB: ${dbPath}\n`);
  console.log('[group_buys] 공구 전체');
  printTable(
    ['id', 'title', 'status', 'reserved_quantity', 'target', 'max', '참여 기록', '참여 합계(취소 제외)'],
    rows.map((g) => [g.id, cut(g.title, 24), g.status, g.reserved_quantity, g.target_quantity, g.max_quantity,
      `${g.participation_rows}건`, g.active_sum])
  );
  const broken = rows.filter((g) => g.reserved_quantity !== g.active_sum);
  console.log();
  console.log(broken.length === 0
    ? `검사: 공구 ${rows.length}건 모두 reserved_quantity = 취소되지 않은 참여 수량 합계 (일치)`
    : `검사: 불일치 ${broken.map((g) => `${g.id}번(${g.reserved_quantity} ≠ ${g.active_sum})`).join(', ')}`);
  console.log('한 공구의 참여 기록까지 보려면 같은 명령 끝에 공구 번호를 붙이세요 (예: 6).');
}

function showOne(id) {
  const g = db.prepare(`
    SELECT g.*, u.name AS owner_name, u.username AS owner_username
      FROM group_buys g JOIN users u ON u.id = g.owner_id
     WHERE g.id = ?`).get(id);
  if (!g) fail(`${id}번 공구가 DB에 없습니다.`);

  const participations = db.prepare(`
    SELECT p.id, u.name, u.username, p.quantity, p.status, p.created_at, p.updated_at
      FROM participations p JOIN users u ON u.id = p.user_id
     WHERE p.group_buy_id = ? ORDER BY p.id`).all(id);
  const activeSum = participations.filter((p) => p.status !== 'CANCELLED').reduce((sum, p) => sum + p.quantity, 0);

  console.log(`DB: ${dbPath}\n`);
  console.log(`[group_buys] ${id}번 공구`);
  printTable(['column', 'value'], [
    ['title', g.title],
    ['owner', `${g.owner_name} (${g.owner_username})`],
    ['status', g.status],
    ['unit_price', g.unit_price],
    ['target_quantity', g.target_quantity],
    ['max_quantity', g.max_quantity],
    ['max_per_user', g.max_per_user],
    ['reserved_quantity', g.reserved_quantity],
    ['created_at', g.created_at],
    ['updated_at', g.updated_at],
    ['closed_at', g.closed_at ?? '(없음)']
  ]);

  console.log(`\n[participations] ${id}번 공구의 참여 기록 ${participations.length}건`);
  if (participations.length === 0) console.log('(없음)');
  else {
    printTable(
      ['id', 'user', 'quantity', 'status', 'created_at', 'updated_at'],
      participations.map((p) => [p.id, `${p.name} (${p.username})`, p.quantity, p.status, p.created_at, p.updated_at])
    );
  }

  console.log();
  console.log(`검사: reserved_quantity ${g.reserved_quantity} ${g.reserved_quantity === activeSum ? '=' : '≠'} `
    + `취소되지 않은 참여 수량 합계 ${activeSum} (${g.reserved_quantity === activeSum ? '일치' : '불일치'})`);
}

// ── 터미널 표 출력 (한글은 두 칸 너비로 계산해 줄을 맞춘다) ──

function printTable(headers, rows) {
  const cells = [headers, ...rows].map((row) => row.map(String));
  const widths = headers.map((_, i) => Math.max(...cells.map((row) => textWidth(row[i]))));
  const line = (row) => row.map((cell, i) => cell + ' '.repeat(widths[i] - textWidth(cell))).join('  ').trimEnd();
  console.log(line(cells[0]));
  console.log(widths.map((w) => '-'.repeat(w)).join('  '));
  for (const row of cells.slice(1)) console.log(line(row));
}

function isWide(ch) {
  return /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch);
}

function textWidth(text) {
  let width = 0;
  for (const ch of text) width += isWide(ch) ? 2 : 1;
  return width;
}

/** 표가 너무 넓어지지 않게 긴 제목을 자른다 */
function cut(text, maxWidth) {
  if (textWidth(text) <= maxWidth) return text;
  let out = '';
  let width = 0;
  for (const ch of text) {
    const w = isWide(ch) ? 2 : 1;
    if (width + w > maxWidth - 2) return `${out}..`;
    out += ch;
    width += w;
  }
  return out;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
