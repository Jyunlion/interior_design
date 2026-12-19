# 停工公告：一次套到進行中的案件

- 日期：2026-12-19
- 狀態：完成
- 需求：#331
- PR：<交付後補上>

## 目標
過年等長假前，設計師要一個個跟業主與師傅說明停工期間。改成發一則停工公告（例如「春節停工公告」），套到進行中的案件：日期自動算進各案的可施工日，業主進度連結、師傅進場連結與「我的行程」都出現公告橫幅並可一鍵 LINE 轉傳；設計師從清單逐案複製要貼到私訊的文字。

## 範圍
- 包含：工作室頁「停工公告」新頁（新增、編輯、刪除；標題預設「春節停工公告」、開始與結束日、公告內容、套用案件預設全部進行中案件可取消勾選）；公告期間算進套用案件的可施工日（排程、變更單、停工調整、師傅連結不能施工的日子都跟著算）；業主進度連結、師傅進場連結、「我的行程」在公告期間與開始前 14 天顯示橫幅（含「用 LINE 轉傳」）；每則公告下逐案列出「業主訊息」與各師傅的「師傅訊息」（產生連結後顯示傳到 LINE／複製文字）；完整備份與單案資料下載包含公告；外洩掃描確認 A 案公告不會出現在 B 案連結。
- 不包含：一鍵群發（只產生文字由設計師貼到私訊）、首頁提醒、兩週工班行程與首頁「今天進場」（#328 處理）、行事曆檔。

## 設計方向
- 入口：工作室頁「保養與使用須知」下方新增「停工公告」區塊與按鈕，進 `/studio/stop-notices`。
- 列表：每則公告一張 `.card`：標題、日期區間（`formatDayRange`）、狀態徽章（公告中／N 天後開始／已結束，已結束不再出現在連結）、套用 N 案；「編輯」「傳給業主與師傅」；刪除收在卡片最下方 `<details>`，展開後說明「刪除後連結不再顯示，案件可施工日恢復」再按「確定刪除」。
- 傳送清單：逐案一列（案名），按「業主訊息」→ 產生進度連結 → `ShareActions`（傳到 LINE／複製文字）；該案還沒做完的師傅每人一顆「師傅訊息（工種・師傅）」同樣流程。不做全部一起送。
- 表單：同頁展開；欄位 標題 → 開始日、結束日（兩欄）→ 公告內容（預帶一段可改的文字）→ 套用案件（預設全勾，列出進行中案件＝未封存且未驗收）；錯誤顯示在欄位下方（`useFieldError`）；底部操作列「儲存公告」。
- 分享頁橫幅：頁首正下方 `.notice.notice--warning`（`role="status"`），粗體標題、日期與「停工中」或「N 天後開始」、公告內容、`button--line`「用 LINE 轉傳」（轉傳文字不含連結）。「我的行程」橫幅多一行「影響案件：A、B」。

## 文件整理
- 無（#323 計畫與程式一致）。

## 假設（重大決策）
- 公告日期另存在 `stop_notices`／`stop_notice_cases`，在讀取案件時合併進行事曆（`Case.Calendar()`），不寫進案件的 `extra_off_dates`：刪除或改日期就自動恢復，設計師在編輯案件看到的「其他不施工日」也不會被公告混入。行事曆裡的原因寫公告標題。
- 已結束的公告仍算在可施工日（過去的排程與工期計算不會因公告過期而變），只是連結不再顯示；要讓它不算就刪除。
- 可套用的案件＝未封存且未驗收；編輯時已套用但後來驗收的案件可以保留。公告期間最長 62 天、內容最多 500 字、標題最多 30 字，空白標題用「停工公告」。
- 師傅訊息列出該案還沒回報完工、且結束日不早於今天的排程。
- 業主與師傅的橫幅轉傳文字不含連結，避免把私密連結轉給別人。

