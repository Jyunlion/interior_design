# 待辦範本：一鍵把開工前、交屋前的事交辦給業主（自主開發 #378）

- 日期：2026-12-19
- 狀態：完成
- 來源：自主開發 #378

## 目標
設計師在案件待辦按「套用範本」，選「開工前準備」「交屋前」等範本，勾掉不需要的項目、選交辦對象（業主／自己）與選填到期日，一次加入；已有同名未完成待辦的項目略過並告知幾項。範本可在「工作室設定」編輯。

## 範圍
- 包含：工作室層級的待辦範本（內建預設＋可編輯、恢復預設）、批次新增待辦 API（含去重）、案件待辦「套用範本」底部面板、設定頁「待辦範本」。
- 不包含：每案自訂範本、範本項目各自不同到期日或對象、LINE 通知（業主照舊在進度連結「待您處理」看到）。

## 設計方向
- 依 [design.md](../design.md) 使用體驗：底部面板（`sheet`）沿用「存成套組」樣式；範本用 chip 切換，項目為 44px 勾選列，交辦對象用 `segmented`，送出鈕顯示「加入 N 項」。
- 原本新增待辦表單裡的「常用清單」chip（前端寫死的開工前、完工前）改成伺服器範本，內容搬成兩個預設範本（交辦給自己），入口統一為「套用範本」。
- 結果訊息：「已加入 3 項，2 項已有相同的未完成待辦，已略過」。

## 文件整理
- 無（相關計畫 `2026-12-15-client-assigned-todos.md`、`2026-12-15-todo-handoff-refresh.md` 與程式一致）。

## 假設（重大決策）
- 範本存成 `studio_todo_templates` 單列表的 JSON 文字（同 `studio_care_guides`）：沒有資料列就用程式內建預設；「恢復預設」刪除該列。新表自動納入備份。
- 內建 4 個範本：開工前準備（業主）、交屋前（業主）、開工前施工準備（自己，原「常用清單・開工前」）、完工收尾（自己，原「常用清單・完工前」）。每個範本存「預設交辦給業主」，面板依此預選，可改。
- 去重只比對本案「未完成」且標題（去頭尾空白後）完全相同的待辦；已完成的同名待辦不擋（原「常用清單」連已完成也擋，改為依需求）。同一次送出裡重複的標題也算略過。
- 上限：範本 20 個、名稱 20 字、每個範本 20 項；一次批次最多 30 項、每項 200 字（同待辦標題）。

## 技術設計
- Schema：`studio_todo_templates (id = 1, templates TEXT, updated_at TEXT)`。
- Store：`todo_templates.go`（`TodoTemplate{name, forClient, items}`、`DefaultTodoTemplates`、`ListTodoTemplates`／`ReplaceTodoTemplates`／`ResetTodoTemplates`）；`todos.go` 加 `TodoBulkInput{titles, dueOn, forClient}` 與 `CreateTodos`：交易內鎖案件列（`SELECT … FOR UPDATE`）後讀未完成標題，略過重複再逐筆新增。
- API：
  - `GET /api/todo-templates` → `TodoTemplate[]`
  - `PUT /api/todo-templates` `{templates: TodoTemplateInput[]}` → `TodoTemplate[]`
  - `DELETE /api/todo-templates` → 預設 `TodoTemplate[]`
  - `POST /api/cases/{id}/todos/bulk` `{titles, dueOn, forClient}` → `201 {added: Todo[], skipped: number}`
- 前端：`TodoTemplateSheet.tsx`（案件待辦）、`TodoTemplatesPage.tsx`（`/studio/todo-templates`）、`lib/todoTemplates.ts` 改為草稿轉換與檢查；`inputs.ts` 加 `TodoBulkInput`、`TodoTemplateInput`。

## 步驟
1. [x] schema、store、去重與範本測試 — `schema.sql`、`store/todo_templates.go`、`store/todos.go`
2. [x] httpapi 路由與測試、錯誤訊息、備份種子 — `httpapi/todo_templates.go`、`httpapi/todos.go`、`helpers.go`、`backup_restore_test.go`
3. [x] 前端 API、面板、設定頁與測試 — `api/*`、`components/case/*`、`pages/TodoTemplatesPage.tsx`、`StudioPage.tsx`、`App.tsx`
4. [x] 文件：README 功能

## 驗證方式
- 測試：`store/todo_templates_test.go`（預設、取代、恢復、驗證）、`httpapi/todo_templates_test.go`（批次新增去重、到期日與對象、他案同名不擋、已完成不擋、驗證錯誤、範本 API）；前端 `TodoTemplateSheet.test.tsx`、`CaseTodos.test.tsx`、`TodoTemplatesPage.test.tsx`、`lib/todoTemplates.test.ts`。
- 指令：相關 `go test`、`vitest`；golangci-lint、`npm run lint`、`typecheck`、`build && size`。

## 風險
- 原「常用清單」使用者找不到：入口改名「套用範本」放在待辦標題列，內容保留為預設範本。
