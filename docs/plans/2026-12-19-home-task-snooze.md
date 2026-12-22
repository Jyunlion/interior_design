# 首頁待辦「稍後再提醒」（需求 #371）

- 日期：2026-12-19
- 狀態：完成
- 來源：自主開發 #371（設計師日常）；接 #281 [home-today-list](2026-12-15-home-today-list.md)、#358 [home-delay-risk](2026-12-19-home-delay-risk.md)（排序 `todayTaskOrder`）

## 目標
設計師把「今天要做的事」某一列先延到明天或下週一，今天的清單只留現在要處理的；日期到了自動回來，不會漏掉。

## 規則（重大決策已照建議處理）
- 每列右側「稍後」鈕（44px）：點開出「明天」「下週一」與「✕」；選了就從清單消失。
- 延後以「待辦 key ＋ 內容指紋」為單位，指紋＝`label|detail`。同一類待辦內容變了（例如又有新案件延誤、該付款筆數變多）就是新的一筆，照常顯示。
- 「明天」＝台北時間明天；「下週一」＝至少 2 天後的週一，週日不會與「明天」同一天（#376）。到那天 00:00（台北）起自動回到清單。
- 「可能延誤」「該付款」「進場前還缺東西」「圖面更新，師傅還沒看過」「選材該下訂」「業主已回覆，還沒告訴師傅」「請款逾期」「業主已回報匯款」「業主的期限到了」「師傅要的東西」與到期的待辦只能延到明天；師傅停工等回覆、變更單草稿沒傳而師傅停工中不能延後（[crew-site-issues](2026-12-22-crew-site-issues.md)、[home-pending-followups](2026-12-22-home-pending-followups.md)），清單在 `lib/taskSnooze.ts`，後端 `store/task_snoozes.go` 同樣拒絕，測試比對兩邊（#461）。其他待辦不設上限（後端上限 14 天）。
- 清單下方灰字「已延後 N 項」展開：每列顯示「M/D 再提醒」與「取消延後」，取消後立即回到清單。
- 一列有好幾案時一次延後全部，選日期時寫明「N 案都延後」（#477）。

## 儲存決策：伺服器端
設計師手機與電腦都用，延後要同步，所以不用 localStorage。成本小：一張表、三個端點，沿用 `crew_name_dismissals` 的寫法。

## 技術設計
- 表 `task_snoozes (task_key, fingerprint, until_on, created_at, PK(task_key, fingerprint))`，納入備份，備份還原測試補種子列。
- `GET /api/task-snoozes`：只回 `until_on` 在今天（台北）之後的；`PUT /api/task-snoozes {taskKey, fingerprint, until}`（同 key＋指紋覆蓋；順手清掉已過期列）；`POST /api/task-snoozes/clear {taskKey, fingerprint}`。皆 204／200，需設計師登入，未知欄位拒絕，指紋 ≤ 500 字。
- 前端：`lib/taskSnooze.ts`（指紋、選項、拆分可見／已延後）、`components/TodayTasks.tsx`（`SnoozeControl`、已延後清單）、`api/inputs.ts` 兩個輸入欄位清單。
- 不增加案件列表查詢次數（只多一個獨立的小查詢，由 `TodayTasks` 自己載入）。

## 後續（需求 #376，使用者測試第 16 輪）
- 選項按鈕帶日期，例如「明天 12/21」「下週一 12/28」。
- 選項改排在該列下方獨立一行（右對齊），360 寬時列標題不再被擠成多行；`e2e/task-snooze-layout.spec.ts` 以 360 寬驗證標題寬度不變、選項在標題下方、無橫向捲動。
- 「已延後 N 項」改為底線、主色、帶 ▾／▴ 的文字按鈕（44px 高）；展開列表每列顯示標題、內容（案件名稱）、「M/D 再提醒」與「取消延後」。
