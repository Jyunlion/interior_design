# 未定價項目醒目提示、項目庫批次清理

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #238（接續 #232 常用項目範本）

## 目標
範本項目不帶單價，加進報價後單價留空；收合的項目列只寫「未填單價」，一長串項目裡很難發現，按儲存只說「第 N 項：單價要是整數元」。項目庫加了範本後，沒用到的 0 元項目也沒辦法一次清掉。

## 範圍
- 包含：報價與變更單（共用 `LineItemsEditor`）收合的項目列加黃色「未定價」標籤；底部操作列上方一行「還有 N 項未填單價　跳到第一項 ›」，點了打開該項並把游標移到單價欄；儲存或送出時列出所有未填單價的項目（最多 5 項＋總數），並打開第一項、單價欄紅框與下方說明。項目庫頁「未定價（N）」篩選 chip，篩選時可「刪除這些未定價項目」，先確認再刪。
- 不包含：允許草稿存成未定價（後端單價必填整數）、項目庫依查詢條件刪除。

## 假設（重大決策）
- 「未填單價」＝單價欄空白且不是剛新增、什麼都沒填的空白列；手動填 0（贈送）算有單價。
- 儲存草稿也要先填單價（沿用原本規則，未儲存的修改本來就會留在手機上），訊息改成列出所有缺單價的項目。
- 批次刪除只刪單價 0 且沒用過（`use_count = 0`）的項目；送出過的報價或變更單用過的 0 元項目（例如贈送）保留，確認文字寫出保留幾項。刪除不看搜尋字，只在沒有搜尋時顯示按鈕；套組存的是項目內容，不受影響。

## 技術設計
- `DELETE /api/catalog/unpriced` → `{ deleted }`（`store.DeleteUnusedUnpricedCatalog`）。
- 前端 `lib/items.ts` 的 `isUnpriced`／`unpricedItems`／`unpricedMessage`；`LineItemsEditor` 透過 `editorRef.revealItem(key, 'unitPrice')`（原 `revealPrice`，#246 改名）打開項目並聚焦單價；`UnpricedNotice` 放進 `ActionBar` 新的 `notice` 位置。

## 驗證方式
- `catalog_test.go`（只刪沒用過的 0 元項目、重跑 0 項、未登入 401）；`items.test.ts`、`LineItemsEditor.test.tsx`、`QuotePage.test.tsx`、`ChangeOrderPage.test.tsx`、`CatalogPage.test.tsx`；wf-verify 全套。
