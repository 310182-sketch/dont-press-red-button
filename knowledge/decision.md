# 待使用者處理的授權

## Vercel 存取 GitHub 儲存庫

- 狀態：等待使用者在 GitHub 授權畫面完成安裝。
- 用途：讓 Vercel 匯入並在之後的 Git 推送時部署遊戲。
- 建議：選擇「Only select repositories」，只授權 `310182-sketch/dont-press-red-button`，再檢查畫面上的讀寫權限後安裝。GitHub 畫面預設選取全部儲存庫；Vercel App 請求部分儲存庫資料的讀寫權限。
- 接續工作：完成匯入後設定 Neon 的 `DATABASE_URL`，部署，並使用實際資料庫驗證多人遊戲。
