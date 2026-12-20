# 待辦範本：一鍵把開工前、交屋前的事交辦給業主（自主開發 #378）

- 日期：2026-12-19
- 狀態：完成
- 來源：自主開發 #378；#390（第 17 輪使用者測試）加上項目到期日偏移

## 目標
設計師在案件待辦按「套用範本」，選「開工前準備」「交屋前」等範本，勾掉不需要的項目、選交辦對象（業主／自己）與選填到期日，一次加入；已有同名未完成待辦的項目略過並告知幾項。範本可在「工作室設定」編輯。

## 範圍
- 包含：工作室層級的待辦範本（內建預設＋可編輯、恢復預設）、批次新增待辦 API（含去重）、案件待辦「套用範本」底部面板、設定頁「待辦範本」。
- 包含（#390）：範本項目可選「開工前／完工前 N 天」（0–60，0 是當天），套用時依案件預計開工日、預計完工日算出各項到期日。
- 不包含：每案自訂範本、範本項目各自不同對象、依師傅排程進場日推算、LINE 通知（業主照舊在進度連結「待您處理」看到）。

## 設計方向
- 依 [design.md](../design.md) 使用體驗：底部面板（`sheet`）沿用「存成套組」樣式；範本用 chip 切換，項目為 44px 勾選列，交辦對象用 `segmented`，送出鈕顯示「加入 N 項」。
- 原本新增待辦表單裡的「常用清單」chip（前端寫死的開工前、完工前）改成伺服器範本，內容搬成兩個預設範本（交辦給自己），入口統一為「套用範本」。
- 結果訊息：「已加入 3 項，2 項已有相同的未完成待辦，已略過」。
- #390 面板：有偏移的項目在勾選列下方顯示「到期 2026/12/29（開工前 7 天）」，早於今天加 `badge--overdue`「已過」（照樣帶入）；案件缺該日期時寫「開工前 7 天・案件沒有日期，不帶到期日」，並在清單下方說明缺哪個日期。下方日期欄改名「統一到期日（選填，會取代上面算出的日期）」，填了之後算出的日期加刪除線。
- #390 設定頁：項目文字框下方收合區「到期日（N 項已設／選填）」，每項一列：基準下拉（不設定／開工前／完工前）＋天數。偏移依項目標題對應，改文字框其他行不會掉設定。

## 文件整理
- 無（相關計畫 `2026-12-15-client-assigned-todos.md`、`2026-12-15-todo-handoff-refresh.md` 與程式一致）。

## 假設（重大決策）
- 範本存成 `studio_todo_templates` 單列表的 JSON 文字（同 `studio_care_guides`）：沒有資料列就用程式內建預設；「恢復預設」刪除該列。新表自動納入備份。
- 內建 4 個範本：開工前準備（業主）、交屋前（業主）、開工前施工準備（自己，原「常用清單・開工前」）、完工收尾（自己，原「常用清單・完工前」）。每個範本存「預設交辦給業主」，面板依此預選，可改。
- 去重只比對本案「未完成」且標題（去頭尾空白後）完全相同的待辦；已完成的同名待辦不擋（原「常用清單」連已完成也擋，改為依需求）。同一次送出裡重複的標題也算略過。
- 上限：範本 20 個、名稱 20 字、每個範本 20 項；一次批次最多 30 項、每項 200 字（同待辦標題）。
- #390「開工」用案件的預計開工日 `startOn`、「完工」用預計完工日 `finishOn`（需求寫「交屋前」，介面一律叫「完工前」，與案件欄位同名）；不從師傅排程推算，避免同一範本在不同案件基準不一。
- #390 不做資料遷移：舊資料列的 `items` 是字串陣列，`TodoTemplateItem.UnmarshalJSON` 同時接受字串（視為不設到期日）與物件；物件內仍拒絕未知欄位。API 也因此照樣接受字串項目。
- #390 批次 API：`dueOn`（統一到期日）有值時一律用它，否則用 `dueDates[i]`；`dueDates` 可省略（舊呼叫照舊），有給就要與 `titles` 等長。日期在前端算好再送，後端不讀案件日期，送出的就是面板顯示的。

