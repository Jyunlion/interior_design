# 首頁待辦「稍後再提醒」（需求 #371）

- 日期：2026-12-19
- 狀態：完成
- 來源：自主開發 #371（設計師日常）；接 #281 [home-today-list](2026-12-15-home-today-list.md)、#358 [home-delay-risk](2026-12-19-home-delay-risk.md)（排序 `todayTaskOrder`）

## 目標
設計師把「今天要做的事」某一列先延到明天或下週一，今天的清單只留現在要處理的；日期到了自動回來，不會漏掉。

## 規則（重大決策已照建議處理）
- 每列右側「稍後」鈕（44px）：點開出「明天」「下週一」與「✕」；選了就從清單消失。
- 延後以「待辦 key ＋ 內容指紋」為單位，指紋＝`label|detail`。同一類待辦內容變了（例如又有新案件延誤、該付款筆數變多）就是新的一筆，照常顯示。
- 「明天」＝台北時間明天；「下週一」＝今天之後的第一個週一（週日→隔天、週一→下週一）。到那天 00:00（台北）起自動回到清單。
- 「可能延誤」與「該付款」最晚只能延到明天（只給「明天」；後端也擋）。其他待辦不設上限（後端上限 14 天）。
- 清單下方灰字「已延後 N 項」展開：每列顯示「M/D 再提醒」與「取消延後」，取消後立即回到清單。
- 篩選中的那一列被延後時一併清掉篩選。

## 儲存決策：伺服器端
設計師手機與電腦都用，延後要同步，所以不用 localStorage。成本小：一張表、三個端點，沿用 `crew_name_dismissals` 的寫法。

## 技術設計
- 表 `task_snoozes (task_key, fingerprint, until_on, created_at, PK(task_key, fingerprint))`，納入備份，備份還原測試補種子列。
- `GET /api/task-snoozes`：只回 `until_on` 在今天（台北）之後的；`PUT /api/task-snoozes {taskKey, fingerprint, until}`（同 key＋指紋覆蓋；順手清掉已過期列）；`POST /api/task-snoozes/clear {taskKey, fingerprint}`。皆 204／200，需設計師登入，未知欄位拒絕，指紋 ≤ 500 字。
- 驗證：`until` 必須晚於今天且 14 天內；`delayRisk`、`payables` 只能到明天。
- 前端：`lib/taskSnooze.ts`（指紋、選項、拆分可見／已延後）、`components/TodayTasks.tsx`（`SnoozeControl`、已延後清單）、`api/inputs.ts` 兩個輸入欄位清單。
- 不增加案件列表查詢次數（只多一個獨立的小查詢，由 `TodayTasks` 自己載入）。

## 測試
- 後端：`httpapi/task_snoozes_test.go`（建立／覆蓋／清除／到期回來、延誤與付款上限、錯誤輸入）、備份還原種子列、未登入端點、前後端欄位對照。
- 前端：`lib/taskSnooze.test.ts`（下週一、選項、拆分、不同指紋照常顯示）、`components/TodayTasks.test.tsx`。

## 後續（需求 #376，使用者測試第 16 輪）
- 「下週一」改為「至少 2 天後的週一」：週日不再與「明天」同一天（週日→8 天後）。選項按鈕帶日期，例如「明天 12/21」「下週一 12/28」。上方規則中「週日→隔天」以此為準。
- 選項改排在該列下方獨立一行（右對齊），360 寬時列標題不再被擠成多行；`e2e/task-snooze-layout.spec.ts` 以 360 寬驗證標題寬度不變、選項在標題下方、無橫向捲動。
- 「已延後 N 項」改為底線、主色、帶 ▾／▴ 的文字按鈕（44px 高）；展開列表每列顯示標題、內容（案件名稱）、「M/D 再提醒」與「取消延後」。
- 測試：`taskSnooze.test.ts`（週日選項、日期欄位）、`TodayTasks.test.tsx`（選項帶日期、已延後列表顯示內容）。