## 技術設計
- 資料表（`schema.sql` 末尾冪等）：`stop_notices(id, title, starts_on, ends_on, message, created_at, updated_at)`、`stop_notice_cases(stop_notice_id → stop_notices ON DELETE CASCADE, case_id → cases, PRIMARY KEY 兩欄)` 與 `case_id` 索引。刪除案件時一併刪除對應列。
- `domain.WorkCalendar.WithOffDates(days)`：加入不重複的日期並排序（加法，不改既有函式）。
- `store`：`stop_notices.go`（CRUD、驗證、`ShareStopNotices(caseID, today)`、`CrewScheduleStopNotices(token, today)`、`listCaseStopNotices` 給單案下載）；`caseColumns`／`caseCalendar` 多讀一個子查詢欄位（該案所有公告的區間與標題），`Case.Calendar()` 合併。
- API（設計師）：`GET /api/stop-notices` → `StopNotice[]`（含 `cases[{caseId, name, clientName, crews[{assignmentId, trade, crewName, startsOn, endsOn}]}]`）；`POST /api/stop-notices`、`PUT /api/stop-notices/{id}`（`StopNoticeInput{title, startsOn, endsOn, message, caseIds}`）；`DELETE /api/stop-notices/{id}` → 204。
- 分享：`shareView.stopNotices`（進度連結與師傅進場連結）、`crewScheduleView.stopNotices`（含 `caseNames`）：`[{title, startsOn, endsOn, message}]`，只回今天 ≤ 結束日且開始日 ≤ 今天＋14 天的。
- 單案下載：`CaseRecords.stopNotices`（只有標題、日期、內容）。
- 前端：`lib/stopNotices.ts`（草稿、驗證、狀態、業主／師傅訊息、轉傳文字）、`pages/StopNoticesPage.tsx`、`components/share/StopNoticeBanners.tsx`；`inputs.ts` 加 `stopNoticeInputFields`。

## 步驟
1. [x] domain `WithOffDates`＋測試
2. [x] schema、store CRUD、行事曆合併、分享查詢、單案下載、刪除案件＋測試
3. [x] httpapi 路由、分享欄位；測試（CRUD 驗證、行事曆合併與刪除恢復、橫幅時間窗、外洩、備份種子）
4. [x] 前端型別、`inputs.ts`、`lib/stopNotices.ts`＋測試
5. [x] 停工公告頁、工作室入口、分享頁橫幅＋測試

## 驗證方式
- 測試：`domain/workdays_test.go`、`httpapi/stop_notices_test.go`、`share_leak_sweep_test.go`、`backup_restore_test.go`；`lib/stopNotices.test.ts`、`StopNoticesPage.test.tsx`、`StopNoticeBanners.test.tsx`。
- 指令：相關 `go test -run`、golangci-lint、`npx vitest run` 相關檔案、lint、typecheck、build + size。

## 實作差異
- 業主進度連結查詢預算 39 → 40（多一次查公告）。
- LINE 文字不寫「哪天恢復」：結束隔天可能剛好是不施工日，由公告內容自行說明。

## 風險
- `caseColumns` 多一個子查詢，案件列表每列多一次索引查詢；資料量小可接受。
- 與 #328 同時改到案件行事曆：本次只在 `Case.Calendar()`／`caseCalendar` 合併公告日期，呼叫端不變。

## 後續

### 停工前可以請的款（需求 #340）
- 目標：停工前把錢收進來。即將開始的公告（開始日晚於今天）在卡片上列出套用案件「停工前可以請的款」，有合計，已可請的一鍵請款並傳 LINE；業主訊息可勾選附上「停工前請款：第 N 期 NT$X」（預設不勾）。
- 沿用既有規則：候選分期來自「可以請款」同一個查詢（`triggeredMilestones`，未封存、未請款、未付款、非保留款），「現在可請」就是既有的 `Trigger.Ready`；請款按鈕呼叫既有 `POST /api/payments/{id}/request`，LINE 文字用既有 `paymentMessage`，並經工作室資料提醒（`useStudioGate('payment')`）。
- 預估（`domain.BillingTriggerForecastOn`）：只有工種觸發的分期能依排程預估——「工種進場」在公告開始日前已排進場、「工種完工」在公告開始日前排程全部結束（`MAX(ends_on)`）。驗收、業主確認報價與沒設請款時機的分期沒有預估，只列現在可請的。預估的分期只給「到帳務請款」連結，不在這裡直接請款，避免條件還沒到就誤請。
- 技術：`StopNotice.billing[{milestoneId, caseId, name, ordinal, amount, readyNow, readyOn, triggerKind, trade}]`，依公告的案件順序與期數排序；「第 N 期」是工程款依排序的序號（與業主分期表相同）。`milestoneTriggerQuery` 多讀 `last_end` 與期數兩欄。列表只多一次查詢（有即將開始的公告才查），筆數不影響查詢數（`TestStopNoticeListQueryCountStaysFlat`，上限 6）。
- 前端：`components/PreBreakBilling.tsx`；`lib/stopNotices.ts` 加 `preBreakBillingLine`、`preBreakBillingTotal`、`preBreakReadyText`，`clientStopNoticeMessage` 多一個選填的分期參數。
- 驗證：`domain/billing_trigger_test.go`、`httpapi/stop_notice_billing_test.go`、`lib/stopNotices.test.ts`、`StopNoticesPage.test.tsx`。
- 不包含：首頁停工前提醒。收支頁提醒與一次請多期由 #343 補上（[combined-payment-request](2026-12-19-combined-payment-request.md)）。
## 後續：首頁提醒與已傳／未傳（#338）

