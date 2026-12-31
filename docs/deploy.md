# 部署與維運

後端是單一執行檔，資料存在 PostgreSQL，照片存在 Google Cloud Storage（本機開發時存在資料夾）。本機開發指令見 [AGENTS.md](../AGENTS.md) 的 Commands 表；也可以用根目錄的 `Dockerfile` 建置映像：`docker build -t interior-design .`。

## 環境變數

| 環境變數 | 預設 | 說明 |
|----------|------|------|
| `DATABASE_URL` | （必填） | PostgreSQL 連線字串 |
| `DESIGNER_PASSWORD` | （無） | 設計師登入密碼，沒設定就無法登入 |
| `PHOTO_BUCKET` | （無） | Cloud Storage bucket 名稱；沒設定時照片存在 `DATA_DIR/uploads` |
| `DATA_DIR` | `./data` | 本機照片資料夾的上層目錄 |
| `ADDR` / `PORT` | `:8080` | 監聽位址（Cloud Run 會自動給 `PORT`） |
| `COOKIE_SECURE` | `false` | 走 HTTPS 時設為 `true` |
| `STATIC_DIR` | （無） | 指向 `frontend/dist`，由後端直接提供前端頁面（壓縮、快取與 `modulepreload` 見 [architecture.md](architecture.md)） |
| `GEMINI_API_KEY` | （無） | Google Gemini API 金鑰（免費層）；有設定時 LINE 對話整理優先用 Gemini |
| `ANTHROPIC_API_KEY` | （無） | Claude API 金鑰。AI 檢查圖面只用它，沒設就不顯示該功能；LINE 對話整理在沒設 Gemini 時才用它，兩個都沒設時只依時間列出訊息 |
| `DRAWING_REVIEW_MODEL` | `claude-opus-5-6` | AI 檢查圖面用的模型 |
| `DIGEST_MODEL` | Gemini：`gemini-3.5-flash-lite`；Claude：`claude-haiku-5-5` | LINE 對話整理用的模型 |
| `PHOTO_PREFIX` | （無） | 照片物件名稱前綴；測試站用 `dev/`，和正式照片分開 |
| `SITE_LABEL` | （無） | 有設定時每頁頂端顯示提示條、分頁標題加上標記（測試站用「測試站」） |
| `OFFLINE_APP` | （開啟） | 離線功能的 kill switch（緊急關閉）：設成 `off` 會移除手機上的 Service Worker，見「離線開啟的 kill switch」 |
| `JOB_TOKEN` | （無） | 每日排程呼叫 `/api/jobs/daily-digest`、`/api/jobs/daily-backup` 用的密語；沒設定時排程 API 關閉 |

## 正式站（免費方案）

