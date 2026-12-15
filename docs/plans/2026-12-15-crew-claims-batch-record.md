# 通訊錄一次記完師傅請款、對帳單標「已重送」（自主開發 #241）

- 日期：2026-12-15
- 狀態：完成
- PR：見 `develop` 合併紀錄

## 目標

延伸 #220／#225／#237 師傅請款（[crew-invoice-report](2026-12-15-crew-invoice-report.md)、[crew-claims-statement](2026-12-15-crew-claims-statement.md)、[crew-claim-resubmit](2026-12-15-crew-claim-resubmit.md)）：師傅月底一次送好幾筆請款時，設計師在通訊錄一步記完並傳一則 LINE；師傅在對帳單看得出被退回的那筆已經重送，不會以為還卡在退回。

## 範圍

- 包含：通訊錄「全部記成支出」（2 筆以上待核對才出現）；對帳單退回且已重送的請款標「已重送」。
- 不包含：一次退回多筆、批次調整個別金額（要改金額用單筆「記成支出」）。

## 設計方向

按鈕放在通訊錄「師傅請款」區塊說明下方，寫出筆數與合計；按下後就地展開確認卡：每筆案件、工種、明細、金額，最後一列合計，「已付款」勾選後才出現付款日（`PaidOnField`）。完成後同一張卡換成「傳 LINE 告訴師傅」（`ShareActions`，附對帳連結）。對帳單「已重送」用 `sent` 徽章，原退回原因改成灰字並指向上方待核對（`docs/design.md`）。

## 假設

- 每筆照單筆記帳的預設：金額＝請款金額、日期＝今天（台北）、付款對象＝排程師傅名（空白用填單姓名）、工種、備註＝明細，單據照片一起帶過去。
- 前端送出確認畫面上那幾筆的編號；任何一筆不是這位師傅的（名字或別名對不上）→ 400，已不在待核對 → 409，整批不記。
- LINE 訊息附對帳單連結（跨案只有對帳單一個連結）；還沒產生對帳連結就只傳文字並提示。
- 對帳單：退回且已有重送的那筆仍列出，徽章「已重送」，不顯示警示樣式。

## 技術設計

- `POST /api/crew-contacts/{id}/claims/record`，`CrewClaimBatchRecordInput{claimIds, paid, paidOn}`（最多 50 筆、不可重複），`store.RecordCrewContactClaims` 在一個交易裡依編號排序鎖住每筆、檢查屬於此師傅、逐筆 `recordCrewClaimExpense`（與單筆共用）。回傳記好的 `CrewClaim[]`。
- `CrewStatementClaim.resubmitted`。
- 前端 `CrewClaimsBatchRecord.tsx`、`crewClaimsBatchReply`、`statementClaimStatus`；`inputs.ts` 加 `crewClaimBatchRecordInput`。

## 步驟

1. [x] 後端 store／API 與測試 — `crew_claims_batch.go`、`crew_claims.go`、`crew_statement.go`、`crew_claims_batch_test.go`
2. [x] 前端：通訊錄全部記成支出、對帳單已重送 — `CrewClaimsBatchRecord.tsx`、`CrewContactPage.tsx`、`CrewStatementView.tsx`

## 驗證方式

- 測試：後端（不存在的師傅、空清單、重複、他人請款、已記帳、付款日在未來、未知欄位、未登入、整批失敗不改資料、已付與未付記帳內容、對帳單已重送）；前端（訊息文字、已重送標示、通訊錄批次流程與 1 筆時不顯示）。
- 指令：`wf-verify` 全部檢查。

## 風險

- 一次記帳日期都是今天；實際匯款日用「付款日」記，記帳日要改得到各案支出改。
