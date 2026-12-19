# 師傅意外險到期日與施工人員名冊

- 日期：2026-12-19
- 狀態：完成
- 來源：自主開發 #326（工班端・功能）

## 目標
大樓裝修多半要向管委會報備施工人員與保險。設計師現在每次都要問師傅、自己打字。把每位師傅的意外險到期日記在通訊錄（師傅可從「我的行程」連結自己填），排程時提醒過期，案件一鍵複製施工人員名冊貼給管委會。

## 範圍
- 包含：師傅通訊錄新增意外險到期日與保險備註（保險公司／保單號碼，選填）；設計師在師傅頁編輯；師傅在「我的行程」連結自己填或更新；案件工班排程與「工班行程」頁對排程期間超過到期日的列顯示警示、沒記到期日的顯示較輕的提示；首頁「今天要做的事」列出 14 天內到期（含已過期）且這 14 天內有排程的師傅；案件工班排程「複製施工人員名冊」；備份還原涵蓋新欄位。
- 不包含：上傳保單照片或文件（理由見假設）；單筆「進場連結」上的填寫（避開 #323 正在改的工地須知區）；勞保、團保等其他保險種類；保險到期的 LINE 提醒訊息。

## 設計方向
- 師傅頁「聯絡資料」卡下方新增「意外險」卡：顯示到期日與狀態徽章（已過期／N 天內到期／有效）、備註、「師傅 12/19 自己填的」；按「編輯」展開日期與備註欄位，「儲存」「取消」；沒資料時顯示「還沒記意外險到期日」與「填寫」，並提示可請師傅從「我的行程」連結自己填。
- 「我的行程」連結頁在進場清單下方加「意外險」區：日期欄＋備註欄＋「儲存」，存好顯示「已更新，謝謝」。說明文字：「填了之後設計師幫您向大樓管委會報備，不用每次再問」。
- 案件工班排程：每列（未完工且結束日不早於今天）在日期下顯示一行：過期為紅字「意外險 12/31 到期，排程到 1/5」並連到師傅頁；沒記到期日為灰字「還沒記意外險到期日」。清單上方有「複製施工人員名冊」按鈕（沒有今天以後的排程時不顯示），複製失敗時顯示可長按選取的文字（沿用 `CopyInvoiceDetails` 做法）。
- 工班行程頁：該天的工班列若已過期，加紅字「意外險已過期」。
- 首頁：沿用 #281 列樣式，文案「師傅意外險快到期 N 位」，細節為案名；只牽涉一案時連到 `?tab=schedule`，多案時在首頁篩選案件。位置放在「師傅請款待核對」之後。
- 名冊文字（zh-TW 純文字；開頭欄位以「後續（需求 #335）」為準）：

```
施工人員名冊
案場：台北市信義區松仁路 100 號 5 樓
1. 王小明（水電）
   電話：0912-345-678
   施工日期：12/21（一）～12/23（三）
   意外險到期：2027/3/31（富邦產險）
2. 木作師傅（木作）
   電話：未提供
   施工日期：12/24（四）
   意外險到期：未提供
```

## 文件整理
- 無（README 師傅通訊錄、我的行程段落與程式碼相符）。

## 假設（重大決策）
- **不收身分證字號與生日**：名冊只列姓名、工種、電話、施工日期與意外險到期日。身分證與生日是個資法上的敏感識別資料，外流風險高，管委會若要求由師傅本人另外提供；系統不設欄位、不在名冊產生。
- **到期日記在師傅通訊錄，不記在每筆排程**：保險跟人走。排程對到師傅的規則沿用現有通訊錄比對（姓名、別名或電話數字相同）；同一排程對到多位聯絡人時取到期日最晚的一位。沒在通訊錄的師傅只會看到「還沒記意外險到期日」的提示。
- **師傅只從「我的行程」連結填**：這條連結本來就是一位師傅一條（`crew_contacts.schedule_token`），寫入只改這位師傅自己的欄位；單筆排程的進場連結可能被轉傳給同班其他人，也正被 #323 修改，不在這裡加。沒有新的分享種類；分享外洩掃描加入「寫入只改自己、看不到別人的保險備註」。
- **警示規則**：只看未完工、結束日不早於今天的排程。排程結束日晚於到期日（到期當天仍算有保）＝過期警示；沒有到期日＝較輕的提示。首頁：到期日在今天＋14 天以內（含已過期）且有未完工排程與今天～今天＋14 天重疊的師傅，每案各算一次。
- **不做保單上傳**：照片流程要另開上傳權限與清理規則，對報備幫助有限（管委會多半只要到期日），先不做；之後有需要再用 `blob.Store` 的分享上傳模式加。
- **師傅填寫不進「最近動態」**：師傅頁顯示「師傅自己填的」與時間即可，避免動態列表變長。

