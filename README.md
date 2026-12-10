# 不要按紅色按鈕

一款多人線上心理戰派對遊戲：和朋友一起等待，最後沒按下紅色按鈕的人獲勝。

## 怎麼玩

1. 建立房間，將邀請網址或房間碼分享給朋友；每個房間可容納 2～8 人。
2. 房主選擇 30、60 或 90 秒並開始挑戰。按下紅色按鈕的人立即出局，出局後仍可觀戰及發送預設訊息。
3. 存活時可以參加畫面上的符號小挑戰，答對可收集星星；星星不影響勝負。
4. 只剩一人存活時，該玩家獲勝；時間結束時仍有多人存活，則存活者一起獲勝。

畫面右上方可切換日間／夜晚風格及音效。音效預設關閉；風格選擇保存在目前的瀏覽器。

## 本機開發

需要 Node.js 20.12 以上。先執行 `npm install`，再建立 `.env.local`：

```env
DATABASE_URL=
USE_IN_MEMORY_DB=1
```

執行 `npm run dev`，在瀏覽器開啟 [http://localhost:3000](http://localhost:3000)。此模式僅供本機開發，資料會在伺服器重啟後消失；可開啟多個瀏覽器或不同的瀏覽器設定檔測試多人房間。

若要使用 Neon，將 `.env.local` 的 `DATABASE_URL` 改成 Neon 連線字串，設定 `USE_IN_MEMORY_DB=0`，執行 `npm run db:init` 初始化資料表，然後重新啟動開發伺服器。不要將 `.env.local` 或資料庫連線字串提交到 GitHub。

`npm test` 可執行規則與多人同時操作測試，其中 PostgreSQL 儲存路徑會在隔離的本機資料庫及模擬的 Neon HTTP 介面中驗證，不會連線到實際 Neon。`npm run build` 可檢查正式版本建置。要執行瀏覽器測試，先執行 `npx playwright install chromium`，再執行 `npm run test:e2e`；測試會啟動獨立的本機暫存房間，不會連線到 Neon。執行前請先停止此專案的其他 Next.js 開發伺服器。

推送到 `main` 或建立 Pull Request 時，GitHub Actions 會自動執行規則測試、正式建置及瀏覽器測試。

需要驗證真實 Neon 資料庫時，可在 `.env.local` 設定正確的 `DATABASE_URL`，再執行 `npm run test:neon`。測試會建立並清理一個專用房間，驗證多人同時加入及操作；它不會使用本機暫存模式。

重新整理後會嘗試找回同一個分頁的房間身分；短暫斷線時會自動重試。若離線過久，仍可能需要重新加入。

## 部署與進度

- [一步步部署到 Neon 與 Vercel](docs/deployment.md)
- [願景和路線圖](knowledge/plan.md)
- [開發經驗](knowledge/experience.md)

Vercel 函式透過 Neon 保存房間；瀏覽器每 1.5 秒同步一次，其他玩家的操作可能略有延遲。長時間未連線的玩家會離開房間；未使用的房間會過期，不提供長期遊戲紀錄。正式環境必須設定 `DATABASE_URL`，不會使用本機暫存模式。
