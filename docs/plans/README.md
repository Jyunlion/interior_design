# 實作計畫（Plans）

AI 在進行非瑣碎的變更前，會先把計畫寫在這個資料夾。參與模式會等你確認後才開始實作；全授權與自主開發模式寫完就直接開始。

- 檔名格式：`YYYY-MM-DD-<簡短描述>.md`，內容用繁體中文。
- 每份計畫開頭有「狀態」；完成後保留在這裡當作決策紀錄，不刪除。
- 自主開發的小型需求不另寫計畫，需求、決策與 PR 記在 [../autopilot.md](../autopilot.md)。
- 計畫描述的是當時的做法，之後的改動以程式碼、[README](../../README.md)、[deploy.md](../deploy.md) 與 [AGENTS.md](../../AGENTS.md) 為準。

## 索引

目前所有計畫都已完成。

| 計畫 | 主題 | 對應 PR／需求 |
|------|------|---------------|
| [designer-case-mvp](2026-12-09-designer-case-mvp.md) | 第一版：案件、報價、變更單、請款、施工日誌、分享連結 | PR #3 |
| [free-cloud-deploy](2026-12-10-free-cloud-deploy.md) | 免費雲端部署（Cloud Run + Neon + Cloud Storage） | PR #5 |
| [case-archive-delete](2026-12-10-case-archive-delete.md) | 案件封存與永久刪除 | PR #7 |
| [line-chat-digest](2026-12-10-line-chat-digest.md) | LINE 對話匯入與每日 AI 整理 | PR #8 |
| [develop-staging-site](2026-12-10-develop-staging-site.md) | `develop` 測試站 | PR #15 |
| [mobile-ui-redesign](2026-12-10-mobile-ui-redesign.md) | 手機介面與操作流程重新設計 | PR #16 |
| [login-rate-limit](2026-12-10-login-rate-limit.md) | 登入頻率限制 | 自主開發 #1 |
| [change-orders-into-payments](2026-12-10-change-orders-into-payments.md) | 簽認的變更單自動併入請款 | 自主開發 #2 |
| [punch-list-acceptance](2026-12-10-punch-list-acceptance.md) | 驗收缺失與業主簽認驗收 | 自主開發 #3 |
| [warranty-reminders](2026-12-10-warranty-reminders.md) | 保固到期提醒 | 自主開發 #4 |
| [dependency-security](2026-12-10-dependency-security.md) | 相依套件漏洞檢查與 Go 1.26 升級 | 自主開發 #5 |
| [copy-quote-from-past-case](2026-12-10-copy-quote-from-past-case.md) | 從過去案件複製報價 | 自主開發 #6 |
| [crew-schedule](2026-12-10-crew-schedule.md) | 工班排程與傳給師傅 | 自主開發 #7 |
| [case-export](2026-12-10-case-export.md) | 案件資料下載 | 自主開發 #8 |
| [punch-items-to-crew](2026-12-10-punch-items-to-crew.md) | 驗收缺失依工種傳給師傅 | 自主開發 #9 |
| [progress-upcoming-schedule](2026-12-10-progress-upcoming-schedule.md) | 業主進度連結顯示近期進場 | 自主開發 #10 |
| [case-list-query-count](2026-12-10-case-list-query-count.md) | 首頁案件列表查詢次數最佳化 | 自主開發 #11 |
| [client-activity-feed](2026-12-10-client-activity-feed.md) | 首頁「業主最近的回覆」 | 自主開發 #12 |
| [quote-terms](2026-12-10-quote-terms.md) | 報價單備註與條款 | 自主開發 #13 |
| [receivables-overview](2026-12-10-receivables-overview.md) | 收款總覽頁（後來擴充成「收支」頁） | 自主開發 #15 |
| [material-selections](2026-12-10-material-selections.md) | 選材確認 | 自主開發 #43、#44 |
| [case-expenses](2026-12-10-case-expenses.md) | 案件支出與毛利 | 自主開發 #47 |
| [large-data-benchmark](2026-12-11-large-data-benchmark.md) | 大量資料效能量測與索引、全部備份批次讀取；`cmd/snapshot` 回應快照比對 | 自主開發 #178、#181、#264 |
| [refundable-deposits](2026-12-13-refundable-deposits.md) | 押金（裝修保證金）追蹤與到期提醒 | 自主開發 #191 |
| [crew-material-requests](2026-12-13-crew-material-requests.md) | 師傅在進場連結叫料／請人準備 | 自主開發 #190 |
| [site-measurements](2026-12-13-site-measurements.md) | 現場丈量與帶入報價數量 | 自主開發 #192 |
| [e2e-core-journey](2026-12-13-e2e-core-journey.md) | 核心流程端對端測試（Playwright + 真後端） | 自主開發 #193 |
| [e2e-money-flows](2026-12-13-e2e-money-flows.md) | 端對端測試涵蓋變更單簽認與匯款回報、CI 快取與失敗紀錄 | 自主開發 #198 |
| [client-onsite-appointments](2026-12-13-client-onsite-appointments.md) | 業主需要到場的行程 | 自主開發 #189 |
| [overdue-payment-nudge](2026-12-13-overdue-payment-nudge.md) | 逾期請款列表與一鍵催款 LINE | 自主開發 #196 |
| [tomorrow-reminders](2026-12-13-tomorrow-reminders.md) | 首頁「明天」前一晚一次提醒與工地分頁叫料紅點 | 自主開發 #195 |
| [measurements-in-changes](2026-12-13-measurements-in-changes.md) | 變更單帶入丈量、丈量合計設為案件坪數 | 自主開發 #197 |
| [client-appointment-reply](2026-12-13-client-appointment-reply.md) | 業主回覆到場行程（可以到／想改時間） | 自主開發 #194 |
| [search-new-records](2026-12-13-search-new-records.md) | 搜尋叫料、到場行程、押金與丈量；編輯頁顯示丈量合計 | 自主開發 #202 |
| [add-to-calendar](2026-12-13-add-to-calendar.md) | 師傅／業主「加入行事曆」與「明天」列出叫料 | 自主開發 #200 |
| [overdue-rule-consistency](2026-12-13-overdue-rule-consistency.md) | 逾期判斷全站一致（台北日期）、帳務提醒計次、押金未填退還日提醒 | 自主開發 #201 |
| [client-transfer-status](2026-12-13-client-transfer-status.md) | 業主回報匯款後顯示等待確認、不算待您處理、款項金額只醒目一次 | 自主開發 #199 |
| [e2e-flaky-steps](2026-12-13-e2e-flaky-steps.md) | 修正端對端測試偶發失敗（編輯案件與變更單送出的競態、登入等待） | 自主開發 #203 |
| [settlement-transfer-report](2026-12-13-settlement-transfer-report.md) | 結算單「我已匯款」分配到已請款各期；案件頁與首頁顯示待確認匯款 | 自主開發 #206 |
| [crew-my-schedule](2026-12-13-crew-my-schedule.md) | 師傅「我的行程」連結（跨案進場列表）與行事曆訂閱 | 自主開發 #205 |
| [crew-schedule-confirm](2026-12-13-crew-schedule-confirm.md) | 「我的行程」每筆直接「確認會到」、設計師看到師傅何時看過行程 | 自主開發 #215 |
| [edit-forms-load-guard](2026-12-13-edit-forms-load-guard.md) | 編輯頁載入完成前不給輸入、存檔不清掉既有資料、忽略過期回應 | 自主開發 #207 |
| [client-change-order-clarity](2026-12-13-client-change-order-clarity.md) | 業主進度頁註明變更單加減、已付期數可開收據、簽完變更單提示已送出與新完工日 | 自主開發 #204 |
| [share-leak-sweep](2026-12-13-share-leak-sweep.md) | 每種分享連結的外洩總掃描測試 | 自主開發 #208 |
| [batch-receipt-message](2026-12-13-batch-receipt-message.md) | 多期一次收款後傳一則合併收款確認（含各期收據連結）；押金少退後直接提示記成支出 | 自主開發 #216 |
| [case-page-requests](2026-12-13-case-page-requests.md) | 慢網路下案件頁一輪載完（登入檢查與資料同時發、預先讀取、同資料不重複讀） | 自主開發 #213 |
| [client-receipts-everywhere](2026-12-13-client-receipts-everywhere.md) | 每筆收款入帳即建收據連結（含舊資料補建）、請款頁列出變更單加減 | 自主開發 #212 |
| [deposit-expense-transfer-batch](2026-12-13-deposit-expense-transfer-batch.md) | 押金被扣一鍵記成支出；結算單分到多期的匯款回報一次確認收款 | 自主開發 #211 |
| [designer-site-polish](2026-12-13-designer-site-polish.md) | 帶入丈量可選牆面坪數、項目庫加入清掉空白項、請款逾期直達帳務、明天業主可撥打 | 自主開發 #210 |
| [crew-request-line-reply](2026-12-13-crew-request-line-reply.md) | 叫料標記已處理後馬上「傳到 LINE」帶入回覆；處理前改為次要「先回覆收到」 | 自主開發 #209 |
| [flaky-focus-quote-prefetch](2026-12-13-flaky-focus-quote-prefetch.md) | 修好丈量頁焦點、項目庫新增兩個偶發失敗測試（根本原因）；報價連結帶案件編號，慢網路一輪載完 | 自主開發 #218 |
| [case-card-deep-links](2026-12-13-case-card-deep-links.md) | 首頁案件卡各提醒直達對應分頁（優先順序表）；叫料回覆傳 LINE 後標示「已傳 LINE M/D」 | 自主開發 #217 |
| [appointment-reply-nudge](2026-12-13-appointment-reply-nudge.md) | 業主到場行程標示回覆狀態、LINE 提醒請業主按「可以到」、LINE 內建瀏覽器加入行事曆提示 | 自主開發 #214 |
| [crew-invoice-report](2026-12-15-crew-invoice-report.md) | 師傅在進場連結回報請款（金額、明細、單據），設計師一鍵記成支出或退回，師傅看得到狀態 | 自主開發 #220 |
| [uninvoiced-payments](2026-12-15-uninvoiced-payments.md) | 工作室開關「我會開立發票」，收支頁列出還沒填發票號碼的收款並可當場補填 | 自主開發 #221 |
| [crew-link-e2e](2026-12-15-crew-link-e2e.md) | 師傅連結端對端測試：看不到金額、確認進場、叫料與回覆、完工回報未完成項；修好改期測試日期炸彈 | 自主開發 #223 |
| [client-intake-link](2026-12-15-client-intake-link.md) | 新客需求調查連結：成案前請潛在業主填需求與現況照片，一鍵帶入新增案件；已讀、最近回覆與照片帶入施工日誌 | 自主開發 #219、#224 |
| [quote-valid-until](2026-12-15-quote-valid-until.md) | 報價送出自動訂有效期限（預設 30 天，可延長），過期業主不能簽 | 自主開發 #222 |
| [crew-claims-statement](2026-12-15-crew-claims-statement.md) | 師傅請款併入通訊錄與對帳單（來自請款的款項、核對中與退回），記成支出時可直接標已付款 | 自主開發 #225 |
| [invoice-not-needed](2026-12-15-invoice-not-needed.md) | 收款可標「不用開發票」，月報顯示當月未開發票合計，記帳 CSV 加「發票狀態」欄 | 自主開發 #226 |
| [quote-expiry-reminder](2026-12-15-quote-expiry-reminder.md) | 報價 3 天內到期提醒（案件卡、等業主處理）、一鍵延長 30 天、工作室設定報價有效天數 | 自主開發 #227 |
| [date-bomb-sweep](2026-12-15-date-bomb-sweep.md) | 時鐘往後推 30／90／400 天掃描前後端與端對端測試的日期炸彈（本輪 0 個）；新增師傅改期端對端測試 | 自主開發 #228 |
| [crew-contact-hint](2026-12-15-crew-contact-hint.md) | 排程上還沒在通訊錄的師傅持續提示「加入／不用」，「不用」存在伺服器 | 自主開發 #233 |
| [client-installment-table](2026-12-15-client-installment-table.md) | 業主報價與請款連結附付款分期表（期別、比例、請款時機、狀態），請款連結標本期並寫明已付／這次／之後還有 | 自主開發 #234 |
| [billing-button-safety](2026-12-15-billing-button-safety.md) | 請款後底部列停在剛請款的那期（傳 LINE＋「下一期」），連點不會請到下一期；有匯款回報時只留「確認收款」，其他收款改「其他金額或方式」 | 自主開發 #229 |
| [quote-starter-items](2026-12-15-quote-starter-items.md) | 項目庫一鍵加入常用項目範本（50 項、未定價）、「依工種排列」改施工順序、項目卡工種欄位合一 | 自主開發 #232 |
| [public-write-hardening](2026-12-15-public-write-hardening.md) | 免登入寫入端點安全檢查：照片上傳檢查檔頭、縮圖先估算解碼大小防解壓縮炸彈，補連結隔離／停用／大小上限回歸測試 | 自主開發 #239 |
| [unpriced-items-warning](2026-12-15-unpriced-items-warning.md) | 報價／變更單未填單價的項目標「未定價」、底部提示並可跳過去、儲存時列出；項目庫「未定價」篩選與刪除沒用過的 0 元項目 | 自主開發 #238 |
| [crew-claim-resubmit](2026-12-15-crew-claim-resubmit.md) | 師傅被退回的請款「修改後重送」（帶入原金額、明細、單據，新請款連回原請款，原請款標「已重送」）；通訊錄直接記成支出或退回 | 自主開發 #237 |
| [crew-claims-batch-record](2026-12-15-crew-claims-batch-record.md) | 通訊錄「全部記成支出」：師傅 2 筆以上待核對請款一次記成各案支出（同一交易，可一起標已付款），一則 LINE 附對帳單；對帳單退回後已重送的標「已重送」 | 自主開發 #241 |
| [invoice-reminder-format](2026-12-15-invoice-reminder-format.md) | 收支頁頂端「N 筆收款還沒開發票」一鍵跳到清單；統一發票號碼前後端都轉成 `AB-12345678`，開立發票時格式不對提示但不擋 | 自主開發 #230 |
| [client-reminder-texts](2026-12-15-client-reminder-texts.md) | 報價快到期／已過期「LINE 提醒業主」、需求調查未填滿 2 天「LINE 提醒填寫」，記錄上次提醒日 | 自主開發 #236 |
| [margin-estimate-current](2026-12-15-margin-estimate-current.md) | 支出分頁與收支頁各案毛利分成「預估毛利」（報價成本）與「目前・支出還沒記完／實際毛利」（驗收後），沒填成本顯示「報價沒填成本」 | 自主開發 #231 |
| [change-order-reminder](2026-12-15-change-order-reminder.md) | 變更單超過回覆期限「LINE 提醒業主」（金額與完工日影響、簽名連結），報價、需求調查、變更單提醒都記次數並顯示「上次提醒 M/D・共 N 次」 | 自主開發 #240 |
| [photo-pixel-resize](2026-12-15-photo-pixel-resize.md) | 上傳前除了檔案大小，長邊超過 2400 px 的高畫素照片也縮小，48–50MP 小檔照片也能產生縮圖 | 自主開發 #242 |
| [document-upload-checks](2026-12-15-document-upload-checks.md) | 文件（圖面、合約）上傳檢查檔頭；照片與文件回應附 `inline` 檔名；LINE 匯入 NUL 字元與超過 10 MB 回清楚錯誤，前端支援 UTF-16 匯出檔 | 自主開發 #243 |
| [crew-agreed-pay](2026-12-15-crew-agreed-pay.md) | 排程填「議定工錢」，師傅請款看到「議定、已請、還可請」並在超過時提醒，設計師排程列對照已請；未付支出可填預計付款日，師傅對帳單顯示「預計 M/D 匯款」 | 自主開發 #245 |
| [selection-meeting-reminder](2026-12-15-selection-meeting-reminder.md) | 會議紀錄、選材傳出滿 3 天業主還沒確認時「LINE 提醒業主」並記次數；選材從連結建立或最早待選項目起算等待天數 | 自主開發 #247 |
| [crew-link-clarity](2026-12-15-crew-link-clarity.md) | 師傅連結請款收合標題寫出退回／已付款並在第一屏提示退回原因、完工後施工項目標做完與還沒完成、「傳給師傅」LINE 列施工項目、請款區連到對帳單、重送提醒換單據、設計師端退回後不再算待核對、地址與狀態字放大、單據縮圖完整顯示 | 自主開發 #244 |
| [new-feature-query-counts](2026-12-15-new-feature-query-counts.md) | seedbig 加上本輪新功能資料並量測；師傅通訊錄比對改等值 join、收支頁只算一次案件摘要、完整備份不再誤報查詢過多 | 自主開發 #248 |
| [restored-draft-blank-item](2026-12-15-restored-draft-blank-item.md) | 報價、變更單儲存時略過完全沒填的空白列；缺名稱、單位、數量、單價或成本格式不對時打開該項並把游標帶到那一欄 | 自主開發 #246 |
| [acceptance-settlement-reminder](2026-12-15-acceptance-settlement-reminder.md) | 驗收簽名、完工結算單傳出滿 3 天業主還沒簽時「LINE 提醒業主」並記次數；驗收從連結建立或最後一項缺失改善完起算 | 自主開發 #252 |
| [share-payments-query-reduction](2026-12-15-share-payments-query-reduction.md) | 三種款項一次讀、同一請求不重讀案件、建議分期只算合約總額：請款分頁 29→14、業主待辦 35→20、進度連結 72→50 次查詢；搜尋與封存列表量過不加索引 | 自主開發 #253 |
| [cashflow-expected-pay](2026-12-15-cashflow-expected-pay.md) | 60 天現金流把有預計付款日的未付支出排在預計付款日（過期排今天並標逾期）；收支頁「該付款了」每列可單筆「標記已付」（付款日預設今天、不可晚於今天） | 自主開發 #254 |
| [expected-pay-overdue](2026-12-15-expected-pay-overdue.md) | 未付款項到預計付款日時首頁提醒「N 筆該付款了」、收支頁應付款最上面列出已過幾天；師傅通訊錄「全部記成支出」可填一個預計付款日 | 自主開發 #250 |
| [blank-row-reuse](2026-12-15-blank-row-reuse.md) | 「新增空白項目」改為打開現有完全沒填的空白列；還原草稿不自動展開項目；項目摘要列顯示「收起 ︿」／「﹀」 | 自主開發 #251 |
| [crew-repeat-pay-reminder](2026-12-15-crew-repeat-pay-reminder.md) | 再排同一位師傅時帶入同工種上次議定工錢並提示「上次 NT$ X」、首頁明天提醒 LINE 列施工項目、師傅通訊錄與案件頁記成支出／退回後待核對數與分頁紅點立即更新 | 自主開發 #249 |
| [case-card-remind-flag](2026-12-15-case-card-remind-flag.md) | 首頁案件卡在有文件可提醒業主且 3 個台北日內沒提醒過時顯示「該提醒業主（N 份）」，排在報價快到期之後，點了捲到「等業主處理」 | 自主開發 #256 |
| [crew-last-pay-contact](2026-12-15-crew-last-pay-contact.md) | 師傅通訊錄各工種列「上次議定 NT$ X（案名 M/D）」（一次查詢）；首頁明天師傅沒填議定工錢時標「還沒講好工錢」，不進 LINE 文字 | 自主開發 #255 |
| [single-case-summary](2026-12-15-single-case-summary.md) | 單一案件摘要只查該案的應收與保留款、封存列表不查；進度連結報價、項目、選材各只讀一次（50→47 次查詢），6105 個回應逐位元相同 | 自主開發 #257 |
| [milestones-before-confirm](2026-12-15-milestones-before-confirm.md) | 報價確認前依報價金額排分期（改價照比例調整、確認前不能請款）；分期表維持約定比例並標「＋追加 X」；變更單頁寫明同意後併入第幾期或從哪幾期扣除 | 自主開發 #258 |
| [crew-pay-quick-edit](2026-12-15-crew-pay-quick-edit.md) | 首頁明天師傅「還沒講好工錢」可點，就地填議定工錢（帶入同工種上次工錢），只改工錢的 `PUT /api/schedule/{id}/agreed-pay` | 自主開發 #263 |
| [home-remind-filter](2026-12-15-home-remind-filter.md) | 首頁快速篩選「該提醒業主（N）」只看有文件該提醒的案件；只有一份時卡片「LINE 提醒業主」→「準備好了，傳 LINE 提醒業主」直接開 LINE 並記錄 | 自主開發 #262 |
| [client-pages-polish](2026-12-15-client-pages-polish.md) | 需求調查坪數、預算接受「28坪」「120萬」「1,200,000」且錯誤一次列在欄位旁；「有問題或想調整」；變更單簽認後顯示新完工日；同裝置跨連結記住業主姓名；報價確認後「接下來」卡；回報匯款後款項區說法一致；標題不重複地址、日誌日期統一 | 自主開發 #259 |
| [crew-pay-inline-line](2026-12-15-crew-pay-inline-line.md) | 「還沒講好工錢」就地填工錢擴到首頁今天與案件工班排程；存好後「LINE 給師傅確認工錢」（附師傅連結，若有） | 自主開發 #267 |
| [change-order-period-preview](2026-12-15-change-order-period-preview.md) | 編輯變更單草稿時依目前淨額即時顯示「同意後會併入第 N 期／從哪幾期扣除」，規則只在後端一份，前端查 `GET /api/cases/{id}/change-order-billing-preview` | 自主開發 #266 |
| [client-assigned-todos](2026-12-15-client-assigned-todos.md) | 案件待辦可勾「給業主」：進度連結「待您處理」顯示標題與到期日，業主按「我完成了」可留言；設計師看到「業主已完成 M/D」並可重新打開，首頁最近回覆有紀錄 | 自主開發 #260 |
| [block-billing-before-confirm](2026-12-15-block-billing-before-confirm.md) | 報價確認前後端擋工程款請款（409「報價還沒確認，業主簽名後才能請款」），設計費與代墊款照舊可請；報價連結預計分期表註明「金額會隨報價調整，以確認後為準」 | 自主開發 #265 |
| [todo-handoff-refresh](2026-12-15-todo-handoff-refresh.md) | 業主想調整轉成變更單草稿後補金額也即時顯示併入哪一期（補測試）；待辦「給業主／收回」等變更後「等業主處理」與案件摘要立即更新 | 自主開發 #271 |
| [crew-pay-form-line](2026-12-15-crew-pay-form-line.md) | 排程表單新增或改議定工錢存好後也出現「LINE 給師傅確認工錢」；沒有師傅連結時「產生連結並附上」（先產生、再點 LINE，兩次點避免被擋） | 自主開發 #272 |
| [progress-stage-card](2026-12-15-progress-stage-card.md) | 進度連結最上方階段卡：目前進行中的工種與日期、下一步進場、約完成幾成（已回報完工天數 ÷ 排定天數）；開工前、完工待驗收、已驗收各有說法 | 自主開發 #261 |
| [trade-cost-variance](2026-12-15-trade-cost-variance.md) | 完工案件支出分頁改成各工種「預估成本／實際支出／差額」表（超支標紅、含合計）；月報新增「本月驗收案件毛利」：預估毛利 vs 實際毛利與合計 | 自主開發 #270 |
| [flaky-unit-tests](2026-12-15-flaky-unit-tests.md) | 負載高時偶發失敗的前端測試：資料載入後才由 effect 捲動的斷言改用 `waitFor` 等 effect 跑完 | 自主開發 #269 |
| [client-task-photos](2026-12-15-client-task-photos.md) | 業主「我完成了」可附 1～3 張照片（沿用進度連結上傳），設計師在待辦與動態看到；完成後在「待您處理」顯示「已完成 M/D」3 天 | 自主開發 #273 |
| [negative-scroll-and-case-reload](2026-12-15-negative-scroll-and-case-reload.md) | 「不該捲動」測試改等 effect 跑完（`settleEffects`）；選材、會議紀錄、驗收提醒、業主想調整變更後案件頁「等業主處理」與提示點立即更新 | 自主開發 #277 |
| [accepted-margins-csv](2026-12-15-accepted-margins-csv.md) | 月報「本月驗收案件毛利」可下載獨立的「驗收案件毛利 CSV」（不改記帳 CSV 欄位）；收支頁「各案毛利」已完工案件連到支出分頁的各工種預估成本對照 | 自主開發 #275 |
| [designer-stage-line](2026-12-15-designer-stage-line.md) | 設計師案件頁頂部顯示與業主相同的一行工程階段（目前、下一步、約幾成），「本週進度一鍵整理成 LINE」也帶這一行；沿用 `progressStage`，列表不計算 | 自主開發 #276 |
| [crew-dispatch-pay-overdue](2026-12-15-crew-dispatch-pay-overdue.md) | 「傳給師傅」可勾「訊息附上議定工錢」（預設不勾）；排程過了結束日沒完工回報標「過了預定完工日還沒回報」，案件卡片列「師傅沒回報完工 N 組」（近 14 天、有師傅連結） | 自主開發 #274 |
| [quote-page-milestones](2026-12-15-quote-page-milestones.md) | 報價頁「付款分期」區塊：有分期列期別、比例、金額並連到帳務，沒有就點常用分期直接排；送給業主確認時沒工程款分期提醒「先設分期／照樣傳」 | 自主開發 #278 |
| [client-task-ack](2026-12-15-client-task-ack.md) | 業主完成的待辦，設計師可按「收到」並附一句話（≤100 字）；進度連結已完成項目下顯示「設計師已收到：…」，重新打開會清除 | 自主開發 #284 |
| [crew-pay-acknowledge](2026-12-15-crew-pay-acknowledge.md) | 工班排程有議定工錢的每列常駐「LINE 確認工錢」；師傅連結進場資訊下方顯示工錢與「工錢我同意」，記下時間、姓名、金額，改金額後要再確認；設計師看到「師傅已同意 M/D」與最近回覆 | 自主開發 #279 |
| [orphan-upload-cleanup](2026-12-15-orphan-upload-cleanup.md) | 每日備份後刪除分享連結上傳、7 天以上沒附到任何紀錄的照片（檔案與資料列；刪檔失敗保留列隔天重試），`photos.link_upload` 標記分享連結上傳；設計師照片不動 | 自主開發 #285 |
| [home-today-list](2026-12-15-home-today-list.md) | 首頁最上方「今天要做的事」（可以請款、該付款、該提醒業主、師傅請款待核對、業主回覆待看）；第一期工程款在業主確認報價後即「可以請款」；最近回覆顯示案件業主名稱；保護排在拆除前、各工種預算依施工順序 | 自主開發 #281 |
| [unpaid-claim-reminder](2026-12-15-unpaid-claim-reminder.md) | 師傅請款記成未付支出且沒填預計付款日時，以記帳日（台北）+7 天當付款日，列入首頁「該付款」與收支頁「該付款了」並寫「師傅請款記帳已 N 天」；記帳表單提示留空的後果 | 自主開發 #280 |
| [route-code-splitting](2026-12-15-route-code-splitting.md) | 除首頁、案件頁、登入頁外的頁面改為延遲載入（入口 JS 242.8 → 165 kB），登入後閒置時預先載入設計師頁面；新版部署讓舊頁面檔不見時自動重新整理一次 | 自主開發 #287 |
| [item-name-suggestions](2026-12-15-item-name-suggestions.md) | 報價與變更單打項目名稱 2 字以上時，欄位下方列出最多 5 筆項目庫建議（同工種優先），點選或方向鍵＋Enter 帶入工種、名稱、單位、單價、成本、規格 | 自主開發 #282 |
| [quote-version-diff](2026-12-15-quote-version-diff.md) | 報價連結與設計師報價頁顯示收合的「和上一版比較」：新增、移除、調整項目（工種＋名稱＋單位配對，再用名稱），折讓變化與「比上一版多／少 NT$ X」；後端 `domain.DiffQuotes` 計算，不含成本 | 自主開發 #286 |
| [schedule-hide-done](2026-12-15-schedule-hide-done.md) | 兩週工班行程與首頁「今天進場」：師傅回報完工後之後的日子不再列、完工當天標「已完工」；週日不列，除非排程在週日進場或結束、或週日回報完工 | 自主開發 #283 |
| [share-page-preload](2026-12-16-share-page-preload.md) | `/s/` 分享連結的 HTML 依 Vite manifest 預載分享頁程式檔，前端在分享路徑等模組載入再顯示（4G 量測 1433 → 878 ms）；缺少的 `/assets/*` 回 404 | 自主開發 #292 |
| [default-unit-warning](2026-12-16-default-unit-warning.md) | 送出報價或變更單前，若項目單位仍是預設「式」而項目庫最佳建議不是「式」，列出最多 5 項並可一鍵「套用項目庫」或「照樣送出」，不擋送出 | 自主開發 #289 |
| [schedule-sunday-work](2026-12-16-schedule-sunday-work.md) | 排程可勾「週日也上工」（預設不勾）：勾了之後區間內每個週日照常列在兩週工班行程與「今天進場」（完工後仍不列），師傅連結進場資訊寫「週日也上工」 | 自主開發 #290 |
| [crew-statement-pay-date](2026-12-16-crew-statement-pay-date.md) | 師傅對帳單未付款項沒填付款日的請款寫「預計（記帳日+7）匯款」；首頁只有一筆該付款時寫出付款對象、金額與已過幾天 | 自主開發 #288 |
| [business-tax](2026-12-16-business-tax.md) | 報價可加 5% 營業稅（`tax_rate`／`tax` 欄位，`total` 含稅）：沿用上一版或依「我會開立發票」預設，變更單跟著已確認報價的稅率，合約、分期、結算都用含稅金額，毛利扣掉稅額 | #293 |
| [quote-diff-line-message](2026-12-16-quote-diff-line-message.md) | 第 2 版以後報價的「傳到 LINE」文字多一行「這版比上一版多／少 NT$ X，主要調整：…」：依金額變化排前 3 項（含折讓），超過寫「等 N 項」；只改折讓就說折讓，完全相同不加；不含成本 | 自主開發 #291 |