## 技術設計
- Schema（`schema.sql` 末尾）：`crew_contacts` 加 `insurance_expires_on TEXT NOT NULL DEFAULT ''`、`insurance_note TEXT NOT NULL DEFAULT ''`、`insurance_updated_at TEXT`、`insurance_updated_by TEXT NOT NULL DEFAULT ''`（`designer`／`crew`）。備份自動納入，還原測試補種子。
- store：新檔 `crew_insurance.go`：`CrewInsuranceInput{expiresOn, note}`（日期 YYYY-MM-DD 或空白、2000～2099 年、備註 ≤ 100 字）、`CrewInsurance`、`SetCrewInsurance`（設計師）、`SetCrewInsuranceByScheduleToken`（師傅）、`CrewInsuranceByAssignment(ids)`（一次查詢，`DISTINCT ON` 取到期日最晚的聯絡人）。`CrewContact` 加 `insurance`；`CrewSchedule` 加 `insurance`（只有到期日與備註）。`CaseSummary.crewInsuranceDue` 用 `caseSummaryColumns` 子查詢，不增加查詢次數；業主進度連結的摘要清 0。
- httpapi：`PUT /api/crew-contacts/{id}/insurance`（設計師）；`POST /api/share/{token}/insurance`（我的行程連結，`limitShareWrite`、`no-store`，回傳整個行程頁資料）。`GET /api/cases/{id}/schedule` 與 `GET /api/schedule` 每筆加 `insurance{contactId, expiresOn, note, phone}`（只在設計師 API 附上，分享頁共用的 `ListCaseSchedule` 不帶）。
- 前端：`inputs.ts` 加 `crewInsuranceInputFields`；`lib/crewInsurance.ts`（警示判斷、狀態、名冊文字）；`CrewInsuranceCard`（師傅頁）、`CrewInsuranceForm`（我的行程）、`CrewRosterCopy`（案件排程）；`ScheduleTab`、`SchedulePage` 列上警示；`todayTasks` 新焦點 `crewInsurance`。

## 步驟
1. [x] store：欄位、讀寫、排程對應、摘要子查詢與測試
2. [x] httpapi：路由、分享寫入、外洩掃描、備份種子、合約測試
3. [x] 前端：師傅頁、我的行程、排程警示、名冊複製、首頁列與測試
4. [x] 文件：README、本計畫

## 驗證方式
- Go：`httpapi/crew_insurance_test.go`（設計師編輯、師傅寫入只改自己、撤銷連結 404、驗證錯誤、排程附上保險、首頁摘要 14 天規則）、`share_leak_sweep_test.go`、`backup_restore_test.go`、`frontend_contract_test.go`。
- 前端：`crewInsurance.test.ts`、`todayTasks.test.ts`、`CrewScheduleView.test.tsx`、`ScheduleTab.test.tsx`。
- 指令：相關 go test／vitest、golangci-lint、`npm run lint`、`npm run typecheck`、`npm run build && npm run size`。

## 風險
- 師傅名稱在排程與通訊錄寫法不同又沒有電話時對不到，只會顯示「還沒記」的提示。
- 師傅填錯日期設計師不會即時知道；師傅頁會標示「師傅自己填的」供核對。

## 後續（需求 #329）
- 師傅從「我的行程」連結自填意外險，補進首頁「最近的回覆」：`store/activity.go` 新增 `crew_insurance`（`insurance_updated_by = 'crew'`），連到師傅頁 `/crews/:id`；設計師自己改的不算。
- 首頁「師傅意外險快到期 N 位」改依師傅去重：案件摘要多回 `crewInsuranceContactIds`（`CrewInsuranceDue` 為其長度，每案仍各自列出），`todayTasks.ts` 把各案的師傅 ID 聯集後計數。仍是原本那一個子查詢，查詢次數預算不變。
- 測試：`crew_insurance_test.go`（活動項、同一師傅排在兩案的 ID）、`todayTasks.test.ts`、`RecentActivity.test.tsx`。

## 後續（需求 #335）
- 名冊文字開頭改為：`施工人員名冊`、`案名`、`案場`、`施工期間`、`製表日期`。施工期間優先用案件的開工／完工日；沒設就取未完工排程中最早開始到最晚結束；兩者都沒有時省略該行。製表日期為複製當天（`YYYY/M/D`）。
- 沒有意外險到期日的師傅，名冊改寫 `意外險：未提供`（原本是 `意外險到期：未提供`）；有到期日的格式不變。
- 畫面：「複製施工人員名冊」上方新增警示條（沿用過期的 `notice--warning`）：`N 位未提供意外險：師傅名單`，依師傅去重。
- 重大決策：「未提供」＝通訊錄沒記到期日；已過期但有記的仍走原本的過期警示，不算未提供。
- 測試：`crewInsurance.test.ts`（開頭欄位、案件日期優先、未提供名單）、`ScheduleTab.test.tsx`、e2e `handover-calendar-insurance.spec.ts`。