- 日期：2026-12-19
- 需求：#338
- 原本沒有記錄「已傳」：新增 `stop_notice_sends(stop_notice_id, case_id, assignment_id, sent_at)`（`assignment_id` 0 代表業主，其餘為師傅排程；兩個外鍵皆 `ON DELETE CASCADE`，備份自動涵蓋、刪案時一併清除）。
- API：`POST /api/stop-notices/{id}/sent`（`{caseId, assignmentId}`，`assignmentId` 0＝業主），回傳更新後的公告；`GET /api/stop-notices` 的案件多 `clientSentAt`、師傅多 `sentAt`。案件不在公告內回 404，排程不屬於該案回 400。
- 前端：按「傳到 LINE」或「複製文字」就記錄（與案件頁其他「已傳 LINE」一樣以按下為準，無法確認真的送出）；傳送清單每列顯示「業主／師傅 已傳／未傳」徽章，卡片提示「還有 N 案沒通知完」。
- 首頁：`TodayTasks` 多讀 `GET /api/stop-notices`（4 次查詢，不隨公告或案件數增加；不動案件列表查詢預算）。公告開始前 14 天內或進行中，且有案件業主或任一未完工師傅未傳，就出一列「春節停工公告：還有 N 案沒通知」，連到 `/studio/stop-notices`；每則公告各一列。
- 重大決策：
  - 修改公告的標題、日期或內容會清掉該公告所有已傳記錄（舊文字已過時，要重傳）；只改套用案件時，被移除的案件記錄清掉，其餘保留。
  - 一案算「沒通知」＝業主未傳，或任何還沒做完的師傅未傳；案件沒有未完工師傅時只看業主。
  - 重複按會更新傳送時間，不累計次數。
- 測試：`httpapi/stop_notices_test.go`（分別記錄業主與師傅、404／400、編輯清除規則、刪案、查詢數固定）、`backup_restore_test.go`、`todayTasks.test.ts`、`StopNoticesPage.test.tsx`。

## 後續：復工清單（#344）

- 日期：2026-12-19
- 需求：#344
- 目標：年後順利開工。公告結束前 3 天到結束後 7 天（含），公告卡片顯示「復工清單」：每個套用案件（未封存、未驗收）的復工日，與復工前 7 個工作天內有排程、還沒回報完工的師傅及確認狀態（已確認／未確認）。
- 規則：
  - 復工日＝公告結束日後第一個可施工日，用該案行事曆（休息日、國定假日、其他不施工日與所有套用的公告）算；「前 7 個工作天」含復工日（`EndAfterWorkingDays(復工日, 7)`）。
  - 師傅列入條件：排程與〔復工日, 第 7 個工作天〕重疊、未回報完工、結束日不早於今天（沿用公告師傅查詢）。進場日＝排程開始日與復工日較晚者；遇到不施工日就往後找第一個可施工日（不超過排程結束日）。
  - 確認狀態直接看排程的 `confirmed_at`（師傅在進場連結按「確認進場」，改期會清掉）。
- 文字（沿用 `crewGreeting`、`clientGreeting`、`formatDay`、`workCalendarLines` 與 `ShareActions` 附連結）：
  - 師傅：「阿木師傅您好，「林宅」年後復工：2/15（週一）起進場。／地址：…／可施工時間：…／請按連結確認進場：」＋師傅進場連結。
  - 業主：「林小姐您好，「林宅」2/15（週一）起復工，第一週安排：・2/15（一） 木作…／施工進度隨時看這裡：」＋進度連結；第一週沒排師傅時改說「還沒安排師傅進場，排好再跟您說」。
