# 實作計畫（Plans）

AI 在進行非瑣碎的變更前，會先把計畫寫在這個資料夾。參與模式會等你確認後才開始實作；全授權與自主開發模式寫完就直接開始。

- 檔名格式：`YYYY-MM-DD-<簡短描述>.md`，內容用繁體中文。
- 每份計畫開頭有「狀態」；完成後保留目標、規則、決策與設計，不刪除；步驟、驗證、測試清單、文件整理，以及只列欄位、API 與檔名的技術段落（以程式碼為準）在完成後拿掉。原文見 commit `146d51df`，更早的見 `926107a1`、`35e9ea3`（第十輪初）、`681cf10`（第九輪以前）。
- 自主開發的小型需求不另寫計畫，需求、決策與 PR 記在 [../autopilot.md](../autopilot.md)。
- 後來的需求改了規則時，直接改原計畫的那一條並連到新計畫；仍有出入時以程式碼、[README](../../README.md)、[deploy.md](../deploy.md) 與 [AGENTS.md](../../AGENTS.md) 為準。

## 索引

目前所有計畫都已完成。「PR #N」是 PR 編號，單獨的「#N」是 [autopilot.md](../autopilot.md) 的自主開發需求編號；細節與決策在各計畫檔。依日期排列。

| 計畫 | 主題 | PR 或需求 |
|------|------|---------------|
| [designer-case-mvp](2026-12-09-designer-case-mvp.md) | 第一版：案件、報價、變更單、請款、施工日誌、分享連結 | PR #3 |
| [free-cloud-deploy](2026-12-10-free-cloud-deploy.md) | 免費雲端部署 | PR #5 |
| [case-archive-delete](2026-12-10-case-archive-delete.md) | 案件封存與永久刪除 | PR #7 |
| [line-chat-digest](2026-12-10-line-chat-digest.md) | LINE 對話匯入與每日 AI 整理 | PR #8 |
| [develop-staging-site](2026-12-10-develop-staging-site.md) | `develop` 測試站 | PR #15 |
| [mobile-ui-redesign](2026-12-10-mobile-ui-redesign.md) | 手機介面與操作流程重新設計 | PR #16 |
| [login-rate-limit](2026-12-10-login-rate-limit.md) | 登入頻率限制 | #1 |
| [change-orders-into-payments](2026-12-10-change-orders-into-payments.md) | 簽認的變更單自動併入請款 | #2 |
| [punch-list-acceptance](2026-12-10-punch-list-acceptance.md) | 驗收缺失與業主簽認驗收 | #3 |
| [warranty-reminders](2026-12-10-warranty-reminders.md) | 保固到期提醒 | #4 |
| [dependency-security](2026-12-10-dependency-security.md) | 相依套件漏洞檢查與 Go 1.26 升級 | #5 |
| [copy-quote-from-past-case](2026-12-10-copy-quote-from-past-case.md) | 從過去案件複製報價 | #6 |
| [crew-schedule](2026-12-10-crew-schedule.md) | 工班排程與傳給師傅 | #7、#796、#837 |
| [case-export](2026-12-10-case-export.md) | 案件資料下載 | #8 |
| [punch-items-to-crew](2026-12-10-punch-items-to-crew.md) | 驗收缺失依工種傳給師傅 | #9 |
| [progress-upcoming-schedule](2026-12-10-progress-upcoming-schedule.md) | 業主進度連結顯示近期進場 | #10 |
| [case-list-query-count](2026-12-10-case-list-query-count.md) | 首頁案件列表查詢次數最佳化 | #11 |
| [client-activity-feed](2026-12-10-client-activity-feed.md) | 首頁「業主最近的回覆」 | #12 |
| [quote-terms](2026-12-10-quote-terms.md) | 報價單備註與條款 | #13 |
| [receivables-overview](2026-12-10-receivables-overview.md) | 收款總覽頁（後來擴充成「收支」頁） | #15 |
| [material-selections](2026-12-10-material-selections.md) | 選材確認；分次回覆 | #43、#44、#64、#444 |
| [case-expenses](2026-12-10-case-expenses.md) | 案件支出與毛利 | #47 |
| [large-data-benchmark](2026-12-11-large-data-benchmark.md) | 大量資料效能量測與索引 | #178、#181、#264 |
| [refundable-deposits](2026-12-13-refundable-deposits.md) | 押金（裝修保證金）追蹤與到期提醒 | #191 |
| [crew-material-requests](2026-12-13-crew-material-requests.md) | 師傅在進場連結叫料／請人準備 | #190 |
| [site-measurements](2026-12-13-site-measurements.md) | 現場丈量與帶入報價數量 | #192 |
| [e2e-core-journey](2026-12-13-e2e-core-journey.md) | 核心流程端對端測試（Playwright + 真後端） | #193 |
| [e2e-money-flows](2026-12-13-e2e-money-flows.md) | 端對端測試涵蓋變更單簽認與匯款回報、CI 快取與失敗紀錄 | #198 |
| [client-onsite-appointments](2026-12-13-client-onsite-appointments.md) | 業主需要到場的行程 | #189 |
| [overdue-payment-nudge](2026-12-13-overdue-payment-nudge.md) | 逾期請款列表與一鍵催款 LINE | #196 |
| [tomorrow-reminders](2026-12-13-tomorrow-reminders.md) | 首頁「明天」前一晚一次提醒與工地分頁叫料圓點 | #195、#755 |
| [measurements-in-changes](2026-12-13-measurements-in-changes.md) | 變更單帶入丈量、丈量合計設為案件坪數 | #197 |
| [client-appointment-reply](2026-12-13-client-appointment-reply.md) | 業主回覆到場行程（可以到／想改時間） | #194 |
| [search-new-records](2026-12-13-search-new-records.md) | 搜尋叫料、到場行程、押金與丈量；編輯頁顯示丈量合計 | #202 |
| [add-to-calendar](2026-12-13-add-to-calendar.md) | 師傅／業主「加入行事曆」與「明天」列出叫料 | #200 |
| [overdue-rule-consistency](2026-12-13-overdue-rule-consistency.md) | 逾期判斷全站一致 | #201 |
| [client-transfer-status](2026-12-13-client-transfer-status.md) | 業主回報匯款後顯示等待確認 | #199、#838 |
| [e2e-flaky-steps](2026-12-13-e2e-flaky-steps.md) | 修正端對端測試偶發失敗 | #203 |
| [settlement-transfer-report](2026-12-13-settlement-transfer-report.md) | 結算單「我已匯款」分配到已請款各期，照簽名付清後不用重簽；先確認匯款、補少掉的一期、捲尺 | #206、#758、#752、#777、#783、#792、#794、#813、#822 |
| [crew-my-schedule](2026-12-13-crew-my-schedule.md) | 師傅「我的行程」連結（跨案進場列表）與行事曆訂閱 | #205、#823 |
| [crew-schedule-confirm](2026-12-13-crew-schedule-confirm.md) | 「我的行程」每筆直接「確認會到」 | #215 |
| [edit-forms-load-guard](2026-12-13-edit-forms-load-guard.md) | 編輯頁載入完成前不給輸入 | #207 |
| [client-change-order-clarity](2026-12-13-client-change-order-clarity.md) | 業主進度頁註明變更單加減 | #204 |
| [share-leak-sweep](2026-12-13-share-leak-sweep.md) | 每種分享連結的外洩總掃描測試 | #208 |
| [batch-receipt-message](2026-12-13-batch-receipt-message.md) | 多期一次收款後傳一則合併收款確認 | #216 |
| [case-page-requests](2026-12-13-case-page-requests.md) | 慢網路下案件頁一輪載完 | #213 |
| [client-receipts-everywhere](2026-12-13-client-receipts-everywhere.md) | 每筆收款入帳即建收據連結 | #212 |
| [deposit-expense-transfer-batch](2026-12-13-deposit-expense-transfer-batch.md) | 押金被扣一鍵記成支出 | #211 |
| [designer-site-polish](2026-12-13-designer-site-polish.md) | 帶入丈量可選牆面坪數 | #210 |
| [crew-request-line-reply](2026-12-13-crew-request-line-reply.md) | 叫料標記已處理後馬上「傳到 LINE」帶入回覆 | #209 |
| [flaky-focus-quote-prefetch](2026-12-13-flaky-focus-quote-prefetch.md) | 修好丈量頁焦點 | #218 |
| [case-card-deep-links](2026-12-13-case-card-deep-links.md) | 首頁案件卡各提醒直達對應分頁 | #217 |
| [appointment-reply-nudge](2026-12-13-appointment-reply-nudge.md) | 業主到場行程標示回覆狀態 | #214 |
| [crew-invoice-report](2026-12-15-crew-invoice-report.md) | 師傅在進場連結回報請款 | #220 |
| [uninvoiced-payments](2026-12-15-uninvoiced-payments.md) | 工作室開關「我會開立發票」 | #221 |
| [crew-link-e2e](2026-12-15-crew-link-e2e.md) | 師傅連結端對端測試 | #223 |
| [client-intake-link](2026-12-15-client-intake-link.md) | 新客需求調查連結 | #219、#224、#414、#428（附件與預算區間）、#827 |
| [quote-valid-until](2026-12-15-quote-valid-until.md) | 報價送出自動訂有效期限 | #222 |
| [crew-claims-statement](2026-12-15-crew-claims-statement.md) | 師傅請款併入通訊錄與對帳單 | #225、#824 |
| [invoice-not-needed](2026-12-15-invoice-not-needed.md) | 收款可標「不用開發票」 | #226 |
| [quote-expiry-reminder](2026-12-15-quote-expiry-reminder.md) | 報價 3 天內到期提醒 | #227 |
| [date-bomb-sweep](2026-12-15-date-bomb-sweep.md) | 日期炸彈掃描（時鐘往後推 30／90／400 天） | #228 |
| [crew-contact-hint](2026-12-15-crew-contact-hint.md) | 排程上還沒在通訊錄的師傅持續提示「加入／不用」 | #233 |
| [client-installment-table](2026-12-15-client-installment-table.md) | 業主報價與請款連結附付款分期表 | #234、#782、#803 |
| [billing-button-safety](2026-12-15-billing-button-safety.md) | 請款後底部列停在剛請款的那期 | #229 |
| [quote-starter-items](2026-12-15-quote-starter-items.md) | 項目庫一鍵加入常用項目範本；拆牆類不帶坪數、報價編輯頁儲存狀態 | #232、#401 |
| [public-write-hardening](2026-12-15-public-write-hardening.md) | 免登入寫入端點安全檢查 | #239 |
| [unpriced-items-warning](2026-12-15-unpriced-items-warning.md) | 報價／變更單未填單價的項目標「未定價」 | #238 |
| [crew-claim-resubmit](2026-12-15-crew-claim-resubmit.md) | 師傅被退回的請款「修改後重送」 | #237 |
| [crew-claims-batch-record](2026-12-15-crew-claims-batch-record.md) | 通訊錄「全部記成支出」 | #241 |
| [invoice-reminder-format](2026-12-15-invoice-reminder-format.md) | 收支頁頂端「N 筆收款還沒開發票」一鍵跳到清單 | #230 |
| [client-reminder-texts](2026-12-15-client-reminder-texts.md) | 報價快到期／已過期「LINE 提醒業主」 | #236 |
| [margin-estimate-current](2026-12-15-margin-estimate-current.md) | 支出分頁與收支頁各案毛利的說法（名稱見 #522） | #231 |
| [change-order-reminder](2026-12-15-change-order-reminder.md) | 變更單超過回覆期限「LINE 提醒業主」 | #240 |
| [photo-pixel-resize](2026-12-15-photo-pixel-resize.md) | 照片上傳前依像素縮小（長邊 2400 px） | #242 |
| [document-upload-checks](2026-12-15-document-upload-checks.md) | 文件（圖面、合約）上傳檢查檔頭 | #243 |
| [crew-agreed-pay](2026-12-15-crew-agreed-pay.md) | 排程填「議定工錢」 | #245 |
| [selection-meeting-reminder](2026-12-15-selection-meeting-reminder.md) | 會議紀錄、選材傳出滿 3 天業主還沒確認時「LINE 提醒業主」並記次數 | #247 |
| [crew-link-clarity](2026-12-15-crew-link-clarity.md) | 師傅連結看得懂：請款狀態、施工項目、對帳單；完工順便請款；區塊順序 | #244、#400 |
| [new-feature-query-counts](2026-12-15-new-feature-query-counts.md) | 第七輪新功能查詢次數量測 | #248 |
| [restored-draft-blank-item](2026-12-15-restored-draft-blank-item.md) | 報價、變更單儲存時略過完全沒填的空白列 | #246 |
| [acceptance-settlement-reminder](2026-12-15-acceptance-settlement-reminder.md) | 驗收簽名、完工結算單傳出滿 3 天業主還沒簽時「LINE 提醒業主」並記次數 | #252 |
| [share-payments-query-reduction](2026-12-15-share-payments-query-reduction.md) | 分享頁款項查詢減量 | #253 |
| [cashflow-expected-pay](2026-12-15-cashflow-expected-pay.md) | 60 天現金流把有預計付款日的未付支出排在預計付款日 | #254 |
| [expected-pay-overdue](2026-12-15-expected-pay-overdue.md) | 未付款項到預計付款日時首頁提醒「N 筆該付款了」 | #250 |
| [blank-row-reuse](2026-12-15-blank-row-reuse.md) | 「新增空白項目」改為打開現有完全沒填的空白列 | #251 |
| [crew-repeat-pay-reminder](2026-12-15-crew-repeat-pay-reminder.md) | 再排同一位師傅時帶入同工種上次議定工錢並提示「上次 NT$ X」 | #249 |
| [case-card-remind-flag](2026-12-15-case-card-remind-flag.md) | 案件卡「該提醒業主」標示 | #256 |
| [crew-last-pay-contact](2026-12-15-crew-last-pay-contact.md) | 通訊錄列出各工種上次議定工錢 | #255 |
| [single-case-summary](2026-12-15-single-case-summary.md) | 單一案件摘要只查該案的應收與保留款 | #257 |
| [milestones-before-confirm](2026-12-15-milestones-before-confirm.md) | 報價確認前依報價金額排分期 | #258 |
| [crew-pay-quick-edit](2026-12-15-crew-pay-quick-edit.md) | 首頁明天師傅「還沒講好工錢」可點 | #263 |
| [home-remind-filter](2026-12-15-home-remind-filter.md) | 首頁「該提醒業主」篩選 | #262 |
| [client-pages-polish](2026-12-15-client-pages-polish.md) | 業主頁面小修（需求調查格式、款項區、姓名記住等） | #259 |
| [crew-pay-inline-line](2026-12-15-crew-pay-inline-line.md) | 「還沒講好工錢」就地填工錢擴到首頁今天與案件工班排程 | #267 |
| [change-order-period-preview](2026-12-15-change-order-period-preview.md) | 編輯變更單草稿時依目前淨額即時顯示「同意後會併入第 N 期／從哪幾期扣除」 | #266 |
| [client-assigned-todos](2026-12-15-client-assigned-todos.md) | 案件待辦可勾「給業主」 | #260 |
| [block-billing-before-confirm](2026-12-15-block-billing-before-confirm.md) | 報價確認前後端擋工程款請款 | #265 |
| [todo-handoff-refresh](2026-12-15-todo-handoff-refresh.md) | 業主想調整轉成變更單草稿後補金額也即時顯示併入哪一期 | #271 |
| [crew-pay-form-line](2026-12-15-crew-pay-form-line.md) | 排程表單新增或改議定工錢存好後也出現「LINE 給師傅確認工錢」 | #272 |
| [progress-stage-card](2026-12-15-progress-stage-card.md) | 進度連結的工程階段卡 | #261 |
| [trade-cost-variance](2026-12-15-trade-cost-variance.md) | 完工案件支出分頁改成各工種「預估成本／實際支出／差額」表 | #270 |
| [flaky-unit-tests](2026-12-15-flaky-unit-tests.md) | 負載高時偶發失敗的前端測試 | #269 |
| [client-task-photos](2026-12-15-client-task-photos.md) | 業主「我完成了」可附 1～3 張照片 | #273 |
| [negative-scroll-and-case-reload](2026-12-15-negative-scroll-and-case-reload.md) | 「不該捲動」測試改等 effect 跑完 | #277 |
| [accepted-margins-csv](2026-12-15-accepted-margins-csv.md) | 月報「本月驗收案件毛利」可下載獨立的「驗收案件毛利 CSV」 | #275 |
| [designer-stage-line](2026-12-15-designer-stage-line.md) | 設計師案件頁頂部顯示與業主相同的一行工程階段 | #276 |
| [crew-dispatch-pay-overdue](2026-12-15-crew-dispatch-pay-overdue.md) | 「傳給師傅」可勾「訊息附上議定工錢」 | #274 |
| [quote-page-milestones](2026-12-15-quote-page-milestones.md) | 報價頁「付款分期」區塊；分期範本節點名稱依報價實際工種帶入 | #278、#399 |
| [client-task-ack](2026-12-15-client-task-ack.md) | 業主完成的交辦，設計師按「收到」 | #284 |
| [crew-pay-acknowledge](2026-12-15-crew-pay-acknowledge.md) | 工班排程有議定工錢的每列常駐「LINE 確認工錢」 | #279 |
| [orphan-upload-cleanup](2026-12-15-orphan-upload-cleanup.md) | 每日備份後刪除分享連結上傳 | #285 |
| [home-today-list](2026-12-15-home-today-list.md) | 首頁最上方「今天要做的事」 | #281 |
| [unpaid-claim-reminder](2026-12-15-unpaid-claim-reminder.md) | 師傅請款未付時記帳 7 天後提醒付款 | #280 |
| [route-code-splitting](2026-12-15-route-code-splitting.md) | 除首頁、案件頁、登入頁外的頁面改為延遲載入 | #287 |
| [item-name-suggestions](2026-12-15-item-name-suggestions.md) | 打品名時跳出項目庫建議 | #282 |
| [quote-version-diff](2026-12-15-quote-version-diff.md) | 報價「和上一版比較」；撤回重傳標示更新 | #286、#428、#517、#527、#578 |
| [schedule-hide-done](2026-12-15-schedule-hide-done.md) | 完工後行程不列與週日規則 | #283 |
| [share-page-preload](2026-12-16-share-page-preload.md) | `/s/` 分享連結的 HTML 依 Vite manifest 預載分享頁程式檔 | #292 |
| [default-unit-warning](2026-12-16-default-unit-warning.md) | 送出前提醒仍是預設單位「式」的項目 | #289、#835 |
| [schedule-sunday-work](2026-12-16-schedule-sunday-work.md) | 排程可勾「週日也上工」 | #290 |
| [crew-statement-pay-date](2026-12-16-crew-statement-pay-date.md) | 對帳單寫預計匯款日 | #288、#824 |
| [business-tax](2026-12-16-business-tax.md) | 報價可加 5% 營業稅 | #293 |
| [quote-diff-line-message](2026-12-16-quote-diff-line-message.md) | 報價 LINE 文字附和上一版的差額 | #291 |
| [crew-day-labor](2026-12-19-crew-day-labor.md) | 點工師傅每天在進場連結回報出工人數 | #296 |
| [drawing-client-approval](2026-12-19-drawing-client-approval.md) | 業主用連結簽名確認某一版圖面 | #295 |
| [client-supplied-items](2026-12-19-client-supplied-items.md) | 業主自備品清單：期限、規格提醒、業主回報已送到 | #297 |
| [tax-period-report](2026-12-19-tax-period-report.md) | 營業稅期別報表（已開發票收款的未稅與稅額） | #294 |
| [expense-input-tax](2026-12-19-expense-input-tax.md) | 支出進項發票與期別估計應納稅額 | #299 |
| [site-stop-days](2026-12-19-site-stop-days.md) | 施工日誌標停工與統計 | #300 |
| [before-after-album](2026-12-19-before-after-album.md) | 完工前後對照 | #301 |
| [public-write-hardening-r8](2026-12-19-public-write-hardening-r8.md) | 第八輪免登入寫入端點安全檢查 | #302 |
| [annual-summary](2026-12-19-annual-summary.md) | 年度收支總表（每月與各案金流，可列印與下載 CSV） | #304 |
| [bulk-price-adjust](2026-12-19-bulk-price-adjust.md) | 依工種批次調價 | #305 |
| [crew-day-rate-ack](2026-12-19-crew-day-rate-ack.md) | 點工單價確認 | #303 |
| [stop-days-followup](2026-12-19-stop-days-followup.md) | 依停工調整完工日 | #306 |
| [crew-labor-followup](2026-12-19-crew-labor-followup.md) | 點工後續：記工資帶金額、可報日期、記住姓名 | #307 |
| [usertest11-client-polish](2026-12-19-usertest11-client-polish.md) | 使用者測試第 11 輪小修（業主端） | #308 |
| [progress-link-queries](2026-12-19-progress-link-queries.md) | 業主進度連結與業主待辦查詢減量（53→39、24→20） | #310 |
| [client-feedback](2026-12-19-client-feedback.md) | 完工回饋與作品授權 | #311 |
| [payee-annual-payments](2026-12-19-payee-annual-payments.md) | 師傅與廠商年度付款彙總（扣繳憑單參考、CSV） | #312、#772 |
| [round8-layout-audit](2026-12-19-round8-layout-audit.md) | 第八輪新畫面版面稽核 | #313 |
| [crew-pay-prefill](2026-12-19-crew-pay-prefill.md) | 包工記工資帶金額、就地填工錢可選點工 | #314 |
| [usertest12-crew-polish](2026-12-19-usertest12-crew-polish.md) | 使用者測試第 12 輪小修（師傅端） | #315 |
| [client-invoice-info](2026-12-19-client-invoice-info.md) | 業主發票資訊（業主可自填）與一鍵複製開票資料 | #317 |
| [quote-xlsx-export](2026-12-19-quote-xlsx-export.md) | 報價單與變更單下載 Excel | #318 |
| [home-round8-reminders](2026-12-19-home-round8-reminders.md) | 首頁待辦納入第八輪功能 | #320 |
| [crew-my-schedule-labor](2026-12-19-crew-my-schedule-labor.md) | 師傅「我的行程」直接回報今天出工 | #321 |
| [backend-test-speed](2026-12-19-backend-test-speed.md) | 後端測試平行執行（httpapi 90→37 秒） | #322 |
| [quote-budget-gap](2026-12-19-quote-budget-gap.md) | 業主預算對照 | #324 |
| [construction-allowed-days](2026-12-19-construction-allowed-days.md) | 案件可施工日與國定假日 | #323、#400 |
| [handover-checklist](2026-12-19-handover-checklist.md) | 交屋點交清單 | #325、#826 |
| [crew-insurance-roster](2026-12-19-crew-insurance-roster.md) | 師傅意外險與施工人員名冊 | #326 |
| [stop-work-notice](2026-12-19-stop-work-notice.md) | 停工公告、停工前請款、復工清單 | #331 |
| [progress-paid-consistency](2026-12-19-progress-paid-consistency.md) | 進度連結「已付」不一致（seedbig 資料問題） | #336 |
| [warranty-expiry-checkin](2026-12-19-warranty-expiry-checkin.md) | 保固到期前邀業主檢查 | #341 |
| [combined-payment-request](2026-12-19-combined-payment-request.md) | 同案多期一起請款 | #343、#829 |
| [bank-statement-match](2026-12-19-bank-statement-match.md) | 網銀對帳：收款與支出 | #348 |
| [progress-week-ahead](2026-12-19-progress-week-ahead.md) | 進度連結「接下來 7 天」 | #346、#720 |
| [share-large-text](2026-12-19-share-large-text.md) | 分享頁「字放大」 | #349、#455 |
| [home-case-list-perf](2026-12-19-home-case-list-perf.md) | 首頁與案件列表效能 | #351 |
| [site-log-crew-prefill](2026-12-19-site-log-crew-prefill.md) | 施工日誌帶入在場工班 | #352 |
| [home-delay-risk](2026-12-19-home-delay-risk.md) | 首頁與排程「可能延誤」與就地調整完工日 | #358 |
| [trade-handoff-notes](2026-12-19-trade-handoff-notes.md) | 給下一個工種的留言與照片 | #368 |
| [home-task-snooze](2026-12-19-home-task-snooze.md) | 首頁待辦「稍後」延到明天或下週一 | #371 |
| [client-closing-pack](2026-12-19-client-closing-pack.md) | 業主結案資料頁（可列印） | #369、#825、#828 |
| [year-end-close-check](2026-12-19-year-end-close-check.md) | 收支頁 11–2 月「年底結帳檢查」 | #373 |
| [todo-templates](2026-12-19-todo-templates.md) | 待辦範本與依開工、完工日帶到期日 | #378、#390 |
| [client-refund-record](2026-12-19-client-refund-record.md) | 業主溢收退款：結算單、報表、進度連結、折讓證明單 | #379、#387、#393、#404 |
| [crew-done-confirmation](2026-12-19-crew-done-confirmation.md) | 設計師確認完工或請師傅補做 | #380、#388、#786、#790、#830、#831 |
| [material-order-tracking](2026-12-19-material-order-tracking.md) | 材料下訂與到貨追蹤 | #377 |
| [crew-material-status](2026-12-20-crew-material-status.md) | 師傅連結顯示同工種材料到貨狀態 | #382 |
| [trade-name-matching](2026-12-20-trade-name-matching.md) | 工種名稱寫法不同視為同一工種 | #384、#392、#396 |
| [material-orders-overview](2026-12-20-material-orders-overview.md) | 跨案列出還沒到的材料，畫面後來重做成 materials-at-risk | #389 |
| [overpayment-alerts](2026-12-20-overpayment-alerts.md) | 溢收待退提示 | #386 |
| [material-arrival-expense](2026-12-20-material-arrival-expense.md) | 材料到貨記成支出 | #394 |
| [first-day-home](2026-12-20-first-day-home.md) | 新帳號第一天首頁引導 | #398 |
| [drawing-ai-review](2026-12-22-drawing-ai-review.md) | AI 檢查平面圖與 3D 圖 | PR #467 |
| [trim-screen-text](2026-12-22-trim-screen-text.md) | 精簡畫面說明文字 | PR #470 |
| [quote-from-measurements](2026-12-22-quote-from-measurements.md) | 丈量一次變成多個報價項目、牆面扣門窗 | #410、#425 |
| [design-proposal-board](2026-12-22-design-proposal-board.md) | 設計提案：業主用連結挑風格 | #412 |
| [design-service-agreement](2026-12-22-design-service-agreement.md) | 設計委託單：業主簽名後自動列出設計費各期；刪除、超收處理 | #420、#421、#436 |
| [crew-confirmed-selections](2026-12-22-crew-confirmed-selections.md) | 師傅連結顯示業主確認過的選材 | #419 |
| [material-library](2026-12-22-material-library.md) | 材料庫：選材與下訂帶入 | #411、#799 |
| [proposal-to-selections](2026-12-22-proposal-to-selections.md) | 設計提案轉成選材、從材料庫加入提案 | #413 |
| [crew-site-issues](2026-12-22-crew-site-issues.md) | 師傅從進場連結回報現場問題，設計師回覆、轉待辦或轉變更單 | #422、#441、#760、#785、#835、#837 |
| [public-write-hardening-r9](2026-12-22-public-write-hardening-r9.md) | 第九輪公開端點安全與查詢次數檢查 | #423、#431 |
| [crew-entry-readiness](2026-12-22-crew-entry-readiness.md) | 進場前檢查：還沒進場的工種還缺什麼（含圖面，見 #663），首頁併成一列 | #430、#441 |
| [design-fee-clarity](2026-12-22-design-fee-clarity.md) | 設計費與報價說清楚、簽名前可提問 | #424、#426、#436 |
| [line-link-preview](2026-12-22-line-link-preview.md) | 貼到 LINE 的連結預覽：文件種類與工作室名稱 | #435 |
| [drawing-trades](2026-12-22-drawing-trades.md) | 圖面標工種，師傅先看到自己的圖 | #434、#441 |
| [selection-price-difference](2026-12-22-selection-price-difference.md) | 選材寫價差、都不喜歡可留言，價差做成變更單 | #427、#441、#444、#464、#481、#483 |
| [lead-pipeline](2026-12-22-lead-pipeline.md) | 洽談中的客人：走到哪、停多久、下一步、第一次見面 | #432、#459、#467 |
| [studio-logo](2026-12-22-studio-logo.md) | 工作室標誌顯示在業主頁、列印與 Excel | #438 |
| [case-page-lazy-tabs](2026-12-22-case-page-lazy-tabs.md) | 案件頁少用分頁延遲載入 | #439 |
| [payment-request-clarity](2026-12-22-payment-request-clarity.md) | 請款單列出其他已請款的款、付款期限可改、過期單據先延長 | #442、#463、#782、#803、#829 |
| [home-pending-followups](2026-12-22-home-pending-followups.md) | 做到一半的事留在首頁直到傳出去 | #440 |
| [home-load-and-link-hardening-r10](2026-12-22-home-load-and-link-hardening-r10.md) | 首頁與搜尋加速、第九輪後半公開端點檢查 | #448、#468 |
| [design-fee-credit](2026-12-22-design-fee-credit.md) | 設計費折抵工程款 | #446、#453 |
| [case-page-alerts](2026-12-22-case-page-alerts.md) | 案件頁提醒收成一張清單 | #443 |
| [concealed-work-photos](2026-12-22-concealed-work-photos.md) | 隱蔽工程封起來前的照片清單 | #447、#454 |
| [design-schedule](2026-12-22-design-schedule.md) | 設計時程：開工前各步驟的日期 | #445、#455、#463 |
| [selections-to-orders](2026-12-22-selections-to-orders.md) | 確認的選材一鍵下訂、最晚下訂日提醒 | #450 |
| [drawing-revision-notes](2026-12-22-drawing-revision-notes.md) | 圖面改版說明，師傅按「我看過新版」 | #451、#463 |
| [case-alerts-complete](2026-12-22-case-alerts-complete.md) | 案件頁提醒和首頁一樣完整，同類合併 | #452 |
| [selection-change-guard](2026-12-22-selection-change-guard.md) | 選材頁開著時內容被改先提醒，業主可收回選擇 | #457、#464、#471 |
| [crew-link-priority](2026-12-22-crew-link-priority.md) | 師傅連結依階段排序，第一屏只留現在要做的事 | #458、#461、#786、#837 |
| [rough-estimate](2026-12-22-rough-estimate.md) | 畫圖前的工程概算範圍，之後對照正式報價 | #456、#465、#809 |
| [stale-page-confirm](2026-12-22-stale-page-confirm.md) | 按下同意的一定是螢幕上看到的內容 | #460 |
| [client-needs-list](2026-12-22-client-needs-list.md) | 需求清單：依空間整理、業主確認、逐項核對 | #462、#473、#481 |
| [crew-date-change](2026-12-22-crew-date-change.md) | 改日期後師傅看得到原本與新的日期，完工後隨時能請款 | #466、#483、#823 |
| [switch-outlet-list](2026-12-22-switch-outlet-list.md) | 開關插座表：依空間列出、業主確認、水電照著做 | #469、#802 |
| [trade-work-standards](2026-12-22-trade-work-standards.md) | 各工種施工要求存一次，排程帶入，師傅連結逐條看 | #470 |
| [client-decision-dates](2026-12-22-client-decision-dates.md) | 業主看得到每項選材哪天前要決定，跟著排程走，設計師可改 | #472、#481 |
| [outlets-to-quote](2026-12-22-outlets-to-quote.md) | 開關插座數量帶進草稿報價、表改了提醒、搜尋開關插座與需求清單 | #473 |
| [crew-content-changes](2026-12-22-crew-content-changes.md) | 師傅看過後改了施工要求、交代或開關插座，兩邊都看得到改了哪裡 | #474 |
| [quote-by-space](2026-12-22-quote-by-space.md) | 報價項目可標空間，業主切換依工種或依空間看小計 | #475 |
| [designer-pages-after-new-lists](2026-12-22-designer-pages-after-new-lists.md) | 新增多張清單後首頁與案件分頁仍然快，清單備註有筆數上限 | #476 |
| [case-page-landing](2026-12-22-case-page-landing.md) | 案件頁落在該看的地方，長清單先收合，首頁與案件頁同一套排序 | #487 |
| [client-next-step](2026-12-22-client-next-step.md) | 業主回覆一件後接著看下一件，選完就能送出，過期報價改列「等設計師」 | #486 |
| [simpler-home](2026-12-22-simpler-home.md) | 首頁精簡：先看今天最急的幾件，同一件事只出現一次 | #477 |
| [shorter-progress-link](2026-12-22-shorter-progress-link.md) | 業主進度連結先列要處理的事、其餘收合，完成比例簽約後才顯示 | #478 |
| [unsent-list-edits](2026-12-22-unsent-list-edits.md) | 清單改到一半不給業主看，完工後又改提醒補做 | #479、#517 |
| [simpler-case-page](2026-12-22-simpler-case-page.md) | 案件頁與收支頁按鈕減少，進度連結固定在最上面 | #480 |
| [webkit-phone-e2e](2026-12-23-webkit-phone-e2e.md) | 關鍵連結流程用 WebKit（iPhone）測試 | #492 |
| [appliance-sizes](2026-12-23-appliance-sizes.md) | 家電家具尺寸：業主在連結填寬深高與電壓，插座表看得到，用在圖上後又改會提醒 | #490 |
| [quote-missing-items](2026-12-23-quote-missing-items.md) | 草稿報價提醒可能漏掉的項目、這案不需要、數量留空 | #488 |
| [money-page-reads](2026-12-23-money-page-reads.md) | 收支、請款與分享連結少等資料庫來回，分享頁依連結種類拆檔 | #495 |
| [final-design-summary](2026-12-23-final-design-summary.md) | 定案總覽：開工前還沒定的一頁看完，業主留一份確認過的內容 | #494、#789、#811 |
| [client-ask-for-change](2026-12-23-client-ask-for-change.md) | 業主可請設計師先修改清單，回覆結果留在原位，報價寫出含哪幾座 | #498 |
| [faster-pr-checks](2026-12-23-faster-pr-checks.md) | PR 檢查分份平行跑，端對端測試不再偶發失敗 | #501 |
| [meeting-agenda](2026-12-23-meeting-agenda.md) | 開會前準備單：把還沒定的列成這次要談的，開完變會議紀錄草稿 | #502 |
| [expected-case-profit](2026-12-23-expected-case-profit.md) | 施工中的預估毛利：各工種成本、和簽約時比、低於目標提醒一次 | #504 |
| [crew-work-order](2026-12-23-crew-work-order.md) | 發包單：師傅在連結確認項目與工錢，改版再確認，追加另外確認 | #503 |
| [crew-done-truth](2026-12-23-crew-done-truth.md) | 完工前後說法一致：照片原因、進場日、整案完工與請款時機 | #499 |
| [crew-price-request](2026-12-23-crew-price-request.md) | 向師傅詢價：各自的連結填價、比較、一鍵帶進成本 | #493 |
| [cabinet-list](2026-12-23-cabinet-list.md) | 櫃體表：業主確認、師傅照做、尺數帶進報價 | #489 |
| [cash-flow-agreed-costs](2026-12-23-cash-flow-agreed-costs.md) | 60 天現金流的支出改用談好的工錢與實際付款日，沒日期或不知道成本的另外列出 | #514 |
| [client-payment-outlook](2026-12-23-client-payment-outlook.md) | 業主知道下一期大約什麼時候請款 | #506 |
| [home-today-first](2026-12-23-home-today-first.md) | 首頁先看今天，沒存的改動不會漏傳，收支頁先看毛利 | #511 |
| [keep-typing-between-rows](2026-12-23-keep-typing-between-rows.md) | 換列自動存可復原，離開前問一次；慢網路沒查到會寫明 | #516、#834 |
| [meeting-topic-picks](2026-12-23-meeting-topic-picks.md) | 會前先挑要談的，開會時逐件記決定 | #509 |
| [real-working-days](2026-12-23-real-working-days.md) | 改期、撞期只算可施工日，完工後追加提醒再排 | #515 |
| [surface-schedule](2026-12-23-surface-schedule.md) | 面材表：每面用什麼、多少面積、定了沒，帶進報價 | #512 |
| [quote-new-version-before-sign](2026-12-24-quote-new-version-before-sign.md) | 還沒簽的報價直接改成下一版，原連結照用並列出差異 | #517 |
| [design-stage-checklist](2026-12-24-design-stage-checklist.md) | 案件頁的設計階段清單與下一步，業主進度跟著走 | #518 |
| [crew-claim-agreed-split](2026-12-24-crew-claim-agreed-split.md) | 師傅請款照講好的分期帶金額，詢價帶業主選的材料 | #521 |
| [margin-wording-match](2026-12-24-margin-wording-match.md) | 毛利名稱與「最多」規則統一，折抵訊息只寫一個總計 | #522、#752、#776 |
| [stale-list-reload](2026-12-24-stale-list-reload.md) | 慢網路時晚到的舊清單不再蓋掉剛改的內容 | #524 |
| [proposal-none-fits](2026-12-24-proposal-none-fits.md) | 業主可回「都不要，想再調整」，清單改稱「這份還要改」，定案總覽列出提案 | #519 |
| [designer-daily-small-fixes](2026-12-24-designer-daily-small-fixes.md) | 需求漏加提醒、概算傳出才算傳過、天花高沿用、時程照委託單、插座同算法、洽談列表與案件頁同一個下一步 | #520、#523、#528 |
| [smaller-entry-js](2026-12-24-smaller-entry-js.md) | 業主請款分頁延遲載入並預載，入口 JS 降到 231 kB | #525 |
| [faster-db-tests](2026-12-24-faster-db-tests.md) | 資料庫測試不重套 schema、減少連線 | #525 |
| [crew-stage-pay-accuracy](2026-12-24-crew-stage-pay-accuracy.md) | 師傅請款以設計師實際記的金額計算、確定屬於這趟的支出先扣；驗收後那期排在預計驗收日 | #526 |
| [quote-revision-installment-diff](2026-12-24-quote-revision-installment-diff.md) | 改版比較列出付款分期、改版期間進度連結寫明等設計師、折抵過期改成下一版 | #527 |
| [construction-contract](2026-12-24-construction-contract.md) | 工程合約書：從簽回的報價帶出，審閱期後業主手寫簽名 | #529、#810、#828 |
| [round10-speed-and-upgrade](2026-12-24-round10-speed-and-upgrade.md) | 第十輪速度比較與修正、升級與退回測試結果 | #530 |
| [one-transfer-many-bills](2026-12-24-one-transfer-many-bills.md) | 一次匯款付多期：業主報一次、看得到分到各期多少，設計師整筆確認、修改或刪除 | #531、#782、#829 |
| [crew-pay-summary](2026-12-24-crew-pay-summary.md) | 師傅與設計師看同一張每期工錢表、少記的原因、發包單每期金額、案名含業主稱呼時提醒 | #532 |
| [next-step-stays-right](2026-12-24-next-step-stays-right.md) | 下一步的順序、開工後仍提醒報價、存好行程的確認 | #533 |
| [first-meeting-questions](2026-12-24-first-meeting-questions.md) | 第一次見面的問題清單，問完變成需求與案件資料 | #534、#819 |
| [tester-round-29-details](2026-12-24-tester-round-29-details.md) | 錯誤寫在按鈕旁、付款節點插入與上移、提案新版寫出改了什麼、詢價時新增師傅 | #535 |
| [first-load-by-page](2026-12-24-first-load-by-page.md) | 首頁、案件頁與分享連結各自只下載需要的程式，入口 JS 降到 106 kB | #536 |
| [case-page-design-tab](2026-12-24-case-page-design-tab.md) | 案件頁第一個畫面精簡、設計工作集中到「設計」分頁、案件封面 | #537 |
| [quick-capture](2026-12-24-quick-capture.md) | 底部「＋」：拍照記日誌、支出（和帳務同一張表單）、待辦、缺失，猜案件、離線留在手機 | #538、#797 |
| [lists-before-forms](2026-12-24-lists-before-forms.md) | 分頁先列現況再新增，次要按鈕收進「更多」，項目庫依工種收合 | #539 |
| [inspiration-library](2026-12-24-inspiration-library.md) | 靈感圖庫：跨案存參考圖與完工照，用空間和風格篩，做提案時直接挑 | #540、#799 |
| [floor-plan-pins](2026-12-24-floor-plan-pins.md) | 在圖面上標插座、櫃體、選材、缺失與照片的位置 | #541 |
| [crew-week-board](2026-12-24-crew-week-board.md) | 工班行程改成兩週看板：一案一列，看得出空檔與撞期 | #542 |
| [proposal-present-mode](2026-12-24-proposal-present-mode.md) | 當面簡報設計提案：翻頁、當場標喜歡與選定，提案頁並排比較 | #543 |
| [compact-design-sheets](2026-12-24-compact-design-sheets.md) | 丈量、櫃體、插座、需求、面材表改成摘要列，丈量連續輸入 | #544、#834 |
| [money-act-first](2026-12-24-money-act-first.md) | 收支頁與業主請款先列該做的事，已收的收成一列 | #545 |
| [quote-edit-by-trade](2026-12-24-quote-edit-by-trade.md) | 報價編輯依工種分組、加項目集中在一個面板、送出後先看狀態與明細 | #546、#800 |
| [portfolio-like-proposal](2026-12-24-portfolio-like-proposal.md) | 業主的提案頁像作品集：滿版封面、全螢幕看照片、從照片吸色 | #548 |
| [quick-capture-offline-send](2026-12-24-quick-capture-offline-send.md) | 「＋」離線按過儲存的自動補存、支出說明還缺什麼與店家快選、缺失用點的 | #549 |
| [pin-changes-tell-crew](2026-12-24-pin-changes-tell-crew.md) | 圖釘改了會告訴師傅、號碼各自連號、圖上當場記缺失、圖面清單有縮圖 | #550 |
| [case-tabs-content-first](2026-12-24-case-tabs-content-first.md) | 點分頁先看到內容、黃點只標最急的事、「設計中」階段、封面自動挑選 | #551 |
| [home-waiting-days](2026-12-24-home-waiting-days.md) | 首頁寫等了幾天、新增案件先問業主、洽談中的客人與素材庫好找 | #552 |
| [one-notice-per-sheet](2026-12-24-one-notice-per-sheet.md) | 需求、插座、櫃體與提案頁的提醒收成一張卡，入口 JS 降到 98 kB | #556 |
| [portfolio-link](2026-12-24-portfolio-link.md) | 作品集：完工案件做成作品，一條連結傳給新客，發布前確認業主同意 | #547 |
| [progress-page-hero](2026-12-24-progress-page-hero.md) | 業主進度頁先看到新家 | #553 |
| [shift-later-trades](2026-12-24-shift-later-trades.md) | 一個工種延後，後面的一起順延並逐位通知；看板顯示材料到貨 | #555、#793、#832 |
| [style-chat-with-photos](2026-12-24-style-chat-with-photos.md) | 第一次見面和業主一起看照片挑風格 | #554 |
| [desk-crew-board](2026-12-24-desk-crew-board.md) | 電腦上的四週工班看板，拖曳改日期後先預覽再存 | #559 |
| [desk-layout](2026-12-24-desk-layout.md) | 電腦與橫放 iPad 的左側導覽、首頁與案件頁分兩欄 | #557 |
| [desk-quote-table](2026-12-24-desk-quote-table.md) | 電腦上用表格做報價：鍵盤填寫、貼上 Excel、成本預設隱藏 | #558 |
| [same-angle-photos](2026-12-24-same-angle-photos.md) | 同角度定點拍照、過程與一鍵前後對照 | #561 |
| [share-photo-metadata](2026-12-24-share-photo-metadata.md) | 分享連結的照片去掉拍攝地點等中繼資料 | #560 |
| [desk-money-library](2026-12-24-desk-money-library.md) | 電腦版第二步：收支、素材庫與設計清單 | #566 |
| [meeting-wrap-up](2026-12-24-meeting-wrap-up.md) | 會議一次收尾：決定不漏、當面選定、改過的清單進紀錄 | #562 |
| [portfolio-follow-ups](2026-12-24-portfolio-follow-ups.md) | 作品集補強：照片順序、同意草稿、施工前照片、有沒有打開、搜尋找功能 | #564 |
| [progress-page-like-home](2026-12-24-progress-page-like-home.md) | 業主進度頁更像家的進度：封面文字、急件與一行待辦、日期改了的說明 | #563 |
| [proposal-from-liked-photos](2026-12-24-proposal-from-liked-photos.md) | 用業主喜歡的照片長出提案初稿，提案編輯改成排版 | #565 |
| [one-page-per-space](2026-12-24-one-page-per-space.md) | 空間總覽與一個空間一頁：定了多少、還差什麼、直接加、上一間／下一間 | #568 |
| [open-offline](2026-12-24-open-offline.md) | 沒網路也能打開 App 看今天的案件，登出就清掉 | #570 |
| [quote-book](2026-12-24-quote-book.md) | 報價連結與列印版像報價書：先看家與花費分配，再看明細 | #567、#814 |
| [small-gaps-round-10](2026-12-24-small-gaps-round-10.md) | 返回準備單、提醒語氣、照片打包去掉地點、iPad 橫放等小缺口 | #571 |
| [weekly-home-report](2026-12-24-weekly-home-report.md) | 新家週報：挑好照片與初稿、放上進度頁、每一週可回顧、沒傳會提醒 | #569 |
| [sample-case](2026-12-24-sample-case.md) | 範例案件：一鍵建立、不混進真的資料、五個建議先看的地方、一鍵刪除 | #572、#818 |
| [material-board](2026-12-24-material-board.md) | 材質板：把已定的照片、材料與配色排成一張圖 | #573 |
| [studio-look](2026-12-24-studio-look.md) | 工作室主色：業主連結、作品集與列印換上自己的顏色，對比一定夠 | #574 |
| [upright-tablet](2026-12-24-upright-tablet.md) | 直放平板（768～1023px）用滿寬度，轉向留在原位 | #575 |
| [tidy-round-10](2026-12-24-tidy-round-10.md) | 整理第十輪：共用的日期、電話與照片連結，刪掉沒用到的程式 | #576 |
| [quote-table-fixes](2026-12-24-quote-table-fixes.md) | 電腦打報價：貼上不沿用空間、Tab／復原／Ctrl+S／算式、送出先列出錯的格子、Excel 帶公式 | #577 |
| [included-excluded](2026-12-24-included-excluded.md) | 報價的「不含這些」清單、傳出前衝突提醒、版本比較逐行列出條款與差額、未分空間歸位、列印版面 | #578 |
| [who-owes-me](2026-12-24-who-owes-me.md) | 收支頁先看誰欠我錢，該收與該付分兩邊，列上催款與記收款 | #579、#767 |
| [schedule-after-signing](2026-12-24-schedule-after-signing.md) | 簽約後看板就有空白列、依報價一次排出初稿、同工地重疊提醒、改日期可復原 | #580 |
| [call-lookup](2026-12-24-call-lookup.md) | 來電速查：打案名加空間，第一列就回答定到哪；空間現況一鍵傳 LINE | #581 |
| [drawing-cabinet](2026-12-24-drawing-cabinet.md) | 圖面排成大縮圖圖櫃，點開看大圖、滑到下一張、疊圖比較兩版；一次上傳多個檔案，同名存成新版 | #582 |
| [material-wall](2026-12-24-material-wall.md) | 選材頁先看到材料牆，提醒收成一行，選項並排比、可切上下一項；新增時先放照片 | #583、#798、#832 |
| [leads-next-step](2026-12-24-leads-next-step.md) | 洽談中的客人一人一列、一個下一步，點開看客人介紹 | #584 |
| [photo-first-log](2026-12-24-photo-first-log.md) | 日誌先拍照，工地分頁是相片日記 | #585 |
| [punch-walk](2026-12-24-punch-walk.md) | 驗收走一圈：依空間拍照記缺失、傳給各師傅，複驗也走一圈 | #586、#602 |
| [schema-start-locks](2026-12-24-schema-start-locks.md) | 啟動時版本相同就不套用 schema，部署時不鎖住正在服務的資料庫，冷啟動更快 | #587 |
| [case-money-tab](2026-12-24-case-money-tab.md) | 案件帳務：收款進度捲尺、只展開要處理的那一期、支出依月份並可篩選 | #588 |
| [quote-change-tab](2026-12-24-quote-change-tab.md) | 報價變更分頁先看合約現在多少，變更單依等誰分組 | #589、#785 |
| [crew-book](2026-12-24-crew-book.md) | 師傅通訊錄：誰這兩週沒排、上次哪一案、一鍵撥打或傳行程，師傅名片 | #590、#837 |
| [site-schedule-tab](2026-12-24-site-schedule-tab.md) | 工地排程分頁：今天在場、現場問題一件一件回、捲尺時間軸、提醒收成一行 | #591 |
| [final-and-spaces](2026-12-24-final-and-spaces.md) | 定案總覽分等業主／換你並一次提醒、空間總覽用圖認、會議紀錄先看決定 | #592 |
| [early-acceptance-sign](2026-12-25-early-acceptance-sign.md) | 工程做完才能簽驗收，簽錯可以取消並留下紀錄 | #601 |
| [crew-defect-link](2026-12-25-crew-defect-link.md) | 師傅點缺失訊息先看到缺失，複驗看得到上次原因與照片 | #596、#597 |
| [swap-decided-material](2026-12-25-swap-decided-material.md) | 業主想換已定的選材：帶好空間與數量、原本→改成、只開差額變更單 | #594 |
| [money-ready-first](2026-12-25-money-ready-first.md) | 簽完驗收就提醒請款，業主回報匯款排在前面 | #603 |
| [offline-off-cleanup](2026-12-25-offline-off-cleanup.md) | 關掉離線功能後幾秒內清掉手機上的暫存 | #600 |
| [material-library-photos](2026-12-25-material-library-photos.md) | 手機的材料庫是照片格，看完回到原位 | #593 |
| [home-tomorrow](2026-12-25-home-tomorrow.md) | 首頁看得到明天見的新客與下一個約，到期待辦先列 | #595 |
| [trade-templates-list](2026-12-25-trade-templates-list.md) | 施工要求、拍照清單、保養須知一個工種一列，點開逐條改 | #604 |
| [cash-flow-picture](2026-12-25-cash-flow-picture.md) | 現金流用一張圖說明哪天不夠、差多少、怎麼補 | #605 |
| [busy-tests-and-blank-pages](2026-12-25-busy-tests-and-blank-pages.md) | 測試在忙碌時不誤報，對不到的網址與已刪除的案件不空白 | #606 |
| [complete-sample-case](2026-12-25-complete-sample-case.md) | 範例案件的設計都做完：需求、選材、面材、圖面與圖釘 | #607 |
| [late-materials-first](2026-12-25-late-materials-first.md) | 會耽誤進場的料寫明晚幾天、直接問廠商，每筆收成一列 | #608 |
| [client-marks-defects](2026-12-25-client-marks-defects.md) | 業主在驗收連結拍照圈要修的地方，設計師收進缺失或寫原因不收 | #611 |
| [next-week-to-crews](2026-12-25-next-week-to-crews.md) | 一次傳完下週行程，看得到誰傳過、誰確認、誰的日期改過 | #612 |
| [cash-balance-follows](2026-12-25-cash-balance-follows.md) | 帳上現金填一次就跟著收付走，逾期很久的錢算估計 | #613 |
| [slow-network-first-view](2026-12-25-slow-network-first-view.md) | 眼前畫面到齊後才在背景預載其他畫面 | #614 |
| [designer-routes-chunk](2026-12-25-designer-routes-chunk.md) | 設計師的路由移出入口，業主與師傅連結少下載約 12 kB | #618 |
| [drawing-pins-at-a-glance](2026-12-25-drawing-pins-at-a-glance.md) | 打開圖就看到圖釘，比較兩版列出圖釘差別，多檔上傳逐張選工種 | #598 |
| [arrival-day-and-round-33](2026-12-25-arrival-day-and-round-33.md) | 到貨日原地改，各處空間清單一致，補寫日誌與已過期限的說法 | #599、#617 |
| [shorter-client-checklists](2026-12-25-shorter-client-checklists.md) | 業主確認清單一間一段，點那一列寫備註 | #610 |
| [crew-track-record](2026-12-25-crew-track-record.md) | 師傅的合作紀錄與只有自己看得到的一句話 | #616、#815 |
| [monthly-fixed-costs](2026-12-25-monthly-fixed-costs.md) | 工作室開銷填一次，現金流與月報自動扣 | #615 |
| [faster-sample-case](2026-12-25-faster-sample-case.md) | 範例案件建立快三倍，搜尋與第一天引導找得到 | #624 |
| [crew-reschedule-in-tasks](2026-12-25-crew-reschedule-in-tasks.md) | 師傅要改期列進首頁與案件提醒，會卡住工地的先列，件數寫總數 | #619 |
| [told-dates-and-leftover-crews](2026-12-25-told-dates-and-leftover-crews.md) | 「原本」日期以師傅最後知道的為準，不來的工班一次收掉、紀錄留著 | #623、#787 |
| [signed-off-client-page](2026-12-25-signed-off-client-page.md) | 簽完驗收的業主頁是完工畫面，不再催選材簽圖 | #622、#821 |
| [cash-flow-same-basis](2026-12-25-cash-flow-same-basis.md) | 現金流的收款與工錢用同一份排程，沒算進去的每筆列原因 | #620 |
| [materials-at-risk](2026-12-25-materials-at-risk.md) | 還沒到場的料一張表，問過廠商記日期 | #621、#808 |
| [dimensions-on-photos](2026-12-25-dimensions-on-photos.md) | 丈量與現場照片直接標尺寸，一點帶入丈量 | #628 |
| [studio-settings-in-sections](2026-12-25-studio-settings-in-sections.md) | 工作室資料分段，一段一行現況、各自儲存 | #609、#817 |
| [family-choose-together](2026-12-25-family-choose-together.md) | 業主家人在選材與提案連結各自標喜歡，再一起決定 | #626 |
| [find-stand-in-crew](2026-12-25-find-stand-in-crew.md) | 師傅不能來時問同工種誰可以，選定後逐位通知 | #627、#823 |
| [cash-flow-what-if](2026-12-25-cash-flow-what-if.md) | 現金流試算晚收、先付或多一筆，不改紀錄 | #625 |
| [home-summary-query](2026-12-25-home-summary-query.md) | 首頁案件摘要少讀七成資料 | #629 |
| [case-history](2026-12-26-case-history.md) | 確認紀錄：哪天誰確認了什麼，可搜尋、分類、列印 | #630、#721 |
| [lighting-schedule](2026-12-26-lighting-schedule.md) | 燈具表：估亮度、和開關插座表對帳、業主確認、數量帶進報價 | #631、#805 |
| [pay-crews-in-one-go](2026-12-26-pay-crews-in-one-go.md) | 一頁選好這次要付的師傅，逐位轉帳記帳再通知 | #632 |
| [site-wall-sheet](2026-12-26-site-wall-sheet.md) | 貼在工地牆上的 A4 施工單，掃 QR code 看最新日期 | #634、#816、#828 |
| [upgrade-rehearsal](2026-12-26-upgrade-rehearsal.md) | 上線前自動演練升級與退回 | #635 |
| [fit-the-budget](2026-12-26-fit-the-budget.md) | 對著業主說的總價試算拿掉、換便宜、延後，一鍵變成草稿或下一版；延後的項目留在案件 | #636 |
| [stand-in-by-phone](2026-12-26-stand-in-by-phone.md) | 電話講好就定下替手，回報過的師傅也能交接剩下的日子，撞期當場提醒（取代 #627 規則 13） | #640 |
| [measure-from-photo](2026-12-26-measure-from-photo.md) | 從「＋」與日誌標註標尺寸，完成就帶入丈量；門窗缺一邊也能存 | #641 |
| [trial-whole-case](2026-12-26-trial-whole-case.md) | 現金流試算再接一整案，並看接下來半年同時幾案 | #646、#637、#819 |
| [round-36-screens](2026-12-26-round-36-screens.md) | 首頁「剛回你的」、還沒到場的料分急迫程度、報價與收支的畫面修正 | #644、#645、#838 |
| [first-quote-faster](2026-12-26-first-quote-faster.md) | 空報價先選來源，舊案整份帶入並照坪數或丈量換算（取代 #6 的複製入口） | #642 |
| [selection-price-to-quote](2026-12-26-selection-price-to-quote.md) | 選材價差直接進報價、單獨傳一項、還沒請業主選 | #643 |
| [case-lookback](2026-12-26-case-lookback.md) | 結案檢討：哪個工種報少了、多花的錢誰付，把實際成本帶進項目庫，下次報價提醒 | #647、#759 |
| [site-visit-list](2026-12-26-site-visit-list.md) | 到場清單：今天去工地要拍、看、問、量、辦什麼，離線可勾，帶進施工日誌 | #648 |
| [heavy-cases](2026-12-26-heavy-cases.md) | 開啟頁面後不再卡住，長報價打字更快 | #649 |
| [my-own-wording](2026-12-26-my-own-wording.md) | 訊息照設計師的口氣：稱呼、您／你、開頭與結尾設定一次 | #639 |
| [borrowed-samples](2026-12-26-borrowed-samples.md) | 借來的樣品：拍照記下、快到期提醒、還了可復原、LINE 約還或延期、開會要帶哪些 | #638 |
| [vendor-monthly-check](2026-12-26-vendor-monthly-check.md) | 材料行月結帳單跨案逐筆勾、差額問廠商、對起來一次付 | #650 |
| [phone-agreements](2026-12-26-phone-agreements.md) | 電話裡講好的記下來，請款核對時看得到 | #651 |
| [first-photos](2026-12-26-first-photos.md) | 工地照片與材質板第一次開更快，看過的照片隔天不重傳 | #652 |
| [confirmed-by-phone](2026-12-26-confirmed-by-phone.md) | 師傅電話裡說好就算確認，替手可以只換那幾天 | #653 |
| [what-to-photograph](2026-12-26-what-to-photograph.md) | 到場清單依工種列出今天該拍什麼，只列設計師看得出來的 | #654 |
| [before-signing-wording](2026-12-26-before-signing-wording.md) | 簽約前選材價差只提報價，記得業主說的上限 | #655 |
| [clear-money-answers](2026-12-26-clear-money-answers.md) | 再接一案建議開工日，結案檢討的差額看得懂 | #656 |
| [leaner-home](2026-12-26-leaner-home.md) | 首頁與案件頁只下載第一眼用到的程式 | #657 |
| [when-can-i-move-in](2026-12-26-when-can-i-move-in.md) | 業主看得到哪天可以搬進來與該先約什麼，設計師看過才顯示 | #633 |
| [showroom-trip](2026-12-26-showroom-trip.md) | 帶業主逛建材行：拍標籤、記標價、當場選定、候選傳給業主 | #658 |
| [one-after-another](2026-12-26-one-after-another.md) | 首頁待辦一件接一件處理 | #659 |
| [labor-receipt](2026-12-26-labor-receipt.md) | 付給沒開發票的師傅一鍵開勞務報酬單，追蹤簽回 | #660 |
| [who-has-the-keys](2026-12-26-who-has-the-keys.md) | 鑰匙在誰手上：交接與復原、進場前先交接、做完收回、帶入交屋點交 | #661 |
| [steadier-e2e](2026-12-26-steadier-e2e.md) | 端對端測試不受機器忙碌、日期與別支測試的資料影響 | #662 |
| [drawing-set-check](2026-12-26-drawing-set-check.md) | 每個工種進場前還缺哪張圖，快進場時提醒 | #663、#820 |
| [wrap-up-the-day](2026-12-26-wrap-up-the-day.md) | 今天收尾：一天結束把沒收好的事收乾淨，並確認明天的人 | #664 |
| [paste-crew-quote](2026-12-26-paste-crew-quote.md) | 貼上師傅傳來的報價，拆成項目後比較、帶進成本或發包單 | #666 |
| [price-rise-check](2026-12-26-price-rise-check.md) | 漲價後找出還是舊價錢的報價，草稿一次更新 | #667 |
| [faster-first-tabs](2026-12-26-faster-first-tabs.md) | 慢速網路第一次打開報價、排程、選材更快 | #668 |
| [slimmer-home-and-case](2026-12-28-slimmer-home-and-case.md) | 首頁與案件頁再瘦身：其他頁面的清單晚一步下載 | #680 |
| [same-counts-home-and-case](2026-12-28-same-counts-home-and-case.md) | 首頁案件卡與案件頁的「先處理」同一個數字，剛回的選材排在請款前 | #672 |
| [missing-drawing-without-files](2026-12-28-missing-drawing-without-files.md) | 沒有圖的案件也提醒缺圖，可整案關掉；今天收尾列出明天缺的圖與沒看過的修改（取代 #663 部分規則） | #681 |
| [client-sees-what-was-sent](2026-12-28-client-sees-what-was-sent.md) | 今天去挑只傳這趟的候選，已訂料與沒寫價差先提醒；師傅停工在等的變更單排業主第一件 | #669、#671 |
| [one-amount-to-pay](2026-12-28-one-amount-to-pay.md) | 「還沒付師傅」與「這次要付誰」同一個到期定義，付款前就提醒扣繳 | #673 |
| [old-drafts-keep-new-prices](2026-12-28-old-drafts-keep-new-prices.md) | 舊草稿送出時不把舊價寫回項目庫 | #678 |
| [surface-schedule-tick](2026-12-28-surface-schedule-tick.md) | 面材表每一間都選了才打勾 | #679 |
| [soft-furnishing-list](2026-12-28-soft-furnishing-list.md) | 軟裝採購清單：依空間列出誰買、多少錢、哪天擺場 | #665 |
| [public-write-hardening-r13](2026-12-28-public-write-hardening-r13.md) | 不用登入的入口全部登記並檢查，擋下會用光記憶體的照片與繞過登入鎖定 | #686 |
| [key-handover-tells-both](2026-12-28-key-handover-tells-both.md) | 鑰匙交接一次備好兩邊的 LINE，拿到了才記，記好可復原（取代 #661 規則 3、8） | #674 |
| [quote-says-what-is-excluded](2026-12-28-quote-says-what-is-excluded.md) | 試算拿掉或延後的項目寫進「不含這些」，設計師確認後業主看得到 | #670 |
| [split-one-line-quotes](2026-12-28-split-one-line-quotes.md) | 師傅一行寫好幾個價錢時拆成一項一項，拆不準可動手拆 | #682 |
| [price-adjust-by-purpose](2026-12-28-price-adjust-by-purpose.md) | 批次調價先選調成本或售價，可勾項目、可復原 | #683 |
| [soft-furnishing-deadlines](2026-12-28-soft-furnishing-deadlines.md) | 軟裝的決定期限與下訂日跟著擺場日 | #685 |
| [stay-where-you-tapped](2026-12-28-stay-where-you-tapped.md) | 按完留在原處：開始挑從最上面、延後就地復原、件數馬上減 | #675 |
| [new-lead-visit-and-move-in-search](2026-12-28-new-lead-visit-and-move-in-search.md) | 新客人的到場清單，搜尋冰箱、搬家找得到搬進來的日期 | #676 |
| [steadier-server](2026-12-28-steadier-server.md) | 伺服器更不容易被拖垮，首頁與「還沒到場的料」查詢更快 | #689 |
| [shorter-long-screens](2026-12-28-shorter-long-screens.md) | 報價編輯只留一列固定列與一個總額，工班排程同一句話只說一次，付款頁先列該付的 | #677、#755、#779 |
| [small-daily-shortcuts](2026-12-28-small-daily-shortcuts.md) | 成本加成定單價、期名自動設請款時機、同名排第一、「不用記支出」算收好 | #684 |
| [same-day-small-payments](2026-12-28-same-day-small-payments.md) | 同一天的幾筆小額合起來到 2 萬，付款前寫出合計 | #687 |
| [design-handbook](2026-12-28-design-handbook.md) | 設計定案說明書：封面、每個空間、還沒定的，分業主版與師傅版，可列印或存 PDF | #688 |
| [honest-trial-margin](2026-12-28-honest-trial-margin.md) | 試算改便宜時一起問成本，毛利照新成本算 | #690 |
| [furnishing-totals](2026-12-28-furnishing-totals.md) | 軟裝合計不算業主退回的，標出超過預算，訊息寫決定期限 | #691 |
| [new-version-says-what-designer-meant](2026-12-28-new-version-says-what-designer-meant.md) | 改版說明把之後再做、刪除、折讓分開寫，各版同一種排法 | #692 |
| [ask-before-choosing](2026-12-28-ask-before-choosing.md) | 選之前先問設計師，報價外另加寫清楚，自己要買的列進待處理 | #693 |
| [crew-reschedule-quick-days](2026-12-28-crew-reschedule-quick-days.md) | 師傅改期一點選「晚 1～3 天、下週一」，跳過不能施工的日子 | #694 |
| [pay-then-tell](2026-12-28-pay-then-tell.md) | 付完還沒通知的師傅列進今天收尾，同一位的請款合成一列 | #695 |
| [smoother-quote-paste](2026-12-28-smoother-quote-paste.md) | 貼上報價時「不含」與稱呼不算項目，沒填單價先不算毛利 | #696 |
| [steadier-lists-and-photos](2026-12-28-steadier-lists-and-photos.md) | 案件清單更快，照片開太多次時看得懂並可重試，剛打開就返回不跑位 | #697 |
| [door-schedule](2026-12-28-door-schedule.md) | 室內門表：業主確認後木工與門廠照著做 | #699 |
| [needs-land-in-design](2026-12-28-needs-land-in-design.md) | 需求接到定案的哪一項，沒著落的「一定要」先列出來 | #698 |
| [air-con-plan](2026-12-28-air-con-plan.md) | 冷氣配置表：估大小、對專用迴路，業主確認後照著配管 | #700 |
| [case-cash-gap](2026-12-28-case-cash-gap.md) | 設分期時看得出最多要先墊多少、在第幾期之前，一鍵往前移 | #701 |
| [crew-take-over-check](2026-12-28-crew-take-over-check.md) | 下一個工種開工前先看前一個工種做好的地方，有問題拍照回報 | #702、#760 |
| [neighbor-notice](2026-12-28-neighbor-notice.md) | 給鄰居的施工公告，日期改了提醒換新的，業主看得到哪幾天比較吵 | #703、#816 |
| [designer-days-off](2026-12-28-designer-days-off.md) | 我不在的日子：列出那幾天的事、一鍵告訴、約時間提醒 | #704 |
| [batch-four-leftovers](2026-12-28-batch-four-leftovers.md) | 同名師傅不合成一筆匯款、儲存時換空間不丟失、返回不跑位 | #705 |
| [slimmer-schedule-and-quote](2026-12-28-slimmer-schedule-and-quote.md) | 排程分頁與報價頁再瘦身 | #705 |
| [storage-check](2026-12-28-storage-check.md) | 收納夠不夠：家裡的東西對照櫃體表，少多少、在哪個空間 | #706 |
| [design-cases-board](2026-12-28-design-cases-board.md) | 設計中的案件排在一起：做到哪、換誰、等幾天，會拖到開工的在前 | #707 |
| [year-goal](2026-12-28-year-goal.md) | 今年賺到哪了：目標、已經留下、手上的案子、還差幾案 | #708、#776 |
| [leave-site-check](2026-12-28-leave-site-check.md) | 師傅離場前按一下確認水電門，沒人確認列進今天收尾 | #709、#831 |
| [before-moving-in](2026-12-28-before-moving-in.md) | 搬進來之前要辦的事：業主打勾，設計師可改 | #710 |
| [steadier-under-load](2026-12-28-steadier-under-load.md) | 測試不看運氣；離開後不被上一頁帶走；同名師傅在收支也分開 | #711 |
| [one-client-discount](2026-12-28-one-client-discount.md) | 殺價只算那位客人：降價不進項目庫、舊案帶平常價，試算與報價用同一個毛利 | #712、#718 |
| [ask-previous-crew-to-fix](2026-12-28-ask-previous-crew-to-fix.md) | 接手回報做壞了，一鍵請前一個工種回來補做，改好看過才算完 | #713 |
| [undecided-stays-undecided](2026-12-28-undecided-stays-undecided.md) | 清單有沒定的項目不算定案，業主先確認定好的，也能只問不退回 | #714 |
| [check-before-sending](2026-12-28-check-before-sending.md) | 送出報價前對一次：表上沒進報價的、沒定的、要先墊的列在同一處 | #715 |
| [days-off-everywhere](2026-12-28-days-off-everywhere.md) | 告訴過要改時間就不再催；看板看得到不在；新功能都搜尋得到 | #716 |
| [first-words-become-needs](2026-12-28-first-words-become-needs.md) | 新增案件寫的內容一鍵變成需求初稿；一定要／不要照選的顯示；換誰處理同一個判斷 | #717 |
| [screens-that-guide](2026-12-29-screens-that-guide.md) | 用畫面引導：空白畫面示意、表單先問哪一間、開向與櫃型用圖選、誰看得到標記、結帳報表手機版面；展開箭頭、分享頁先看到要做的事、滑過才顯示 | #729～#742；第十五輪的畫面項目（#756、#761～#766、#768～#771、#773、#774、#778、#780、#781）與 #791、#795、#801、#802、#804、#806、#807、#812、#820、#833、#836 規則在 [design.md](../design.md) |
| [first-time-unaided](2026-12-29-first-time-unaided.md) | 第一次用不看說明：傳了沒看得出來、從來電到見面、數量不偷填、日誌只給自己看、業主待辦一份清單、師傅頁常用按鈕固定、還沒定的只有一份、結算後請款、師傅到場與改期 | #743～#751、#753 |
| [archived-case-money](2026-12-31-archived-case-money.md) | 封存前提醒還沒收的錢；封存後的應收照算，業主的新動作列在首頁 | #842 |
| [revise-declined-change-order](2026-12-31-revise-declined-change-order.md) | 業主退回的變更單按「修改再傳」開一張帶好內容的新草稿 | #843 |
| [settlement-question](2026-12-31-settlement-question.md) | 結算單金額有疑問，先問再簽 | #846 |
| [ready-for-first-trial](2026-12-31-ready-for-first-trial.md) | 真人試用前：沒資料的功能收起來、每頁「？」回報卡住的地方、[試用說明](../trial-guide.md) | #847～#849 |
