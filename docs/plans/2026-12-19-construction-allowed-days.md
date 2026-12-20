# 案件可施工日：不施工的星期、國定假日、社區不施工日

- 日期：2026-12-19
- 狀態：完成
- 需求：#323、#328（後續）
- PR：<交付後補上>

## 目標
大樓案常被管委會限制施工日（週日、國定假日、社區大掃除）與施工時間。設計師要能逐案設定，排程與完工日只算可施工日，避免排到被管委會擋的日子。

## 範圍
- 包含：案件設定不施工的星期（預設週日）、「國定假日不施工」（預設開，含補假）、其他不施工日、可施工時間文字；2026、2027 年國定假日靜態資料；變更單追加工期、依停工調整完工日、師傅改期未填完成日時保留的工期，都只算可施工日；排程表單顯示「共 N 個可施工日」與涵蓋不施工日的警告（不擋存），師傅改期申請也提示；師傅進場連結工地須知區顯示可施工時間與排程期間接下來不能施工的日子；業主變更單連結的「同意後預計完工日」依同一規則預估。
- 不包含：各師傅自己的行事曆、自動改既有排程、行事曆檔（兩週工班行程、首頁「今天進場」、LINE 進場訊息、「我的行程」已由 #328 補上，見「後續」）。

## 設計方向
- 編輯案件在「工地須知」下方新增「可施工日」fieldset：7 顆星期 chip（`chip-link` + `aria-pressed`，至少 44px，`aria-label`「週日不施工」）、國定假日勾選、日期欄＋「加入」按鈕與可移除的日期 chip、可施工時間單行輸入與說明。
- 排程表單日期下方：`hint`「共 N 個可施工日」；涵蓋不施工日時 `notice--warning`「這段期間有不能施工的日子：12/25（五）行憲紀念日、12/27（日）。仍可儲存，記得跟師傅講好那幾天不進場。」（週休只顯示日期，假日加名稱，最多列 6 天）。
- 師傅連結工地須知：粗體「可施工時間：」「這段期間不能施工：」兩行在原本須知文字之前；只有其中一項有值也會顯示這區。

## 文件整理
- 無（相關計畫 #290、#300、#306 與程式一致）。

## 假設（重大決策）
- 設定存在 `cases` 表的新欄位（不另開資料表）：備份為整表傾印、案件下載為 `Case` JSON，自動包含。
- 國定假日用行政院人事行政總處 115、116 年辦公日曆表，含週末的國定假日、補假與 2027/12/31（117 年元旦補假）；2025 年起已無補班，資料不含補班日。2028 年以後只算每週不施工日，需每年補資料。
- 變更單「工期增加 N 天」改為 N 個可施工日（既有案件預設週日與國定假日不施工，會比日曆天晚）；理由是需求明訂完工日只算可施工日。想維持日曆天可把星期全部取消並關掉國定假日。
- 師傅改期沒填完成日時，保留原排程的可施工日數；原排程全落在不施工日時退回日曆天差。
- 「週日也上工」（#290）與案件行事曆分開：勾了仍會在排程警告週日不能施工，因為社區規定通常優先。
- 七天全設不施工時，推算退回日曆天，避免無限迴圈。

## 技術設計
- `domain/holidays_tw.go`（靜態資料）、`domain/workdays.go`：`WorkCalendar{offWeekdays, offDates[{date, reason}]}`、`OffReason`、`AddWorkingDays`、`WorkingDaysBetween`、`OffDaysBetween`、`EndAfterWorkingDays`；前端 `lib/workCalendar.ts` 同一套規則（假日資料不重複，由後端隨案件提供）。
- 資料表：`cases` 加 `off_weekdays TEXT DEFAULT '0'`、`work_on_holidays BOOLEAN DEFAULT false`、`extra_off_dates TEXT DEFAULT ''`、`work_hours TEXT DEFAULT ''`（`schema.sql` 末尾冪等 `ADD COLUMN IF NOT EXISTS`）。
- API：`CaseInput` 加 `offWeekdays []int`（省略＝`[0]`，0–6 去重排序）、`workOnHolidays`、`extraOffDates []string`（YYYY-MM-DD，最多 60 天）、`workHours`（最多 100 字）；`GET /api/cases/{id}` 多回 `workCalendar`（已展開假日，列表不回）；分享連結：變更單與進度連結 `case.workCalendar`，師傅連結 `crew.workHours`、`crew.workCalendar`。
- 後端：`extendFinishForChangeOrder` 用 `AddWorkingDays`；`normalizedReschedule` 用 `keptDurationEnd`。

