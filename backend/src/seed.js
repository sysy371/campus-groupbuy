import { transaction } from './db.js';
import { hashPassword } from './auth/password.js';
import { createGroupBuyService } from './services/groupBuys.service.js';
import { createParticipationService } from './services/participations.service.js';

/** 시연 계정. 비밀번호는 저장소에 두지 않고 DEMO_PASSWORD 환경변수로 받는다. */
export const DEMO_USERS = [
  { username: 'demo1', name: '김민지' },
  { username: 'demo2', name: '이준호' },
  { username: 'demo3', name: '박서연' },
  { username: 'demo4', name: '최도윤' }
];

const PICKUP_NOTE = '수령: 학생회관 1층 로비, 마감 후 평일 12~13시.';

/**
 * 빈 DB에 시연 데이터를 넣는다.
 * 공구는 개설만 하고 상태를 직접 바꾸지 않는다. 화면에서 하는 것과 같은 서비스 함수(참여·마감·취소·수령)를
 * 차례로 불러 각 상태까지 진행시키므로, 시연 데이터도 업무 규칙과 불변식을 그대로 지킨다.
 *
 * 회원이 한 명이라도 있으면 아무것도 하지 않고 null을 돌려준다 (다시 실행해도 데이터가 겹치지 않는다).
 * 전체를 트랜잭션 하나로 묶어, 중간에 실패하면 아무것도 남기지 않는다.
 */
export async function seedDemoData(db, { password }) {
  const hasUsers = () => db.prepare('SELECT EXISTS (SELECT 1 FROM users) AS found').get().found === 1;
  if (hasUsers()) return null;

  // scrypt 해시는 비동기라서 트랜잭션 밖에서 미리 계산한다. 계정마다 salt가 다르다.
  const passwordRecords = await Promise.all(DEMO_USERS.map(() => hashPassword(password)));

  const groupBuys = createGroupBuyService(db);
  const participations = createParticipationService(db, { groupBuys });
  const insertUser = db.prepare('INSERT INTO users (username, name, salt, password_hash) VALUES (?, ?, ?, ?)');

  return transaction(db, () => {
    if (hasUsers()) return null; // 해시를 계산하는 사이에 누가 먼저 가입한 경우

    const [minji, junho, seoyeon, doyoon] = DEMO_USERS.map(({ username, name }, i) => {
      const { salt, hash } = passwordRecords[i];
      return { id: Number(insertUser.run(username, name, salt, hash).lastInsertRowid), username, name };
    });
    const join = (user, groupBuy, quantity) => participations.join(user, groupBuy.id, quantity).participation;

    // 목록은 최근에 연 공구가 위에 오므로, 끝난 공구부터 열고 모집 중인 공구를 나중에 연다.

    // 완료: 목표를 채워 마감하고, 두 참여자 모두 받아 갔다.
    const water = groupBuys.create(seoyeon, {
      title: '생수 2L 24병 (한 병 단위)',
      description: `생수 2L를 한 병씩 나눠 삽니다. 묶음으로 사면 편의점보다 30% 정도 저렴해요.\n${PICKUP_NOTE}`,
      unitPrice: 900, targetQuantity: 24, maxQuantity: 48, maxPerUser: 12
    });
    const waterJoins = [join(minji, water, 12), join(junho, water, 12)];
    groupBuys.close(seoyeon, water.id);
    for (const p of waterJoins) participations.pickup(seoyeon, p.id);

    // 무산: 목표 수량에 못 미친 채 마감해서 참여가 무효가 되었다.
    const coffee = groupBuys.create(doyoon, {
      title: '원두 커피 1kg (콜롬비아)',
      description: `로스터리에서 1kg 단위로 주문합니다. 5봉 이상이면 도매가로 살 수 있어요.\n${PICKUP_NOTE}`,
      unitPrice: 18000, targetQuantity: 5, maxQuantity: 10, maxPerUser: 2
    });
    join(junho, coffee, 1);
    groupBuys.close(doyoon, coffee.id);

    // 개설 취소: 개설자가 공구를 취소해서 참여가 무효가 되었다.
    const hoodie = groupBuys.create(minji, {
      title: '학과 후드티 공동 주문',
      description: '학과 로고 후드티를 단체로 주문합니다. 업체 사정으로 이번 학기 주문은 취소했어요.',
      unitPrice: 32000, targetQuantity: 20, maxQuantity: 40, maxPerUser: 2
    });
    join(seoyeon, hoodie, 1);
    groupBuys.cancel(minji, hoodie.id);

    // 마감 · 수령 대기: 구매가 확정되었고, 세 명 중 한 명만 받아 갔다.
    const paper = groupBuys.create(minji, {
      title: 'A4 복사용지 500매',
      description: `과제·리포트 출력용 A4 용지입니다. 한 권(500매) 단위로 신청하세요.\n${PICKUP_NOTE}`,
      unitPrice: 4500, targetQuantity: 10, maxQuantity: 20, maxPerUser: 5
    });
    join(junho, paper, 5);
    const paperPicked = join(seoyeon, paper, 4);
    join(doyoon, paper, 3);
    groupBuys.close(minji, paper.id);
    participations.pickup(minji, paperPicked.id);

    // 모집 중 · 목표 달성: 한 명은 참여했다가 취소했다.
    const tissue = groupBuys.create(junho, {
      title: '두루마리 휴지 30롤',
      description: `3겹 30롤 한 묶음 단위입니다. 자취방·기숙사 필수품!\n${PICKUP_NOTE}`,
      unitPrice: 15900, targetQuantity: 4, maxQuantity: 8, maxPerUser: 2
    });
    join(minji, tissue, 2);
    const tissueCancelled = join(doyoon, tissue, 1);
    participations.cancel(doyoon, tissueCancelled.id);
    join(seoyeon, tissue, 2);

    // 모집 중 · 목표 미달: 시연에서 참여하고 마감해 볼 공구
    const ramen = groupBuys.create(minji, {
      title: '라면 5개입 묶음',
      description: `시험 기간 야식용 라면입니다. 10묶음 이상 모이면 주문해요.\n${PICKUP_NOTE}`,
      unitPrice: 3800, targetQuantity: 10, maxQuantity: 20, maxPerUser: 4
    });
    join(doyoon, ramen, 3);

    // 모집 중 · 참여 없음: 아직 참여 기록이 없어 가격·수량 수정과 삭제를 할 수 있다.
    groupBuys.create(seoyeon, {
      title: 'AA 건전지 20개입',
      description: `알카라인 AA 건전지 20개입 한 팩 단위입니다.\n${PICKUP_NOTE}`,
      unitPrice: 7900, targetQuantity: 5, maxQuantity: 10, maxPerUser: 2
    });

    return {
      usernames: DEMO_USERS.map((user) => user.username),
      groupBuyCount: db.prepare('SELECT COUNT(*) AS n FROM group_buys').get().n
    };
  });
}
