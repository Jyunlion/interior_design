# 首頁瘦身：只下載第一眼用到的程式

- 日期：2026-12-26
- 狀態：完成
- 需求：#657
- 前作：[first-load-by-page](2026-12-24-first-load-by-page.md)、[designer-routes-chunk](2026-12-25-designer-routes-chunk.md)、[share-page-preload](2026-12-16-share-page-preload.md)

## 目標
每一批功能都撞到首頁的下載上限（206.0／207 kB）。首頁降到 195 kB 以下，案件頁一起變小，分享連結不變大，畫面與行為完全不變，並把上限調低，之後變胖時檢查會擋下。

## 找到的原因
- `api/client.ts` 一個物件裝了 300 多個請求，用到一個就下載全部，連同它們的送出欄位。
- 首頁常只用某個計算檔的一個錨點、路徑或日期函式，卻把整個檔案和它依賴的檔案都帶進來：首頁為了 `store` 下載整套離線草稿與丈量計算，為了 `rangeText` 下載整套概算。這類檔案有 30 多個。

## 規則
- **請求依「哪一頁第一眼用到」分檔**：

| 檔案 | 放什麼 |
|---|---|
| `api/client.ts`（`api`） | 首頁第一眼與待辦提醒會呼叫的 |
| `api/casePage.ts`（`casePageApi`） | 案件頁第一眼與 `casePrefetch.ts` 會呼叫的 |
| `api/share.ts`、`api/crewShare.ts` | 業主、師傅的分享頁（有 token 的） |
| `api/<領域>.ts`（`quotesApi`、`paymentsApi`…） | 其他頁面 |

- 錯誤、`errorMessage`、`request`、`prefetch` 一律從 `api/request.ts` 匯入；照片與檔案網址在 `api/fileUrls.ts`、`api/shareUrls.ts`、`api/exportUrls.ts`。
- 送出欄位：第一眼用到或設計師與分享頁都用到的在 `inputs.ts`，只有分享頁用到的在 `shareInputs.ts`，其餘在 `pageInputs.ts`。`frontend_contract_test.go` 四個檔案都檢查。
- **小工具不放在大的計算檔**：案件內的路徑與錨點放 `lib/casePlaces.ts`，日期文字放 `lib/dateText.ts`，讀寫裝置儲存放 `lib/deviceStore.ts`，對業主稱呼的 `toCaseClient` 放 `lib/myWords.ts`。首頁或案件頁第一眼只需要大檔的一小部分時，把那部分移到自己的檔案。
- 首頁與案件頁共用的待辦文字、數量與連結在 `lib/caseFocus.ts`；順序在 `lib/taskOrder.ts`；只有首頁用的清單組成留在 `lib/todayTasks.ts`。
- 整行只匯入型別時寫 `import type { X }`。寫成 `import { type X }` 時打包仍會載入那個檔案。
- 分享頁外框自成 `share` 檔；外框裡設計師頁面也用到的放 `anywhere` 檔。`SharePage.tsx` 與 `shareViews.ts` 不併進去，伺服器靠它們的清單找出該預載哪一種連結。

## 重大決策（已照建議處理）
- 呼叫的方法名稱不變，只換物件名稱（`api.updateQuote` → `quotesApi.updateQuote`）。分享頁的確認與回覆改成完整名稱，例如 `shareApi.confirmNeeds`。
- 不保留舊名稱的轉出。留著的話打包工具仍會把整份算進首頁。
- 不把延遲載入頁面的請求合成一檔：少 4～5 個檔案，但每頁多約 7 kB。
- 排程與選材分頁由伺服器一起預載（`caseTabSources`）。原本排在首頁共用檔的計算改由分頁自己下載，不預載的話直接開排程會慢約 90 ms。
- 上限：首頁 207 → 164 kB、案件頁 225 → 176 kB；入口維持 92 kB（89.7 kB 裡大多是 React 與路由器）。

## 量測
JS（gzip）；分享連結是第一次打開的全部檔案，壓縮等級不同，只比前後：

| | 之前 | 之後 | 檔數 |
|---|---|---|---|
| 入口 | 89.96 kB | 89.68 kB | 3 → 3 |
| 首頁 | 206.02 kB | 160.24 kB | 7 → 7 |
| 案件頁 | 221.95 kB | 172.69 kB | 7 → 7 |
| 業主報價連結 | 201.7 kB | 163.1 kB | 43 → 35 |
| 業主進度連結 | 231.8 kB | 199.3 kB | 57 → 56 |
| 師傅進場連結 | 226.7 kB | 194.9 kB | 54 → 54 |

115 個頁面、分頁與連結沒有一個變大。HTTP/2、延遲 150 ms、1.6 Mbps、CPU 慢 4 倍，直接開網址到內容出現，前後輪流各 7 次的中位數：

| 畫面 | 之前 → 之後 |
|---|---|
| 首頁 | 2232 → 2135 ms |
| 案件頁 | 2330 → 2122 ms |
| 帳務分頁 | 2824 → 2730 ms |
| 排程分頁 | 3438 → 3386 ms |
| 選材分頁 | 3316 → 3262 ms |
| 報價編輯 | 3507 → 3526 ms |
| 業主報價連結 | 2229 → 1970 ms |
| 師傅進場連結 | 2508 → 2312 ms |

設計師 26 個畫面與 17 種分享連結的手機截圖（390×844）前後逐像素相同。

## 風險
- 直接打開較重的分頁或編輯頁時，總量變小但小檔案變多（報價編輯 73 → 94 個）。HTTP/2 下時間相同；只支援 HTTP/1.1 的代理會變慢。
- 新功能只要讓首頁匯入一個大計算檔，下載量就會明顯跳高；大小檢查會擋下，處理方式見上面的規則。
- 沒有在真的手機上量過。
