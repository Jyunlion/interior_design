# 停工紀錄後續：依停工調整完工日、衝突提示

- 日期：2026-12-19
- 狀態：完成
- 需求：#306
- PR：[#360](https://github.com/Jyunlion/interior_design/pull/360)

## 目標
第 11 輪使用者測試發現停工紀錄用不上：找不到改完工日的建議、設計師與業主看到的停工天數不一致、停工與師傅出工衝突沒提示、日誌列表日期格式與文字重複、本週進度沒提停工。讓停工紀錄真的能拿來調整工期、解釋延期。

## 範圍
- 包含：案件頁停工摘要旁「依停工調整完工日（延 N 天）」按鈕；「已計入上次調整 N 天／之後新增 M 天」；日誌表單勾停工時若當天有點工出工回報顯示警告（不擋存）；停工清單標出工衝突與「新增」；日誌列表日期改 `2026/12/20`、自動內容不重複；本週進度 LINE 文字加「本週停工 N 天（原因 …）」。
- 不包含：反向提示（師傅回報出工時發現當天已記停工）、後端與資料表變更。

## 設計方向
- 案件頁：收合的停工摘要保留；下方一行 `hint` 說明分界，再一顆 `button--secondary button--small` 連到 `/cases/{id}/edit?adjust=stops`。沒有新增停工或沒有預計完工日就不顯示按鈕。
- 編輯案件帶 `adjust=stops`：完工日預填「目前完工日＋上次調整後停工天數」（日曆天），原因預填既有建議文字；完工日欄下方 `notice` 說明「從 X 延到 Y，可修改，按儲存才生效」，並捲到可見處。
- 日誌表單：勾「今天停工」且當天有出工回報（`laborDays` 人數 > 0），原因 chip 下方顯示 `notice--warning`「這天師傅回報出工：泥作 2 人，確定要記停工？（仍可儲存）」。
- 停工清單每天旁顯示 `badge--warning`「泥作 2 人出工」，上次調整後的日子標 `badge`「新增」。

## 文件整理
- 無（#300 計畫與程式一致）。

## 假設
- 「已計入上次調整」= 日期不晚於最後一次完工日調整的台北日期（與 #300 規則相同）；有多次調整時，之前的停工都算已計入。
- 建議新完工日直接加日曆天，不扣週日；日期可改。
- 出工判斷包含師傅回報與設計師補登，人數 0 不算。
- 本週停工以本週日誌依日期去重，原因優先順序同後端（天候 → 業主變更 → 缺料 → 其他）。

## 技術設計
- 只改前端；既有 `GET /api/cases/{id}/stop-days` 與 `GET /api/cases/{id}/schedule`（含 `laborDays`）已足夠。
- `lib/stopDays.ts` 新增 `stopSplitText`、`stopAdjustment`、`isAutoStopSummary`、`stopDaysFromLogs`、`laborReportsOn`、`laborReportsText`。

## 步驟
1. [x] `lib/stopDays.ts` 新函式與測試
2. [x] `CaseStopDays` 分界文字、按鈕、衝突標記；`CaseFormPage` 的 `adjust=stops`
3. [x] `SiteLogFormPage` 衝突警告；`SiteLogsTab`／`ProgressView` 日期與重複文字；`weeklyReport` 停工行

## 驗證方式
- 測試：`lib/stopDays.test.ts`、`lib/weeklyReport.test.ts`、`components/case/CaseStopDays.test.tsx`、`pages/CaseFormPage.test.tsx`、`pages/SiteLogFormPage.test.tsx`、`components/case/SiteLogsTab.test.tsx`。
- 指令：`npx vitest run` 上列檔案、lint、typecheck、build + size。

## 風險
- 業主連結工期調整紀錄的原因文字仍是調整當時的快照；設計師端用分界文字解釋，不回頭改舊原因。

## 交付說明

### 重大決策（已照建議處理）
- 建議新完工日 = 目前完工日＋上次調整後停工天數（日曆天），預填但可改，按儲存才生效。
- 不改後端；工期調整紀錄的原因文字維持調整當時內容，設計師端顯示「已計入上次調整 N 天／之後新增 M 天」對應業主看到的數字。
- 衝突警告不擋存，含設計師補登的出工。

### 需要你執行或核准
無。
