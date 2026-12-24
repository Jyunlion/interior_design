# 設計師案件頁與每週 LINE 進度加上工程階段

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #276（設計師日常；延伸 #261 進度連結階段卡）

## 目標
設計師打開案件就看到業主看到的同一句階段，例如「目前：水電進行中・下一步：泥作 12/19・約 35%」；本週進度改寫自己的進度句，見 [weekly-home-report](2026-12-24-weekly-home-report.md)。

## 範圍
- 包含：案件頁頂部（業主聯絡列下方）一行階段；每週進度訊息在本週日誌後加一段階段行；排程分頁改動後案件重新載入，階段跟著更新。
- 不包含：案件列表顯示階段、可調整的階段或百分比。

## 假設（重大決策）
- 規則完全沿用 `progressStage`（台北今天、只算設計師已確認完工的天數）；沒有階段（沒排程且開工日已過或沒填）就不顯示也不寫進訊息。設計階段的說法見 [design-stage-checklist](2026-12-24-design-stage-checklist.md)；案件頁有設計階段區塊時，這一行只在已排第一個工班時顯示。
- 單行版本不列日期區間，只寫工種、下一步進場日、回報完工待確認的工種與百分比（規則見 [shorter-progress-link](2026-12-22-shorter-progress-link.md)）；開工前、完工待驗收、已驗收沿用階段卡第一行的說法。
- 訊息裡的階段行放在本週日誌後、「接下來一週預定」前。

## 技術設計
- 後端：`caseWithSummary` 改回傳 `caseDetail{CaseWithSummary, stage}`，讀該案排程後呼叫 `progressStage`（`progress_stage.go`）；只有單一案件的回應（取得、新增、修改、封存）多一次查詢，案件列表不算。
- 前端：`Case.stage?`；`lib/progressStage.ts` 新增 `stageSummaryLine`；`CaseDetailPage` 顯示 `.case-head__stage`；`ScheduleTab` 新增 `onChanged`。
