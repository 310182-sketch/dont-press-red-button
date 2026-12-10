import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { neonConfig } from "@neondatabase/serverless";
import { createNewRoom, getRoom, joinExistingRoom, performAction } from "../lib/rooms.js";

// Run real PostgreSQL statements in an isolated in-memory database while emulating
// Neon's documented HTTP response shape. This does not replace a real Neon test.
const database = new PGlite();
await database.exec(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
process.env.DATABASE_URL = "postgresql://test:fake@unit.neon.tech/neondb?sslmode=require";
process.env.NODE_ENV = "test";
process.env.USE_IN_MEMORY_DB = "0";
let responseDelayMs = 0;
neonConfig.fetchFunction = async (_url, options) => {
  const { query, params } = JSON.parse(options.body);
  try {
    const result = await database.query(query, params, { rowMode: "array" });
    const rows = result.rows.map((row) => row.map((value) => {
      if (value === null) return null;
      return typeof value === "string" ? value : JSON.stringify(value);
    }));
    if (responseDelayMs) await new Promise((resolve) => setTimeout(resolve, responseDelayMs));
    return new Response(JSON.stringify({
      fields: result.fields,
      rows,
      rowCount: result.rowCount ?? result.affectedRows ?? rows.length,
      command: result.command,
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (error) {
    return new Response(JSON.stringify({ message: error.message, code: error.code }),
      { status: 400, headers: { "Content-Type": "application/json" } });
  }
};

test.after(async () => { await database.close(); });

test("PostgreSQL 儲存路徑支援多人同時加入及操作", async () => {
  const host = await createNewRoom("房主");
  const guests = await Promise.all(Array.from({ length: 7 }, (_, index) => joinExistingRoom(host.room.code, `朋友${index}`)));
  let state = await getRoom(host.room.code);
  assert.equal(state.room.players.length, 8);
  assert.equal(new Set(state.room.players.map((player) => player.id)).size, 8);
  const started = await performAction(host.room.code, host.playerId, host.token, { type: "start" });
  await Promise.all(guests.slice(0, 2).map((guest) => performAction(host.room.code, guest.playerId, guest.token,
    { type: "press", round: started.room.round })));
  state = await getRoom(host.room.code);
  assert.equal(state.room.players.filter((player) => player.eliminated).length, 2);
  assert.equal(state.room.phase, "playing");
  for (const guest of guests) await performAction(host.room.code, guest.playerId, guest.token, { type: "leave" });
  await performAction(host.room.code, host.playerId, host.token, { type: "leave" });
  await assert.rejects(getRoom(host.room.code), /找不到房間/);
});

test("資料庫寫入較慢時，回傳的伺服器時間反映已經過的時間", async () => {
  const host = await createNewRoom("房主");
  const guest = await joinExistingRoom(host.room.code, "朋友");
  try {
    responseDelayMs = 80;
    const started = await performAction(host.room.code, host.playerId, host.token, { type: "start" });
    const startTime = started.room.endsAt - started.room.durationMs;
    assert.ok(started.serverNow - startTime >= 70, "伺服器時間需包含儲存所花費的時間");
  } finally {
    responseDelayMs = 0;
    await performAction(host.room.code, guest.playerId, guest.token, { type: "leave" });
    await performAction(host.room.code, host.playerId, host.token, { type: "leave" });
  }
});

test("Neon 驗證指令會完成併發操作並只清理自己的測試房間", async () => {
  const sentinel = await createNewRoom("保留的房間");
  try {
    await import("../scripts/verify-neon.mjs");
    assert.notEqual(process.exitCode, 1);
    const rows = await database.query("SELECT code FROM game_rooms");
    assert.deepEqual(rows.rows.map((row) => row.code), [sentinel.room.code]);
    assert.equal((await getRoom(sentinel.room.code)).room.players.length, 1);
  } finally {
    process.env.NODE_ENV = "test";
    await performAction(sentinel.room.code, sentinel.playerId, sentinel.token, { type: "leave" });
  }
});
