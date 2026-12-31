# 架構

依程式碼整理的現況（2026-12-28 核對）。新功能照這份做；要改結構另開重構項目，不混在功能 PR 裡。

## 概觀

模組化單體：一個 Go 程式同時提供 JSON API 與前端靜態檔，跑在 Cloud Run（最多 1 個 instance）。設計師登入後操作；業主與師傅只開分享連結。部署、環境變數與 AI 金鑰見 [deploy.md](deploy.md)。

```mermaid
flowchart LR
  D[設計師手機] -->|登入 cookie| S
  C[業主／師傅手機] -->|分享連結 /s/:token| S
  S[Go server<br/>API + SPA] --> P[(PostgreSQL)]
  S --> G[(Cloud Storage)]
  S --> A[Gemini／Claude API]
  J[Cloud Scheduler] -->|X-Job-Token| S
```

## 參考資料

未上網重新查證，依熟知的公開準則整理（未查證）。

| 參考 | 連結 | 採用的做法 |
|------|------|-----------|
| go.dev Organizing a Go module | https://go.dev/doc/modules/layout | `cmd/` 薄 main、程式放 `internal/` |
| Martin Fowler：MonolithFirst | https://martinfowler.com/bliki/MonolithFirst.html | 單一部署的模組化單體 |
| The Twelve-Factor App | https://12factor.net/ | 設定全走環境變數，日誌寫 stdout |
| PostgreSQL wiki：Don't Do This | https://wiki.postgresql.org/wiki/Don't_Do_This | 不用 `serial`、不用 `money` 型別 |
| OWASP ASVS | https://owasp.org/www-project-application-security-verification-standard/ | 邊界驗證輸入、分享連結逐筆檢查權限、公開端點限流 |

## 資料夾結構

```
backend/
  cmd/server      正式程式進入點：讀環境變數、組裝 store／blob／httpapi
  cmd/restore     從備份 JSON 還原（說明見 deploy.md）
  cmd/seedbig     本機大量資料量測、SQL 追蹤與首頁同時載入（`-home -db-latency 10ms` 模擬遠端資料庫；CI 不跑）
  cmd/rehearse    上線前演練升級與退回（說明見 deploy.md）
  cmd/snapshot    抓取各 API 回應前後比對，用在重構前後確認行為不變
  internal/domain   純商業規則：金額、稅、付款節點、請款時機、結算、保固、報價差異、可施工日與國定假日（不碰資料庫與 HTTP）
  internal/store    資料存取與用例：每個功能一個檔案，schema.sql 內嵌
  internal/httpapi  路由、輸入解析、權限、分享頁組裝、快取與限流
  internal/linechat LINE 匯出檔解析與每日整理（Gemini／Claude／純文字）
  internal/drawingreview AI 檢查圖面：提示詞、輸出格式與 Claude 呼叫
  internal/blob     照片儲存介面（本機目錄、GCS、加前綴）
  internal/ical     行事曆 .ics 輸出（日期事件可跳過不施工日，拆成連續可施工日事件）
  internal/quotexlsx 報價單／變更單 Excel（.xlsx）版面輸出（excelize）
  internal/photometa 去掉照片的 EXIF、GPS 等中繼資料（JPEG、PNG、WebP、HEIC），只依賴標準函式庫
  internal/applog   slog JSON 日誌格式
  internal/samplecase 用一般的 store 函式建立範例案件
  internal/storetest 測試用資料庫建立
  internal/repocheck Go／golangci-lint 版本一致檢查
frontend/
  src/api         API client、型別、送出欄位白名單（見 API 規範）。`client.ts` 只放首頁第一眼與提醒、`casePage.ts` 案件頁第一眼、`share.ts` 與 `crewShare.ts` 分享頁，其他依領域分檔，避免首頁變大；`ApiError`、`prefetch` 從 request.ts 匯入，型別用 `import type`
  src/pages       路由頁面
  src/components  共用元件；case/ 案件頁分頁、share/ 業主與師傅連結頁、quick/ 快速新增、plan/ 圖面標位置、desk/ 只在寬螢幕用 `lib/deskPart.ts` 延遲載入的畫面（下載失敗就用手機版）
  src/lib         純函式（金額、提醒判斷、文字產生等），與測試放一起
  src/styles      單一功能的 CSS，由該元件 import；共用樣式與變數在 src/index.css
  e2e/            Playwright 端對端測試；標 `@iphone` 的關鍵流程另外用 WebKit（iPhone）跑一次
```

## 模組與依賴方向

| 模組 | 職責 | 可以依賴 | 不可依賴 |
|------|------|---------|---------|
| `domain` | 商業規則與計算 | 標準函式庫 | 其他 internal 套件 |
| `blob`、`ical`、`applog`、`photometa` | 基礎設施（GCS 走 REST，不用 SDK） | 標準函式庫 | `store`、`httpapi` |
| `quotexlsx` | 報價單 Excel 版面（只收業主看得到的欄位，沒有成本） | 標準函式庫、excelize | `store`、`httpapi` |
| `linechat` | 對話解析與摘要 | 標準函式庫、外部 AI API（REST／anthropic-sdk-go） | `store`、`httpapi` |
| `drawingreview` | 圖面檢查的請求與結果型別、Claude 呼叫 | 標準函式庫、anthropic-sdk-go | `store`、`httpapi` |
| `store` | 資料表與用例、交易 | `domain`、`blob`、`photometa`、`linechat`、`drawingreview` | `httpapi` |
| `httpapi` | HTTP 邊界 | `store`、`domain`、`linechat`、`drawingreview`、`ical`、`quotexlsx` | — |
| `cmd/*` | 組裝 | 全部 | — |

Go 的依賴方向由 golangci-lint `depguard`（`backend/.golangci.yml`）檢查：`domain`、`blob`、`ical`、`applog`、`linechat`、`quotexlsx`、`drawingreview` 不可 import 其他 internal 套件；`store` 不可 import `httpapi` 則由編譯器的循環 import 檢查擋住。

前端：會重讀的清單用 `useFreshLoad`（只收最後一次請求；直接套用伺服器回覆時呼叫 `changed()`），`staleLoads.test.ts` 擋下沒防護的寫法。`pages` → `components` → `lib`、`api`；`lib` 不 import React 元件（測試檔除外）。非同步完成才改清單的元件（`PhotoUploader` 的 `onChange`）傳出「怎麼改」的函式，呼叫端一律套在最新的 state 上（`setX((current) => change(current))`），不要用畫面當下的清單。

## 資料模型

完整定義看 `backend/internal/store/schema.sql`，以案件（`cases`）為中心。下面只寫看欄位名稱猜不到的用法與共用的定義。

### 報價與金流

