import assert from "node:assert/strict";
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { createRoom } from "../lib/game.js";
import { getRoom, joinExistingRoom, performAction } from "../lib/rooms.js";
import { deleteStoredRoom, readStoredRoom } from "../lib/store.js";

try { process.loadEnvFile(".env.local"); } catch (error) {
  if (error.code !== "ENOENT") {
    console.error("無法讀取 .env.local，請檢查本機設定。");
    process.exit(1);
  }
}

const connectionString = process.env.DATABASE_URL;
let parsedConnection;
try { parsedConnection = new URL(connectionString); } catch { /* Report a safe, generic error below. */ }
if (!connectionString || !parsedConnection || !["postgres:", "postgresql:"].includes(parsedConnection.protocol)
    || !parsedConnection.hostname.endsWith(".neon.tech")) {
  console.error("請在 .env.local 設定有效的 Neon DATABASE_URL；此測試不會使用暫存模式。");
  process.exit(1);
}

// This command must exercise Neon, never the local in-memory substitute.
process.env.NODE_ENV = "production";
process.env.USE_IN_MEMORY_DB = "0";

const safeMessage = (error) => String(error?.message ?? error)
  .replaceAll(connectionString, "[已隱藏連線資訊]")
  .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[已隱藏連線資訊]")
  .replaceAll(parsedConnection.password || "\0", "[已隱藏密碼]")
  .slice(0, 400);
const sql = neon(connectionString);
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const token = randomBytes(32).toString("hex");
const hostId = randomUUID();
const tokenHash = createHash("sha256").update(token).digest("hex");
let testRoom;
let failed = false;

async function createIsolatedRoom() {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
    const room = createRoom(code, { id: hostId, name: "測試房主", tokenHash }, Date.now());
    // Create only this test row: unlike normal room creation, do not clean up unrelated expired rows.
    const rows = await sql`
      INSERT INTO game_rooms (code, state, version, expires_at)
      VALUES (${code}, ${JSON.stringify(room)}::jsonb, 1, NOW() + INTERVAL '2 hours')
      ON CONFLICT (code) DO NOTHING RETURNING code
    `;
    if (rows.length) return room;
  }
  throw new Error("無法取得測試房間碼。");
}

async function cleanupRoom(room) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await readStoredRoom(room.code);
    if (!row) return;
    if (row.state.hostId !== hostId || row.state.createdAt !== room.createdAt) {
      throw new Error("測試房間身分已改變，未刪除資料；請在 Neon 檢查測試房間。");
    }
    if (await deleteStoredRoom(room.code, row.version)) return;
  }
  throw new Error("測試房間清理未完成；房間會依正常規則過期。");
}

async function allSucceeded(promises, description) {
  const results = await Promise.allSettled(promises);
  const failure = results.find((result) => result.status === "rejected");
  if (failure) throw new Error(`${description}失敗：${safeMessage(failure.reason)}`);
  return results.map((result) => result.value);
}

try {
  testRoom = await createIsolatedRoom();
  console.log("已建立獨立測試房間。");

  const players = await allSucceeded(
    Array.from({ length: 7 }, (_, index) => joinExistingRoom(testRoom.code, `測試玩家${index + 1}`)),
    "多人同時加入",
  );
  let snapshot = await getRoom(testRoom.code);
  assert.equal(snapshot.room.players.length, 8, "多人同時加入後應有八名玩家");
  assert.equal(new Set(snapshot.room.players.map((player) => player.id)).size, 8, "玩家身分應各不相同");
  assert.ok(!JSON.stringify(snapshot).includes("tokenHash"), "公開房間資料不可包含憑證雜湊");
  console.log("多人同時加入與房間狀態同步通過。");

  const started = await performAction(testRoom.code, hostId, token, { type: "start" });
  await allSucceeded(players.slice(0, 2).map((player) => performAction(testRoom.code, player.playerId, player.token,
    { type: "press", round: started.room.round })), "同時按下按鈕");
  snapshot = await getRoom(testRoom.code);
  assert.equal(snapshot.room.players.filter((player) => player.eliminated).length, 2, "兩位玩家都應出局");
  assert.equal(snapshot.room.phase, "playing", "其他玩家仍存活時回合應繼續");
  console.log("同時操作與勝負狀態通過。");
} catch (error) {
  failed = true;
  console.error(`Neon 驗證失敗：${safeMessage(error)}`);
} finally {
  if (testRoom) {
    try {
      await cleanupRoom(testRoom);
      console.log("已清理測試房間。");
    } catch (error) {
      failed = true;
      console.error(`清理失敗：${safeMessage(error)}`);
    }
  }
}

if (failed) process.exitCode = 1;
