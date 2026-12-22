# 實作計畫（Plans）

AI 在進行非瑣碎的變更前，會先把計畫寫在這個資料夾。參與模式會等你確認後才開始實作；全授權與自主開發模式寫完就直接開始。

- 檔名格式：`YYYY-MM-DD-<簡短描述>.md`，內容用繁體中文。
- 每份計畫開頭有「狀態」；完成後保留在這裡當作決策紀錄，不刪除。
- 自主開發的小型需求不另寫計畫，需求、決策與 PR 記在 [../autopilot.md](../autopilot.md)。
- 計畫描述的是當時的做法，之後的改動以程式碼、[README](../../README.md)、[deploy.md](../deploy.md) 與 [AGENTS.md](../../AGENTS.md) 為準。

## 索引

目前所有計畫都已完成。「PR #N」是 PR 編號，單獨的「#N」是 [autopilot.md](../autopilot.md) 的自主開發需求編號；細節與決策在各計畫檔。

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
| [crew-schedule](2026-12-10-crew-schedule.md) | 工班排程與傳給師傅 | #7 |
| [case-export](2026-12-10-case-export.md) | 案件資料下載 | #8 |
| [punch-items-to-crew](2026-12-10-punch-items-to-crew.md) | 驗收缺失依工種傳給師傅 | #9 |
| [progress-upcoming-schedule](2026-12-10-progress-upcoming-schedule.md) | 業主進度連結顯示近期進場 | #10 |
| [case-list-query-count](2026-12-10-case-list-query-count.md) | 首頁案件列表查詢次數最佳化 | #11 |
| [client-activity-feed](2026-12-10-client-activity-feed.md) | 首頁「業主最近的回覆」 | #12 |
| [quote-terms](2026-12-10-quote-terms.md) | 報價單備註與條款 | #13 |
| [receivables-overview](2026-12-10-receivables-overview.md) | 收款總覽頁（後來擴充成「收支」頁） | #15 |
| [material-selections](2026-12-10-material-selections.md) | 選材確認 | #43、#44 |
| [case-expenses](2026-12-10-case-expenses.md) | 案件支出與毛利 | #47 |
| [large-data-benchmark](2026-12-11-large-data-benchmark.md) | 大量資料效能量測與索引 | #178、#181、#264 |
| [refundable-deposits](2026-12-13-refundable-deposits.md) | 押金（裝修保證金）追蹤與到期提醒 | #191 |
| [crew-material-requests](2026-12-13-crew-material-requests.md) | 師傅在進場連結叫料／請人準備 | #190 |
| [site-measurements](2026-12-13-site-measurements.md) | 現場丈量與帶入報價數量 | #192 |
| [e2e-core-journey](2026-12-13-e2e-core-journey.md) | 核心流程端對端測試（Playwright + 真後端） | #193 |
| [e2e-money-flows](2026-12-13-e2e-money-flows.md) | 端對端測試涵蓋變更單簽認與匯款回報、CI 快取與失敗紀錄 | #198 |
| [client-onsite-appointments](2026-12-13-client-onsite-appointments.md) | 業主需要到場的行程 | #189 |
| [overdue-payment-nudge](2026-12-13-overdue-payment-nudge.md) | 逾期請款列表與一鍵催款 LINE | #196 |
| [tomorrow-reminders](2026-12-13-tomorrow-reminders.md) | 首頁「明天」前一晚一次提醒與工地分頁叫料紅點 | #195 |
| [measurements-in-changes](2026-12-13-measurements-in-changes.md) | 變更單帶入丈量、丈量合計設為案件坪數 | #197 |
| [client-appointment-reply](2026-12-13-client-appointment-reply.md) | 業主回覆到場行程（可以到／想改時間） | #194 |
| [search-new-records](2026-12-13-search-new-records.md) | 搜尋叫料、到場行程、押金與丈量；編輯頁顯示丈量合計 | #202 |
| [add-to-calendar](2026-12-13-add-to-calendar.md) | 師傅／業主「加入行事曆」與「明天」列出叫料 | #200 |
| [overdue-rule-consistency](2026-12-13-overdue-rule-consistency.md) | 逾期判斷全站一致 | #201 |
| [client-transfer-status](2026-12-13-client-transfer-status.md) | 業主回報匯款後顯示等待確認 | #199 |
| [e2e-flaky-steps](2026-12-13-e2e-flaky-steps.md) | 修正端對端測試偶發失敗 | #203 |
| [settlement-transfer-report](2026-12-13-settlement-transfer-report.md) | 結算單「我已匯款」分配到已請款各期 | #206 |
| [crew-my-schedule](2026-12-13-crew-my-schedule.md) | 師傅「我的行程」連結（跨案進場列表）與行事曆訂閱 | #205 |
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
| [client-intake-link](2026-12-15-client-intake-link.md) | 新客需求調查連結 | #219、#224 |
| [quote-valid-until](2026-12-15-quote-valid-until.md) | 報價送出自動訂有效期限 | #222 |
| [crew-claims-statement](2026-12-15-crew-claims-statement.md) | 師傅請款併入通訊錄與對帳單 | #225 |
| [invoice-not-needed](2026-12-15-invoice-not-needed.md) | 收款可標「不用開發票」 | #226 |
| [quote-expiry-reminder](2026-12-15-quote-expiry-reminder.md) | 報價 3 天內到期提醒 | #227 |
| [date-bomb-sweep](2026-12-15-date-bomb-sweep.md) | 日期炸彈掃描（時鐘往後推 30／90／400 天） | #228 |
| [crew-contact-hint](2026-12-15-crew-contact-hint.md) | 排程上還沒在通訊錄的師傅持續提示「加入／不用」 | #233 |
| [client-installment-table](2026-12-15-client-installment-table.md) | 業主報價與請款連結附付款分期表 | #234 |
| [billing-button-safety](2026-12-15-billing-button-safety.md) | 請款後底部列停在剛請款的那期 | #229 |
| [quote-starter-items](2026-12-15-quote-starter-items.md) | 項目庫一鍵加入常用項目範本；拆牆類不帶坪數、報價編輯頁儲存狀態 | #232、#401 |
| [public-write-hardening](2026-12-15-public-write-hardening.md) | 免登入寫入端點安全檢查 | #239 |
| [unpriced-items-warning](2026-12-15-unpriced-items-warning.md) | 報價／變更單未填單價的項目標「未定價」 | #238 |
| [crew-claim-resubmit](2026-12-15-crew-claim-resubmit.md) | 師傅被退回的請款「修改後重送」 | #237 |
| [crew-claims-batch-record](2026-12-15-crew-claims-batch-record.md) | 通訊錄「全部記成支出」 | #241 |
| [invoice-reminder-format](2026-12-15-invoice-reminder-format.md) | 收支頁頂端「N 筆收款還沒開發票」一鍵跳到清單 | #230 |
| [client-reminder-texts](2026-12-15-client-reminder-texts.md) | 報價快到期／已過期「LINE 提醒業主」 | #236 |
| [margin-estimate-current](2026-12-15-margin-estimate-current.md) | 支出分頁與收支頁各案毛利分成「預估毛利」 | #231 |
| [change-order-reminder](2026-12-15-change-order-reminder.md) | 變更單超過回覆期限「LINE 提醒業主」 | #240 |
| [photo-pixel-resize](2026-12-15-photo-pixel-resize.md) | 照片上傳前依像素縮小（長邊 2400 px） | #242 |
| [document-upload-checks](2026-12-15-document-upload-checks.md) | 文件（圖面、合約）上傳檢查檔頭 | #243 |
| [crew-agreed-pay](2026-12-15-crew-agreed-pay.md) | 排程填「議定工錢」 | #245 |
| [selection-meeting-reminder](2026-12-15-selection-meeting-reminder.md) | 會議紀錄、選材傳出滿 3 天業主還沒確認時「LINE 提醒業主」並記次數 | #247 |
| [crew-link-clarity](2026-12-15-crew-link-clarity.md) | 師傅連結請款收合標題寫出退回／已付款並在第一屏提示退回原因；設計師交代移到工錢與請款前，沒議定工錢也沒請款時不顯示請款 | #244、#400 |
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
| [progress-stage-card](2026-12-15-progress-stage-card.md) | 進度連結最上方階段卡 | #261 |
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
| [quote-version-diff](2026-12-15-quote-version-diff.md) | 報價連結與設計師報價頁顯示收合的「和上一版比較」 | #286 |
| [schedule-hide-done](2026-12-15-schedule-hide-done.md) | 完工後行程不列與週日規則 | #283 |
| [share-page-preload](2026-12-16-share-page-preload.md) | `/s/` 分享連結的 HTML 依 Vite manifest 預載分享頁程式檔 | #292 |
| [default-unit-warning](2026-12-16-default-unit-warning.md) | 送出前提醒仍是預設單位「式」的項目 | #289 |
| [schedule-sunday-work](2026-12-16-schedule-sunday-work.md) | 排程可勾「週日也上工」 | #290 |
| [crew-statement-pay-date](2026-12-16-crew-statement-pay-date.md) | 對帳單寫預計匯款日 | #288 |
| [business-tax](2026-12-16-business-tax.md) | 報價可加 5% 營業稅 | #293 |
| [quote-diff-line-message](2026-12-16-quote-diff-line-message.md) | 報價 LINE 文字附和上一版的差額 | #291 |
| [crew-day-labor](2026-12-19-crew-day-labor.md) | 點工師傅每天在進場連結回報出工人數 | #296 |
| [drawing-client-approval](2026-12-19-drawing-client-approval.md) | 業主用連結簽名確認某一版圖面 | #295 |
| [client-supplied-items](2026-12-19-client-supplied-items.md) | 業主自備品清單：期限、規格提醒、業主回報已送到 | #297 |
| [tax-period-report](2026-12-19-tax-period-report.md) | 營業稅期別報表（已開發票收款的未稅與稅額） | #294 |
| [expense-input-tax](2026-12-19-expense-input-tax.md) | 支出進項發票與期別估計應納稅額 | #299 |
| [site-stop-days](2026-12-19-site-stop-days.md) | 施工日誌標停工與原因、案件停工統計、改完工日帶入停工依據 | #300 |
| [before-after-album](2026-12-19-before-after-album.md) | 完工前後對照：設計師挑照片配對，業主在進度連結看相簿 | #301 |
| [public-write-hardening-r8](2026-12-19-public-write-hardening-r8.md) | 第八輪新增免登入寫入端點安全檢查（簽圖、自備品、出工回報） | #302 |
| [annual-summary](2026-12-19-annual-summary.md) | 年度收支總表（每月與各案金流，可列印與下載 CSV） | #304 |
| [bulk-price-adjust](2026-12-19-bulk-price-adjust.md) | 依工種批次調價：項目庫預覽後一次套用、報價草稿調整可復原 | #305 |
| [crew-day-rate-ack](2026-12-19-crew-day-rate-ack.md) | 點工單價也能「工錢我同意」，LINE 確認工錢與派工訊息寫每工單價 | #303 |
| [stop-days-followup](2026-12-19-stop-days-followup.md) | 停工後續：依停工調整完工日、已計入／新增分界、停工與出工衝突提示、本週進度停工天數 | #306 |
| [crew-labor-followup](2026-12-19-crew-labor-followup.md) | 點工後續：記工資帶金額、出工不早於進場日、記住師傅姓名 | #307 |
| [usertest11-client-polish](2026-12-19-usertest11-client-polish.md) | 第 11 輪測試小修：圖面兩種連結命名與確認頁預覽、自備品逾期天數、進項發票格式 | #308 |
| [progress-link-queries](2026-12-19-progress-link-queries.md) | 業主進度連結與業主待辦查詢減量（53→39、24→20） | #310 |
| [client-feedback](2026-12-19-client-feedback.md) | 完工回饋與作品授權：業主驗收後評分、分開同意使用前後對照與引用文字，「業主回饋」列表 | #311 |
| [payee-annual-payments](2026-12-19-payee-annual-payments.md) | 師傅與廠商年度付款彙總（扣繳憑單參考、CSV） | #312 |
| [round8-layout-audit](2026-12-19-round8-layout-audit.md) | 第八輪新畫面版面稽核（觸控目標、字級、橫向溢出）與修正 | #313 |
| [crew-pay-prefill](2026-12-19-crew-pay-prefill.md) | 包工記工資帶金額、就地填工錢可選點工 | #314 |
| [usertest12-crew-polish](2026-12-19-usertest12-crew-polish.md) | 第 12 輪測試小修：回報出工即確認進場、署名一次、請款標題顯示還可請 | #315 |
| [client-invoice-info](2026-12-19-client-invoice-info.md) | 業主發票資訊（業主可自填）與一鍵複製開票資料 | #317 |
| [quote-xlsx-export](2026-12-19-quote-xlsx-export.md) | 報價單與變更單下載 Excel | #318 |
| [home-round8-reminders](2026-12-19-home-round8-reminders.md) | 首頁「今天要做的事」納入圖面待確認、點工未記工資、該請回饋等 | #320 |
| [crew-my-schedule-labor](2026-12-19-crew-my-schedule-labor.md) | 師傅「我的行程」直接回報今天出工 | #321 |
| [backend-test-speed](2026-12-19-backend-test-speed.md) | 後端測試平行執行（httpapi 90→37 秒） | #322 |
| [quote-budget-gap](2026-12-19-quote-budget-gap.md) | 業主預算欄、報價與案件頁顯示和預算的差距與超出最多的工種 | #324 |
| [construction-allowed-days](2026-12-19-construction-allowed-days.md) | 案件可施工日：不施工的星期、國定假日（含補假）、社區不施工日、可施工時間；排程進場日預設下一個可施工日 | #323、#400 |
| [handover-checklist](2026-12-19-handover-checklist.md) | 交屋點交清單與業主逐項勾選、簽收 | #325 |
| [crew-insurance-roster](2026-12-19-crew-insurance-roster.md) | 師傅意外險到期日、排程過期提醒與施工人員名冊 | #326 |
| [stop-work-notice](2026-12-19-stop-work-notice.md) | 停工公告：一次套到進行中案件，算進可施工日，業主／師傅連結顯示並逐案產生 LINE 文字 | #331 |
| [progress-paid-consistency](2026-12-19-progress-paid-consistency.md) | 進度連結「已付」不一致與舊版報價「等待業主確認」查明為 seedbig 資料問題並修正 | #336 |
| [warranty-expiry-checkin](2026-12-19-warranty-expiry-checkin.md) | 保固 30 天內到期：首頁待辦、一鍵 LINE 邀業主檢查並附報修連結、記錄已傳 | #341 |
| [combined-payment-request](2026-12-19-combined-payment-request.md) | 同一案多期可請時一起請款、一則 LINE 列各期與連結；收支頁提醒停工前可以請的款 | #343 |
| [bank-statement-match](2026-12-19-bank-statement-match.md) | 貼上網銀入帳明細或 CSV，依金額與末五碼建議對應待收款，一筆一按確認收款；明細不保存 | #348 |
| [progress-week-ahead](2026-12-19-progress-week-ahead.md) | 進度連結「接下來 7 天」逐日施工表：每天要來的工種或不施工原因，只列工種 | #346 |
| [share-large-text](2026-12-19-share-large-text.md) | 所有分享頁頁首「字放大」(aA) 鈕：根字級 ×1.25、記住設定、360／390 寬不溢位 | #349 |
| [home-case-list-perf](2026-12-19-home-case-list-perf.md) | 首頁與案件列表在案件多時仍快：並行獨立查詢、連線池 10、關閉 JIT、seedbig -home -db-latency | #351 |
| [site-log-crew-prefill](2026-12-19-site-log-crew-prefill.md) | 施工日誌一鍵帶入今天在場的工班與出工人數（不施工日提示） | #352 |
| [home-delay-risk](2026-12-19-home-delay-risk.md) | 首頁「可能延誤」：完工日剩 7 個工作天仍有工班沒完工、排到完工日後、師傅沒回報完工；排程分頁列原因並可調整完工日或 LINE 提醒師傅 | #358 |
| [trade-handoff-notes](2026-12-19-trade-handoff-notes.md) | 完工回報留「給下一個工種的話」與最多 3 張照片，同案後續工種師傅連結看得到，設計師可隱藏 | #368 |
| [home-task-snooze](2026-12-19-home-task-snooze.md) | 首頁「今天要做的事」每列可「稍後」延到明天／下週一（可能延誤、該付款只能到明天），內容指紋變了照常出現；「已延後 N 項」可取消；伺服器端儲存、同步手機與電腦 | #371 |
| [client-closing-pack](2026-12-19-client-closing-pack.md) | 業主結案資料頁：驗收後進度連結的可列印頁，集合保固、保養、點交、圖面與付款 | #369 |
| [year-end-close-check](2026-12-19-year-end-close-check.md) | 收支頁 11–2 月「年底結帳檢查」：未開發票收款、已請款未收、支出缺收據照片或進項發票號碼、不在師傅通訊錄的付款對象、營業稅各期速覽，各項連到補資料的頁面，空區塊打 ✓ | #373 |
| [todo-templates](2026-12-19-todo-templates.md) | 待辦範本（開工前準備、交屋前）一鍵交辦給業主，略過同名未完成待辦，範本在工作室設定編輯；項目可設開工前／完工前 N 天並帶出到期日 | #378、#390 |
| [client-refund-record](2026-12-19-client-refund-record.md) | 業主溢收退款紀錄：結算單逐筆顯示已退款、收支與報表當負的收入、現金流與年底檢查列溢收未退；減項單寫出已多付、溢收結算單不寫尾款、退款末五碼；業主進度連結已付扣掉退款並列出已退還；折讓證明單號與原發票號碼 | #379、#387、#393、#404 |
| [crew-done-confirmation](2026-12-19-crew-done-confirmation.md) | 師傅完工後設計師「確認完工」（可取消）或「請師傅補做」（說明與照片），師傅連結看得到並回報補做完成，之後仍可展開當時要求；確認時提醒未改善缺失；首頁「師傅完工待確認」 | #380、#388 |
| [material-order-tracking](2026-12-19-material-order-tracking.md) | 材料下訂與到貨追蹤：晚於師傅進場或逾期未到時首頁提醒、LINE 問廠商 | #377 |
| [crew-material-status](2026-12-20-crew-material-status.md) | 師傅進場連結顯示同工種材料到貨狀態，晚於進場日紅字提醒，不含廠商 | #382 |
| [trade-name-matching](2026-12-20-trade-name-matching.md) | 工種名稱寫法不同（水電／水電工程、木工／木作、泥水／泥作等）視為同一工種：材料進場、請款時機、師傅施工項目與缺失、工錢帶入、現金流與工種預算、確認完工的未改善缺失、點工工資未付 | #384、#392、#396 |
| [material-orders-overview](2026-12-20-material-orders-overview.md) | 跨案件「材料未到貨」總表：逾期、晚於進場在前，一鍵已到貨可復原，依廠商篩選並一次 LINE 問同一家廠商 | #389 |
| [overpayment-alerts](2026-12-20-overpayment-alerts.md) | 溢收待退提示：首頁、案件卡、案件頁與收支頁顯示還沒退的溢收（含封存案件），案件頁「已收」扣掉已退款 | #386 |
| [material-arrival-expense](2026-12-20-material-arrival-expense.md) | 材料到貨一鍵記成支出：帶入廠商、品項、工種與到貨日，下訂顯示已記金額 | #394 |
| [first-day-home](2026-12-20-first-day-home.md) | 新帳號第一天：空首頁「新增第一個案件」主按鈕與三步驟，有報價後消失；第一次備份提醒要有確認的報價或收款才出現 | #398 |
| [drawing-ai-review](2026-12-22-drawing-ai-review.md) | AI 檢查平面圖與 3D 圖：對照需求、報價與丈量列出確認清單，轉待辦或 LINE 文字 | PR #467 |
| [trim-screen-text](2026-12-22-trim-screen-text.md) | 依新設計規範精簡約 150 處畫面說明文字，偶爾才查的說明點開才顯示 | PR #470 |