- 報價與請款的主要資料表：
  - `quotes`（版本；`exclusions` 是不含清單（JSON 字串陣列），和條款一樣隨版本鎖定；`left_out` 記試算拿掉或延後的項目對應哪一條、確認了沒，對外連結要清掉（`domain/left_out.go`）；`superseded` 是沒簽過就改成下一版的，`shown_installments` 存它傳出時的分期與請款時機，`installment_changes` 存簽名或被取代當下和上一版的分期差異，之後不重算）→ `line_items`（`space` 空字串等於全室／未分，存檔時由 `domain.ItemSpace` 統一；`outlet_kind`、`outlet_count` 記來自開關插座表的哪一種、當時幾處；`cabinet_kind`、`cabinet_width_cm` 記來自櫃體表的哪一種、當時共寬幾公分；`surface_kind`、`surface_amount` 記來自面材表的哪一種、當時含損耗幾平方公分（踢腳是公分）；`list_detail` 是帶入當時各空間或各座的明細文字，業主看得到，隨版本凍結；`cases.unneeded_quote_items` 是漏項提醒裡這案標過「不需要」的項目，各版報價共用，不進任何連結）。
  - `crew_price_requests`（向師傅詢價，屬於案件不屬於某一版報價，項目為 JSON）→ `crew_price_quotes`（一位師傅一列；`draft` 是還沒送的，`revision`、`seen_revision`、`used_revision` 比出「新的」與「帶入後改價」；項目可帶 `selectionId` 與 `material`（業主確認的材料文字快照），改選後由設計師更新並算進指紋；每列一個 `crew_price` 連結，頁面不帶案名、業主與地址；`source_text` 是貼上的原文，`pasted_revision` 等於 `revision` 表示這份是貼上的，貼上不產生連結，連結也不帶原文）。
  - `crew_work_orders`（發包單，一個版本一列，內容在 `terms` JSON；`series` 0 是原本那份、1 起是各筆追加，確認過的列不再改寫。工錢仍只看 `crew_assignments.agreed_pay`：有發包單時由它寫入，等於各 `series` 最新確認版的合計，其他路徑不能直接改；`terms.payStages` 是選填的分期 %，各期金額由 `domain.AgreedPaySplit` 算，不存；已請＝待核對照請的、已記帳照記的，另加 `store.directPay` 判定確定屬於這趟的支出）。
  - `change_orders`（編號由 `nextChangeOrderNumber` 給；刪掉傳過的單時，`cases.last_shown_change_order_number` 記住它的編號；`revises_id` 指向業主退回、由它接續的那一張）。
  - `payment_milestones`／`milestone_payments`、`case_expenses`、`settlements`、`client_refunds`／`deleted_client_refunds`（溢收退款與刪除稽核）。`cases.profit_level_seen` 記設計師看過的預估毛利警示等級，毛利本身不存，每次由 `store/case_profit.go` 算。`payment_transfer_reports.batch_id` 是同一次匯款分到多期的各列，對帳、動態與件數都算一筆。`crew_claims.adjust_reason` 是少記的原因，師傅看得到。
- **概算**：`case_estimates`（每版一列，`lines` 為 JSON，傳出後鎖定；`given_at` 是第一次真的傳給業主的時間，判斷「業主看過概算」一律用它）；`estimate_defaults` 跨案，記住設計師自己填過的金額（主鍵 `trade_key, house_type, level`）。
- **業主說的上限**：`cases.client_limit`（含稅，0＝沒說過）只給設計師，分享內容不帶。
- **之後再做**：`cases.later_items`（JSON 欄位）存報價延後的項目，放進哪張報價或變更單由 `domain/later_items.go` 讀取時推算，不存；分享連結不帶。試算本身只存在手機（`quoteTrial:<報價 id>`）。
- **舊案帶入報價**：`GET /cases/{id}/quote-sources/{quoteId}`，舊客人的內容在 `store/past_quotes.go` 拿掉，相近排序在 `domain/quote_similarity.go`，數量換算是前端純函式 `lib/pastQuote.ts`；項目庫單價一律用 `catalogPricesOf` 一次查完。
- **下一份報價的條款**：`GET /api/studio/next-quote` 與開新報價共用 `newCaseTerms`，取最近一份有條款的報價（不含範例案件），沒有就用內建預設。
- **請款時間估計**：`domain.EstimateBillingDays` 是唯一定義，業主連結、帳務分頁與現金流共用；`cases.payment_outlook_hidden` 只決定業主看不看得到。期名是完工驗收、驗收點交這類而沒設時機的，由 `domain/implied_trigger.go` 當成「驗收完成」，不存；SQL 用同一個樣式。期名寫了工種（油漆完工、木作進場）的，用該工種最後／第一個可施工日推日期，不算達成條件；驗收日與工錢共用 `ExpectedAcceptanceOn`。
- **工種成本**：`domain/case_profit.go` 是唯一定義，預估毛利與現金流共用；`domain/case_outgoings.go` 把還沒付的部分拆成待核對請款、談好未請款與還沒談好，`store/cash_flow_outgoings.go` 只決定日期。
  - `cash_balance`（一列）是帳上現金、填的日期與當天已計入的紀錄，由 `GET /api/cash-flow` 的 `balance` 回傳，不進任何分享連結。
  - `studio_costs` → `studio_cost_terms`（每次修改一個版本，`from_month` 起生效，`every_months` 0 是單次）、`studio_cost_months`（單月金額，0 是沒付）是工作室開銷，日子只由 `domain.StudioCostPlan.DueBetween` 算，也不進分享連結。
- **已請款未收**：條件與合計只用 `store.awaitingClientPayment` 與 `receivableTotals`，各頁數字才會一樣。
- **接案試算**：`GET /api/workload`（`store/workload.go`、`domain/case_habits.go`）用做完的案子推算分期、成本與付款時間；`/api/cash-flow` 的 `days` 為 14～183。
- **結案檢討**：`/api/cases/{id}/lookback`（`learn`、`unlearn` 帶進項目庫與復原），總數沿用同一份毛利計算；`cases.learned_costs`（JSON）記帶進去的舊價與新價，不進任何連結；`unneeded_quote_items` 也存 `lesson:<工種>`。
- **材料行月結對帳**：`vendor_checks`（一家一個月一張進行中的）、`vendor_check_lines`（勾選、帳單金額、付款當時的金額與預計付款日），寫入先鎖 `vendor_checks` 再鎖支出；記帳與復原和付師傅款共用 `store/pay_together.go`。對帳本身不進毛利與現金流，只有真的支出與付款會。
- **勞務報酬單**：`labor_receipts`、`labor_receipt_expenses`（一筆支出只在一張，存開單當時的金額與文字），沒有明細的單由 `dropEmptyLaborReceipts` 清掉。各清單的 `laborReceipt`（沒有＝不用開、`id` 0＝還沒開）只由 `LaborReceiptMark.of` 決定；不進任何分享連結。
- **一次付師傅款**：`crew_payouts`、`crew_payout_expenses` 記這次的名單與進度（一筆支出只在一份），寫入先鎖名單再鎖支出；付了款還沒通知的記在 `crew_pay_notices`，由今天收尾列出 7 天內的；`crew_bank_accounts` 的帳號只由師傅詳情與 `/api/payouts` 回傳，不進分享連結、通訊錄清單與案件匯出，整份備份有。

### 設計

