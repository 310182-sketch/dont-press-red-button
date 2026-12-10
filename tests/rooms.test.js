import test from "node:test";
import assert from "node:assert/strict";
import { createNewRoom, getRoom, joinExistingRoom, performAction } from "../lib/rooms.js";
import { currentChallenge } from "../lib/game.js";

delete process.env.DATABASE_URL;
process.env.NODE_ENV = "test";
process.env.USE_IN_MEMORY_DB = "1";

test("多人同時加入時不會遺失任何玩家，房間最多八人", async () => {
  const host = await createNewRoom("房主");
  const joins = await Promise.all(Array.from({ length: 7 }, (_, index) => joinExistingRoom(host.room.code, `朋友${index}`)));
  const state = await getRoom(host.room.code);
  assert.equal(state.room.players.length, 8);
  assert.equal(new Set(state.room.players.map((player) => player.id)).size, 8);
  assert.equal(joins.length, 7);
  await assert.rejects(joinExistingRoom(host.room.code, "第九人"), /房間已滿/);
  assert.ok(!JSON.stringify(state).includes("tokenHash"));
});

test("玩家憑證和回合編號會影響操作權限", async () => {
  const host = await createNewRoom("房主");
  const guest = await joinExistingRoom(host.room.code, "朋友");
  await assert.rejects(performAction(host.room.code, host.playerId, guest.token, { type: "start" }), /身分/);
  await performAction(host.room.code, host.playerId, host.token, { type: "start" });
  await assert.rejects(performAction(host.room.code, guest.playerId, guest.token, { type: "press", round: 0 }), /回合/);
  const finished = await performAction(host.room.code, guest.playerId, guest.token, { type: "press", round: 1 });
  assert.equal(finished.room.phase, "finished");
  assert.deepEqual(finished.room.winnerIds, [host.playerId]);
});

test("玩家同時完成小挑戰時，兩人的星星都會保留", async () => {
  const host = await createNewRoom("房主");
  const guest = await joinExistingRoom(host.room.code, "朋友");
  const started = await performAction(host.room.code, host.playerId, host.token, { type: "start" });
  const challenge = currentChallenge(started.room, started.serverNow);
  const answer = { type: "challenge", round: started.room.round, slot: challenge.slot, choice: challenge.target.id };
  await Promise.all([
    performAction(host.room.code, host.playerId, host.token, answer),
    performAction(host.room.code, guest.playerId, guest.token, answer),
  ]);
  const state = await getRoom(host.room.code);
  assert.deepEqual(state.room.players.map((member) => member.stars), [1, 1]);
  assert.equal(state.room.phase, "playing");
});
