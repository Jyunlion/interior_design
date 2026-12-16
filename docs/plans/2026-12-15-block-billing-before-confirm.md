# 報價確認前後端擋工程款請款

- 日期：2026-12-15
- 狀態：完成
- PR：自主開發 #265

## 目標
#258 讓報價確認前就能排分期，前端隱藏請款按鈕，但後端仍接受請款。改由後端擋下，並在業主報價連結的預計分期表提醒金額還會變。

## 範圍
- 包含：`POST /api/payments/{id}/request` 對工程款（`construction`，含保留款）在案件沒有確認報價時回 409「報價還沒確認，業主簽名後才能請款」；報價連結預計分期表加「金額會隨報價調整，以確認後為準。」。
- 不包含：設計費、代墊款請款（與報價無關，照舊允許）；記錄收款（簽約前先收訂金仍可記）；已請款的工程款重送請款（不重新檢查，避免舊資料卡住）。

## 技術設計
- `store.RequestPayment` 在尚未請款時呼叫 `requireConfirmedQuoteForConstruction`（一個查詢：款項種類為工程款且案件沒有 `confirmed` 報價）→ `ErrWrongState: quote is not confirmed yet`，訊息表加中文。
- 前端 `InstallmentSchedule` 在 `plan.planned` 時多一行 `muted` 說明。

## 驗證方式
- 後端 `billing_before_confirm_test.go`（草稿／已送出擋下且不留請款時間、設計費與代墊款可請、確認後可請）；既有請款測試補上確認報價，`milestone_plan_test` 改用記錄收款驗證分期凍結。
- 前端 `InstallmentSchedule.test.tsx`。wf-verify 全套。