## 步驟
1. [x] `domain` 假日資料與可施工日計算＋測試
2. [x] `cases` 欄位、`CaseInput` 驗證、案件詳情 `workCalendar`；變更單展延、師傅改期
3. [x] 分享連結欄位；前端型別、`inputs.ts`、`lib/workCalendar.ts`
4. [x] 編輯案件「可施工日」、排程表單警告、停工調整、變更單預估、師傅連結工地須知與改期預估

## 驗證方式
- 測試：`domain/workdays_test.go`；`httpapi/work_calendar_test.go`（預設值、驗證、變更單依可施工日展延、師傅連結）；`crew_reschedule_test.go`、`change_order_days_test.go`、`backup_restore_test.go` 更新；`lib/workCalendar.test.ts`、`lib/stopDays.test.ts`、`lib/crewReschedule.test.ts`、`CaseFormPage.test.tsx`、`ScheduleTab.test.tsx`、`SharePage.test.tsx`。
- 指令：`go test ./internal/...`、golangci-lint、`npx vitest run` 相關檔案、lint、typecheck、build + size。

## 風險
- 變更單工期換算方式改變，業主可能以為是日曆天；變更單連結的預估日期已依新規則顯示。
- 國定假日資料到 2027 年底，需每年更新 `holidays_tw.go`。

## 交付說明

### 重大決策（已照建議處理）
- 見「假設（重大決策）」。

### 需要你執行或核准
無（新欄位由伺服器啟動時的冪等 `schema.sql` 自動加上）。

### 流程
1. 編輯案件「可施工日」→ `PUT /api/cases/{id}` 帶四個欄位 → 存入 `cases`。
2. 案件頁 `GET /api/cases/{id}` 回 `workCalendar` → 排程表單、停工調整（`stopAdjustment`）用它推算與警告。
3. 業主同意變更單 → `extendFinishForChangeOrder` 以可施工日延完工日並記工期調整紀錄。
4. 師傅連結顯示可施工時間與不能施工的日子；改期未填完成日時前後端都保留可施工日數。

## 後續：#328 工班端照可施工日

身為師傅，兩週行程、首頁今天進場與 LINE 進場訊息都照案件可施工日與可施工時間，不會被叫去社區不准施工的日子。

### 範圍
- 兩週工班行程、首頁「今天進場」：改用各案行事曆，取代 #283 的週日規則；不能施工的日子不列為進場，當天另列「不能施工：王宅（週日）、林宅（行憲紀念日）」（同案只列一次，已完工的不列）。首頁只有不能施工的案件時也顯示那行灰字。
- LINE 進場訊息（排程頁傳連結與首頁明天提醒共用 `crewMessage`）：地址下方加「可施工時間：…」與「這段期間不能施工：…」（只列今天以後、排程期間內），沒設就不加。
- 跨案「我的行程」：每筆大字日期下方顯示該案「可施工時間：」「不能施工：」（今天以後、排程期間內）。
- 單案進場連結工地須知：勾「週日也上工」時不再列每週日。

### 假設（重大決策）
- 「週日也上工」只抵銷每週日不施工（案件預設），國定假日與社區不施工日仍不列為進場；理由是 #290 的勾選本來就是推翻週日規則，而社區規定優先。排程表單仍照 #323 警告週日。
- 原本週日規則會在週日剛好是進場或完工日時照列；改後只要那天案件不能施工就不列進場（改列在不能施工那行），師傅當天回報完工仍照列。
- 不能施工的日子由後端依案件設定算好，只回排程期間內的日子（`offDays`），不把整份行事曆附在每筆排程上，避免兩週列表重複送幾十筆國定假日。

### 技術設計
- `domain.WorkCalendar.CrewOffDaysBetween(start, end, sundayWork)`。
- `store.CrewAssignment` 多回 `workHours`、`offDays`（排程整段）；`CrewScheduleVisit` 多回 `workHours`、`offDays`（今天起）。所有回排程的 API（`GET /api/schedule`、案件排程、明天提醒）都帶到。無新資料表或欄位。
- 前端 `lib/schedule.ts`：`offDayOf`、`offCasesOnDay`、`workCalendarLines`；`scheduledCrewsOnDay` 改看 `offDays`。

### 驗證方式
- `domain/workdays_test.go`（週日也上工只抵銷每週日）、`httpapi/work_calendar_test.go`（兩週列表與我的行程的 `offDays`、`workHours`）、`crew_schedule_link_test.go`（我的行程欄位）；`lib/schedule.test.ts`、`SchedulePage.test.tsx`、`UpcomingCrews.test.tsx`、`CrewScheduleView.test.tsx`、`SharePage.test.tsx`。

### 需要你執行或核准
無。

## 後續：#339 加入行事曆的檔案照可施工日

身為師傅，我想要加入行事曆的檔案也跳過案件不能施工的日子並寫上可施工時間，讓手機行事曆和連結一致。

