# 案件頁提醒收成一張清單

- 日期：2026-12-22
- 狀態：完成
- 需求：#443
- PR：[#515](https://github.com/Jyunlion/interior_design/pull/515)

## 目標
案件頁上方每種提醒各一張卡，分頁要捲好幾個畫面才看得到，最近的期限也不在最前面；從首頁點進案件列表看不出每案為什麼被列出。

不做：記錄約見面的時間。

## 規則
- 順序與首頁相同（見 [case-page-landing](2026-12-22-case-page-landing.md)），最多先列 3 件，現場的事也收，見 [case-page-design-tab](2026-12-24-case-page-design-tab.md)（#537）。
- 同類的錢併成一列（逾期請款、師傅請款），寫筆數與總額，細節在分頁或展開的區塊。
- 7 天內到期或已逾期的案件待辦也列入；交辦業主的待辦只算在等業主。
- 首頁有列的案件頁也要有，見 [case-alerts-complete](2026-12-22-case-alerts-complete.md)（#452）；首頁的「稍後」不影響案件頁。
- 案件卡與最近回覆：見 [simpler-home](2026-12-22-simpler-home.md)（#477）。
- 需求調查：從業主送出那天算等待天數；建案或「暫不進行」後不再提醒。

## 重大決策（已照建議處理）
- 案件頁提醒改成一行一件，細節點一下才展開；區塊照常載入，要求數與查詢數不變。
- 約見面只產生 LINE 文字，不記錄是否約好，所以天數會算到建案為止。

## 技術設計
- `lib/caseAlerts.ts`：`CaseAlert` 型別、排序與收合。`lib/caseSummaryAlerts.ts`：由案件摘要算出的提醒；`lib/caseAlertSources.ts`：各區塊回報的提醒；`lib/caseAlertLines.ts`：合併重複的列。`lib/useCaseAlerts.ts`：合併摘要與各區塊以 `onAlerts` 回報的提醒，同 key 以區塊回報的為準。
- `lib/useCaseSection.ts`：哪個區塊展開（點列或 `#錨點`）。
- `lib/todayTasks.ts`：`focusReason`、`focusPath`；`lib/recentActivity.ts`：`groupActivities`。
