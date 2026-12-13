# 核心流程端對端測試（自主開發 #193）

## 目標
用真的 Go 後端與 PostgreSQL 跑核心流程，讓前後端欄位對不上（後端拒絕未知 JSON 欄位回 400）這類錯誤在合併前被 CI 抓到。

## 做法
- `frontend` 加 devDependency `@playwright/test`，鎖定 1.63.0（與開發容器預裝的 Chromium 相同版本，本機不用再 `playwright install`）。
- `frontend/playwright.config.ts`：`webServer` 先 `npm run build`，再用 `go build` 編出伺服器並以 `STATIC_DIR=frontend/dist`、`DATABASE_URL=$E2E_DATABASE_URL`、固定 `DESIGNER_PASSWORD` 在隨機空閒埠啟動；畫面 390×844、`zh-TW`、`Asia/Taipei`。沒設 `E2E_DATABASE_URL` 直接報錯。
- `frontend/e2e/core-journey.spec.ts` 一支測試：新增項目庫項目 → 建案 → 報價（手打一項含數量／單位／單價，加項目庫一項）→ 送出 → 另開未登入的 context 打開業主連結簽名確認 → 設計師看到已確認 → 套用 3 期分期、儲存節點、請第一期款 → 業主請款連結顯示 NT$ 6,390 待付款 → 編輯案件（地址、坪數、開完工日）。全程記錄 `/api/` 的 4xx/5xx，最後必須是空的。案件與項目名稱帶執行 ID，可重複跑在同一個資料庫。
- `tsconfig.e2e.json` 納入 `tsc -b`（typecheck），vitest 排除 `e2e/**`，oxlint 照常檢查。
- `ci.yml` 新增 `e2e` job（postgres service、`npx playwright install --with-deps chromium`、`npm run e2e`），PR 時跑、push 到 `main` 不跑；不設為必要檢查。

## 驗證
本機連跑多次皆通過（約 10 秒）；故意在 `updateCase` 多送一個欄位，測試會失敗。
