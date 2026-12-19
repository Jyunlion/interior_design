# 停工紀錄與工期展延依據

- 日期：2026-12-19
- 狀態：完成
- 需求：#300
- PR：[#352](https://github.com/Jyunlion/interior_design/pull/352)

## 目標
設計師在施工日誌標記當天停工與原因，案件自動統計各原因停工天數；調整完工日時有依據可寫，業主問「為什麼延期」時拿得出紀錄。

## 範圍
- 包含：日誌「今天停工」與原因（天候、業主變更、缺料或等料、其他）、案件頁停工統計與日期清單、改完工日時依上次調整後的停工天數預填原因、業主進度連結日誌顯示「停工：原因」小標籤。
- 不包含：自動展延完工日、天氣 API。

## 設計方向
- 日誌表單在「隱蔽工程」上方加「今天停工」勾選；勾了才出現四個原因 chip（`chip-link` + `aria-pressed`，高 44px），未選原因不能存。內容空白時存成「今日停工（原因）」，不必另外打字。
- 案件頁頂部工期區（預計完工下方、工期調整紀錄旁）收合的「停工 N 天：天候 3、業主變更 2」，展開列日期與原因；沒有停工不顯示。
- 編輯案件改完工日時，原因欄若空白，自動帶入「停工 5 天（天候 3、業主變更 2）」並提示可修改；不會自動改日期。
- 進度連結與設計師日誌列表：停工的日誌日期旁顯示 `badge`「停工：天候」。「其他」也顯示（只有標籤，沒有另外的內部備註欄位）。

## 文件整理
- 無（相關文件與程式一致）。

## 假設
- 同一天多篇日誌標停工只算一天；原因不同時依「天候 → 業主變更 → 缺料 → 其他」取第一個。
- 「上次調整後」= 日誌日期晚於最後一次完工日調整（含變更單自動展延）的台北日期；同一天先記停工再調整，那天算進該次調整。
- 沒有調整過就從第一筆停工算起。

## 技術設計
- 資料表：`site_logs` 加 `stop_reason TEXT NOT NULL DEFAULT ''`（`''`、`weather`、`client_change`、`material`、`other`）；冪等 `ALTER ... ADD COLUMN IF NOT EXISTS`，備份為通用欄位傾印，不需改。
- `SiteLogInput` / `SiteLog` 加 `stopReason`；不在清單內回 400。
- 新 API `GET /api/cases/{id}/stop-days` → `{ "days": [{ "date": "2026-12-01", "reason": "weather" }], "lastChangeOn": "2026-12-10" }`（依日期去重、由舊到新）。
- 前端 `lib/stopDays.ts`：統計各原因天數、案件頁摘要文字、完工日調整的建議原因；`CaseStopDays` 元件；`CaseFormPage` 預填。

## 步驟
1. [x] 後端欄位、驗證、停工統計與 API — `schema.sql`、`store/site_logs.go`、`store/site_stop_days.go`、`httpapi/designer.go`
2. [x] 前端型別、日誌表單停工切換、日誌列表與進度連結標籤 — `api/types.ts`、`api/client.ts`、`pages/SiteLogFormPage.tsx`、`components/case/SiteLogsTab.tsx`、`components/share/ProgressView.tsx`
3. [x] 案件頁停工統計、改完工日預填原因 — `lib/stopDays.ts`、`components/case/CaseStopDays.tsx`、`pages/CaseDetailPage.tsx`、`pages/CaseFormPage.tsx`

## 驗證方式
- 測試：`httpapi/site_stop_days_test.go`（去重、優先順序、上次調整日、無效原因、分享連結帶原因）；`lib/stopDays.test.ts`（統計與建議文字）；`SiteLogFormPage.test.tsx`（未選原因擋存、送出原因）；`CaseFormPage` 預填。
- 指令：`go test ./internal/httpapi -run 'StopDay|SiteLog'`、`npx vitest run` 相關檔案、lint、typecheck、build + size。

## 風險
- 同日多篇日誌原因不同時只算一個原因，統計可能和設計師心中略有出入；日期清單列出實際採計的原因。

## 交付說明

### 重大決策（已照建議處理）
- 同一天多篇日誌標停工只算一天，原因依「天候 → 業主變更 → 缺料 → 其他」取第一個。
- 「上次調整後」= 日誌日期晚於最後一次完工日調整（含變更單自動展延）的台北日期。
- 「其他」也顯示給業主，只顯示標籤；停工沒有另外的內部備註欄位，業主看到的內容本來就是日誌內容。
- 勾停工時內容可不填，後端存成「今日停工（原因）」。

### 需要你執行或核准
無（`site_logs.stop_reason` 欄位由伺服器啟動時的冪等 `schema.sql` 自動加上）。

### 流程
1. 寫／編輯日誌勾「今天停工」→ 選原因 chip → `POST /api/cases/{id}/site-logs` 或 `PUT /api/site-logs/{id}` 帶 `stopReason`；未知原因回 400。
2. 案件頁 `CaseStopDays` 呼叫 `GET /api/cases/{id}/stop-days`（`store.ListStopDays` 依日期去重），顯示「停工 N 天：天候 3、業主變更 2」與日期清單。
3. 編輯案件改完工日：`CaseFormPage` 用 `finishChangeSuggestion` 取上次調整後的停工天數，原因欄空白時帶入；送出仍走原本的 `finishChangeReason`。
4. 業主進度連結：`ProgressView` 在日誌日期旁顯示「停工：原因」。

## 後續：業主進度連結顯示完工日改過幾次（#359）

- 現況：#101 起就沒有獨立計畫檔；進度連結已有 `finishChanges`（含變更單加天自動寫入的原因，如「變更單 #2 …：業主同意工期增加 3 天」），但只是常駐清單，沒有次數與目前完工日。
- 變更：進度連結的「工期調整」改為收合的「預計完工 X/X（改過 N 次）」（`share/FinishChangeSummary`），展開列日期異動、舊→新日期與原因；目前完工日取案件 `finishOn`，無則取最後一次調整後日期。沒有調整不顯示。
- 重大決策（已照建議處理）：不加「內部原因」旗標，原因一律給業主看（編輯案件的原因欄本來就提示「業主的進度連結也看得到」）；變更單加天不另外列，沿用既有自動原因文字；不改後端，查詢數與外洩範圍不變。
- 測試：`share/FinishChangeSummary.test.tsx`、`pages/SharePage.test.tsx`。


## 後續：業主進度連結提示排程晚於完工日（#367）

- 現況：使用者測試第 15 輪發現業主連結寫「預計完工 2027/2/26」，排程條最後一組工班卻排到 3/10；設計師看得到延誤警示，業主看不到任何說明。
- 變更：`share/FinishChangeSummary` 多收 `schedule` 與 `today`，用 `scheduleBeyondFinish`（`lib/scheduleChart.ts`）找出「今天起仍未結束、且晚於完工日」的最晚排程結束日，在「預計完工」下方顯示「目前排程到 3/10，設計師會再確認完工日」。一致、已結束或案件沒有完工日時不顯示；沒有工期調整紀錄時也會單獨顯示。設計師端延誤區塊的提示補上「業主連結會顯示排程晚於完工日」。
- 重大決策（已照建議處理）：進度連結的排程沒有「已完工」旗標，以「結束日 ≥ 今天」近似「未完工」，不新增後端欄位；提示不帶工班名稱與內部原因；純前端，重用已載入的 `schedule`，不增加查詢（進度連結預算不變）、外洩範圍不變。
- 測試：`share/FinishChangeSummary.test.tsx`、`lib/scheduleChart.test.ts`。