- **設計階段清單**：不存，由 `httpapi/design_stage.go` 的 `designStageOf` 從現有資料算，案件頁與業主進度共用；只有「不需要」的步驟存在 `cases.design_steps_skipped`。洽談中的客人（`/api/leads`）建案後的下一步也用它，需要的狀態都加在 `caseLeads` 那一個查詢裡。
- **設計總覽**：`GET /api/cases/{id}/design-overview` 一次讀完各列的狀態，和定案總覽共用平行讀取。設計定案說明書（`/api/cases/{id}/handbook`）也讀同一批資料，`cases.handbook`（JSON）只存選了哪些頁與版次。封面 `cases.cover_photo_id`（null＝自動、0＝不放、其他＝選的照片）跟著案件列表一起回傳。
- **一個空間一頁**：`GET /api/cases/{id}/spaces`（`store/case_spaces.go`）平行讀各清單後依空間分組，不存資料；空間寫法的正規化在 `domain/space_places.go`（`SpaceBook`），之後要比對空間名稱請重用。
- **設計階段**：
  - 需求清單 `client_needs`、`need_landings`（需求接到定案的哪一項）、`client_need_confirmations`（業主確認的每一版全文）、`case_need_lists`（`sent_lines` 是上次傳給業主的全文，業主與師傅只看這一份；`unsent` 是有修改還沒傳，`awaiting` 是傳過的等業主確認，都在寫入時算好；`seen_lines` 是業主上次打開過的內容，六張清單都有，改過再傳時已讀歸零）。
  - 業主請設計師修改記在 `client_list_asks`（六張清單共用，一次一列：`answered_at` 是設計師之後傳了新版，`settled_at` 是業主重新確認，沒結束前一律算未確認）。
  - 開關插座表 `case_outlets`、`case_outlet_confirmations`、`case_outlet_lists` 與櫃體表 `case_cabinets`、`case_cabinet_confirmations`、`case_cabinet_lists`（`case_cabinets.holds` 是主要放什麼，配 `case_belongings` 算收納夠不夠；兩者都不給師傅，`case_belongings` 也不給業主）、燈具表 `case_lights`、`case_light_confirmations`、`case_light_lists`、室內門表 `case_doors`、`case_door_confirmations`、`case_door_lists`、冷氣配置表 `case_aircons`、`case_aircon_confirmations`、`case_aircon_lists`（同一套確認流程，共用 `store/client_lists.go`；師傅只看確認過的櫃體、燈具、門與冷氣）。
  - 面材表 `case_surfaces`（只存哪一面連到哪一項選材、自己寫的材料、損耗與分出來的塊；面積、狀態讀取時由丈量與選材算，不存）。
  - `design_agreements`（委託單，每版一列；簽名後各期寫進 `payment_milestones`，以 `design_agreement_id` 相連）。
  - `construction_contracts`（工程合約書，每版一列；`content` 是可編輯的 JSON，`facts` 是傳送時的快照，`signable_from` 是審閱期後可以簽的日期）。鎖版本、收回、停用與提醒和委託單共用 `store/versioned_documents.go`。
  - 第一次見面的問題：`first_meeting_answers`（每案每題一列）、`first_meeting_questions`（自己加的問題，跨案）、`cases.first_meeting_done_at`。題目代碼在 `store/first_meeting.go` 與 `lib/firstMeeting.ts`，由契約測試對照；整理後的需求進 `client_needs`（來源 `meeting:…`）。答案不進任何分享連結，讀 `CaseRecords` 的對外畫面要清掉。
  - `design_steps`（設計時程；`first_due_on` 是業主看過後才改期的原訂日，`client_due_on` 是業主按「知道了」的日期）。
  - `design_proposals`（每版一列，`group_id`＋`version`；業主說都不要是 `status = 'asked'` 與 `asked_*`，`confirmed_at` 保持空白；`in_person_at` 是設計師記的當面選定，`confirmed_*` 只由業主連結寫入）→ `design_proposal_options` → `design_proposal_sections` → `design_proposal_items`（指向 `photos`，版本與方案共用同一張照片；`cover` 是設計師指定的封面，一份最多一張、跟著改版，案件自動封面也優先用它）。
- **開會前準備單**：`meeting_agenda_lines` 只存設計師改過的（要談或不談、決定、下次再談、位置與自己加的），沒改過的由 `AgendaEdit.picks` 決定要不要先選，清單本身每次由 `store/meeting_agenda.go` 從定案總覽、需求、業主提問與上次會議紀錄算出；`settled_at` 是已經寫進會議紀錄的時間。寫了決定的一定要談、一定進會議紀錄（`AgendaEdit.written`）。`meeting_starts`（一案一列）存開會開始時需求、插座、櫃體、尺寸的內容，`POST …/meeting-agenda/start` 開始或接續並回傳差異，整理成會議紀錄後刪除；`placed_on` 記當面選定前的需要日，讓那一列留在原位。
- **選材與材料**：`material_selections`（一個選項一列）：`change_order_id` 指向價差做成的變更單，那一行以 `line_items.selection_id` 指回來，兩邊由 `billSelectionLines` 一起改；`crew_supplied_at`（師傅自備）與 `decide_by_set`（設計師訂的決定期限）記在同位置同項目的每一筆；沒訂的期限由 `store/selection_decisions.go` 從最晚下訂日推算，不存；`answer_id` 把同一次回覆的各選項綁在一起，收回時照它還原。
  - `selection_take_backs`（業主收回的回覆原文，選材刪除後仍留著）。
  - `client_supplied_items`（自備品的到貨與尺寸共用一列：`needs_size` 是請業主填尺寸，長度存公釐整數；`size_used` 是設計師用在圖上的那一份，之後業主又改就記 `size_changed`；`size_revision` 擋下用舊畫面覆蓋。上次問業主的時間在 `cases.sizes_sent_at`）。
  - 軟裝採購清單沒有自己的表，讀取時由選材、自備品、燈具與下訂組成（`store/furnishings.go`）：`cases.furnishing_plan` 存預算與手動歸類，`client_supplied_items.selection_id`、`budget` 是業主自己買的那一項；預算只給設計師，擺場日就是「哪天可以搬進來」的家具進場日（`store/placement_days.go`），沒有工班進場的軟裝用它往回算決定期限與下訂日。
  - `material_orders`（向廠商下訂與到貨；`selection_id` 是對應的選材，業主改選或重選靠它判斷）。
  - `material_selections.in_person_at` 是設計師記的當面選定：狀態是 `confirmed`、`confirmed_by` 留空，不算簽認；`builtOnSelections.holdsInPerson` 決定還能不能改。凡是寫「業主已確認」的地方要先看 `inPersonAt`。
  - 已定的位置＋項目又有 `draft` 就是「業主想換」（`selectionProgress.changing`，不存），確認前原本那筆照舊有效；`declined` 加 `rejected_at` 是業主選擇維持原本的。
  - `price_delta` 一律和報價比，變更單只開減掉 `priceCovered` 的差額；`quantity_milli`、`unit` 不給業主。
  - 價差放進未簽報價時記在 `line_items.selection_delta`、`selection_unit_delta`、`selection_spec_before`，跟著報價行到下一版與還原，從別案複製時清掉；`quoted_at` 是放進報價的時間，`asked_at` 是傳給業主的時間，規則在 `store/selection_quotes.go`，這些欄位不出現在業主頁。
- **帶業主逛建材行**：`cases.showroom_trip`（JSON，空字串＝沒排，一案只留一趟）；標價在 `material_selections.seen_vendor`、`seen_price`、`seen_unit`，只給設計師，新增對外的選材回答時要清掉 `Seen`。現場拍的走 `quick-records` 的 `candidate`。
- **借來的樣品**：`borrowed_samples`、`borrowed_sample_photos`（一件最多一張）；案件、選材、材料外鍵為 `ON DELETE SET NULL`，沒存成樣品的照片由每日清理刪除。API 在 `/api/borrowed-samples`。
- **丈量的門窗**：`case_measurements.openings` 的寬或高為 0 是還沒量，計算一律不扣（`lib/measurements.ts` 的 `openingGaps`）。
- **照片尺寸線**：`photo_dimensions` 存比例座標，寫入走快速新增的 `photoDimensions`，逐條合併。
- **圖面**：`case_documents` → `document_approvals`（業主簽名確認某一版）、`crew_drawing_views`（師傅按「我看過新版」的紀錄，工種與師傅名另存，刪除排程後仍留著）、`drawing_reviews` → `drawing_review_items`（AI 檢查，每版只留最近一次）。
  - `plan_pins` 是圖釘（圖面群組、編號、種類、對應項目、x/y 比例 0–1）；`case_documents.plan_file`／`plan_page` 是 PDF 轉成的圖片，`pins_unchecked` 是換版後還沒核對，`version_pins` 存換版當時的圖釘（空字串代表不知道）。PDF 在設計師的瀏覽器用 `pdfjs-dist` 轉一頁成圖片，其他人只載圖片。
  - `plan_pin_holds`（每張圖一列）在設計師標圖釘時留住師傅看過的圖釘，標完（`POST /api/documents/{id}/pins-finished`）或 10 分鐘後放開；圖釘異動記在 `crew_content_views` 的 `pins`，沒有這個欄位代表還沒有比對基準。
  - `case_documents.plan_pages` 是 PDF 總頁數；圖櫃的縮圖由設計師的瀏覽器轉，`PUT /api/documents/{id}/plan-image` 帶 `onlyMissing` 時不覆蓋已有的圖。
