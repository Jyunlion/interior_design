# 首頁「今天要做的事」與簽約款提醒

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #281（設計師日常；第 10 輪使用者測試）

## 目標
首頁最上方直接列出今天要追的事（可以請款、該付款、該提醒業主、師傅請款待核對、業主回覆待看），業主一簽報價就提醒請第一期；備份提醒退到下方；最近回覆同一案的業主名稱一致；工種順序改成保護在拆除前。

## 範圍
- 包含：首頁「今天要做的事」卡；第一期工程款的隱含請款時機「業主確認報價」；最近回覆顯示案件業主名稱；保護排在拆除前（前端工種排序、項目庫起始範本）；支出分頁各工種預算與預估成本對照表依施工順序。
- 不包含：新的彙總 API（案件列表摘要已有各項數字）、「業主回覆已看過」的已讀狀態。

## 假設（重大決策）
- 第一期請款時機：工程款第一期（排序最前、非保留款）沒設請款時機、且這案還沒請過或收過任何工程款時，視為「業主確認報價後」可請（日期取最早的確認時間）。自己設了其他時機就照設定；設回「不設定」又回到這個預設。這個時機不能手動選（API 仍回 400），只在顯示與「可以請款」計算時出現。業主進度連結的分期表第一期顯示「簽約後請款」。60 天現金流也把這期排成「可以請款」（今天＋7 天）。
- 卡片數字：可以請款＝各案 `billingReady + retentionDue`（期）；該付款＝`/api/payables/due` 筆數；該提醒業主＝`clientRemindsDue > 0` 的案數；師傅請款待核對＝`pendingCrewClaims` 筆數；業主回覆待看＝`pendingTransferReports + openClientRequests + appointmentRequests` 件數。0 的列不顯示，全為 0 時整張卡不顯示。
- 點擊：只牽涉一案時直接進該案對應分頁；可以請款多案時到收支頁，該付款到收支頁應付款；其他多案時在首頁篩出相關案件（再點或按「✕」取消）。
- 業主名稱：業主端動作（確認報價、變更單、驗收、選材、報修、會議紀錄、想調整、回報匯款、到場時間回覆、完成待辦）顯示「案件業主姓名（簽名的人）」，兩者相同或其一空白只顯示一個；師傅與新客動作不變。
- 首頁原本的「N 筆該付款了」提示併入卡片；備份提醒移到明天提醒之後、改成一般提示底色，自動備份失敗仍是警示色。

## 技術設計
- 後端：`domain.BillingTriggerQuoteConfirmed`、`CaseMoments`；`milestoneTriggerQuery` 對符合條件的第一期回傳 `quote_confirmed` 並帶最早確認時間；行事曆說明「業主已確認報價」。`Activity.clientName`（一次查詢補上案件業主名）。項目庫起始範本保護在前。
- 前端：`lib/todayTasks.ts`、`components/TodayTasks.tsx`；`CaseListPage` 以 `focus` 取代 `remindOnly`；移除 `DuePayablesReminder`；`lib/activityActor.ts`；`siteOrder` 保護在前；`budgetByTrade` 依 `siteStage` 排序；`quote_confirmed` 的顯示文字。

## 驗證方式
- `TestFirstMilestoneBecomesReadyOnceTheQuoteIsConfirmed`、`TestClientActivityCarriesTheCaseClientName`、更新的觸發、現金流、分期表、項目庫測試；`todayTasks.test.ts`、`activityActor.test.ts`、`CaseListPage.test.tsx`、`expenses.test.ts`、`items.test.ts`；wf-verify 全套。