## 技術設計
- Schema：`studio_todo_templates (id = 1, templates TEXT, updated_at TEXT)`。
- Domain（#390）：`domain/todo_due.go` 的 `TodoDueOffset{anchor: start|finish|"", daysBefore}`、`Valid`、`DueOn(startOn, finishOn)`；前端 `lib/todoDueOffset.ts` 同規則，兩邊共用 `frontend/src/lib/todoDueOffset.cases.json` 測試表。
- Store：`todo_templates.go`（`TodoTemplate{name, forClient, items: TodoTemplateItem{title, anchor, daysBefore}[]}`、`DefaultTodoTemplates`、`ListTodoTemplates`／`ReplaceTodoTemplates`／`ResetTodoTemplates`）；`todos.go` 加 `TodoBulkInput{titles, dueOn, dueDates, forClient}` 與 `CreateTodos`：交易內鎖案件列（`SELECT … FOR UPDATE`）後讀未完成標題，略過重複再逐筆新增。
- API：
  - `GET /api/todo-templates` → `TodoTemplate[]`
  - `PUT /api/todo-templates` `{templates: TodoTemplateInput[]}` → `TodoTemplate[]`
  - `DELETE /api/todo-templates` → 預設 `TodoTemplate[]`
  - `POST /api/cases/{id}/todos/bulk` `{titles, dueOn, dueDates?, forClient}` → `201 {added: Todo[], skipped: number}`
- 前端：`TodoTemplateSheet.tsx`（案件待辦）、`TodoTemplatesPage.tsx`（`/studio/todo-templates`）、`lib/todoTemplates.ts` 改為草稿轉換與檢查；`inputs.ts` 加 `TodoBulkInput`、`TodoTemplateInput`、`TodoTemplateItemInput`（#390）。`CaseTodos` 由案件頁傳入 `startOn`、`finishOn`。

## 步驟
1. [x] schema、store、去重與範本測試 — `schema.sql`、`store/todo_templates.go`、`store/todos.go`
2. [x] httpapi 路由與測試、錯誤訊息、備份種子 — `httpapi/todo_templates.go`、`httpapi/todos.go`、`helpers.go`、`backup_restore_test.go`
3. [x] 前端 API、面板、設定頁與測試 — `api/*`、`components/case/*`、`pages/TodoTemplatesPage.tsx`、`StudioPage.tsx`、`App.tsx`
4. [x] 文件：README 功能
5. [x] #390 到期日偏移：`domain/todo_due.go`、`store/todo_templates.go`、`store/todos.go`、`helpers.go` 錯誤訊息、`lib/todoDueOffset.ts`、`TodoTemplateSheet.tsx`、`TodoTemplatesPage.tsx`、`CaseTodos.tsx`、`CaseDetailPage.tsx`、e2e `todo-templates.spec.ts`

## 驗證方式
- 測試：`store/todo_templates_test.go`（預設、取代、恢復、驗證）、`httpapi/todo_templates_test.go`（批次新增去重、到期日與對象、他案同名不擋、已完成不擋、驗證錯誤、範本 API）；前端 `TodoTemplateSheet.test.tsx`、`CaseTodos.test.tsx`、`TodoTemplatesPage.test.tsx`、`lib/todoTemplates.test.ts`。
- #390 測試：`domain/todo_due_test.go`（共用表）、`store/todo_templates_test.go`（預設偏移、字串項目相容、偏移驗證、批次到期日選擇）、`store/todo_templates_legacy_test.go`（舊資料列照樣讀寫）、`httpapi/todo_templates_test.go`（偏移存取、錯誤訊息、逐項到期日、統一到期日優先、長度不符）；前端 `lib/todoDueOffset.test.ts`、`lib/todoTemplates.test.ts`、`TodoTemplateSheet.test.tsx`（算出日期、已過、缺日期、統一日期取代）、`TodoTemplatesPage.test.tsx`、`CaseTodos.test.tsx`；e2e 驗證開工前 7 天、1 天存成正確日期。
- 指令：相關 `go test`、`vitest`；golangci-lint、`npm run lint`、`typecheck`、`build && size`。

## 風險
- 原「常用清單」使用者找不到：入口改名「套用範本」放在待辦標題列，內容保留為預設範本。
- #390 已存過範本的設計師不會自動拿到新的預設偏移（資料列照舊）；要用的話在設定頁逐項設，或按「恢復預設範本」。
