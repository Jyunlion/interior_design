# 業主溢收退款紀錄（#379）

- 日期：2026-12-19
- 狀態：完成
- PR：見 PR 說明

## 目標
減價變更單或業主多匯時，結算單會顯示「溢收金額」，但設計師沒有地方記錄「已經退了多少」，帳目結不清，業主也看不到退款。新增案件層級的退款紀錄（金額、日期、方式、備註），結算單、收支與報表都把退款算進去。

## 範圍
- 包含：
  - 結算單頁「退款給業主」卡片：還有溢收時可記錄退款（金額預填尚未退的溢收、日期預設今天、方式 轉帳／現金／其他、備註）；已記錄的退款列表、刪除（確認＋選填原因，留存刪除紀錄）、每筆「LINE 通知業主已退款」文字。
  - 結算單（設計師頁、業主分享頁、結案資料）在「四、尾款」溢收列下方逐筆顯示「已退款 NT$ X」與退款後的「尚未退還」或「溢收已全數退還」；全數退還時不再顯示「多收的款項會再與您確認退還或抵扣方式」。
  - 收支頁本月已收、收支 CSV、月報、年度收支總表：退款當作負的收入。
  - 60 天現金流：還沒退的溢收列為今天的「待退業主溢收」支出。
  - 年底結帳檢查：新增「溢收還沒退給業主」與「今年退給業主的款項」兩區。
  - 完整備份／還原（新資料表自動納入）與單一案件匯出（`clientRefunds`）。
- 不包含：設計費、代墊款的溢收退款（只看工程款結算餘額）；銷貨退回／折讓證明單（營業稅期別扣減由 #383 補上，見 [tax-period-report](2026-12-19-tax-period-report.md)）；退款抵扣其他款項。

## 設計方向
- 沿用結算單頁的 `stack`、`card`、`field`、`button`（≥ 44px）與 `ShareActions`／`CopyText` 既有元件；表單一欄排列，金額用數字鍵盤（`inputMode="numeric"`），單手可操作（見 [design.md](../design.md) 使用體驗）。
- 狀態：沒有溢收且沒有退款紀錄時整張卡片不出現；溢收已全數退還時只留列表與「溢收已全數退還」提示；送出中按鈕停用；錯誤用 `ErrorText`。
- 刪除沿用收款刪除的就地確認框（`payment-delete`：確認文字＋選填原因＋確認刪除／取消），不新增 CSS。

## 文件整理
- 無（相關計畫 settlement-transfer-report、payment-delete 與程式碼相符）。

## 假設與決策
- **掛在案件，不掛在收款期別**：溢收是整個工程款結算的結果（例如減價變更單），不屬於任何一期，所以退款記在案件，對照結算單的工程款餘額。可退金額＝`max(0, −目前結算餘額 − 已退款合計)`。
- **金額檢查**：金額須為正整數（400）；案件沒有已確認報價、沒有溢收、或金額超過尚未退的溢收都回 409。日期須為 YYYY-MM-DD 且不能晚於今天（台北，400）；方式只收 `transfer`／`cash`／`other`（400）；備註 ≤ 200 字。
- **退款不進結算單快照**：退款是結算之後的金流，不改 `domain.Settlement`；結算單記錄另帶 `refunds`、`refundedTotal`，畫面在快照金額之後逐筆列出。因此業主已簽認（鎖定）的結算單之後仍可記錄退款，不會讓結算單變成「已變動需重新確認」。
- **業主看不到備註**：分享頁與結案資料的退款只帶日期、方式、金額，備註只給設計師。
- **刪除留存**：刪除時把原紀錄與原因寫入 `deleted_client_refunds`，結算單頁列出「已刪除的退款」；刪除不受結算單是否確認影響。
- **負的收入**：退款在收支頁本月已收、收支 CSV（類型「業主退款」、金額為負、狀態「已退」）、月報（收款明細一列負數、本月收款與各案收款扣掉）、年度收支總表一律當負的收入，不算支出；依付款方式統計也以負數扣回同一方式。
- **60 天現金流**：過去的退款已反映在收款，不再列；還沒退的溢收（未封存案件）列為今天的確定支出「待退業主溢收」，連到該案結算單。
- **年底檢查的溢收未退**：以今天的結算餘額計算（不是年底當時），包含封存案件；查詢數固定，`year-end` 查詢預算由 7 調為 13。
- **營業稅**：本項不扣減銷項（#383 已在營業稅期別扣掉）；年底結帳檢查在開立發票時提示「已開發票的款項退款要開銷貨退回或折讓證明單」。

## 技術設計
- 資料表（`schema.sql` 結尾，可重複執行）：
  - `client_refunds (id, case_id → cases ON DELETE CASCADE, refunded_on TEXT, amount BIGINT, method TEXT, note TEXT, created_at TEXT)`
  - `deleted_client_refunds (id, case_id → cases ON DELETE CASCADE, refund_id, refunded_on, amount, method, note, recorded_at, reason, deleted_at)`
- `domain/refund.go`：`RefundableAmount(balance, refunded)`、`DueAfterRefunds(dueNow, refunded)`。
- `store/client_refunds.go`：`CreateClientRefund`（鎖案件列、算目前結算、檢查可退金額）、`DeleteClientRefund`、`listClientRefunds`（依案件）、`openOverpayments`（固定 6 次查詢）、收支／月報／年度用的退款列。
- `SettlementOverview` 加 `refunds`、`deletedRefunds`、`refundedTotal`、`refundable`；`SettlementRecord` 加 `refunds`、`refundedTotal`（`ForClient` 清掉備註）。
- API（設計師登入）：`POST /api/cases/{id}/refunds`（201，回傳退款）、`POST /api/refunds/{id}/delete`（body `{reason}`，204）。輸入型別 `ClientRefundInput`、`ClientRefundDeleteInput` 加到 `inputs.ts` 與合約測試。
- 前端：`components/ClientRefunds.tsx`（結算單頁卡片）、`SettlementStatement` 加 `refunds` 參數、`lib/settlement.ts` 的 `refundMessage`、收支頁／月報／年底檢查／現金流顯示。

## 步驟
1. [x] domain、schema、store、handler 與測試
2. [x] 收支、CSV、月報、年度、現金流、年底檢查、匯出與備份測試
3. [x] 前端卡片、結算單顯示、LINE 文字與測試
4. [x] 文件：README 功能、計畫

## 驗證方式
- 測試：`domain/refund_test.go`、`httpapi/client_refunds_test.go`（建立／金額上限／沒有溢收／確認後仍可退／刪除留存／業主分享頁不含備註／收支 CSV／月報／年度／現金流／年底檢查）、備份還原種子列、`ClientRefunds.test.tsx`、`SettlementStatement.test.tsx`、`settlement.test.ts`。
- 指令：wf-verify 相關測試、golangci-lint、typecheck、lint、build、size。

## 風險
- 退款後又刪掉減價變更單時，業主反而欠款：結算單以「退款後應付」顯示正數，不另擋。