### 範圍
- 單筆進場連結的「加入行事曆」（`/api/share/{token}/calendar.ics`）、「我的行程」訂閱（`schedule.ics`）、設計師的案場行事曆訂閱裡的工班排程：跨到不能施工日的排程，都改成只涵蓋可施工日的事件。
- 說明欄多「可施工時間：…」與「不能施工：12/25（五）行憲紀念日、12/27（日）…」（最多列 10 天，超過寫「等 N 天」）。
- 順手修正：師傅端 `offDays` 原本沒併入停工公告日（只有 `Case.Calendar()` 有），現在一併計入，連結、兩週行程、我的行程也因此跟著正確。

### 假設（重大決策）
- 採「拆成連續可施工日的多個事件」，不用 `RRULE` 加 `EXDATE`：不依賴各家行事曆對重複事件例外日的實作差異（Google 訂閱檔、iOS 對 `VALUE=DATE` 的 `EXDATE` 支援不一），單次匯入也不會變成師傅不容易改的重複事件。代價是跨很多不施工日時事件變多。
- 第一段沿用原本 UID，後續段 UID 加 `-part2`、`-part3`…（放在 `@` 之前），訂閱檔更新時才會被視為同一排程的各段。
- 整段排程都落在不能施工日時保留整段單一事件，避免檔案裡什麼都沒有。
- 「週日也上工」沿用 `CrewOffDaysBetween`，只抵銷每週日；國定假日、社區不施工日與停工公告仍跳過。
- 「我的行程」檔案用排程整段的不能施工日（不只今天起），避免已過日期又被補回事件。

### 技術設計
- `ical.Event.SkipDays`：只作用於整天事件，輸出時 `splitAroundSkipDays` 拆段；有時間的事件不拆。
- `httpapi/calendar_work.go`：`offDayTimes`、`workCalendarDescriptionLines`；三個事件建構（`crewVisitEvent`、`crewScheduleEvent`、`crewEvent`）套用。
- `store`：`crewCalendarScan` 多讀停工公告日（`crewStopNoticeOffColumn`）；`CrewScheduleVisit.ScheduleOffDays`（不輸出 JSON）。無新欄位或資料表。

### 驗證方式
- `ical/ical_test.go`（拆段、邊界、全部跳過、有時間事件、折行與無網域 UID）、`httpapi/calendar_work_days_test.go`（三種檔案、停工公告、週日也上工）。

### 需要你執行或核准
無。

## 後續：#342 國定假日資料到期提醒

身為維護者，國定假日資料快用完時測試會提醒，並寫清楚每年更新步驟。

### 範圍
- `domain.HolidayDataIsCurrent(holidays, now)`：以台北時間，資料一定要涵蓋今年；7 月 1 日起（人事總處約 6 月公布明年日曆）也要涵蓋明年。單元測試用注入的時間（含 UTC 晚間已跨月）；另一個 `TestHolidayDataIsCurrentToday` 用真實時鐘，失敗訊息指向 `docs/deploy.md`「每年更新國定假日資料」。
- 案件表單：新增 `GET /api/holiday-coverage`（設計師登入後可用）回 `{throughYear}`；開始或完工日超過該年且「國定假日不施工」開著時，在勾選下方顯示「國定假日資料只到 YYYY 年」與補救方式（用其他不施工日補）。
- 更新步驟寫在 `docs/deploy.md`。

### 假設（重大決策）
- 前端沒有國定假日副本（可施工日一律由後端算好回傳），所以不需要前後端比對測試；年份用小 API 取得，不在前端寫死，避免多一份要同步的資料。
- 超過資料年時不改變計算（國定假日視為未知、不排除），只加提示。真實時鐘測試在每年 1 月 1 日起會失敗，這是刻意的提醒。

### 驗證方式
- `domain/workdays_test.go`、`httpapi/designer_holiday_coverage_test.go`、`CaseFormPage.test.tsx`。

### 需要你執行或核准
無。每年 6 月後要照 `docs/deploy.md` 補下一年資料（2028 年資料須在 2027-01-01 前補上，否則測試會失敗）。

## 後續：排程進場日預設下一個可施工日（自主開發 #400）

- 工班排程表單的「進場日」預設改為今天起第一個可施工日（`nextWorkingDay`，用案件的 `workCalendar`：不施工星期、國定假日、社區不施工日、停工公告）；今天可施工就是今天。沒有日曆或全週都不施工時維持今天。完成日預設不變（空白）；加入一筆後保留上一筆的進場日。
- 測試：`workCalendar.test.ts`、`ScheduleTab.test.tsx`（今天與明天不施工時預設後天、不出現不能施工提示）。Playwright 依「今天」回報完工或出工的 spec 改為明確填今天，避免週日或假日執行時進場日變成明天。
