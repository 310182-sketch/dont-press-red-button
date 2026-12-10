import { neon } from "@neondatabase/serverless";

const memoryKey = Symbol.for("red-button-room-store");
const memory = globalThis[memoryKey] ??= new Map();
const TWO_HOURS = 2 * 60 * 60 * 1_000;

export class StorageError extends Error {
  constructor(message) {
    super(message);
    this.status = 503;
  }
}

function database() {
  if (process.env.DATABASE_URL) return neon(process.env.DATABASE_URL);
  if (process.env.NODE_ENV !== "production" && process.env.USE_IN_MEMORY_DB === "1") return null;
  throw new StorageError("尚未設定 DATABASE_URL，請先連接 Neon 資料庫。");
}

export async function createStoredRoom(room) {
  const sql = database();
  if (!sql) {
    const now = Date.now();
    for (const [code, entry] of memory) if (entry.expiresAt <= now) memory.delete(code);
    if (memory.has(room.code)) return false;
    memory.set(room.code, { state: structuredClone(room), version: 1, expiresAt: now + TWO_HOURS });
    return true;
  }
  await sql`DELETE FROM game_rooms WHERE expires_at <= NOW()`;
  const rows = await sql`
    INSERT INTO game_rooms (code, state, version, expires_at)
    VALUES (${room.code}, ${JSON.stringify(room)}::jsonb, 1, NOW() + INTERVAL '2 hours')
    ON CONFLICT (code) DO NOTHING RETURNING code
  `;
  return rows.length > 0;
}

export async function readStoredRoom(code) {
  const sql = database();
  if (!sql) {
    const entry = memory.get(code);
    if (!entry || entry.expiresAt <= Date.now()) {
      memory.delete(code);
      return null;
    }
    return { state: structuredClone(entry.state), version: entry.version };
  }
  const rows = await sql`
    SELECT state, version FROM game_rooms WHERE code = ${code} AND expires_at > NOW()
  `;
  return rows[0] ?? null;
}

export async function updateStoredRoom(code, version, state) {
  const sql = database();
  if (!sql) {
    const entry = memory.get(code);
    if (!entry || entry.version !== version || entry.expiresAt <= Date.now()) return false;
    memory.set(code, { state: structuredClone(state), version: version + 1, expiresAt: Date.now() + TWO_HOURS });
    return true;
  }
  const rows = await sql`
    UPDATE game_rooms SET state = ${JSON.stringify(state)}::jsonb, version = version + 1,
      updated_at = NOW(), expires_at = NOW() + INTERVAL '2 hours'
    WHERE code = ${code} AND version = ${version} AND expires_at > NOW() RETURNING code
  `;
  return rows.length > 0;
}

export async function deleteStoredRoom(code, version) {
  const sql = database();
  if (!sql) {
    const entry = memory.get(code);
    if (!entry || entry.version !== version) return false;
    return memory.delete(code);
  }
  const rows = await sql`DELETE FROM game_rooms WHERE code = ${code} AND version = ${version} RETURNING code`;
  return rows.length > 0;
}
