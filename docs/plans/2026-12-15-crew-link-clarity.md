# 師傅連結看得懂：請款狀態、完工項目、LINE 項目、對帳單連結

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #244（第 8 輪使用者測試，52 歲水電師傅）

## 目標
師傅只看收合標題與第一屏：請款被退回或已付款要直接看到；完工後施工項目要標出做完與沒做完；常常不點連結，LINE 訊息要列出要做的項目。

## 範圍
- 包含：請款收合標題寫出「N 筆被退回，請看原因・N 筆待核對・已記帳 N 筆・已付款 N 筆」（有退回時紅字並自動展開），進場資訊卡下方紅底提示退回金額與原因；完工後施工項目標 ✓／「還沒完成」，標題「2 項完成・1 項還沒完成」或「3 項都完成」；「傳給師傅」LINE 文字在地址後加「施工項目：名稱 數量單位、…」（最多 8 項，超過寫「等 N 項」）；師傅有對帳單連結時，請款區顯示「看我的對帳單」；修改後重送沿用舊單據時提醒換照片；設計師案件頁退回或記帳後「N 筆待核對」立刻扣掉；地址、進場通知、狀態字放大加深；單據與完工照片縮圖完整顯示。
- 不包含：對帳單連回進場連結（對帳單跨案，每案要另外產生連結，成本高）、明天提醒 LINE 也列項目。

## 假設（重大決策）
- 「完成」＝完工回報沒勾成未完成的項目；設計師把未完成改為已完成或師傅補完回報後就算完成。回報後才核准的變更單項目也會顯示 ✓（少見，接受）。
- 進場連結只在「排程師傅比對到唯一一位通訊錄師傅（名字、別名或電話）且設計師已產生對帳單連結」時顯示對帳單；比對到兩位以上不顯示，避免給錯人。撤銷對帳單連結後就不再顯示。
- 已修改後重送的退回不算「被退回」。

## 技術設計
- `POST /api/schedule/{id}/link` 回 `{ token, work }`（`store.CrewWork`，不含金額），前端 `crewWorkLine` 組 LINE 文字。
- 進場連結 `crew.statementLink`（`store.CrewStatementTokenForAssignment`，用 `crewContactMatch`）；外洩總掃描新增 `ownTokens`，只允許本人的對帳單 token。
- 前端 `crewClaimsSummary`、`openReturnedClaims`、`crewWorkProgress`、`ShareFold` 的 `metaTone`／`defaultOpen`；`CaseCrewClaims` 把已處理的請款記在父層計算待核對數。

## 驗證方式
- `crew_link_clarity_test.go`（連結回傳施工項目不含金額、對帳單連結只在唯一比對時出現、撤銷後消失）、外洩總掃描；`CaseCrewClaims.test.tsx`（先寫失敗測試）、`CrewClaims.test.tsx`、`CrewWork.test.tsx`、`crewWork.test.ts`、`schedule.test.ts`；390×844 截圖檢查；wf-verify 全套。
