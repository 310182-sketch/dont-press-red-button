# 一步步部署到 Neon 和 Vercel

原始碼儲存在 [GitHub 專案](https://github.com/310182-sketch/dont-press-red-button)。以下步驟會建立資料庫，再將遊戲部署為公開網址。服務介面的按鈕名稱可能隨版本調整。

## 1. 建立 Neon 資料庫

1. 前往 [Neon](https://neon.tech/)，登入或註冊帳號。
2. 建立一個新專案；名稱可使用 `dont-press-red-button`，地區選擇靠近主要玩家的位置。
3. 在 Neon 專案中開啟 SQL Editor，將 [db/schema.sql](../db/schema.sql) 的內容貼上並執行，建立 `game_rooms` 資料表。重複執行是安全的。
4. 在 Neon 的連線資訊中複製 PostgreSQL 連線字串，留待下一步使用。這個字串包含密碼，請勿貼到聊天、GitHub 或公開文件。

如果已經在本機將連線字串放進 `.env.local`，也可以在專案目錄執行 `npm run db:init` 來建立同樣的資料表。

設定 `.env.local` 後可執行 `npm run test:neon`，用一個專用測試房間驗證真實 Neon 的多人同時加入及操作。測試結束會清理該房間；若連線中斷導致清理失敗，房間仍會依正常規則過期。請確認連線字串指向此遊戲的資料庫。

## 2. 部署到 Vercel

1. 前往 [Vercel](https://vercel.com/)，登入或註冊帳號。
2. 選擇新增專案，連接 GitHub，匯入 `310182-sketch/dont-press-red-button`。如果看不到儲存庫，檢查 GitHub 授權是否包含這個儲存庫。
3. 保持 Vercel 偵測到的 Next.js 設定。部署前，在環境變數中新增 `DATABASE_URL`，值為剛才從 Neon 複製的連線字串；至少套用到 Production。
4. 按下 Deploy，等待建置完成，開啟 Vercel 提供的網址。

若已經先部署，再新增或修改環境變數後，請重新部署一次，讓新版本取得設定。`USE_IN_MEMORY_DB` 是本機開發選項，不要在正式環境使用。

## 3. 確認多人遊戲

1. 在第一個瀏覽器輸入暱稱並建立房間。
2. 在另一個瀏覽器設定檔、無痕視窗或手機開啟邀請網址，輸入另一個暱稱並加入。
3. 由房主開始遊戲；在其中一個裝置按下紅色按鈕，確認另一個裝置看到相同結果。
4. 測試再玩一次和離開房間。之後推送到 GitHub 的 `main` 分支，Vercel 會依專案設定自動部署。

如果無法建立房間，先確認資料表已建立、Vercel 的 `DATABASE_URL` 已設定並重新部署；再查看 Vercel 函式記錄。不要公開連線字串或函式記錄中的敏感資訊。

每位玩家會定期同步房間，因此使用量會隨玩家人數與遊玩時間增加；可在 Vercel 和 Neon 的用量頁面查看。