- **師傅進場前要有的圖**：`cases.drawing_set`（JSON）只存不需要的圖、手動指定與整案關掉提醒，其餘由圖面、清單與排程算出；規則在 `domain/drawing_set.go`、`domain/drawing_titles.go`，前端由檔名猜工種的 `lib/drawingTrades.ts` 是另一份規則。

### 工地與師傅

- **工地**：`site_logs`（`crews` 是當天來的工種，業主看不到，由 `ListProgressSiteLogs` 清掉；`only_me` 是只給自己看的日誌，新增任何給業主看照片的查詢都要用 `outsideOwnLogs` 排除）→ `photos`（`log_position`、`log_caption` 是日誌裡的順序與說明）。
  - `crew_assignments`（`known_*` 是師傅知道的日期，改日期一律經過 `moveCrewDates`；存的 `starts_on` 是填寫的日子，顯示與計算一律用 `WorkCalendar.CrewEntersOn` 的第一個可施工日，SQL 直接讀排程時用 `crewEntryDayOf`；`work_standards` 是排程當下的施工要求）→。
  - `crew_content_views`（師傅看過的設計師交代、施工要求、開關插座與確認過的櫃體：`shown` 是進場連結上次顯示的，`known` 是師傅按「知道改了哪裡」或回報完工時的，`done` 是回報完工時看過的。內容只由 `store/crew_content.go` 的一段 SQL 組成，要多追蹤一種內容就加在那裡）。
  - `crew_issues`（現場問題，可連到轉出的待辦與變更單；`fix_*` 指向請哪一次進場的師傅回來改，沿用補做流程）；`crew_take_overs`（接手前看過了沒，有問題就連到一筆現場問題，存當時看到的檢查項目），各工種要看什麼在 `studio_take_over_checks`。離場確認在 `site_leave_checks`（一次進場一天一筆，沒有進場的是設計師自己確認），要看什麼在 `studio_leave_checks`；日子用 `domain.ShiftDay`，清晨五點前算前一天。
  - `crew_photo_items`（封起來前要拍的項目，照片以 `photos.crew_photo_item_id` 相連；`missing_answer` 是師傅說明沒拍的原因，`missing_asked_at` 是設計師不同意、請他補拍；刪除排程時有照片的項目留在案件，工種與師傅名另存）。
  - `crew_shifts`（每案只留最近一次「後面的一起順延」改之前的日期，供復原；`notice` 是還沒傳完的通知清單）。順延的預覽與套用是同一個計算：`GET|POST /api/schedule/{id}/shift`，復原是 `POST /api/cases/{id}/shift-undo`。
  - `crew_assignments.arrived_at` 是師傅在連結上按「我到了」的時間（`POST /api/share/{token}/arrived`）；`agreed_pay_set_at` 是最後一次改工錢的時間，用來判斷師傅知不知道新的工錢。
  - `crew_assignments.designer_memo` 是設計師私下記的一句話，不放進 `CrewAssignment`，因為分享頁也用那個結構。
  - `crew_date_sends` 記每則訊息寫的進場日期，和目前日期比對就知道有沒有改過；新增會把日期傳給師傅的地方要呼叫 `rememberDatesTold`。
  - 排程、撞期、提醒的查詢一律讀 `siteVisits`（排除 `called_off_at`，也就是「不用再進場」），錢與紀錄才讀 `crew_assignments`；師傅最後知道的日期只用 `crewLastHeard`。
  - 單筆改日期的復原存在 `crew_moves`（每案一筆），不寫進業主看到的「日期有調整」。
  - 依報價排初稿是 `GET|POST /api/cases/{id}/schedule-draft`，同一次建立的排程用 `crew_assignments.draft_key` 整份刪除。
- **工班看板**：`GET /api/schedule/sites?from&to` 回傳要列的工地與施工行事曆（最多 62 天）。
- **還沒到場的料**：`GET /api/site-materials` 彙整跨案沒選、沒下訂、沒到與師傅要的料；`material_orders.asked_on` 只在 `asked_expected_on` 等於目前到貨日時有效。
- **找替手**：分享類型 `crew_ask`（`target_id` 是 `crew_visit_asks.id`）只含工種、日期與行政區；`crew_stand_ins` 存換人前的快照供復原。師傅回報過的進場不改名字，換人時另開一筆，`crew_assignments.continues_visit_id` 記接續哪一筆，交接前快照在 `crew_stand_ins.handed_before`；`by_phone` 是設計師記的電話回覆，不列首頁與動態。
- **電話確認與只換幾天**：`crew_assignments.confirmed_at` 有值而 `confirmed_by` 空白就是電話確認，師傅自己確認的路徑一定要填姓名。`covers_days` 的進場只代 `continues_visit_id` 的那幾天，經 `crewEntryDayOf`、`crewCalendarScan` 併進行事曆，查詢時進場別名要帶 `id`。
- **電話約定**：`crew_phone_agreements`，案件、進場、師傅外鍵都可空，留師傅名字快照；`/api/phone-agreements`。排程與請款資料會帶著它，新的分享內容要記得清掉（`peer_share.go`）。登入後才載入的全域元件放 `components/AfterSignIn.tsx`。
- **工地鑰匙**：`case_keys` → `case_key_moves`；現在在誰手上由交接紀錄加總（`domain.KeyHoldings`），復原就是刪掉最後一筆。`case_key_handovers` 是約好還沒拿到的，`move_id` 空的就是還在等，按「拿到了」才寫交接。缺鑰匙與該收回的由 `store/case_keys.go` 併進案件摘要主查詢，對外摘要要清掉。
- **給鄰居的公告**：存在 `cases.neighbor_notice`（JSON），日期每次從排程算，`given` 記印出或傳出當下的內容，和現在不同就是舊的。
- **工地施工單**：分享類型 `site_wall`（`target_id` 是案件 id）唯讀，只含日期、施工時間、施工要求與確認過的尺寸；驗收或封存後只剩完工訊息。哪些字能上牆由 `domain/wall_privacy.go` 判斷。
- **到場清單**：`GET /api/cases/{id}/site-visit`（`store/site_visit.go`）一次回傳所有來源，不另存資料；分組、排序與日誌文字在 `lib/siteVisit.ts`。勾選只在 `localStorage` 的 `siteVisitTicks:<案件>`，只存編號與日期。
- **到場清單拍的照片**：`crew_photo_items` 沒有 `crew_assignment_id`、只有 `kept_trade` 而 `kept_crew` 空白，就是設計師自己拍的；內建清單在 `store/site_visit_photos.go`。
- **告訴過要改時間的到場**：`case_appointments.move_told_at`、`client_intakes.meeting_move_told_at`；找「下一次到場」的查詢一律用 `visitStillOn`（`store/visit_moves.go`），約了新時間就清掉。
- **換誰處理**：洽談中的客人、首頁與設計中的案件共用 `caseLead`，業主回覆的 SQL 只在 `store/client_replies.go`。清單哪些項目還沒定，SQL 與 TypeScript 用同一份 `undecided.cases.json` 測試。
- **今天收尾**：`GET /api/day-wrap-up` 讀取時算出（排除範例與封存），沒有資料表；略過狀態只存在這台裝置，且只存編號。
- **同角度拍照**：`photo_spots`（案件的角度）→ `photos.photo_spot_id`、`photos.spot_taken_on`；`before_after_pairs.photo_spot_id` 記由哪個角度做成的一組。階段名稱由 `store/photo_spots.go` 依排程推算，不存。
- **驗收與完工**：`cases.construction_finished_at`（設計師說不用再排工班；是否整案完工由 `store/construction_scope.go` 比對報價、變更單與排程，工種做完後才簽的追加也由它找出，`change_orders.no_visit_trades` 記設計師說不用再排的工種）。
  - `punch_items`（`mark_*` 是照片上圈的位置，業主與師傅都看得到；`recheck_*` 是複驗沒過的時間與原因，給業主的一律經過 `PunchItem.ForClient()` 拿掉）。
  - `punch_room_checks`（走一圈時說這間沒問題的時間，`GET /api/cases/{id}/punch-rooms` 列出空間）。
  - `defect_reports`（業主在驗收連結圈的要修處，設計師收進後才成為 `punch_items`；照片掛在 `photos.defect_report_id`，收進時改掛缺失；還有沒回覆的就不能簽驗收）。
  - `before_after_pairs`（前後對照）、`handover_items`（點交）、`client_feedback`（回饋與作品授權；`consent_photos` 是業主勾選的答案，`consent_finish_photos` 為否表示當時的文字只提到前後對照，不能當作完工照的同意）。
  - `punch_items.recheck_photo_id` 是最近一次複驗沒過的照片；`ForClient()` 只多給 `reportedFixed`。
  - 能不能簽驗收由 `domain/work_left.go` 判斷，`construction_finished_at` 也涵蓋當天以前進場或回報的工班；取消的驗收存 `cancelled_acceptances`。驗收分享頁的 `fixedPhotoIds` 只有通過的。
