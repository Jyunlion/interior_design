# LINE 連結預覽

- 日期：2026-12-22
- 狀態：完成
- 來源：自主開發 #435

## 目標
貼到 LINE 的分享連結都顯示同一個「室內設計工具」標題，業主看不出是什麼，不敢點。改成預覽直接寫出文件種類與工作室名稱（「報價單｜某某設計」）。

## 範圍
- 包含：伺服器回 `/s/...` 的 HTML 時加上 `<title>`、`description`、`og:title`、`og:description`、`og:image` 與 noindex；一張靜態預覽圖。
- 不包含：工作室 logo 上傳、LINE 官方帳號、設計師頁面的預覽。

## 設計方向
- 沒有新畫面。預覽圖 `frontend/public/share-preview.png`（1200×630，約 4 kB）用 `docs/design.md` 的墨綠、墨色與捲尺黃，圖中無文字，主體置中，裁成正方形也看得懂。

## LINE 文件怎麼說（2026-12-22 查）
- [LINE Developers FAQ](https://developers.line.biz/en/faq/tags/line-app/)：預覽只用 `og:title`、`og:description`、`og:image` 三個標籤，沒有時才退回 `<title>`、`description` 或內文。所以不加 `og:url`、`og:type`。
- [LINE 資安公告](https://linecorp.com/en/security/article/436)：預覽由 LINE 伺服器處理，標題、摘要與縮圖會留在使用者裝置。所以預覽不放任何個資。
- 圖片尺寸：上述 LINE 文件沒有寫。採用 [Meta 的建議](https://developers.facebook.com/documentation/sharing/webmasters/images)（1200×630、比例 1.91:1、至少 200×200）。
- 快取：上述 LINE 文件沒有寫時間。[第三方文章](https://israynotarray.com/en/misc/2022/03/04/clear-line-link-preview-cache-with-page-poker/)說約 30 分鐘，可用 LINE 的 Page Poker 清除。所以標題不寫會變的狀態（例如已簽名、已付款）。

## 規則與決策
- 標題是「種類｜工作室名稱」；沒填工作室名稱就只有種類。說明是固定的一句話。不放案名、業主、地址、金額、師傅名字。
- 請款連結付款後會變成收據，標題固定用「請款與收據」，避免收據連結顯示成「請款通知」。
- `/s/<token>/closing` 顯示「結案資料」，只限進度連結。
- 停用、不存在、格式不對的 token，以及查詢失敗，HTML 與 ETag 完全相同：「室內設計文件」，不帶工作室名稱。
- 有工作室標誌（[studio-logo](2026-12-22-studio-logo.md)）時預覽圖仍一律用靜態圖：預覽要 1200×630、1.91:1、至少 200×200，標誌最長邊 512px、比例不定，又常是去背圖，會被裁掉、補黑底或太小。
- 抓 HTML 只做讀取，不記為業主已讀；也不佔用分享頁的寫入次數限制（目前 GET 沒有限制）。

## 技術設計
- `store.SharePreview`：一句 SQL 查 `share_links`、`crew_contacts`、`client_intakes` 的有效 token 並帶出工作室名稱；token 不是 32 bytes base64url 就不查資料庫。
- `httpapi/share_meta.go`：`shareMetaByKind` 列出每種連結的文字；所有動態值經 `html.EscapeString`。查詢逾時 2 秒，失敗就用通用預覽，頁面照常打開。
- `share_preload.go`：含預載標籤的 `index.html` 仍依檔案時間與大小快取，每次請求再插入預覽標籤。`Cache-Control: no-cache` 不變；`/s/` 改用內容 ETag 取代 `Last-Modified`，否則停用連結或改工作室名稱後，瀏覽器會拿到 304 而留著舊標題。
- noindex 同時放在 `X-Robots-Tag` 與 meta。

## 驗證方式
- `share_meta_test.go`：每種 `ShareKind` 都有文字（新種類漏加會失敗）、每種真實連結不含個資、跳脫、停用／不存在／格式不對的回應一致、ETag、一次查詢且不算已讀、資料庫失敗、圖片存在且尺寸正確。
- `share-preload.spec.ts`：真實建置的預覽標籤與圖片可讀取。

## 風險
- 每次開分享頁的 HTML 多一次資料庫查詢（主鍵與唯一索引）；資料庫剛喚醒時 HTML 最多多等 2 秒。
- 沒有在真的 LINE 上試貼；上測試站後可貼一個連結確認。
