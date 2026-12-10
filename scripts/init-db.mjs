import { neon } from "@neondatabase/serverless";

try { process.loadEnvFile(".env.local"); } catch (error) {
  if (error.code !== "ENOENT") throw error;
}

if (!process.env.DATABASE_URL) {
  console.error("找不到 DATABASE_URL。請先在 .env.local 設定 Neon 連線字串。");
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
await sql`
  CREATE TABLE IF NOT EXISTS game_rooms (
    code TEXT PRIMARY KEY,
    state JSONB NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '2 hours')
  )
`;
await sql`CREATE INDEX IF NOT EXISTS game_rooms_expires_at_idx ON game_rooms (expires_at)`;
console.log("Neon 資料表已準備完成。");