- **哪天可以搬進來**：`cases.move_in_plan`（JSON）存顯示開關、設計師改的日期、自加項目、業主看過的日期與搬家前要辦的事（含打勾）；推算規則在 `domain/move_in.go`，業主看過的日期在回應後由 `httpapi/share.go` 的 `unseenDays` 統一記錄。

### 業主與分享連結

- **對外連結**：`share_links`（`kind` + `target_id`，token 為隨機不可猜字串）。`sent_at` 是設計師傳到 LINE、複製或業主打開的時間，需求清單、開關插座表、櫃體表、燈具表、室內門表、冷氣配置表、選材、圖面簽名、驗收與點交從這裡起算等業主的天數，空的就是還沒傳（六張清單另看 `unsent`）；`sends_tracked` 為否的是記錄傳送以前的舊連結，畫面不寫「還沒傳」。`POST`／`DELETE /api/share-links/{token}/sent` 記下與撤回，見面用 `/api/appointments/{id}/sent`。`link-states` 列出所有有效連結的傳送狀態，`link-opens` 只列打開過的，給還沒更新的舊畫面。`content_baseline` 是連結建立時的內容指紋，給沒帶指紋的舊頁面比對。例外：需求調查與師傅的跨案連結把 token 存在自己的表。`sent_means_done` 為否的驗收連結，傳出不代表做完。
- **業主提問**：都存 `client_requests`，`source_kind`＋`source_id` 記從哪個連結問的（空白＝進度連結），圖面與會議紀錄另把標題存在 `location`。新增可提問的連結時改 `clientRequestSource`、`shareQuestions` 與前端 `lib/clientRequestNames.ts`；圖面的問題跟著同一張圖的新版走。圖面與會議紀錄只暫停被問的那一份的提醒（`QuestionedDrawings`、`QuestionedMeetings`）。
- **封面照片**：`cases.client_photo_id` 是業主進度頁最上面的照片（空白時自動挑），和設計師自己看的封面分開；`photos.source_document_id` 記從 3D 圖存成的照片。業主看到的文字存 `cases.client_title`、`cases.client_words`、`photos.client_caption`；日期調整那一行讀 `crew_shifts.created_at`。
- **新家週報**：`weekly_reports`（`sent_at` 空白是草稿，傳出後是當下的快照）→ `weekly_report_photos`（刪照片就跟著消失）；`cases.weekly_report_off` 關提醒。進度連結的 `weekly` 與封面同一次查詢。
- **報價連結的 `quoteBook`**（封面照片、各空間照片）由 `store/quote_book.go` 組出，照片能不能開也用它判斷；頁尾用 `adoptedStyleSheets` 加 `@page`，因為 CSP 不允許行內 `<style>`。
- **家人意見**：`family_opinions` 一列一個意見（選材或提案），和決定共用同一把鎖；分享內容的 `family[]` 只在選材與設計提案連結，只含還沒決定的。
- **驗收後的業主待辦**：新增業主待辦種類時，決定要不要列入 `askedAfterAcceptance`（`share_todos.go`）；沒列入的驗收後改列在案件頁 `neverConfirmed`。
- **分享的圖片**：`/api/share/` 底下的圖片一律用 `writePhoto`／`writeImage` 送出，會先去掉拍攝地點等中繼資料；設計師的原檔不動。新的 GET 分享路由要列進 `photo_metadata_test.go`，漏列測試會失敗；測試上傳要用真的圖片（`photometatest`）。相機只開給設計師頁（`Permissions-Policy: camera=(self)`），分享連結與 API 一律 `camera=()`。照片打包用 `photometa.StripKeepingTime`，只留方向與拍攝時間。

### 跨案與設定

- **跨案**：`catalog_items`、`quote_bundles`、`materials` → `material_photos`（材料庫，`lead_days` 是平常交期；照片和案件的 `photos` 分開，帶入與存回都複製檔案）、`crew_contacts`、`client_intakes`、`task_snoozes`、`stop_notices`（經 `stop_notice_cases` 套到多案，讀取案件時併入可施工日；`stop_notice_sends` 記傳送時間）、`away_periods` → `away_period_sends`（設計師不在的日子與告訴過誰；備註不進任何分享連結與行事曆訂閱）。
  - `inspirations`（靈感圖庫；`saved_at` 空白是上傳了還沒存，7 天後由每日工作清掉；`photos.inspiration_id` 連回圖庫照片，使用次數與業主反應由它算；檔案兩邊各自複製）；`first_meeting_photos`（第一次見面一起看照片時業主的反應，一案一張圖一列）。
  - `portfolio_works` → `portfolio_photos`（作品集，照片複製一份，刪案件不影響作品）與 `portfolio_links`（公開連結一條，另可替一位洽談中的客人挑幾件）；能不能公開由 `store/portfolio_consent.go` 決定：以業主回饋與設計師記的同意中較新的為準，業主不同意就立刻下架，公開頁與照片每次開啟都重新判斷；`agreement_draft` 是未發布的同意草稿，不算同意。`portfolio_photos.is_before` 單獨占一個位置＝沒配對的施工前照片。
  - `catalog_items.last_used_at` 是最近一次隨報價或變更單送出的時間。`catalog_items` 與 `line_items` 的 `price_set_at`、`cost_set_at` 是單價與成本定下的時間，送出時只學比項目庫新的；寫入報價行一律經 `store/price_dates.go`。`line_items.usual_price`、`usual_cost` 記只降給這位客人之前的平常價，項目庫學的是這個（`domain/usual_price.go`）。批次調價前的數字存在 `catalog_adjustments`（留最近 20 次），復原時略過之後又改過的項目。
