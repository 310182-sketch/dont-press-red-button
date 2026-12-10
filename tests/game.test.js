import test from "node:test";
import assert from "node:assert/strict";
import { advanceRoom, applyAction, createRoom, joinRoom, publicRoom, PRESENCE_TIMEOUT_MS, ROUND_DURATION_MS } from "../lib/game.js";

const player = (id) => ({ id, name: id, tokenHash: `secret-${id}` });
const roomWith = (...ids) => {
  const room = createRoom("ABC234", player(ids[0]), 1_000);
  for (const id of ids.slice(1)) joinRoom(room, player(id), 1_000);
  return room;
};
const act = (room, id, action, now = 1_000) => applyAction(room, id, `secret-${id}`, action, now);

test("只剩一名玩家未按按鈕時，該玩家獲勝", () => {
  const room = roomWith("host", "guest", "third");
  act(room, "host", { type: "start" });
  act(room, "guest", { type: "press", round: 1 });
  assert.equal(room.phase, "playing");
  act(room, "third", { type: "press", round: 1 });
  assert.equal(room.phase, "finished");
  assert.deepEqual(room.winnerIds, ["host"]);
});

test("時間到時仍存活的玩家共同獲勝，過期按鈕不能改變結果", () => {
  const room = roomWith("host", "guest", "third");
  act(room, "host", { type: "start" });
  act(room, "third", { type: "press", round: 1 });
  assert.equal(advanceRoom(room, 1_000 + ROUND_DURATION_MS), true);
  assert.deepEqual(room.winnerIds, ["host", "guest"]);
  assert.throws(() => act(room, "host", { type: "press", round: 1 }, 61_001));
});

test("權限、房間容量與進行中加入受到限制", () => {
  const room = roomWith("host", "guest");
  assert.throws(() => act(room, "guest", { type: "start" }), /房主/);
  assert.throws(() => applyAction(room, "host", "wrong", { type: "start" }, 1_000), /身分/);
  for (let i = 0; i < 6; i++) joinRoom(room, player(`p${i}`), 1_000);
  assert.throws(() => joinRoom(room, player("ninth"), 1_000), /房間已滿/);
  act(room, "host", { type: "start" });
  assert.throws(() => joinRoom(room, player("late"), 1_001), /遊戲進行中/);
});

test("房主離開時轉移房主，重新開始會重設出局狀態", () => {
  const room = roomWith("host", "guest", "third");
  act(room, "host", { type: "start" });
  act(room, "third", { type: "press", round: 1 });
  act(room, "host", { type: "leave" });
  assert.equal(room.hostId, "guest");
  assert.deepEqual(room.winnerIds, ["guest"]);
  act(room, "guest", { type: "start" }, 2_000);
  assert.equal(room.round, 2);
  assert.ok(room.players.every((member) => !member.eliminated));
});

test("公開房間資料不洩漏玩家憑證", () => {
  const serialized = JSON.stringify(publicRoom(roomWith("host", "guest")));
  assert.ok(!serialized.includes("tokenHash"));
  assert.ok(!serialized.includes("secret-host"));
});

test("長時間離線的房主會被移除並轉移房主身分", () => {
  const room = roomWith("host", "guest");
  act(room, "guest", { type: "ping" }, 1_000 + PRESENCE_TIMEOUT_MS - 1);
  assert.equal(advanceRoom(room, 1_000 + PRESENCE_TIMEOUT_MS), true);
  assert.equal(room.hostId, "guest");
  assert.deepEqual(room.players.map((member) => member.id), ["guest"]);
});
