# 進度連結「已付」與款項列表一致（需求 #336）

## 問題

第 13 輪使用者測試（`go run ./cmd/seedbig -seed -cases 12 -site-logs 4`）：業主進度連結的款項卡顯示「已付 NT$ 0」，同頁各期卻顯示「已付 NT$ 460,833」；另外第 3 版報價已確認，第 1、2 版仍顯示「等待業主確認」。

## 調查結果：只是 seedbig 資料不一致，正式程式沒有邏輯錯誤

- 所有給業主看的「已付」（進度連結款項卡、請款連結與報價連結的分期表、結算）都來自同一個計算：`store.PaymentTotals` → `domain.NewSettlement` 的 `PaidTotal`，經 `httpapi.buildShareMoney` 產生；案件摘要的 `paidTotal` 用 `SUM(paid_amount)`。正式程式記收款時 `paid_at` 一律存 RFC3339（`formatTime`），部分付款沒有 `paid_at` 時結算會改用 `milestone_payments` 最後一筆收款日，所以兩邊相同（部分付款、免收差額都一致）。
- seedbig 把 `payment_milestones.paid_at` 與 `milestone_payments.paid_at` 寫成 `YYYY-MM-DD`，`parseTime` 解析失敗變成「沒有付款日」：結算不算這幾期（已付 0），各期卻因 `paid_amount > 0` 顯示部分付款金額。
- 報價：`CreateQuote` 在有草稿或等待確認的版本時拒絕開新版，撤回會改回草稿，所以正式資料不會出現「新版已確認、舊版仍等待確認」。seedbig 直接把第 1、2 版寫成 `sent`。

## 修改

- `backend/cmd/seedbig/seed.go`：收款日改存 `YYYY-MM-DDT00:00:00Z`（與 `formatTime` 相同）；第 1～3 版報價依序都是已確認（各自有確認時間與確認人），未封存案件另加一版等待確認的第 4 版，讓 `-measure` 的「{sent quote}」仍有連結可量。
- 不改 UI 文案：修正資料後兩處數字相同，「已付」只有一種意思。

## 測試

- `backend/cmd/seedbig/seed_test.go`（需 `TEST_DATABASE_URL`）：灌 8 案後，每案 `PaymentTotals.PaidTotal` 等於 `ClientCaseSummary.PaidTotal` 且不為 0、有收款的每期狀態都是已付；每案不會有比最新已確認版本更舊、卻不是已確認的報價。修改前兩個測試都失敗。
- 用修正後的資料啟動伺服器、直接打進度分享 API：案件摘要、款項卡、分期都是同一個已付金額；`seedbig -measure` 每個端點都回 200。

## 已知差距

- seedbig 的 6 期請款只平分報價總額、沒有把已核准的追加減分攤進去，所以已封存、各期都收齊的案件仍顯示「尚未付」約 NT$ 120,000（追加金額）。正式程式由變更單自動調整分期，不受影響；留待之後需要時再改 seed。
