# 免登入寫入端點安全檢查（自主開發 #239）

狀態：完成

## 範圍

本週新增的免登入端點：新客需求調查（`PUT /api/share/{token}/intake`、`POST …/intake-photos`、`GET …/intake-photos/{id}`）、師傅代墊請款（`POST …/crew-claims`、`POST …/crew-claim-photos`），以及只限設計師的新客需求管理、照片、師傅「不用加入通訊錄」與常用項目範本。

## 檢查結果

沒有問題（保持現狀，補回歸測試）：
- 設計師端點都經過 `requireDesigner`；寫入端點都經過 `limitShareWrite`（每 IP、每連結限流，唯讀同業連結擋寫入）。
- 連結 token 為 32 bytes 隨機值；停用的需求調查讀、寫、看照片都回 404；轉成案件後鎖定，寫入回 409。
- 照片 id 綁定連結：別張需求調查或別位師傅的照片回 404，送出時夾帶別人的照片回 400。
- 欄位都有字數上限；金額為整數，請款 1～99,999,999、預算 0～10 億，不會溢位。
- 照片回應帶正確 `Content-Type`、`nosniff`、`private` 快取，全站有 CSP；分享資料回應 `no-store`、`no-referrer`。
- 前端沒有 `dangerouslySetInnerHTML`，React 會跳脫文字；LINE 訊息是純文字，由設計師自行貼上。

修正兩個問題：
1. **上傳只看宣告的類型，不看檔案內容**：任何人可用分享連結把 HTML／SVG 等檔案冒充 `image/jpeg` 存進照片空間。現在所有照片上傳（設計師與分享連結）都檢查檔頭（JPEG、PNG、WebP、HEIC `ftyp`），不符回 400「這個檔案不是可讀取的照片」。
2. **縮圖解壓縮炸彈**：一張 200 KB 的 PNG 可宣告 1.4 億像素，產生縮圖時會配置上百 MB 記憶體，Cloud Run 只有 256 MiB，會讓伺服器當掉。現在先用 `image.DecodeConfig` 估算解碼後大小，超過 96 MB 就不做縮圖、直接回原圖；縮圖產生也改成一次一張。

## 測試

- `store/photo_safety_test.go`：1.44 億像素 PNG 不做縮圖；檔頭與宣告類型不符時拒絕。
- `httpapi/public_write_hardening_test.go`：四種分享上傳端點拒絕偽裝與超過 15 MB 的檔案；需求調查照片回應標頭；停用後照片 404；本週設計師端點未登入回 401。