- **等著刪的檔案**：`pending_file_deletions`。刪掉有檔案的資料列時，在同一個交易呼叫 `tx.discardFiles`，不要自己呼叫 `photos.Delete`；提交後立刻刪，失敗的由每日工作重試。還沒存進資料列就失敗的上傳用 `deleteBlobs`。
- **回報的問題**：`problem_reports`（一則最多一張圖，檔名在同一列）；`POST /api/problem-reports` 收 multipart，刪除時連檔案一起刪。
- **哪些功能有資料**：`GET /api/features-in-use`（`store/features_in_use.go`）一次查完，不存狀態；新增少用的帳務工具時加一個欄位。
- **單列設定**：`studio_profile`（`year_goal` 不放進 `Studio`，免得跟著工作室資料出去；`brand_color` 只收 `#rrggbb` 或空字串，只出現在業主類分享頁的 `color`；預覽圖 `/share-preview-<hex>.png` 只產生目前的顏色）、`studio_logo`（圖檔存 `BYTEA`）、`studio_todo_templates`、`studio_photo_lists`、`studio_work_standards`（JSON，沒有資料列就用內建預設；施工要求、拍照清單與保養須知的 API 回 `example`，標出和內建內容相同的）。`PATCH /api/studio` 只改有送的欄位，前端一律用它；`PUT` 只留給部署時還開著的舊畫面。
- **訊息口氣**：`studio_profile.message_style`（JSON，空字串＝預設）隨 `/api/auth/me` 與登入回應給設計師端，`ForClients` 會清掉；前端存在 `lib/keptStyle.ts`。
- **範例案件**：`cases.is_sample`（唯一索引，只有一筆），內容由 `internal/samplecase` 用一般的 store 函式建立。跨案件的查詢一律排除（`realCases`、`notOfSample`、`NOT c.is_sample`）；搜尋、完整匯出與備份仍包含。改丈量、面材、插座或報價內容時 `TestQuotedQuantitiesMatchTheDesign` 會比對數量；改平面圖要同步 `content.go` 的圖釘座標。
- **確認紀錄**：`store/case_history*.go` 由既有表整理，沒有事件表。新增業主可確認的單據時要一起加進去；私下內容只放 `crewName`、`privateNote`，列印不讀。
- **來電速查**：`GET /api/search/answers?q=`（`store/search_answers.go`、`domain/search_words.go`），查詢次數固定，不含範例案件。一案有哪些空間只由 `store/case_places.go` 決定，設計分頁與搜尋共用。
- **等了幾天**：`summary.waitingSince`（`store/waiting_since.go`）以待辦種類為鍵記最早等待時間，分享連結一律清掉。

## 寫入、離線與載入

- **合併寫入**：不需要看結果的寫入用 `tx.later`，下一次讀取或 commit 前合成一次往返送出；要看影響筆數或 `RETURNING` 的不能用。
- **不用登入的端點**：新增時要登記在 `public_routes_test.go` 的 `publicRoutes` 並寫明靠什麼保護，否則測試失敗；連結上傳照片一律用 `receiveSharedPhoto`（共用上傳記憶體上限）。讀取只依 IP 限制，不依連結，免得一個人把全家擋在外面；沒存成東西的公開寫入不清分享快取（`store.WithWriteWatch`）。
- **快速新增**：`POST /api/cases/{id}/quick-records` 帶每份草稿的鑰匙，`quick_records` 與新增同一個交易；冪等：同一把鑰匙再送只回先前那一筆。新的種類加進 `store/quick_records.go` 與 `lib/quickContent.ts`，不要另開會自動重送的端點。同角度照片（`spotPhoto`）也走這裡。可帶 `photoItem: {itemId, photoId}` 存進隱蔽工程項目，項目不在這案回 400。
- **重送不重複**：會新增一筆錢或一則回報的表單用 `lib/sendOnce.ts`（分享頁用 `useSharedSendOnce`）與 `request.ts` 的 `postOnce`，帶 `Idempotency-Key` 標頭；同一張打開的表單用同一把鑰匙，存成或關掉才換。後端用 `store/sent_forms.go` 的 `createOnce`，在檢查照片與上限之前先查 `sent_forms`，範圍是同一案、同一種表單、同一個對象：內容相同就回先前那一筆，不同就回 409 `already_sent`；沒帶鑰匙照舊新增
- **建立案件**：`cases.client_key` 是新增案件表單的鑰匙；同一把再送會更新先前那一案，不會多一案（從需求調查建立的也一樣）。
- **離線**：`frontend/src/offline/` 的 Service Worker 由 `offlineShell.ts` 在 build 時產生 `/sw.js`，只給登入後的設計師頁用；只有 `offline/rules.ts` 列出的讀取端點會存在裝置上，新端點要離線可看才加入，加之前確認沒有成本。`sessions.password_mark` 讓改密碼後舊登入失效。關閉時 `/sw.js` 帶 `X-Offline-App: off`，頁面看到就重複註冊清除程式直到清完；kill switch 見 [deploy.md](deploy.md)。
- **照片尺寸**：網址加 `?size=thumb`（長邊 480）或 `?size=screen`（長邊 1280），延遲產生（lazy）並存在原檔旁；刪照片一律經過 `withThumbs`，三個檔一起刪。`PhotoUploader` 一次傳一張，順序照選取（`lib/pickOrder.ts`）。`servePhoto` 用 `Photo.Version(size)` 當 ETag，快取一天，過期後沒變就回 304；改縮圖尺寸或品質時會跟著變。
- **首次載入分檔**：`frontend/codeSplitting.ts` 依 import 關係分成 `core`、`routes`、`shared`（分享頁與首頁都用）、`shared-later`（分享頁與案件頁用、首頁不用）、`share`、`anywhere`、`designer`、`home`、`case`，`share_preload.go` 依網址預載；改檔名或頁面路徑時兩邊一起改（有測試）。首頁與案件頁要保持延遲載入，靜態 import 會讓它們回到入口檔。
  - 設計師的頁面與路由加在 `src/DesignerApp.tsx`（自成一檔，首頁與案件頁畫完才下載），外框在 `src/DesignerShell.tsx`（`routes` 檔）；都不加在 `App.tsx`，否則業主與師傅也會下載。
  - 延遲載入的元件一律用 `lazyPage` 或 `deskPart`，測試會先載入它們（`src/test/lazyModules.ts`）；巢狀 `<Routes>` 必須有 `path="*"`（`nestedRoutes.test.tsx` 檢查）。
  - 登入後的背景工作（預載其他畫面、離線設定、補送「＋」記錄）一律經 `whenPageReady`（`src/lib/pageWork.ts`），等眼前畫面的程式與資料到齊才開始，最多等 10 秒。
  - 只用到型別的匯入寫 `import type`，不然會把那個檔案一起帶進來。
  - 每個設計師網址都預載自己的程式：新路由登記在 `designer_preload.go` 的 `designerPageSources`，新案件分頁登記在 `share_preload.go` 的 `caseTabSources`（有測試）。
  - 第一眼的請求列在 `src/api/firstReads.ts`，和程式同時開始下載，這個檔案不能匯入別的檔案；它自成 `first-reads` 小檔；首頁或案件頁的程式有 5 個以上其他畫面也用到的，放進 `home-tools`、`case-tools`；案件頁的程式有 1～4 個其他畫面用到的放 `case-parts`，案件分頁清單自成 `case-tabs`。`lazyExtra` 的第二個參數是下載失敗時顯示的元件。
- **背景預先載入**：頁面可用後才用 `lib/pageWork.ts` 的 `oneAtATime` 一次載一頁，不要一次全部 `preload()`，否則會卡住畫面。
- **一件接一件**：`request.ts` 的 `whenSaved(fn)` 在每次非 GET 請求結束後通知；分享頁也載入這個檔，不要在裡面匯入設計師程式。從一案直接跳到另一案的同類頁面時，`navigate` 的 state 帶 `freshPage`，`CaseDimensions` 會讓頁面重新開始。

## 資料庫規範

