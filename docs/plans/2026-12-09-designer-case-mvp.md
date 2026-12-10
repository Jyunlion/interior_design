# 設計師案件管理 MVP

- 日期：2026-12-09
- 狀態：完成（PR #3；擁有者授權本專案開發直接執行，設計判斷依研究結論決定）
- 後續：資料庫已由 SQLite 改為 PostgreSQL、照片改存 Cloud Storage，見 [免費雲端部署](2026-12-10-free-cloud-deploy.md)。本文提到 SQLite 的部分保留為當時的決策紀錄。

## 目標

讓一位室內設計師用手機管理裝修案件，取代手寫報價與散落在 LINE 私訊裡的口頭同意。重點是「誰在什麼時候同意了什麼」要留下紀錄，對應研究中最常見的三種糾紛：追加減、付款、驗收。

研究文件：https://claude.ai/artifact/4ZfgYZWpAUc7pWCD5u1cq5

## 範圍

- 包含：設計師登入、案件、項目庫、報價（版本化）、變更單（追加減）、請款節點、施工日誌與照片、分享連結（業主確認報價、簽認變更單、查看請款與進度）。
- 不包含：LINE 官方帳號與機器人、PDF 匯出（改用分享頁 + 瀏覽器列印）、驗收缺失、保固、工班排程、多使用者。

## 文件整理

- AGENTS.md、README 已由 PR 1 補完，本計畫沿用其中的 Project rules，無需再改。

## 假設

- 只有一個設計師帳號，密碼由環境變數 `DESIGNER_PASSWORD` 設定。
- 資料庫用 SQLite（`modernc.org/sqlite`，純 Go、免 cgo），檔案放在 `DATA_DIR`（預設 `./data`），照片存在 `DATA_DIR/uploads`。單人使用量很小，SQLite 足夠且部署最簡單。
- 業主與師傅不註冊、不登入，只開分享連結；連結是 32 bytes 亂數 token，可撤銷。
- 金額一律是整數新台幣。數量可有小數（例如 2.5 坪），以「千分之一」整數儲存（`quantity_milli`），小計 = 四捨五入(quantity_milli × unit_price / 1000)。
- 付款預設節點參考內政部定型化契約草案：開工前 20%、完成 1/3 20%、完成 2/3 20%、完工 20%、驗收 15%、保固金 5%，設計師可改。
- 追加減提醒門檻 20%（草案：超出初估上限 20% 需業主同意）。
- 請款後 7 日未付視為逾期（草案：付款期限不得少於 7 日）。

## 設計

### 狀態與不可變規則

- 報價：`draft` → `sent`（已產生分享連結）→ `confirmed`（業主確認）。`confirmed` 後不可修改；要改就「建立新版本」，複製成 `draft`，版本號 +1。同一案件同時只能有一份 `draft` 或 `sent`。
- 變更單：`draft` → `sent` → `approved` / `rejected`。只有 `draft` 可編輯；`approved` 後鎖定。
- 業主確認時記錄：輸入的姓名、時間、IP、User-Agent，以及當下的總金額。
- 案件合約金額 = 最新 `confirmed` 報價總額 + 已核准變更單淨額。
- 追加減比例 = 已核准 + 待簽變更單淨額 ÷ 最新確認報價總額，超過 20% 顯示警示。
- 請款節點狀態：`pending` → `requested`（已請款，記錄時間）→ `paid`（記錄實收金額與日期）；`requested` 超過 7 天未付即為逾期（計算值，不存）。
- 施工日誌若勾選「隱蔽工程」（水電配管、防水等封板前），至少要有 1 張照片才能儲存。

### API 合約（全部 JSON，前綴 `/api`）

設計師端（需登入 cookie）：

| 方法 | 路徑 | 說明 |
|---|---|---|
| POST | `/auth/login` | `{password}` → 設定 session cookie |
| POST | `/auth/logout` | 清除 session |
| GET | `/auth/me` | `{authenticated}` |
| GET/POST | `/cases` | 列表／建立 `{name, clientName, clientPhone, address, areaPing, needsPermit, notes}` |
| GET/PUT | `/cases/{id}` | 取得（含摘要：合約金額、追加減比例、已收款、逾期數）／更新 |
| GET/POST | `/catalog` | 項目庫列表（`?q=` 搜尋，依使用次數排序）／新增 |
| PUT/DELETE | `/catalog/{id}` | 更新／刪除 |
| GET/POST | `/cases/{id}/quotes` | 列出版本／建立 draft（或由最新確認版複製新版本） |
| GET/PUT | `/quotes/{id}` | 取得／更新 draft 的項目 `{items:[{trade,name,unit,quantityMilli,unitPrice,brandModel,note}]}` |
| POST | `/quotes/{id}/send` | draft → sent，回傳分享連結 |
| GET/POST | `/cases/{id}/change-orders` | 列表／建立 |
| GET/PUT | `/change-orders/{id}` | 取得／更新 draft |
| POST | `/change-orders/{id}/send` | draft → sent，回傳分享連結 |
| GET/PUT | `/cases/{id}/payments` | 取得／整批設定請款節點 `{milestones:[{name, amount, position}]}` |
| POST | `/payments/{id}/request` | 請款，回傳請款分享連結 |
| POST | `/payments/{id}/paid` | `{paidAmount, paidOn}` |
| GET/POST | `/cases/{id}/site-logs` | 列表／建立 `{logDate, summary, concealedWork, photoIds}` |
| POST | `/cases/{id}/photos` | multipart 上傳照片 → `{id}` |
| GET | `/photos/{id}` | 取得照片檔 |
| POST | `/cases/{id}/progress-link` | 產生（或取回）施工進度分享連結 |
| DELETE | `/share-links/{token}` | 撤銷連結 |

