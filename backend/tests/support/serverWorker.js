/*
 * 동시성 테스트용 서버. 별도 스레드(worker_threads)에서 실행되며,
 * 테스트 서버와 같은 DB 파일을 자기만의 SQLite 연결로 연다.
 * 그래서 여러 서버가 같은 공구에 대한 쓰기를 실제로 동시에 시도하게 된다.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { openDb } from '../../src/db.js';
import { createApp } from '../../src/app.js';
import { listenOnFreePort } from '../helpers.js';

const db = openDb(workerData.dbPath);
const server = await listenOnFreePort(createApp({ db, jwtSecret: workerData.jwtSecret }));
parentPort.postMessage({ port: server.address().port });

// 테스트가 'close'를 보내면 서버와 DB 연결을 닫고 스레드를 끝낸다.
parentPort.once('message', () => {
  server.close(() => {
    db.close();
    parentPort.close();
  });
});