- 資料庫：PostgreSQL（`pgx/v5` 透過 `database/sql`）；SQL 寫 `?`，執行前換成 `$n`。
- 命名：`snake_case`、複數表名、`id` 主鍵、外鍵 `<entity>_id`、`created_at`／`updated_at`。
- 型別：主鍵 `BIGINT GENERATED BY DEFAULT AS IDENTITY`（單列設定表用 `id = 1` 檢查）；金額一律 `BIGINT` 整數新台幣；坪數 `DOUBLE PRECISION`；時間存 `TEXT`（UTC RFC 3339，由 `store` 統一格式化）；新的布林欄位用 `BOOLEAN`。
- 索引：依實際查詢加（多為 `case_id`），用 `seedbig -trace` 確認沒有 N+1。以 `EXISTS (… WHERE x_id = o.id)` 反查的欄位也要有索引，否則每個案件都會掃整張表。每列都跑一次的子查詢要找「還沒有照片」這類缺少的資料時，用 `(SELECT id … LIMIT 1) IS NULL`；`NOT EXISTS` 可能被規劃成每列掃完整個索引。比對「同一項選材」一律用 `samePlace`，才用得到 `material_selections_place`；案件摘要的子查詢 join `crew_assignments` 時要寫 `a.case_id = cases.id`，否則每案會掃過全部進場；整案相同的內容只算一次（`crewContentOncePerCase`、`crewEntryDayIn`）。
- 連線與延遲：正式站到 Neon 每次查詢約多 10 ms 來回，查詢次數比單句快慢更要緊。連線池 10 條（閒置也保留 10 條，避免每次重連）；同一請求裡互不相依的讀取用 `Store.concurrently` 一起跑，全站搜尋（`concurrentlyUpTo`）與 `httpapi` 組公開連結頁、業主待辦的讀取（`Store.Together`＋`share_reads.go`，最長的一串排最前面）一次最多 5 個步驟，不占滿連線池，在 `ReadSnapshot` 交易內自動改成逐一執行；案件分頁列表用 `listOfCase`，列表的附屬讀取用 `togetherUnlessBesideOthers`（已和別的讀取並排時逐一讀，才不會相乘）；`httpapi` 要補的摘要欄位用 `CaseEnricher` 跟 store 的摘要同一波跑，不要等列表回來再查。並行的步驟只能寫各自的欄位，不要整個複製共用的結構（`for _, c := range cases` 也算複製，`-race` 會抓到）。查詢與來回次數上限寫在 `home_round_trips_test.go`、`money_round_trips_test.go`（另限制每頁同時最多 8 句）、`case_summary_test.go`、`share_round_trips_test.go`、`share_payments_query_count_test.go`；加摘要欄位超標時先併進現有查詢或同一波。
- JIT：`schema.sql` 把資料庫預設 `jit` 關掉；案件摘要約 130 案就超過 JIT 門檻，編譯一次要 100 ms 以上，用不到。
- 同一請求重複讀同一案件：唯讀路徑用 `store.WithLoadedCase`（案件）與 `store.WithCaseReads`（分享代碼、照片擁有者、報價／變更單項目各查一次，可並行使用）；寫入路徑不要設定。公開連結的 `LinkFingerprint` 一定先讀完再讀內容，不能一起跑：否則有 race condition，中途改過的內容會被當成業主看過。
- Schema 變更：在 `schema.sql` 末尾追加冪等語句（`CREATE TABLE IF NOT EXISTS`、`ALTER TABLE … ADD COLUMN IF NOT EXISTS`），伺服器啟動時比對指紋，版本不同才套用，而且只執行會改變東西的語句、一次鎖一張表（[schema-start-locks](plans/2026-12-24-schema-start-locks.md)）；`ALTER TABLE` 一句只做一件事，新的 Go 補資料要加進 `dataFillStatements`，`DROP TABLE IF EXISTS crew_outlet_views` 不能刪（退版時靠它清掉指紋）；測試要模擬舊資料庫時在 SQL 前加 `storetest.StartOfOlderServer`；已上線的語句不改，只追加。新欄位要可為 NULL 或有常數預設值，舊版程式還在跑時也能用。上線前由 `cmd/rehearse` 演練升級與退回（[upgrade-rehearsal](plans/2026-12-26-upgrade-rehearsal.md)）。
- 新資料表自動納入備份（`backup_tables.go` 只列不備份的表：登入、自動備份紀錄）；要在還原測試補種子資料。

## API 規範

- 路由：Go 1.22 `ServeMux` 樣式 `"METHOD /api/<資源複數>/{id}/<子資源>"`；設計師 API 在 `/api/...`（cookie 登入），分享連結在 `/api/share/{token}/...`，排程工作在 `/api/jobs/...`（`X-Job-Token`）。
- 壓縮：`withCompressedAPI` 把 1 KB 以上的 JSON GET 回應用 gzip 送出（Cloud Run 不會代壓）；處理器照常寫 JSON，不要自己壓。`assets/` 在打包時先做好 Brotli（`frontend/brotliAssets.ts`），瀏覽器支援就優先送出，否則用 gzip；雜湊檔快取一年、不存在的回 404，其餘靜態檔每次重新驗證。
- 調價檢查：`POST /api/catalog/price-check` 只讀，`/price-check/quotes` 才寫；規則在 `domain/price_rise.go`，讀寫在 `store/price_check.go`。任何改報價項目的程式一律經 `writeQuoteItems`。
- JSON：欄位 camelCase；伺服器拒絕未知欄位（`DisallowUnknownFields`），前端送出一律經過 `src/api/inputs.ts`、`pageInputs.ts`（只有延遲載入的頁面用）、`shareInputs.ts`（分享頁）或 `portfolioInputs.ts`，`frontend_contract_test.go` 對照 Go 輸入結構。
- 錯誤格式：`{"error": "<code>", "message": "<zh-TW 說明>"}`；已停用的分享連結另附 `studio`（名稱、電話、LINE ID），不附案件資料與新連結的 token（撤回可能是傳錯人；設計委託單、合約書、提案與報價的舊版連結沒被撤銷，才會指向新版），內部錯誤只寫日誌、不回傳細節。
- 分享頁的同意動作：傳出後同一連結的內容還會變的，頁面帶 `fingerprint`，送出時以 `seen` 帶回，不同就回 409 `content_changed`（`store/agreed_content.go`；選材逐項比對，在 `selection_fingerprints.go`）。新的同意按鈕要嘛鎖定內容，要嘛用這套，並加進 `stale_page_confirm_test.go`（發包單用鎖定：每次修改都是新的列，確認時帶那一列的 id）；在頁面上多顯示會變的同意內容時，指紋也要加。
- 分頁：單一設計師資料量小，列表多數不分頁；大量資料的地方（搜尋、活動）用 `LIMIT`。
- 相容性：只做向後相容的新增；改形狀時前後端放同一個 PR（同一次部署）。

## 設定、錯誤與日誌

- 設定全來自環境變數（清單見 deploy.md），在 `cmd/server` 讀取後用建構函式傳入，不用全域變數。
- 分享頁送出的姓名一律用 `store.signerName`（必填、最多 40 字，超過就退回，不偷偷截短）；新的分享頁寫入路由要加進 `share_text_limits_test.go`（列出文字欄位，或列為沒有文字），漏列測試會失敗。
- 新的 `ShareKind` 要在 `httpapi/share_meta.go` 加預覽標題與說明（LINE 聊天列表看得到，不放個資），漏列測試會失敗。
- `store` 回傳 `ErrNotFound`、`ErrWrongState`、`ErrContentChanged`、`ErrInvalid`，`httpapi` 轉成狀態碼與中文訊息。
- 日誌：`log/slog` JSON 寫 stdout（`applog`），只記錯誤、慢請求與查詢過多的請求，分享 token 會遮掉（`redactPath`），不記錄密碼與業主個資；門檻見 [deploy.md](deploy.md)「查錯誤日誌」。
- 外部呼叫（AI API、GCS）都設逾時並傳 `context.Context`。

