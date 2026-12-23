# 分享連結外洩總掃描測試

- 狀態：完成

自主開發 #208（後台與基礎設施）。

## 目標

一個表格驅動的 Go 測試，掃過每一種分享連結的回應，確認不含成本、毛利、收據、他人電話、內部備註等設計師專用資料；新增分享種類時若沒補進掃描表，測試直接失敗。

## 做法

- `backend/internal/httpapi/share_leak_sweep_test.go`
  - 透過真實 HTTP API 建一個資料齊全的案件：含成本的報價（業主簽名）、變更單、已收款與已催款的請款、三筆支出（甲師傅附收據、乙師傅、建材行）、押金、內部待辦、丈量、不給業主看的合約文件、兩組不同工種師傅（各有電話、備註、叫料）、師傅通訊錄（備註、LINE）、會議紀錄、結算、另一個案件。
  - 每個欄位放唯一字串（canary），每種連結（`quote`、`change_order`、`payment`、`progress`、`acceptance`、`selections`、`document`、`meeting`、`crew`、`settlement`、`punch`、`peer`、`crew_statement`）列出「允許出現」的 canary，其餘一律不得出現在任何回應原文中；允許清單裡的 canary 也必須真的出現，避免清單過寬。
  - 每種連結抓主 JSON、收據照片與內部文件（除 `peer` 外須 404）、乙師傅叫料照片（須 404）、`document` 檔案、師傅與業主行程 `.ics`。
  - JSON 遞迴檢查禁用欄位（`unitCost`、`targetMarginPercent`、`expenses`、`lastRemindedAt`、`remindCount`、`notes`、`clientPhone`、`crewPhone`、`deposits`、`signatures`、`statementToken`、銀行帳戶等）有值即失敗；`payment`／`settlement` 可顯示匯款帳戶；`peer` 依 PR 225 可看成本與支出，但不得有任何 `*Token` 欄位、簽名或押金。
  - 連結 token：業主類連結只能帶出同案件的業主類連結；師傅、補修、對帳、同業連結與其他案件的連結不得出現在別的回應。
  - `TestShareLeakSweepCoversEveryShareKind` 以 `go/parser` 讀 `internal/store` 所有 `ShareKind` 常數，與掃描表比對。

## 結果

以目前 `develop` 的剝除邏輯為準，沒有發現外洩；以暫時拿掉 `WithoutCosts`、`ForClients`、`WithoutReminder` 驗證測試會失敗。