業主端（不需登入，憑 token）：

| 方法 | 路徑 | 說明 |
|---|---|---|
| GET | `/share/{token}` | 依連結種類回傳報價／變更單／請款／進度內容 |
| POST | `/share/{token}/confirm` | `{name}`：確認報價或同意變更單 |
| POST | `/share/{token}/reject` | `{name, reason}`：退回變更單 |
| GET | `/share/{token}/photos/{id}` | 連結範圍內的照片 |

錯誤格式：`{"error": "<code>", "message": "<zh-TW 說明>"}`。

### 前端畫面（手機優先）

- `/login`、`/`（案件列表）、`/cases/new`、`/cases/:id`（摘要 + 分頁：報價、變更單、請款、日誌）
- `/quotes/:id` 報價編輯：依工種分組、從項目庫一鍵加入、數量與單價快速輸入、底部固定總額。
- `/change-orders/:id`、`/cases/:id/site-logs/new`、`/catalog`
- `/s/:token` 業主分享頁：唯讀內容 + 「我確認」按鈕（輸入姓名），可列印。
- 分享：產生連結後提供「分享到 LINE」（手機用 Web Share API，桌機複製文字），附上預先寫好的訊息文字。
- 路由用 `react-router`。

### 後端結構

- `internal/store`：SQLite 連線、內嵌 migration、各資料表的存取函式。
- `internal/domain`：金額計算、狀態轉換規則（純函式，好測）。
- `internal/httpapi`：路由、驗證中介層、handler。

## 步驟

1. [x] 後端：store 與 migration、domain 計算、登入 — `backend/internal/store`、`backend/internal/domain`、`backend/internal/httpapi/auth.go`
2. [x] 後端：案件、項目庫、報價 API 與測試
3. [x] 後端：變更單、請款、施工日誌、照片、分享連結 API 與測試
4. [x] 前端：API client、路由、登入、案件列表與詳情
5. [x] 前端：報價編輯與項目庫、變更單、請款、日誌畫面
6. [x] 前端：業主分享頁
7. [x] README 與 AGENTS.md Commands 補上環境變數

## 驗證方式

- 測試：domain 單元測試（金額、比例、狀態轉換）；httpapi 以 `httptest` + 暫存 SQLite 跑完整流程（建立案件 → 報價 → 送出 → 業主確認 → 變更單 → 請款 → 日誌）；前端 vitest 測主要元件。
- 指令：AGENTS.md Commands 表的 test、lint、typecheck、build。

## 風險

- 分享連結外流即可被他人確認：以亂數 token + 可撤銷 + 記錄 IP/UA 緩解，v1 不做簡訊驗證。
- SQLite 單檔備份需自行處理，README 註明備份方式。
- 定型化契約草案尚未公告，預設比例之後可能要調整。

## 實作結果與偏離計畫之處

- 額外新增 `POST /quotes/{id}/withdraw`、`POST /change-orders/{id}/withdraw`：已送出但業主未確認時可撤回修改，舊連結同時失效。
- 「傳到 LINE」使用 LINE 官方文件的 URL scheme `https://line.me/R/share?text=`，手機上會開啟 LINE 選擇聊天對象，不需要官方帳號。
- 後端可用 `STATIC_DIR` 直接提供前端 build，部署只需一個執行檔。
- `modernc.org/sqlite` 固定在 v1.40.1：較新版本要求 Go 1.26，會讓 golangci-lint（以 Go 1.25 建置）無法執行。
- 項目庫在報價或變更單「送出」時自動學習（同工種、名稱、單位、規格視為同一項，單價更新為最新、使用次數 +1）。
- 進度連結只開放施工日誌照片；變更單照片只在該變更單的連結可看。
- 已知限制：付款節點一旦開始請款就不能整批修改；之後核准的變更單金額不會自動加到既有節點，需在最後一期另行請款或於第二階段補「追加款節點」。
