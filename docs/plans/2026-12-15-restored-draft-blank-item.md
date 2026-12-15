# 還原的報價草稿卡在未命名項目

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #246（使用者測試回報）

## 問題
新報價一開始有一列空白項目。先改備註或折讓（草稿開始存在手機上），再用「新增空白項目」往下加，最上面的空白列不會被取代。回到報價頁還原草稿後，按「儲存」一直顯示「第 1 項缺名稱」，畫面不會帶到那一項；那一項還原時已經展開，點標題反而收起來，看起來像「點不開、刪不掉」，只能「放棄修改」重做。

## 範圍
- 包含：報價與變更單（共用 `LineItemsEditor`）儲存與送出時略過完全沒填的空白列；其他擋住儲存的項目（缺名稱、缺單位、數量、單價、成本格式）會打開該項、游標移到那一欄、紅框並在欄位下方說明，改好說明就消失。缺名稱的說明提示可以按「⋯」刪除。
- 不包含：改變項目展開／收合的點擊方式。

## 假設（重大決策）
- 「完全沒填的空白列」＝名稱、單價、規格、備註、成本都空白（工種、數量、單位不算）；這種列儲存時直接略過，不擋也不提示。成本有填就不算空白（之前也會被「從項目庫加入」取代掉）。
- 錯誤訊息的「第 N 項」照畫面上的編號，不因略過空白列而改變。

## 技術設計
- `lib/items.ts`：`itemProblem(draft)` 回傳第一個有問題的欄位與訊息；`toLineItems` 略過 `isUntouchedBlank` 的列，失敗時回傳 `invalid: { key, field }`。
- `LineItemsEditor` 的 `editorRef.revealPrice(key)` 改成 `revealItem(key, field)`，成本欄在「更多」裡時一併展開。`QuotePage`、`ChangeOrderPage` 儲存失敗時呼叫它。

## 驗證方式
- `items.test.ts`、`LineItemsEditor.test.tsx`、`QuotePage.test.tsx`（localStorage 還原含空白列與未命名項目）、`ChangeOrderPage.test.tsx`；e2e `quote-restore.spec.ts`（真的重新整理還原後儲存、刪除未命名項目）；wf-verify 全套。
