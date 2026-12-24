# develop 測試站

- 日期：2026-12-10
- 狀態：完成（PR #15）

## 目標

`develop` 有新 commit 時自動部署到第二個 Cloud Run 服務，讓擁有者在手機上操作還沒上線的功能，維持免費、不碰正式資料。

## 做法

- `.github/workflows/deploy-dev.yml`：`push` 到 `develop` 時直接部署 `interior-design-dev`（只改文件不部署）。檢查在 PR 上已經跑完，這裡不再跑 CI。
- 資料庫：同一個 Neon 專案主分支上另開 `interior_dev` 資料庫（`DEV_DATABASE_URL`）。不用 Neon 分支，因為分支會複製正式資料，且有獨立運算、多吃 CU 小時。和 `DATABASE_URL` 相同時拒絕部署。
- 照片：同一個 bucket 加前綴 `dev/`（新環境變數 `PHOTO_PREFIX`，`blob.WithPrefix`），不需要多開 bucket 或改 IAM。
- 映像檔：Artifact Registry 套件 `server-dev`，清除政策以套件為單位保留 3 版，正式站的映像不會被測試站擠掉。
- 標示：新環境變數 `SITE_LABEL`，`GET /api/health` 回傳 `siteLabel`；前端 `SiteBanner` 在每頁（含分享頁）頂端顯示提示條並在分頁標題加標記。
- 免費：`max-instances 1`、`min-instances 0`；帶 Gemini 與 Claude 金鑰（[圖面檢查](2026-12-22-drawing-ai-review.md)要用），不帶 `JOB_TOKEN`。

## 重大決策（已照建議處理）

- 照片用前綴而非獨立 bucket：少一段 Cloud Shell 指令；代價是測試站與正式站共用同一個執行身分，理論上程式錯誤可讀到正式照片（物件名稱是隨機的，實務風險低）。
- 測試站密碼預設沿用正式站，可用 `DEV_DESIGNER_PASSWORD` 另設。
