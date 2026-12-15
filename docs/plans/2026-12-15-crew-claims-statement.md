# 師傅請款併入通訊錄與對帳單（自主開發 #225）

- 日期：2026-12-15
- 狀態：完成
- PR：見 `develop` 合併紀錄

## 目標

延伸 #220 師傅請款（[crew-invoice-report](2026-12-15-crew-invoice-report.md)）：設計師在師傅通訊錄看到這位師傅跨案的請款；師傅在對帳單看得出哪筆款項是自己請的、哪些還在核對或被退回；記成支出時能一步標已付款。

## 範圍

- 包含：通訊錄師傅頁「師傅請款」區塊；對帳單款項標「您的請款 M/D」與「您送出的請款」清單；「記成支出」表單「已付款」與付款日。
- 不包含：對帳單上重送退回的請款（重送與通訊錄直接核對見 [crew-claim-resubmit](2026-12-15-crew-claim-resubmit.md)）。

## 設計方向

通訊錄沿用「合作過的排程」清單樣式（`group__link`，右側金額＋狀態徽章）；對帳單新區塊放在合計下方、各案款項上方，待核對在前。已付款勾選後才出現付款日（`PaidOnField`，上限今天），跟支出表單一致（`docs/design.md`）。

## 假設

- 請款對到師傅的方式：排程的師傅名稱（空白時用填單姓名）等於通訊錄名字或任一別名；跟對帳單用付款對象比對的規則一致，不比電話。
- 對帳單只列待核對與 60 天內退回的請款；已記帳的請款以支出出現在各案款項，不重複列。合計不含待核對金額。
- 對帳單只顯示案件名稱、請款日、金額、師傅自己寫的明細、狀態與退回原因；不顯示地址、業主、成本、填單人與編號。

## 技術設計

- `store.CrewStatement` 加 `claims`（`CrewStatementClaim`）；`CrewStatementEntry` 加 `claimedOn`（支出由請款建立時為請款日，台北日期）。
- `store.CrewContactDetail` 加 `claims`（`CrewContactClaim`：案件、工種、金額、明細、狀態含 `paid`、退回原因、建立時間），最多 100 筆。
- 比對式 `crewClaimMatch`（`crew_claims.go`）。
- `CrewClaimRecordInput` 加 `paid`、`paidOn`，交給 `newExpenseInput` 驗證（付款日不能晚於今天，未填用今天）。前端 `inputs.ts` 同步。
- 記成支出並已付款時，LINE 回覆改成「我核對好也付款了」。

## 步驟

1. [x] 後端 store／API 與測試 — `crew_statement.go`、`crew_claims.go`、`crew_contacts.go`、`crew_claim_statement_test.go`、分享外洩檢查
2. [x] 前端：記成支出已付款、對帳單、通訊錄 — `CaseCrewClaims.tsx`、`CrewStatementView.tsx`、`CrewContactPage.tsx`

## 驗證方式

- 測試：後端通訊錄與對帳單請款（別名比對、空白師傅名、他人請款不外洩、60 天退回、付款日驗證）；前端元件與頁面測試。
- 指令：`wf-verify` 全部檢查。

## 風險

- 對帳單分享連結多了師傅自己寫的請款明細；外洩檢查已把該師傅的請款列為可見、其他師傅的仍不可見。
