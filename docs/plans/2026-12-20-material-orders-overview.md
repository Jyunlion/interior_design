# 跨案件材料未到貨總表（自主開發 #389）

- 日期：2026-12-20
- 狀態：完成；分組、排序與列的版面改由 [late-materials-first](2026-12-25-late-materials-first.md) 決定
- PR：https://github.com/Jyunlion/interior_design/pull/446

## 目標
第 17 輪使用者測試：設計師每天早上要一案一案點進選材分頁才知道哪些料還沒到。做一頁「材料未到貨」列出所有進行中案件還沒到的材料，急的在前，可依廠商篩選，一通 LINE 問完同一家廠商的多個案件。

## 範圍
- 包含：設計師頁 `/materials`（分組列表、一鍵已到貨與復原、單筆 LINE 問廠商、廠商 chip 篩選、「LINE 一次問某某（N 項）」）、首頁「材料到貨要追」多案時連到此頁、首頁下方連結「材料未到貨」。
- 不包含：在總表新增或編輯下訂（回案件頁做）、已到貨歷史、廠商通訊錄、模糊工種比對（#384）。

## 設計方向
- 頁首「材料未到貨」＋返回首頁；灰字總數；廠商 chip（有填廠商才出現，網址 `?vendor=` 保留篩選）；四組 `.group`：逾期未到 → 到貨晚於進場 → 等待到貨 → 到貨日未定。
- 每列沿用案件頁 `.material-order` 版面，最上方加案名連結（到該案 `?tab=selections#material-orders`），徽章顯示預計到貨日（逾期 `badge--overdue`、晚到 `badge--warning`）。
- 「已到貨」一鍵送出，原地改成「今天到貨」徽章、「復原（改回未到）」與[「記成支出」](2026-12-20-material-arrival-expense.md)，不移動位置，避免誤觸找不到；重新整理後才消失。
- 390／360 寬：動作鈕各占一半（`.material-order__actions`），案名連結高 44px。

## 假設
- 只列未封存案件、尚未到貨（`arrived_on = ''`）的下訂；警示沿用 `domain.MaterialOrderWarnings`，進場日沿用案件頁的同工種最早未完工排程。
- 排序：逾期 → 晚於進場（未逾期）→ 有預計日 → 未定；同組依預計到貨日、下訂日、id。逾期和晚到同時成立時算逾期。
- 廠商以去空白後完全相同分組；沒填廠商的不出現在 chip，但在「全部」裡。
- 首頁列的計數仍只算有警示的項目（與案件卡一致）；總表列出全部未到貨。

## 重大決策
- 首頁列在多案時展開各案，最下面一個連結到總表（[simpler-home](2026-12-22-simpler-home.md)）；單案直接開案件。
- 「LINE 一次問某某（N 項）」只含篩選中且未標記到貨的項目，送貨地址不放（跨多案會太長，單筆「LINE 問廠商」仍附地址）。

## 技術設計
- store：`OpenMaterialOrders(ctx)` 一次 JOIN `cases` 查詢（帶案名、地址），Go 端 `sortOpenMaterialOrders` 排序；抽出 `scanMaterialOrder` 與既有查詢共用。
- API：`GET /api/material-orders` → `{orders: OpenMaterialOrder[]}`（`MaterialOrder` 欄位＋`caseName`、`caseAddress`），設計師專用；查詢數固定（測試保證不隨案件數成長）。
- 前端：`pages/MaterialOrdersPage.tsx`、`lib/materialOrders.ts` 新增 `materialOrderUrgency`、`materialOrderVendors`、`vendorBatchMessage`、`materialOrderCasePath`、`materialOrdersPagePath`；`todayTasks.ts` 多案改 `to: '/materials'`；`CaseListPage` 加連結。不新增輸入型別、不改 schema。

## 風險
- `todayTasks.ts`、`index.css` 常被平行分支修改，可能有合併衝突。
- 沒有新增 e2e；靠元件與 API 測試覆蓋。
