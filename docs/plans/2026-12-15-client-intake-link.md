# 新客需求調查連結

- 日期：2026-12-15
- 狀態：完成
- PR：自主開發 #219

## 目標
還沒成案前，設計師傳一個連結到潛在業主的 LINE，對方填預算、坪數、屋況、空間需求、希望完工時間並附現況照片；設計師見面前就掌握需求，一鍵帶入新增案件。

## 範圍
- 包含：產生連結（稱呼、備註選填）、傳到 LINE／複製、業主免登入填寫與修改、現況照片、設計師列表（未填／已填／已建案／已停用）與答案、「建立案件」帶入表單、停用與重新啟用、首頁提醒。
- 不包含：自動估價、預約看屋。

## 設計方向
- 設計師頁 `/intakes`（首頁下方連結「新客需求調查」）：上方產生連結卡，下方 `group` 清單；每筆可展開，已填的預設展開，主要按鈕「建立案件」，再下面沿用 `ShareActions`（傳到 LINE、複製、預覽、停用）。
- 業主頁沿用分享頁版型，一頁表單：稱呼、電話、地址、屋況三選一（`segmented`）、坪數＋預算（萬元）、空間需求、希望完工月份、現況照片；送出後顯示摘要與「修改內容」。
- 首頁在到期待辦下方顯示 `.notice--action`「N 位新客填好需求調查了」。

## 假設（重大決策）
- 新表 `client_intakes`（自己的 `token` 欄，不放 `share_links`，因為 `share_links.case_id` 必填）與 `client_intake_photos`（不放 `photos`，同理）；分享種類 `client_intake` 已加入外洩總掃描。
- 設計師的「備註」只有設計師看得到；「稱呼」會出現在業主畫面與 LINE 招呼語。
- 業主只有「怎麼稱呼您」必填，其他都選填；預算以萬元輸入、存整數 NT$；希望完工存 `YYYY-MM`。
- 業主送出後可一直修改，直到設計師按「建立案件」並存檔為止；之後連結變唯讀並提示改用 LINE 告知。停用的連結回「連結已失效」，可重新啟用。
- 「建立案件」帶入姓名、電話、地址、坪數，案名為「姓名 地址」，需求摘要寫進備註；以 `POST /api/client-intakes/{id}/case` 在同一個交易建案並鎖定需求調查，只有已填的才能建案。
- 照片最多保留 10 張，每份連結最多上傳 30 次；送出時沒保留的照片刪除；沿用分享連結寫入頻率限制與 15 MB 上限。

## 設計
- API（設計師）：`GET/POST /api/client-intakes`、`GET /api/client-intakes/{id}`、`POST .../{id}/disable|enable|case`、`GET /api/client-intake-photos/{id}`。
- API（業主）：`GET /api/share/{token}`（`kind: client_intake`，不快取）、`PUT /api/share/{token}/intake`、`POST /api/share/{token}/intake-photos`、`GET /api/share/{token}/intake-photos/{id}`。
- 刪除案件時 `case_id` 以 `ON DELETE SET NULL` 清掉，需求調查仍保持已建案（鎖定）。

## 步驟
1. [x] store／API 與測試 — `store/client_intakes.go`、`httpapi/client_intakes.go`、外洩掃描、備份還原種子
2. [x] 前端設計師頁、首頁提醒、案件表單帶入、業主表單與測試

## 驗證方式
- `client_intakes_test.go`（流程、鎖定、停用、驗證、照片上限）、`share_leak_sweep_test.go`、`backup_restore_test.go`；前端 lib、元件、頁面測試；wf-verify 全套。

## 風險
- 首頁多一次 `GET /api/client-intakes`（最多 200 筆）。

## 後續：已讀與照片帶入（自主開發 #224）
- 業主（未登入）打開連結記 `last_opened_at`／`open_count`，同一份 10 分鐘內只算一次（沿用 `LinkVisitWindow`）；設計師預覽不算。列表未填但看過的顯示「已看過、未填」與最後看過時間；首頁提醒只列 7 天內看過、還沒填的。
- 建立案件時把保留的現況照片複製一份新檔（`blob.Store`）到案件 `photos`，掛在當天新建的第一篇施工日誌「新客需求調查附的現況照片（N 張）」；沒照片就不建日誌。複製而不搬移，需求調查原照片照舊可看；建案失敗會刪掉複製檔。
- 已填／修改過的需求調查（未停用）進首頁「最近的回覆」（`intake_submitted`），連到 `/intakes?open={id}` 並展開該筆。

