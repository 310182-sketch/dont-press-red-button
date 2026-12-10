import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { advanceRoom, applyAction, createRoom, GameError, joinRoom, publicRoom } from "./game.js";
import { createStoredRoom, deleteStoredRoom, readStoredRoom, updateStoredRoom } from "./store.js";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const hash = (value) => createHash("sha256").update(value).digest("hex");

function identity(name) {
  const token = randomBytes(32).toString("hex");
  return { player: { id: randomUUID(), name, tokenHash: hash(token) }, token };
}

function validCode(value) {
  const code = String(value ?? "").trim().toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) throw new GameError("請輸入有效的六位房間碼。");
  return code;
}

const publicResult = (room, version, now = Date.now()) => ({ room: publicRoom(room), version, serverNow: now });

export async function createNewRoom(name) {
  const { player, token } = identity(name);
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
    const room = createRoom(code, player, Date.now());
    if (await createStoredRoom(room)) return { ...publicResult(room, 1), playerId: player.id, token };
  }
  throw new GameError("無法建立房間，請再試一次。", 503);
}

async function changeRoom(rawCode, change) {
  const code = validCode(rawCode);
  for (let attempt = 0; attempt < 10; attempt++) {
    const row = await readStoredRoom(code);
    if (!row) throw new GameError("找不到房間，可能已經結束或過期。", 404);
    const room = structuredClone(row.state);
    const now = Date.now();
    const changed = change(room, now);
    if (!changed) return publicResult(room, row.version, now);
    const stored = room.players.length === 0
      ? await deleteStoredRoom(code, row.version)
      : await updateStoredRoom(code, row.version, room);
    // The write may take noticeable time; the client uses serverNow as its countdown anchor.
    if (stored) return publicResult(room, row.version + 1);
  }
  throw new GameError("大家同時操作中，請再試一次。", 409);
}

export async function getRoom(code) {
  return changeRoom(code, (room, now) => advanceRoom(room, now));
}

export async function joinExistingRoom(code, name) {
  const { player, token } = identity(name);
  const result = await changeRoom(code, (room, now) => { joinRoom(room, player, now); return true; });
  return { ...result, playerId: player.id, token };
}

export async function performAction(code, playerId, token, action) {
  if (typeof playerId !== "string" || playerId.length > 80 || typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
    throw new GameError("你的房間身分已失效，請重新加入。", 401);
  }
  if (!action || typeof action !== "object" || typeof action.type !== "string") throw new GameError("無效的遊戲操作。");
  return changeRoom(code, (room, now) => { applyAction(room, playerId, hash(token), action, now); return true; });
}
