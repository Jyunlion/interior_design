# 師傅退回請款修改後重送、通訊錄直接核對（自主開發 #237）

- 日期：2026-12-15
- 狀態：完成
- PR：見 `develop` 合併紀錄

## 目標

延伸 #220／#225 師傅請款（[crew-invoice-report](2026-12-15-crew-invoice-report.md)、[crew-claims-statement](2026-12-15-crew-claims-statement.md)）：被退回的請款，師傅不用從頭重填，按「修改後重送」改好再送；設計師在師傅通訊錄就能核對待核對的請款，不用點進每個案件。

## 範圍

- 包含：進場連結「修改後重送」；設計師案件頁與通訊錄標出重送關係；通訊錄「記成支出」「退回」。
- 不包含：重新開啟退回的請款（退回維持不可變，重送是新的一筆）、對帳單上重送。

## 設計方向

「修改後重送」放在退回那筆底下（次要按鈕），表單就地展開，跟「回報請款」同一份表單、同樣大按鈕送出。通訊錄沿用案件頁的 `CrewClaimActions`（主按鈕記成支出、安靜按鈕退回），放在該列連結下方（`docs/design.md`）。

## 假設

- 重送是新的待核對請款，`resubmitted_from` 指向原請款；原請款維持退回與原因，標「已重送」，不再提供重送。每筆退回只能重送一次。
- 只能重送自己這個進場連結的退回請款；占用每連結待核對 20 筆的名額。
- 單據照片：表單帶入原請款的照片，師傅可保留、移除或加新的；保留的照片移到新請款，移除的留在原請款。這樣不用複製照片，也不會讓同一張單據同時屬於兩筆請款。

## 技術設計

- `crew_claims.resubmitted_from`（自我參照，唯一索引）。`CrewClaimInput.resubmittedFrom`（可為 null），建立時在同一交易鎖住原請款，檢查同連結、狀態退回、還沒重送；單據可用沒綁請款的或原請款的照片。
- `CrewClaim` 加 `resubmittedFrom`、`resubmitted`；分享 `shareCrew.claims` 加 `resubmitted`、`resubmission`（不給原請款編號）；`CrewContactClaim` 加 `crewAssignmentId`、`crewName`、`claimant`、`resubmitted`，讓通訊錄的記帳表單能預填付款對象並取得進場連結傳 LINE。
- 退回的 LINE 回覆改成請師傅在連結按「修改後重送」。

## 步驟

1. [x] 後端 schema、store、API 與測試 — `crew_claims.go`、`crew_claim_resubmit_test.go`、備份還原種子
2. [x] 前端：師傅端重送、案件頁標示、通訊錄核對 — `CrewClaims.tsx`、`CaseCrewClaims.tsx`、`CrewContactPage.tsx`

## 驗證方式

- 測試：後端重送（他人連結、待核對、不存在、重複重送、他筆照片、照片移動、待核對上限、通訊錄欄位）、備份還原；前端元件與通訊錄頁面測試。
- 指令：`wf-verify` 全部檢查。

## 風險

- 原請款的照片被保留到新請款後，原請款就看不到那幾張；原請款已標「已重送」，可接受。