| 部分 | 服務 | 免費額度 |
|------|------|----------|
| 網站與 API | Google Cloud Run（`us-central1`） | 每月 200 萬次請求、18 萬 vCPU 秒，閒置時不計費 |
| 資料庫 | [Neon](https://neon.com) PostgreSQL（AWS US East 2） | 每個專案 1GB、每月 100 CU 小時，免綁卡 |
| 照片 | Google Cloud Storage（`us-central1`） | 5GB |
| 映像檔 | Artifact Registry（`us-central1`） | 0.5GB，只保留最新 3 版；標籤是部署的那個 commit 前 12 碼 |

全部放在美國機房是為了吃免費額度，從台灣連線每次操作大約多 0.2 秒。Google Cloud 一定要綁卡才能開通，正常用量不會產生費用，建議設定預算提醒。Cloud Run 閒置時會關機，隔一段時間第一次打開會慢 1～2 秒。

## 分支、CI 與 repo 保護

| 項目 | 做法 |
|------|------|
| 功能變更 | 各自的分支 → PR 到 `develop` → CI 通過後由 AI 合併 → `deploy-dev.yml` 自動部署測試站 |
| 上線 | 說「上線」「發布」，AI 從 `develop` 切暫時分支 `release/<日期>` 開 PR 到 `main`（已合併的來源分支會自動刪除，所以不用 `develop`）；CI 通過後由 AI 用 merge commit 合併（不要 squash），有需要你先做的事才會停下來等你。`main` 的 CI 通過後 `deploy.yml` 自動部署，也可在 Actions → Deploy → Run workflow 手動執行（Branch 要改選 `main`，選到別的分支會失敗、不會部署）；secrets 沒設齊時跳過部署 |
| CI | repo 自 2026-12-11 公開，Actions 免費。每個 PR 都跑完整 CI（後端測試 `backend-test` 分三份、檢查 `backend-lint`，PR 到 `main` 時再加升級演練 `backend-upgrade`，由 `backend` 彙總；端對端 `e2e-test` 分四份：`main` 兩份、`studio-global`、WebKit，由 `e2e` 彙總；彙總的任一份失敗它就失敗。Go 編譯與瀏覽器快取由 `warm-cache.yml` 準備。另有前端、漏洞掃描、`workflows`（actionlint、zizmor、Dependabot schema）、Docker 建置），只改文件的 PR 不跑；合併進 `main` 後只再跑後端與前端 |
| 套件更新 | Dependabot 每週一 08:00（台北）對 `develop` 開分類合併的 PR（Go、npm、Docker 映像、Actions），新版本冷卻 7 天。小版本更新在檢查全綠後由 `ci.yml` 的 `dependabot-merge` 自動合併並部署測試站；大版本、Actions 更新和檢查失敗的留給 AI 看過再處理，每週研究排程（週一 08:47）會順便清掉。Go 小版本與 Node 大版本要連同 `go.mod`、`ci.yml`、golangci-lint 手動升級，後端測試 `internal/repocheck` 會擋下版本不一致 |
| Ruleset `protect-develop` | 禁止刪除 `develop`、禁止 force push |
| Ruleset `protect-main` | 禁止刪除與 force push；只能透過 PR 合併，且 `backend`、`frontend` 檢查要通過 |
| Fork PR | 外部人士從 fork 開的 PR 要你核准後才會跑 Actions |
| 安全掃描 | CodeQL、Secret scanning、Dependabot alerts 已開啟；警示由 AI 當成待修問題處理。`.gitignore` 排除 `data/`、`.env`、本機資料庫檔、匯出的 zip 與 CSV |

## 上線前的升級演練（`backend/cmd/rehearse`）

PR 到 `main` 時由 CI 自動執行：正式版建資料後，反覆升級與 rollback 並寫入，每一步比對回應，最後用新版還原正式版的備份。沒過就不能合併。規則見[計畫](plans/2026-12-26-upgrade-rehearsal.md)。

- 本機執行（約 1～2 分鐘，只接受本機的 PostgreSQL，用完會刪掉自己建的資料庫）：`cd backend && TEST_DATABASE_URL=<本機 postgres> go run ./cmd/rehearse`。預設拿 `origin/main` 和目前的程式比；`-old`、`-new` 可改成其他 ref 或原始碼資料夾。上線前先 `git fetch origin main`。
- 除了新增欄位，任何回應差異（少欄位、值不同、筆數不同）都會列出來。故意改的就在 `backend/cmd/rehearse/expected.go` 加一條，寫明正式版的 commit、欄位和原因；正式版換了以後自動失效，刪掉即可。

## 記憶體上限

`Dockerfile` 的 `GOMEMLIMIT` 是 Cloud Run `--memory`（256Mi）的 80%，兩個部署 workflow 改記憶體時要一起改，`repocheck` 會檢查。

## 第一次上線（只做一次）

1. **Neon**：到 [neon.com](https://console.neon.tech/signup) 註冊，建立專案（Region 選 AWS US East 2 (Ohio)，Postgres 版本用預設），在 Connect 視窗複製連線字串（`postgresql://...?sslmode=require`）。
2. **Google Cloud**：到 [console.cloud.google.com](https://console.cloud.google.com) 建立新專案並綁定帳單帳戶（Billing），記下專案 ID。
3. 在 Google Cloud 控制台右上角開啟 Cloud Shell，把第一行的專案 ID 換成自己的，整段貼上執行：

   ```bash
   export PROJECT_ID=你的專案ID
   gcloud config set project "$PROJECT_ID"
   gcloud services enable run.googleapis.com artifactregistry.googleapis.com iam.googleapis.com storage.googleapis.com
   gcloud artifacts repositories create app --repository-format=docker --location=us-central1
   printf '%s' '[{"name":"keep-recent","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":3}},{"name":"delete-old","action":{"type":"Delete"},"condition":{"tagState":"any"}}]' > policy.json
   gcloud artifacts repositories set-cleanup-policies app --location=us-central1 --policy=policy.json --no-dry-run
   gcloud storage buckets create "gs://$PROJECT_ID-photos" --location=us-central1 --uniform-bucket-level-access --public-access-prevention
   gcloud iam service-accounts create app-runtime --display-name="Interior design app"
   gcloud iam service-accounts create github-deploy --display-name="GitHub deploy"
   gcloud storage buckets add-iam-policy-binding "gs://$PROJECT_ID-photos" --member="serviceAccount:app-runtime@$PROJECT_ID.iam.gserviceaccount.com" --role=roles/storage.objectAdmin
   for role in roles/run.admin roles/artifactregistry.writer; do
     gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:github-deploy@$PROJECT_ID.iam.gserviceaccount.com" --role="$role" --condition=None
   done
   gcloud iam service-accounts add-iam-policy-binding "app-runtime@$PROJECT_ID.iam.gserviceaccount.com" --member="serviceAccount:github-deploy@$PROJECT_ID.iam.gserviceaccount.com" --role=roles/iam.serviceAccountUser
   gcloud iam service-accounts keys create key.json --iam-account="github-deploy@$PROJECT_ID.iam.gserviceaccount.com"
   base64 -w0 key.json; echo
   rm key.json
   ```

4. 到 GitHub repo 的 Settings → Secrets and variables → Actions，新增四個 repository secret：
   - `GCP_PROJECT_ID`：專案 ID
   - `GCP_SA_KEY`：上一步最後印出的那一長串英數字（一整行，從頭複製到尾，不要包含指令提示字元）
   - `DATABASE_URL`：Neon 的連線字串
   - `DESIGNER_PASSWORD`：設計師登入密碼（建議 12 字以上）
5. 到 Actions → Deploy → Run workflow（Branch 改選 `main`），跑完後在該次執行的 Summary 會看到網址（`https://interior-design-....run.app`）。

要改密碼：更新 `DESIGNER_PASSWORD` secret，再手動執行一次 Deploy（Branch 選 `main`）。

要重新產生部署金鑰（例如 `GCP_SA_KEY` 貼錯）：在 Cloud Shell 執行下面三行，把印出的一整行貼到 `GCP_SA_KEY`。

```bash
gcloud iam service-accounts keys create key.json --iam-account="github-deploy@$(gcloud config get-value project).iam.gserviceaccount.com"
base64 -w0 key.json; echo
rm key.json
```

## 備份與還原

資料庫：Neon 免費方案可還原到 1 天內任一時間點；要自己留一份，可在電腦上執行 `pg_dump "<DATABASE_URL>" > backup.sql`。照片在 Cloud Storage，可用 `gcloud storage cp -r gs://<專案ID>-photos ./photos` 下載。

### 每日自動備份

- 內容和「下載全部資料備份」相同，gzip 壓縮後存到照片的儲存空間（`PHOTO_BUCKET`，沒設時 `DATA_DIR/uploads`）的 `backups/interior-design-backup-YYYYMMDD-HHMMSS.json.gz`（台灣時間；同一天重跑時先存好新的一份，再刪掉當天舊的，失敗時舊的還在），每次執行後刪除 30 天以前的檔案。照片、文件、分享連結的網址都讀不到 `backups/` 底下的檔案；只有登入後在「工作室資料 › 備份」按「下載最近的自動備份」能下載。
- 備份成功後接著清理分享連結上傳、7 天以上還沒附到任何紀錄的照片（業主、師傅、轉帳截圖、需求單照片；設計師自己上傳的不動），檔案和資料列一起刪；檔案刪不掉時保留資料列，隔天再試。每次最多各 500 張，結果寫在回應的 `shareUploads` 與結構化 log `share_upload_cleanup`（失敗為 `share_upload_cleanup_failed`）。
- 最後重試還沒刪掉的檔案（`pending_file_deletions`，例如刪案時儲存空間沒回應），每次最多 3000 個；結果在回應的 `fileDeletions`（`deleted`、`waiting`）與 log `file_deletion`，還有沒刪掉的為 `WARNING`。這張表也在備份裡：還原後會接著刪，裡面只有已刪資料的檔案。
- 觸發：`POST /api/jobs/daily-digest`（LINE 每日整理的排程）會先做備份；沒有設定那個排程的話，另建一個只呼叫 `POST /api/jobs/daily-backup` 的排程（同樣帶 `X-Job-Token`）。設定方式：照「LINE 對話每日整理」第 2～4 步設定 `JOB_TOKEN` 與排程（不用申請 AI 金鑰）；只要備份的話，第 4 步的工作名稱改 `daily-backup`、`--uri` 改 `$URL/api/jobs/daily-backup`、`--attempt-deadline` 改 `300s`。
- 用量：50 個案件一份約 0.2～2 MB，30 份約 6～60 MB，遠低於 Cloud Storage 免費額度。
- 失敗警示：每次失敗都記下時間與錯誤摘要（`auto_backup_failures`，只留最近一次，網址中的帳密會遮掉），並寫一行 `severity=ERROR`、`event=auto_backup_failed` 的結構化 log，可在 Cloud Logging 用 `jsonPayload.event="auto_backup_failed"` 篩選或建立通知。自動備份成功過之後，若台灣日期已 2 天沒有成功（例如排程被停掉）或最近一次執行失敗，首頁會顯示「自動備份已經 N 天沒有成功」警示並連到「工作室資料」，該頁顯示最近一次失敗的原因；從沒設定排程的安裝不會被提醒。
- 自動備份檔可直接還原：`go run ./cmd/restore --dry-run interior-design-backup-YYYYMMDD-HHMMSS.json.gz`（還原工具會自動解壓縮）。

### 從備份還原（`backend/cmd/restore`）

- 備份涵蓋：`tables` 區塊是資料庫每張資料表的完整內容（含 id、分享連結 token、簽名圖與工作室標誌），另附給人看的整理版（工作室、項目庫、各案件）。不含：登入狀態（`sessions`）、登入失敗紀錄（`login_failures`）、自動備份清單與失敗紀錄（`auto_backups`、`auto_backup_failures`），以及照片與文件「檔案本身」；照片／文件只有紀錄，檔案要另外保留 bucket 或 `DATA_DIR/uploads`（用同一個 `PHOTO_BUCKET`／`PHOTO_PREFIX` 就能接回）。
- 只能還原到空白資料庫（已有任何資料就拒絕，預設的日誌常用片語除外），整個還原在同一個交易內，完成後把 id 序號接續到最大值。
- 先檢查：`cd backend && go run ./cmd/restore --dry-run backup.json`（沒設 `DATABASE_URL` 只檢查檔案；有設則在交易內試還原後復原）。
- 還原：`DATABASE_URL=<新的空白資料庫> go run ./cmd/restore backup.json`，結束會列出各資料表筆數。舊版備份檔（沒有 `tables`）無法還原，請重新下載。

## 測試站（`develop`）

第二個 Cloud Run 服務 `interior-design-dev`，跑 `develop` 最新的版本，每頁頂端有橘色「測試站」提示條。

| 部分 | 和正式站的差別 |
|------|----------------|
| 資料庫 | 同一個 Neon 專案裡另開的資料庫（`DEV_DATABASE_URL`），共用運算額度，不會碰到正式資料；`DEV_DATABASE_URL` 和正式站的 `DATABASE_URL` 相同時拒絕部署 |
| 照片 | 同一個 bucket 的 `dev/` 資料夾 |
| 映像檔 | Artifact Registry 的 `server-dev`，和正式站一樣只留最新 3 版 |
| 登入密碼 | 預設和正式站相同；想分開就另設 `DEV_DESIGNER_PASSWORD` |
| AI | 和正式站同一組 `GEMINI_API_KEY`、`ANTHROPIC_API_KEY`（共用額度），不帶排程密語 |

設定（只做一次，正式站設定好之後）：

1. 到 [Neon 控制台](https://console.neon.tech) → 你的專案 → Branches → 主分支（`main` / `production`）→ Roles & Databases 分頁 → Add database，名稱填 `interior_dev`，Owner 選預設角色（`neondb_owner`）。
2. 按右上 Connect，Database 下拉選 `interior_dev`，複製連線字串（結尾應該是 `/interior_dev?sslmode=require...`）。
3. 到 GitHub repo 的 Settings → Secrets and variables → Actions，新增 repository secret `DEV_DATABASE_URL`，貼上第 2 步的字串。
4. 到 Actions → Deploy dev → Run workflow（Branch 選 `develop`），或等下一次 `develop` 有新 commit。跑完在該次執行的 Summary 看網址（`https://interior-design-dev-....run.app`）。

資料表會在第一次啟動時自動建立，測試站一開始是空的。沒設 `DEV_DATABASE_URL` 時跳過部署。

## LINE 對話每日整理（選用）

LINE 沒有 API 能讀個人帳號的私訊，所以要由設計師把對話匯入：聊天室右上角選單 →「其他設定」→「傳送聊天記錄」存成 `.txt`，到案件「工地」分頁的「施工日誌」→「LINE 對話整理」匯入。匯入是冪等的，可以整份重匯。單次上限 10 MB，UTF-8 或 UTF-16 的 `.txt` 都可以。

1. 申請 AI 金鑰（選用，沒設定也能用，只是不會有 AI 重點整理）：
   - 免費（預設建議）：到 [Google AI Studio](https://aistudio.google.com/apikey) 用 Google 帳號登入，按「Create API key」，不要綁帳單就會維持免費層。免費層每天的次數足夠每個案件每天整理一次。注意：免費層送出的內容可能被 Google 用來改進產品，業主與工班的對話會被看到；介意的話改用下面的 Claude，或之後在 AI Studio 綁帳單改成付費層。
   - 付費：到 [Claude Console](https://platform.claude.com/) 儲值並建立 API key。預設的 Claude Haiku 5.5 每個案件每天約 US$0.002，5 個施工中案件每月約 US$0.3，內容不會被拿去訓練。Max、Ultra、Team 方案每月附 API 額度（[說明](https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans)），Free 與 Pro 沒有。
   - 模型名稱會隨 Google、Anthropic 更新而變動；整理失敗且錯誤是找不到模型時，到 GitHub repo 的 Settings → Secrets and variables → Actions → Variables 新增 `DIGEST_MODEL` 指定新的模型名稱（Gemini 可在 AI Studio 的模型清單查到）。
2. 到 GitHub repo 的 Settings → Secrets and variables → Actions，新增 repository secret：
   - `GEMINI_API_KEY` 或 `ANTHROPIC_API_KEY`：上一步的金鑰（兩個都設時用 Gemini）
   - `JOB_TOKEN`：自己設一串 32 字以上的隨機英數字（可在 Cloud Shell 執行 `openssl rand -hex 24` 產生）
3. 到 Actions → Deploy → Run workflow（Branch 選 `main`）重新部署。
4. 在 Cloud Shell 建立每天早上 7 點（台灣時間）的排程（Cloud Scheduler 每個帳單帳戶每月 3 個工作免費）。把 `JOB_TOKEN` 換成第 2 步的值：

   ```bash
   export JOB_TOKEN=第2步的值
   PROJECT_ID=$(gcloud config get-value project)
   gcloud services enable cloudscheduler.googleapis.com
   URL=$(gcloud run services describe interior-design --region us-central1 --format 'value(status.url)')
   gcloud scheduler jobs create http line-daily-digest \
     --location=us-central1 \
     --schedule="0 7 * * *" --time-zone="Asia/Taipei" \
     --uri="$URL/api/jobs/daily-digest" --http-method=POST \
     --headers="X-Job-Token=$JOB_TOKEN" \
     --attempt-deadline=900s
   gcloud scheduler jobs run line-daily-digest --location=us-central1
   ```

   最後一行會立刻試跑一次；到 Cloud Scheduler 頁面看到「成功」就完成了。之後改了 `JOB_TOKEN`，要用 `gcloud scheduler jobs update http line-daily-digest --location=us-central1 --update-headers="X-Job-Token=新的值"` 同步更新。

## AI 檢查圖面（選用）

1. 在 [Claude Console](https://platform.claude.com/) 建立 API key，存成 repository secret `ANTHROPIC_API_KEY`（設定位置同上一節）。
2. 測試站：Actions → Deploy dev → Run workflow；正式站：Actions → Deploy → Run workflow（Branch 選 `main`）。之後案件「工地 → 圖面」的圖面檔會出現「AI 檢查這張圖」。

- 費用：每檢查一次才計費，依 Opus 5.6 定價（每百萬 token 輸入 US$4、輸出 US$20）估計一張圖約 US$0.05～0.2，頁數多的 PDF 更高。額度用完時 API 會停，畫面會說明原因，其他功能不受影響。
- 送出的內容、遮蔽規則與限制見[計畫](plans/2026-12-22-drawing-ai-review.md)。Opus 5.6 會保留請求內容 30 天，預設不用於訓練。
- 準確度：2026-12-22 用 3 份自製範例圖實測過一次，14 個預埋問題都有抓到。

## 每年更新國定假日資料

國定假日是寫死在 `backend/internal/domain/holidays_tw.go` 的靜態資料（目前到 2027 年）；前端沒有自己的副本，可施工日一律由後端算好隨 API 回傳。資料過期時，`domain` 的 `TestHolidayDataIsCurrentToday` 會失敗（台北時間：一定要有今年的資料，7 月 1 日起也要有明年的，留半年補），訊息會指到這一節。資料用完的年份，案件日期若超過資料年，國定假日視為未知（不排除），案件表單的「國定假日不施工」下方會提示「國定假日資料只到 YYYY 年」。

每年 6 月前後行政院人事行政總處公布下一年度的辦公日曆表（含補假、調整放假），照下列步驟更新：

1. 到人事行政總處「政府行政機關辦公日曆表」取得下一年度全部放假日（國定假日、補假、春節連假；週六週日本身不用列，案件的「不施工星期」另外處理）。
2. 在 `holidays_tw.go` 的 `taiwanHolidays` 末尾照日期排序補上 `{"YYYY-MM-DD", "名稱"}`，補假名稱用「○○補假」。
3. 在 `domain/workdays_test.go` 的 `TestTaiwanHolidaysIncludeMakeUpDaysOff` 補幾筆下一年的補假對照，跟官方日曆核對。
4. 本機執行 `cd backend && go test ./internal/domain/`，通過後照一般流程開 PR 進 `develop`。
5. 把本節的「目前到 YYYY 年」改成新年份。

已存案件的可施工日是即時依這份資料計算，更新後不用搬資料；已排好的完工日不會自動改，需要的話請設計師在案件頁重新調整。

## 離線開啟的 kill switch

設計師的手機會裝一支 Service Worker（`/sw.js`），沒網路也能打開 App（規則見 [open-offline](plans/2026-12-24-open-offline.md)）。

- **關掉它**：在 Cloud Run 服務加環境變數 `OFFLINE_APP=off`。設計師下次打開、切回 App 或恢復連線時，Service Worker 與它存的資料會在幾秒內移除，之後要連線才能打開；還沒送出的草稿與照片不受影響。Deploy 會整組覆寫環境變數，要長期關閉就同時改 `deploy.yml` 的 `env_vars`。
- **再打開**：拿掉這個變數，下次打開會重新安裝。
- **退回沒有 `/sw.js` 的舊版**：不用做任何事。連線時一律拿伺服器上的版本，手機留著的那支只在沒網路時出現。要連它也移除，部署有這個開關的版本並設成 `off`。

## 查錯誤日誌

後端日誌是 Cloud Logging 能直接解析的 JSON（`severity`、`message`、`httpRequest`）。只記錄 5xx 錯誤（含錯誤原因與 panic 堆疊）、超過 2 秒的慢請求、每次呼叫 Claude 的 token 用量（`message="claude usage"`，附功能、模型與輸入輸出數），以及單一請求跑超過 100 次 SQL 查詢的請求（`message="many queries"`，附查詢次數與路由樣式如 `GET /api/cases/{id}/export`，用來及早發現 N+1；完整備份 `GET /api/export` 與每日自動備份門檻是 300 次，案件內容每 25 案重複同一組查詢，只算第一批），正常請求不記錄；網址中的分享連結 token、行事曆私密網址會換成 `***`，查詢字串與請求內容一律不記錄。手機或瀏覽器上的畫面錯誤會送到 `POST /api/client-errors`，記成 `message="client error"`（每個 IP 每分鐘最多 5 筆、每頁最多 5 筆）。

在 Cloud Shell 查最近一天的錯誤：

```bash
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="interior-design" AND severity>=WARNING' --freshness=1d --limit=50
```

啟動失敗且日誌有 `apply schema`：新版沒有開始服務，舊版照常；重新部署會從沒做完的地方接著做。
