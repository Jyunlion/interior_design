# 第 12 輪使用者測試小修：師傅連結（工班端）

- 日期：2026-12-19
- 狀態：完成
- 需求：#315

## 目標
第 12 輪模擬使用者測試（58 歲點工泥作師傅，`/tmp/usertest12/crew-6-claim.png`、`crew-7-claimform.png`）提出三個摩擦：按了「工錢我同意」也回報出工後，卡片仍是黃色「請確認能否進場」與「可以進場，確認」按鈕，師傅以為還沒做完；「署名 阿財｜不是我，改名」在同一頁出現三次；請款區收合時看不出有錢可請。

## 範圍
- 包含：
  - 出工回報即確認進場：師傅送出出工回報、排程還沒確認進場時，後端在同一個交易裡用同一個名字記下確認進場。
  - 署名只出現一次：師傅連結最上方（進場資訊下）一列「署名：阿財　不是我，改名」，所有師傅表單（工錢我同意、出工回報、確認進場、完工、改期、叫料、請款、補完回報、缺失改善）都用這個名字，表單裡不再有姓名欄或署名列。
  - 請款收合標題：有可請金額時顯示「還可請 NT$ X」，與 #244 的退回、待核對、已記帳、已付款狀態並列。
- 不包含：設計師端提示「由出工回報確認」的來源標記；跨連結共用姓名。

## 設計方向
- 依 [docs/design.md](../design.md) 使用體驗：一個頁面一個姓名來源，靠近頂端；改名後所有表單立即跟著改。
- 第一次來、不知道名字時，最上方直接是一個姓名欄（「您的姓名（回報時會署這個名字）」＋「好」）；沒填就按任何送出，表單下方提示「請先在最上面填您的姓名」並把焦點移到該欄。
- 收合標題順序：退回（紅字）→ 還可請 → 待核對 → 已記帳 → 已付款，以「・」連接，窄螢幕自然換行。

## 假設與決策
- **出工回報＝已到場**：同一請求、同一交易內 `UPDATE crew_assignments SET confirmed_at, confirmed_by`，只在 `confirmed_at IS NULL`、沒有待處理的改期需求、還沒完工時寫入；已確認時不覆蓋原本的確認人與時間。改日期仍會清掉確認（沿用既有規則），之後再回報出工會再次確認。
- **有待處理改期需求時不自動確認**：避免默默蓋掉設計師還沒處理的改期；設計師處理後下一次回報即會確認。
- **只有「工錢我同意」不算確認進場**：同意工錢可能在進場前好幾天，不代表日期可以。
- **缺失改善表單**（`PunchFixList`）在師傅連結裡用共用署名，在獨立的缺失連結裡維持原本的「回報人姓名」欄。

## 技術設計
- 後端：`store/crew_labor.go` `ReportCrewLaborDay` 改用 `inTx`，新增 `confirmEntryByLabor`。API、schema 不變。
- 前端：`lib/signerName.ts` 新增 `SharedSignerFieldContext`、`useSharedSignerFieldState`、`missingNameError`、`crewSignerInputId`，`useSignerField` 在師傅連結內回傳共用狀態；`CrewSignerProvider` 提供共用狀態；新增 `CrewSignerBar.tsx`；`SignerNameField` 在共用狀態下不顯示；完工、改期、叫料、請款、補完回報改用 `useSignerField`；`lib/crewClaims.ts` 新增 `crewClaimable`，`crewClaimsSummary` 加可請金額；`index.css` 結尾加 `.crew-signer`。

## 步驟
1. [x] 出工回報同交易確認進場與測試 — `backend/internal/store/crew_labor.go`、`httpapi/crew_labor_test.go`
2. [x] 頂端署名與表單共用 — `signerName.ts`、`CrewSignerBar*`、`CrewSignerProvider.tsx`、各師傅表單與測試
3. [x] 請款收合標題可請金額 — `lib/crewClaims*`、`CrewClaims*`
4. [x] E2E `crew-day-labor.spec.ts` 斷言回報後已確認進場、標題可請金額；`crew-claim.spec.ts` 改看頂端署名
5. [x] 文件：本計畫、`crew-labor-followup` 計畫姓名規則、`docs/design.md`、README

## 驗證方式
- 測試：`go test ./internal/httpapi -run 'TestCrewLabor|TestCrewReportsLabor|TestDesignerCorrects|TestShareLeak|Reschedule'`；vitest `src/components/share/`、`SharePage`、`crewClaims`；Playwright `crew-day-labor`、`crew-claim` `--repeat-each 3`。
- 指令：lint、typecheck、`npm run build && npm run size`、`golangci-lint run ./...`。

## 風險
- 師傅在進場日前預先回報出工不可能（後端已擋早於進場日），因此不會提早誤確認。

## 後續：進場確認上移（自主開發 #355）

- 單一工地師傅連結的「可以進場，確認」移到進場資訊卡（與署名列）正下方，不再排在「工錢我同意」與缺失清單之後；已確認後同位置顯示確認紀錄，若「工錢我同意」還沒按，加一則「還差一步：請按下面的「工錢我同意」」提示並連到該區（`#crew-pay-ack`）。`crewPayAckPending` 放在 `lib/crewPay.ts`。
- 測試：`CrewViewFinish.test.tsx`（確認鈕在工錢同意之前、確認後出現提示）。
