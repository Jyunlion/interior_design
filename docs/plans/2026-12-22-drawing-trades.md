# 圖面標工種，師傅先看到自己的圖

- 日期：2026-12-22
- 狀態：完成
- 需求：#434、#441；接 #430 [crew-entry-readiness](2026-12-22-crew-entry-readiness.md)
- PR：[#502](https://github.com/Jyunlion/interior_design/pull/502)、[#509](https://github.com/Jyunlion/interior_design/pull/509)

## 目標
師傅連結列出整案的圖面，水電師傅要在木作大樣裡找自己的圖。讓設計師可以標工種，師傅一打開就看到該看的。

## 規則
- 只有「圖面」類別能標，可複選、最多 5 個、可不標；上傳時選，或之後按「標工種」。合約與其他檔案不能標。
- 標籤屬於整份文件：上傳新版本沿用，改標籤時所有版本一起改，刪掉最新版也不會變。
- 師傅連結：同工種（`SameTrade`）的在「你要看的施工圖」（不收合），圖片有縮圖（`?size=thumb`，#441）；收合區的「其他施工圖」先列沒標的，標給別的工種的收合但仍可打開。整案都沒標時和以前一樣。
- 進場前檢查：還沒簽的圖面若標給別的工種，不列在這一組；沒標的照舊每組都列。
- 進場 LINE 文字（排程「傳給師傅」、首頁「明天」提醒）多一行「施工圖請先看：配電圖、弱電圖」，最多寫 3 份，其餘寫總份數；沒標就沒有這行。
- 業主的進度、檔案與簽名連結都不帶標籤。

## 畫面

- 「你要看的施工圖」（`OwnDrawings`）整列可點、至少 72px，圖片附縮圖、PDF 用文字方塊；完工後併回收合區。收合區的「其他施工圖」（`CrewDrawings`）先列沒標的，標給別的工種的收在最下面的 `<details>`，並寫出是給哪個工種。

## 重大決策（已照建議處理）
- 首頁「圖面該提醒業主確認」逐份扣除已列在進場前的圖，不整列隱藏，否則標給木作、木作還沒排的圖會沒人提醒。
- 不做「上次看過後有更新」標記：只有連結的最後開啟時間，不知道是哪一份圖看過。後來由 #451 [drawing-revision-notes](2026-12-22-drawing-revision-notes.md) 改成師傅逐張按「我看過新版」。

## 技術設計
- `case_documents.trades`（換行分隔文字，同 `crew_contacts.trades`），寫入時整個 `group_id` 一起更新；備份、匯出、刪除案件不用改。
- `POST /api/cases/{id}/documents` 多可重複的表單欄位 `trades`；新增 `PUT /api/documents/{id}/trades`，內容 `{"trades": []}`，回傳文件。`CaseDocument.trades` 沒標時不輸出，`ForClient` 清掉。
- `POST /api/schedule/{id}/link` 與 `GET /api/day-reminders` 的師傅多 `drawings`（同工種圖面名稱）。
- 案件摘要多 `drawingRemindsBlocking`，查詢次數不變。
- 前端：`lib/crewDrawings.ts`、`lib/drawingTrades.ts`、`DrawingTradesField`、`share/CrewDrawings`。
