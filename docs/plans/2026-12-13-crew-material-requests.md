# 師傅在進場連結叫料／請人準備（自主開發 #190）

- 狀態：完成

## 目的

師傅缺料或需要業主、設計師先準備的事（確認、清場），直接在進場連結回報，設計師在案件頁與首頁看到、標記已處理並一鍵 LINE 回覆，不用另外打電話。不做採購、叫貨與成本。

## 資料

- 新表 `crew_requests`：`case_id`、`crew_assignment_id`（排程刪除時一併刪除）、`item`（必填，≤ 100 字）、`quantity`（選填，≤ 30 字，文字）、`needed_on`（選填，`YYYY-MM-DD`，不可早於今天）、`requester`、`status`（`open`／`handled`）、`reply`（選填，≤ 200 字）、`created_at`、`handled_at`。
- `photos` 加 `crew_request_assignment_id`（哪個師傅連結上傳的，用來驗證與在師傅連結顯示）與 `crew_request_id`（附在哪一筆）。每筆最多 1 張；每個師傅連結最多上傳 30 張、未附上的暫存最多 5 張；每個連結待處理最多 20 筆。
- 全部備份與還原自動涵蓋新表與欄位（還原工具加中文表名），單案匯出加 `crewRequests`。

## API

- 師傅連結（kind `crew`，走 `limitShareWrite`）：`POST /api/share/{token}/crew-request-photos`、`POST /api/share/{token}/crew-requests`（`name`、`item`、`quantity`、`neededOn`、`photoIds`），回傳更新後的分享畫面；`shareCrew.requests` 只列這個排程自己的需求與回覆。業主連結（進度、驗收等）完全看不到，照片也只在該師傅連結可看。
- 設計師：`GET /api/cases/{id}/crew-requests`、`POST /api/crew-requests/{id}/handle`（`reply` 選填）、`POST /api/crew-requests/{id}/reopen`（清掉回覆）。
- 案件摘要加 `openCrewRequests`（進度連結歸零）；首頁近期動態加 `crew_request`。

## 畫面

- 師傅連結：收合區「叫料／要準備的東西」（`ShareFold`，有待處理時標題右側顯示件數），內有自己的需求清單（狀態徽章、設計師回覆）與大按鈕「回報缺料或要準備的東西」。表單快選：材料不夠、需要業主確認、需要先清場、需要先送料；品名一行、數量選填、需要日期（今天／明天快選或選日期）、照片 1 張選填、姓名預填。
- 案件頁：分頁上方「師傅要的東西」，待處理在前，已處理收合；每筆可「標記已處理」（可附回覆）、「改回待處理」、「LINE 回覆師傅」（用 `crewGreeting` 的「X師傅您好」，附師傅連結）。
- 首頁：案件旗標「師傅要的東西 N 項」（需注意），近期動態「阿明 要 水電：PVC 管 20 支」。
