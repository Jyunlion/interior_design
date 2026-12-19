# 一起請款與收支頁停工前提醒

- 日期：2026-12-19
- 狀態：完成
- 需求：#343
- PR：#401

## 目標
過年前同一案常有好幾期同時可以請款，設計師要逐期按請款、逐期傳 LINE。改成一次確認、一則訊息；收支頁也提醒即將停工前還能請的款。

## 範圍
- 包含：同一案「現在可請」≥2 期時出現「一起請款（N 期）」——案件帳務分頁（`billingReadyMilestones`）、收支頁「可以請款」（依案分組）、停工公告卡片「停工前可以請的款」（`readyNow` 依案分組）；收支頁在 30 天內有即將開始的停工公告時顯示「停工前可以請的款」卡片，連到 `/studio/stop-notices`。
- 不包含：跨案一起請款（LINE 是一對一私訊，一案一位業主）、設計費與代墊款（不在「可以請款」清單）、業主端一次匯多期（請款連結仍逐期回報）、新 API。

## 設計方向
- 按鈕 `button--primary button--block`「一起請款（N 期）NT$X」，放在該案可請清單下方；先過工作室資料提醒（`useStudioGate('payment')`，由父層傳入，收支頁只抓一次工作室資料）。
- 按下後同處展開確認卡：列出各期與金額、合計、說明「每期各自請款、各有付款連結」，「取消」「確定請款 N 期」（一次請多期金額大，多一步確認防誤觸）。
- 請完換成 `ShareActions`：標題「已請款 N 期，共 NT$X，傳一則給業主」、「傳到 LINE：N 期請款」、複製文字、「完成」收起。中途失敗就停下，錯誤說明哪一期失敗，已請款的期數照樣可傳。
- 收支頁卡片：`.card`，標題「停工前可以請的款」＋公告名稱、日期與「N 天後開始」，逐列案名・第 N 期、金額與 `preBreakReadyText`，合計與「其中現在就可以請」，底部「到停工公告請款與通知」。

## 文件整理
- 無（#340 計畫與程式一致）。

## 假設（重大決策）
- **付款連結是每期一個**：合併訊息逐期列「期名 金額（付款期限）」與該期連結，最後寫合計（同 `batchReceiptMessage` 的格式），不另做多期合併連結。業主在各期連結按「我已匯款」，記錄、狀態、撤回、催款都維持逐期。
- 前端依序呼叫既有 `POST /api/payments/{id}/request`，不新增批次 API：每期走原本的檢查（報價確認前擋工程款等），中途失敗不回滾已成功的期數（每期本來就能單獨撤回）。
- 收支頁「30 天內」＝開始日晚於今天且距今 ≤30 天；已開始的公告不提醒（停工中就來不及了）。沒有可請款項時仍顯示卡片並寫「沒有可以請的款」，讓設計師知道已檢查過。
- 停工公告卡片中，一起請款的期數不再各自顯示分享按鈕（只顯示「已一起請款」），避免同一期傳兩次。

## 技術設計
- 後端：`milestoneTriggerQuery` 多讀 `c.client_name`；`BillingReadyMilestone` 多 `clientName`（收支頁組業主稱呼用）。查詢數不變。
- 前端：`lib/payments.ts` 加 `combinedPaymentMessage`、`combinedPaymentTotal`、`billingByCase`；`lib/stopNotices.ts` 加 `upcomingBillingNotices`（30 天）；新元件 `components/CombinedPaymentRequest.tsx`；`PaymentsTab`、`PreBreakBilling`、`ReceivablesPage`（`BillingReadySection` 分組、`PreBreakBillingCard`）接上。收支頁多呼叫既有 `GET /api/stop-notices`（#340 的計算，查詢數固定 ≤6）。
- 請完後保持元件顯示到按「完成」：帳務分頁與停工卡片用狀態記住已開啟的案件，收支頁在「完成」後才重新載入。

## 步驟
1. [x] 後端 `clientName`＋測試（逐期各自請款、收支頁查詢數不隨可請期數增加）
2. [x] 前端 lib 函式＋測試
3. [x] `CombinedPaymentRequest` 元件＋測試
4. [x] 帳務分頁、停工卡片、收支頁接上＋測試

## 驗證方式
- 測試：`httpapi/combined_payment_request_test.go`；`lib/payments.test.ts`、`lib/stopNotices.test.ts`、`CombinedPaymentRequest.test.tsx`、`PreBreakBilling.test.tsx`、`PaymentsTab.test.tsx`、`ReceivablesPage.test.tsx`。
- 指令：相關 `go test -run`、golangci-lint、`npx vitest run` 相關檔案、lint、typecheck、build + size。

## 風險
- 依序呼叫 N 次 API，網路慢時要等幾秒；按鈕顯示「請款中…」並停用。
- 收支頁多一個請求；停工公告列表查詢數已有上限測試。

## 後續：一起提醒（#354）
- 需求：已請款未收款 ≥2 期時，案件帳務分頁（在「一起請款」旁）出現「一起提醒（N 期）」，產生一則 LINE 文字：逐期列「期名 尚欠金額（付款期限）」與該期連結，並寫合計與「還沒收到」的提醒語氣。收支頁與跨案不做。
- 沿用既有提醒次數機制（`POST /api/payments/{id}/reminded`，不新增後端）：傳到 LINE 或複製文字時，依序為每一期記錄一次提醒，帳務列顯示「上次提醒…共 N 次」；同一次展開只記一次，收起再展開才會重算，記錄失敗會顯示錯誤但不影響已產生的訊息。
- 對象為 `requested`／`partial`／`overdue` 且有連結的期數；部分收款的期數金額用尚欠金額（`paymentShortfall`）。
- 程式：`lib/payments.ts` 抽出 `combinedPaymentLines` 與 `combinedPaymentMessage` 共用，新增 `unpaidRequested`、`combinedReminderMessage`；新元件 `components/CombinedPaymentReminder.tsx`，`PaymentsTab` 接上。測試：`payments.test.ts`、`PaymentsTab.test.tsx`。

## 後續：提醒語氣與等待提示（#365，使用者測試第 15 輪）
- **一起提醒依期限排序、語氣逐期判斷**：`combinedReminderMessage` 按付款期限由近到遠排列（沒有期限的排最後）。逾期（狀態 `overdue`、期限已過，或沒有期限但請款已超過 3 天）才寫「還沒收到，想跟您確認」；3 天內剛請款或還沒到期的當作友善通知（「提醒您以下 N 期款項，共 X，期限如下：」）。全部逾期維持原本的「還沒收到」開頭；混合清單開頭用中性的「提醒您以下 N 期款項」，逾期的那行各自加「還沒收到，想跟您確認」。
- **「一起請款」沒出現時說明原因**：帳務分頁分期列表下方，當有 ≥2 期尚未請款且設了請款時機、但現在可請的少於 2 期時，顯示灰字「一起請款：要等 N 期都到請款時機（木作完工）才會出現」（`billingTrigger.ts` 的 `combinedBillingWaitText`，括號列出尚未達成的時機）；報價未確認、只有 1 期有時機或已可一起請款時隱藏。
- **待收款不再顯示負的天數**：收支頁「待收款」與月報的「已 N 天」在請款日期晚於今天（`daysOutstanding` < 0）時不顯示天數（`outstandingDaysText`）。
- 測試：`payments.test.ts`、`billingTrigger.test.ts`、`PaymentsTab.test.tsx`、`ReceivablesPage.test.tsx`。