## 測試

- Go 單元測試放在同套件 `_test.go`；資料庫測試用真的 PostgreSQL（`TEST_DATABASE_URL`，`storetest`），沒設就略過。`storetest.Open` 每個測試從已套用 `schema.sql` 的範本資料庫複製一個獨立資料庫（範本名稱帶 schema 雜湊，schema 改了會自動重建；測試帳號需要 `CREATEDB`），不重套 schema，每個測試最多 2 條連線；同時送出多個請求的測試先呼叫 `tc.useProductionPool()` 改用正式環境的 10 條，測舊資料遷移才用 `storetest.SchemaURL` 的空 schema；所以 `internal/httpapi` 的頂層測試一律 `t.Parallel()`（`paralleltest` lint 強制）；只有改動行程全域狀態（如 `slog.SetDefault` 的 `captureLogs`）的測試保持循序，並以 `//nolint:paralleltest` 註明原因。
- 前端 Vitest 測試與元件、`lib` 放在一起；端對端測試在 `frontend/e2e/`。
- 前端測試檔共用同一個 jsdom（`isolate: false`）。`src/test/setup.ts` 在每個檔案前重置模組，每個測試後卸載畫面、取消還在等的計時器、清掉瀏覽器儲存、標題與 `scrollIntoView`；每個檔案結束後還原假日期與 `vi.stubGlobal`；測試改了其他全域物件（例如 `navigator`、`document.body` 的屬性）要自己還原。懷疑測試互相影響時跑 `npx vitest run --sequence.shuffle.files`。
- 測試要等「正要檢查的那個結果」（`findBy…`、`waitFor(() => expect(…))`），不等別的東西，否則在較慢的 CI 會有 race condition。檢查「不會發生」用 `test/settle.ts`，要控制回應先後用 `test/heldServer.ts`。
- 端對端測試一律用會自動重試的斷言，不用 `expect(await …)`：`expect(locator)`、`expect.poll` 或 `e2e/journey.ts` 的 `expectLinkText`、`expectNoSidewaysScroll`。
- 端對端測試共用一個資料庫：首頁與工班行程會列出別支測試的案件，不檢查會被別人資料推開的位置；用日期找畫面上的東西要帶後面的「（」（`1/1（`），否則 1/1 會連 1/10 一起找到。
- 日期文字用 `lib/dateText.ts`，電話與地圖連結用 `lib/contactLinks.ts`，照片縮圖連結用 `components/PhotoLinks.tsx`，不在各畫面另寫。
- 同一清單可連續編輯時，儲存完成只關自己那張表單（`setEditing((current) => (current === editing ? null : current))`），避免慢網路時的 race condition。
- 測試不呼叫真的 AI，一律用假伺服器。
- 樣式檔分頁載入，先後順序不固定：元件用到的 class 要由它自己 import 的 CSS 或 `src/index.css` 定義，否則直接打開頁面時會先跑版，等背景預載完才恢復（`e2e/own-styles.spec.ts`）。要蓋過另一個檔案同一個 class 的規則時，選擇器要更具體，不能靠 import 順序。
- 新的分享種類要加進分享頁資料外洩掃描測試，並在 `components/share/shareViews.ts` 與 `share_preload.go` 的 `shareViewNames` 登記畫面；畫面用到的 `styles/*.css` 由該元件自己 import。

## 本專案的架構規則

- 角色隔離在伺服器端：分享頁回應只組該角色能看的欄位（師傅看不到報價、成本與業主資料；業主看不到成本與毛利），不靠前端隱藏。
- 已確認的報價與已簽的變更單不可修改，改動建立新版本；金額計算放 `domain`，前後端同一規則時都要有測試。
- 工種是自由文字，跨表比對（排程、報價項目、選材、材料、請款時機、缺失、支出、師傅通訊錄）一律用 `domain.TradeKey`／`SameTrade`，前端用 `lib/tradeKey.ts`，兩邊共用 `frontend/src/lib/tradeKey.cases.json` 測試表；SQL 不直接比 `trade =`，撈出該案資料在 Go 比。儲存的工種文字不改寫。
- Cloud Run 只開 1 個 instance，限流與快取放在記憶體（`httpapi` 的 `writeLimiter`、分享頁快取）；要開多個 instance 前得先把這些移到資料庫。

### 與基本規則不同處

- 依技術分層（`store`、`httpapi`）而不是依功能分套件：專案從單一 store 長大，套件內已依功能分檔。改成依功能分套件是大型重構，要另開項目。
- 沒有版本化 migration 工具：用冪等的 `schema.sql` 在版本不同的第一次啟動時套用。單一資料庫、單一 instance，追加式語句足夠；需要刪改欄位或大量回填時再評估導入 goose。
- 時間欄位用 `TEXT` 而不是 `timestamptz`、早期布林值用整數 0／1、`case_warranty_items.id` 是 `BIGSERIAL`：沿用早期版本的型別，程式統一透過 `store` 轉換。改型別要寫資料轉換並經擁有者核准（動到正式資料）。
- 錯誤格式不是 RFC 9457：只有自己的前端在用，維持現有格式。
- 前端用 `pages`／`components`／`lib` 而不是 `features/`：早於範本規則，維持現狀。

## 決策紀錄

| 日期 | 決策 | 考慮過的選項 | 理由 | 影響 |
|------|------|-------------|------|------|
| 2026-12-09 | Go 單體 + React SPA，同一個 container | 前後端分開部署 | 免費、單一使用者 | 一個 Cloud Run 服務 |
| 2026-12-10 | Cloud Run + Neon + GCS | Fly.io、Render、Railway、GCE e2-micro | 全部免費額度、美國區 | 最多 1 個 instance |
| 2026-12-10 | LINE 對話用匯出檔匯入 + 每日 AI 整理 | LINE 官方帳號 webhook | 私人聊天讀不到、不用加好友 | 官方帳號留在提案 |
| 2026-12-10 | AI 摘要優先用 Gemini 免費額度 | 只用 Claude API | 擁有者要免費 | 內容可能被 Google 使用（擁有者已接受） |
| 2026-12-18 | 不做結構重構 | 依功能重排套件、導入 goose | 沒有實際痛點，重構風險高 | 偏離處列在上方 |
| 2026-12-19 | 報價單 Excel 在後端用 excelize（BSD-3）產生，獨立 `quotexlsx` 套件 | 前端 SheetJS、CSV | 不加前端 bundle、可設格式與列印設定；輸入結構沒有成本欄位 | 新增 Go 依賴 excelize v2 |
| 2026-12-22 | 圖面檢查只走 Claude（Opus 5.6，擁有者指定），獨立 `drawingreview` 套件 | 沿用 LINE 整理的 Gemini 優先順序、併進 `linechat` | 業主圖面不進 Gemini 免費層；兩個功能的模型與提示詞各自調整 | 測試站也要帶 `ANTHROPIC_API_KEY` |
| 2026-12-22 | 工作室標誌存在資料庫（`studio_logo`，縮到 512px 以內），用公開的 `/api/studio-logo/{version}` 提供 | 跟照片一樣放 `blob.Store` | 只有一張小圖；完整備份與還原自動包含，照片清理碰不到；版本是隨機 token，換圖就換網址，可以永久快取 | 每日備份檔大一點；其他圖片仍走 `blob.Store` |
| 2026-12-23 | 前端用自己的 `GuardedRouter`（包 react-router 的 `Router`），換頁前先問沒存的字；離開一頁後，那一頁留下的 `navigate` 就失效 | react-router data router 的 `useBlocker` | data router 讓入口 JS 超過 250 kB 上限 | 升級 react-router 要看 `GuardedRouter.test.tsx`（用到 `UNSAFE_createBrowserHistory`） |