- 首頁：`TodayTasks` 沿用既有 `GET /api/stop-notices`，有 `resume` 且有未確認師傅時出一列「復工：N 位師傅還沒確認進場」，連到 `/studio/stop-notices`；每則公告各一列。
- 技術：`StopNotice.resume`（時間窗外為 `null`）`{cases[{caseId, name, clientName, address, workHours, resumesOn, firstWeekEndsOn, crews[{assignmentId, trade, crewName, entersOn, startsOn, endsOn, confirmedAt}]}]}`；`StopNoticeCrew` 多 `confirmedAt`。案件與師傅資料由公告列表原本的兩個查詢多讀幾欄（地址、可施工時間、行事曆欄位、`confirmed_at`）後在 Go 計算，查詢數不變（`TestStopNoticeListQueryCountIsFlat` 仍通過）。新檔 `store/stop_notice_resume.go`、`components/ResumeChecklist.tsx`；`lib/stopNotices.ts` 加 `resumeCrewMessage`、`resumeClientMessage`、`unconfirmedResumeCrews`。
- 重大決策：
  - 停工前就按過的「確認進場」算已確認，不要求年後再按一次：師傅連結確認後不再顯示確認按鈕，若改成只認停工後的確認，師傅無法清掉提醒；要重新確認就改期（改期會清掉確認）。
  - 「年後復工」只在公告標題含「春節／過年／新年」時使用，其他公告（颱風、社區停工）寫「復工」。
  - 只產生文字，不記錄復工訊息已傳／未傳（確認狀態本身就是回覆）。
- 測試：`httpapi/stop_notice_resume_test.go`（復工日、週日開始的進場日、已完工與第 8 個工作天後的師傅不列、時間窗前後、週六日休息的案件、已封存案件不列）、`lib/stopNotices.test.ts`、`lib/todayTasks.test.ts`、`StopNoticesPage.test.tsx`。
- 不包含：復工訊息已傳記錄（師傅週日施工的進場日由 #350 補上）。

## 後續：復工日照「週日也上工」算＋復工提示（#350）

- 日期：2026-12-19
- 需求：#350
- 問題：#344 的復工清單進場日只用案件行事曆，師傅勾了「週日也上工」時，停工結束後的第一個週日仍被算成不施工。
- 規則：
  - 進場日（復工清單與師傅復工 LINE 文字）＝排程開始日與下限較晚者之後，第一個該師傅的可施工日；下限對一般師傅是案件復工日，對「週日也上工」的師傅是公告結束隔天（所以週六結束的公告，週日就進場）。可施工日沿用 `CrewOffDaysBetween` 語意：只覆蓋每週日，國定假日、其他不施工日、公告日照舊不施工（新增 `WorkCalendar.FirstCrewWorkingDay`）。
  - 師傅連結（`ShareCrew`）與「我的行程」：從公告結束日起到該師傅第一個可施工日的前一天（最多 7 天），橫幅改成「年後復工：2/15（週一）起進場」，標題不含春節／過年／新年時寫「復工」（與 #344 同規則）；取代停工公告橫幅，不附停工內容與轉傳按鈕。
  - 「我的行程」同一公告涵蓋多案時取最早的進場日；找不到 7 天內的可施工日就不顯示。
- 技術：`ShareStopNotice.resumesOn`（選填，有值就是復工橫幅）；`CrewShareStopNotices`（師傅連結，用已載入的案件行事曆與排程的 `sundayWork`）取代原本的 `ShareStopNotices`，查詢數不變；`CrewScheduleStopNotices` 改成同一個查詢多讀行事曆欄位與 `sunday_work` 後在 Go 計算。公告查詢範圍多回溯 7 天。橫幅只帶標題、日期、案件名稱與 `resumesOn`，不含其他案件資料，外洩掃描不受影響。
- 重大決策：結束日當天就換成復工橫幅（沒有停工橫幅與復工橫幅同時出現的空窗）；進場當天起橫幅消失。
- 測試：`domain/workdays_test.go`、`httpapi/stop_notice_resume_banner_test.go`、`StopNoticeBanners.test.tsx`。

