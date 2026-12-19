# 報價與業主預算差距

- 日期：2026-12-19
- 狀態：完成
- PR：<交付後補上連結>
- 需求：#324

## 目標
設計師做報價時直接看到和業主預算差多少、超出最多的是哪幾個工種，第一次報價就能先刪減，不用來回改版。

## 範圍
- 包含：案件新增「業主預算」欄（整數 NT$，選填，可編輯）；新客需求調查建案時帶入預算；報價頁即時預算差距列與「超出最多的工種」前三名；案件頁顯示預算對最新一版報價。
- 不包含：自動刪減建議、分工種預算（支出分頁的「各工種預算」是成本對照，與此無關）。

## 設計方向
- 報價頁：在預估毛利上方放一列 `.budget-gap`（白底群組、左側 4px 狀態色邊）：「業主預算 X／目前報價（含稅）Y／差額 ±Z（超出 N%）」。沒有稅時標籤是「目前報價」。狀態色：預算內 `--ok`、超出 ≤10% 捲尺黃（文字用 `--ink`／`text-warning`）、超出 >10% `--danger`。改項目、折讓、稅時即時更新。沒預算不顯示。
- 超出時下方 `<details>`「超出最多的工種」（摘要列 ≥44px），展開列前三個工種小計與佔項目小計的比例。
- 案件頁：聯絡列下方同一列（不列工種），點了到該版報價。
- 只有設計師看得到：分享連結、匯出 Excel、同業連結都不帶預算。
- 案件編輯：「坪數」下方「業主預算（選填）」，與需求調查同一套寬鬆解析（「120萬」「1,200,000」），下方預覽「NT$1,200,000（120 萬）」。

## 文件整理
- 無（README 功能與 `docs/design.md` 對照程式後都正確）。

## 假設
- 需求調查只有單一預算數字，沒有區間；直接帶入。
- 「目前報價」= 項目小計 − 折讓 + 營業稅（與操作列總計同一算法）；工種比例的分母是小計 >0 的工種小計合計（折讓前、未稅；只有減項的工種不列，比例才不會超過 100%）。
- 超出比例取到小數一位；剛好 10% 算「≤10%」。
- 案件頁的「最新報價」是版本號最大的一版，不論狀態。

## 技術設計
- 資料表：`cases` 加 `budget BIGINT NOT NULL DEFAULT 0`（`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`，附加在 `schema.sql` 末尾）。備份還原依欄位自動處理。
- API：`CaseInput` 加 `budget`（0–1,000,000,000，負數或超過回 400）；前端 `caseInput` 欄位清單同步。`GET /api/cases/{id}` 的 `caseDetail` 在預算 >0 且有報價時加 `budgetQuote: {quoteId, version, status, total, taxRate}`（只多一個查詢）。
- 防外洩：分享頁用 `shareCase` 不含預算；同業連結（`buildPeerView`）把 `Budget` 歸零；leak sweep 加 `budget` 到 denied keys 並在種子案件填預算。
- 前端：`lib/budgetGap.ts`（`budgetGap`、`topTrades`）純函式；`components/QuoteBudget.tsx` 呈現；`QuotePage`、`CaseDetailPage`、`CaseFormPage`、`caseDraftFromIntake` 接上。

## 步驟
1. [x] 後端欄位、驗證、`budgetQuote`、同業連結歸零與測試 — `backend/internal/store/{schema.sql,cases.go,quote_budget.go}`、`httpapi/{client_todos.go,peer_share.go}`
2. [x] 前端型別、欄位清單、計算與測試 — `frontend/src/api/*`、`lib/budgetGap.ts`
3. [x] 報價頁與案件頁元件與測試 — `components/QuoteBudget.tsx`、`pages/QuotePage.tsx`、`pages/CaseDetailPage.tsx`
4. [x] 案件表單與需求調查帶入 — `pages/CaseFormPage.tsx`、`lib/clientIntakes.ts`

## 驗證方式
- 測試：`budgetGap` 單元測試（含稅、折讓、減項、門檻）；`QuoteBudget` 三種狀態與無預算；store 存取與驗證；case detail `budgetQuote`；leak sweep。
- 指令：相關 `go test -run`、`npx vitest run`、lint、typecheck、build＋size。

## 風險
- `CaseInput` 多欄位：舊前端快取版本送出時不帶 `budget` 會把預算存成 0；只影響部署瞬間。

## 實作差異
- `LatestBudgetQuote` 放在新檔 `store/quote_budget.go`；工種比例分母改為正值工種小計合計（見假設）。

## 後續：預算差距計入變更單（需求 #330）

- 目標：施工中也知道離業主預算還有多少。
- 案件頁：有已確認報價時，`CaseBudget` 改用 `summary.contractTotal`（已確認報價＋已簽變更單，含稅，沿用 `completeSummary` 的算法，不另算）對照預算，標籤「合約（含已簽變更單）」；待簽（已送出未簽）變更單以灰字「另有 N 張待簽變更單 ±X」列出，金額用 `summary.pendingChangeTotal`；連結改「看變更單 ›」切到變更單分頁。還沒確認報價時維持對照最新一版報價。
- 變更單頁：草稿（可編輯）時在項目下方顯示「簽了之後：超出預算 Y（N%）」／「仍在預算內，還剩 Y」／「剛好用完預算」，算法是合約總額＋這張草稿含稅總額；沒預算或沒合約不顯示。
- API：`budgetQuote` 加 `pendingChangeCount`（狀態 `sent` 的變更單張數），在原本那個查詢裡用子查詢取得，查詢數不變；leak sweep 的 denied keys 加 `pendingChangeCount`。
- 前端：`lib/budgetGap.ts` 加 `afterSignGap`、`afterSignText`、`pendingChangesText`；`QuoteBudget` 加 `note`；新元件 `components/CaseBudget.tsx`。
- 假設：「待簽」只算已送出給業主的變更單（與 `pendingChangeTotal` 一致），草稿不算；變更單頁的「簽了之後」只加這張，不含其他待簽單。
- 測試：store/API `pendingChangeCount`（含草稿不算）、`budgetGap` 新函式、案件頁合約狀態、變更單頁有／無預算。

## 後續：404 頁與預算卡排版（需求 #334）

- 預算卡三項（業主預算、目前報價、差額）改用間距並排，不再放「／」分隔字元，換行時不會出現落單的斜線。
- 「超出最多的工種」只在有金額為正的工種時出現；撤回成草稿後項目金額為 0 或無效時整塊不顯示（元件測試涵蓋 0、NaN、負數、空陣列）。
- 未知網址的 404 畫面見 `docs/design.md` 畫面狀態。
