# 業主端頁面細節修正（第 9 輪使用者測試）

- 日期：2026-12-15
- 狀態：完成
- PR：自主開發 #259

## 目標
第 9 輪使用者測試（38 歲上班族業主、用手機）卡住的七個小地方：需求調查的坪數與預算寫法、提問入口的名稱、變更單簽認後看不到新完工日、每種連結都要重打姓名、確認報價後不知道下一步、回報匯款後款項區說法矛盾、標題重複地址與日期格式不一。

## 範圍
- 包含：只改前端業主端頁面（`/s/:token`），不改 API 與資料表。
- 不包含：分期表與變更單「第幾期」文字（#258 同時在改）。

## 設計方向
- 沿用 `docs/design.md` 既有元件（`card`、`notice`、`field`、`.input[aria-invalid]` 紅框），不新增樣式以外的視覺語言。

## 文件整理
- 無

## 假設
- 預算沒寫單位時以「萬」計；但數字大於 10,000（例如 `1,200,000`）視為元，因為沒有人會寫一億以上的萬。
- 坪數接受「坪」「約」與逗號；不換算平方公尺（寫 ㎡ 會提示改填坪數）。
- 變更單簽認後的「新的完工日」用案件目前的預計完工日（核准時已自動延後）。
- 同裝置記住的姓名：每案各自記，另記一份「最近填的業主姓名」當沒有該案紀錄時的預填；師傅頁面不用。

## 技術設計
1. `lib/clientIntakes.ts` 新增 `parseAreaPing`、`parseBudget`（回傳數值或錯誤訊息）；`ClientIntakeView` 改成一次驗證全部欄位，錯誤放在各欄位下方、`aria-invalid` 紅框，送出時捲到第一個錯誤欄位。
2. `ClientRequestSection` 標題改「有問題或想調整」，說明、欄位名稱、按鈕與預留文字都說明可以提問；後端錯誤訊息同步。
3. `ChangeOrderView` 的 `ScheduleImpact`：已同意時顯示「工期增加 N 天，新的完工日 YYYY/M/D」。
4. `lib/signerName.ts`：`saveSignerName` 同時存最近姓名；`loadSignerName` 沒有該案紀錄時用最近姓名；需求調查預填（自己填過 > 最近姓名 > 設計師填的稱呼）並在送出時記住。
5. 新增 `QuoteNextSteps`：報價已確認時顯示預計開工日、第一筆未付的工程款與何時請款（有分期才顯示），並說明之後的連結都會用 LINE 傳。
6. `PaymentOverview`：「這次要付」沒有待付但有已回報、待確認的款項時，改顯示「已回報匯款 NT$ X，等待設計師確認」，與各期說法一致；工程款合計下方加「其中 NT$ X 已回報匯款，等待設計師確認」。
7. `SharePage` 標題：案件名稱已含地址時不再列地址；施工日誌日期改為 `YYYY/M/D`。

## 步驟
1. [x] 解析與欄位錯誤 — `frontend/src/lib/clientIntakes.ts`、`ClientIntakeView.tsx`
2. [x] 提問入口改名 — `ClientRequestSection.tsx`、`backend/internal/httpapi/helpers.go`
3. [x] 變更單新完工日 — `ChangeOrderView.tsx`
4. [x] 跨連結記住姓名 — `signerName.ts`、`ClientIntakeView.tsx`
5. [x] 報價確認後的下一步 — `QuoteNextSteps.tsx`、`QuoteView.tsx`、`SharePage.tsx`
6. [x] 款項區說法一致 — `PaymentOverview.tsx`
7. [x] 標題與日期 — `SharePage.tsx`、`ProgressView.tsx`

## 驗證方式
- 測試：`clientIntakes.test.ts`、`ClientIntakeView.test.tsx`、`signerName.test.ts`、`PaymentOverview.test.tsx`、`SharePage.test.tsx`、`QuoteNextSteps.test.tsx`、`ChangeOrderPage.test.tsx` 或新測試。
- 指令：`wf-verify` 全套。

## 風險
- 預算「沒寫單位就是萬」對寫「800000」的人會誤判：以大於 10,000 視為元處理，並在欄位下方即時顯示換算結果讓業主核對。
