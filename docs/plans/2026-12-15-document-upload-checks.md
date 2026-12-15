# 文件上傳檢查檔頭、檔案回應附檔名（自主開發 #243）

狀態：完成

## 背景

#239 讓所有照片上傳都檢查檔頭，但案件文件（圖面、合約，`POST /api/cases/{id}/documents`）只看宣告的類型，可以把 HTML 冒充 PDF 存進去。照片回應也沒有檔名，手機「下載／分享」時檔名是一串數字。

## 做法

- `store/photo_content.go` 加 `checkDocumentContent`：PDF 要以 `%PDF-` 開頭，圖片沿用照片的 JPEG／PNG／WebP 檔頭規則；不符回 400「這個檔案的內容和格式不符，請上傳 PDF 或圖片（JPG、PNG、WebP）」。
- `writePhoto` 一律送 `Content-Disposition: inline; filename*=UTF-8''…`（RFC 5987，只保留 attr-char，其餘百分比編碼，避免 `'`、`;` 等字元弄壞標頭）。照片（含縮圖、需求調查照片）叫 `photo-<id>.<副檔名>`；文件維持「名稱-v版本.副檔名」。`nosniff`、`Content-Type`、快取標頭不變。
- 照片 zip、案件匯出、備份有自己的 `attachment` 標頭，不經過 `writePhoto`，前端的下載按鈕不受影響。

## 其他上傳路徑檢查

- 所有照片上傳（設計師、業主、師傅、收據／轉帳截圖、需求調查、缺失修繕、代墊請款）都經過 `savePhoto` 或 `SaveClientIntakePhoto`，已有檔頭與 15 MB 檢查；還原備份不寫入檔案。
- LINE 對話匯入是 JSON 文字，上限 10 MB。修正：文字含 NUL 字元時 PostgreSQL 拒絕寫入，原本回 500，現在回 400「文字編碼讀不懂」；超過 10 MB 原本只回「資料格式錯誤」，現在說明上限。前端選檔時先擋 10 MB 以上，並看 BOM 用 UTF-16 解碼（UTF-8 有無 BOM 都可以）。

## 測試

- `httpapi/upload_content_test.go`：偽裝的 PDF／圖片被拒且訊息正確、四種格式可上傳；照片、縮圖、分享照片、需求調查照片、文件回應的檔名與標頭；LINE 匯入 NUL 與超過 10 MB 回 400。
- `frontend/src/lib/lineChatFile.test.ts`、`LineChatPage.test.tsx`：UTF-8／UTF-16 解碼、10 MB 上限。
