# 室內設計案件工具

給單一室內設計師使用的手機優先網頁工具，把案件、報價、變更單、請款和施工日誌集中管理。與業主、師傅的溝通仍在 LINE 一對一私訊，工具負責產生確認連結與訊息，設計師直接貼到私訊即可。

## 為什麼做

- 報價原本手寫，追加減與請款容易對不上
- 業主、師傅分散在各自的 LINE 私訊，沒有群組，確認紀錄不好找
- 第一版不開 LINE 官方帳號（官方帳號讀不到私訊，還得請業主和師傅加好友）

## 功能規劃

| 階段 | 功能 | 說明 |
|------|------|------|
| 第一版 | 案件 | 業主、地址、坪數、是否需室內裝修許可、合約與收款摘要；可封存（隱藏、可還原），封存後才能永久刪除 |
| 第一版 | 手機報價與項目庫 | 常用工項與單價存成項目庫，現場用手機快速出報價，業主用連結確認 |
| 第一版 | 變更單 | 追加減項目與金額，業主用連結簽認，確認後不可修改 |
| 第一版 | 請款 | 依合約分期請款、記錄收款 |
| 第一版 | 施工日誌 | 每日照片與進度，可產生給業主看的進度連結 |
| 第二階段 | 驗收、保固提醒、工班排程、LINE 官方帳號 | 視第一版使用狀況再決定 |

研究背景（台灣與國外設計師流程、法規、常見糾紛、LINE 能力、競品）：[設計師流程研究文件](https://claude.ai/artifact/4ZfgYZWpAUc7pWCD5u1cq5)

## 技術架構

| 部分 | 技術 | 目錄 |
|------|------|------|
| 後端 | Go，HTTP/JSON API | `backend/` |
| 前端 | React + TypeScript + Vite | `frontend/` |
| 實作計畫 | Markdown | `docs/plans/` |

安裝、執行、測試等指令見 [AGENTS.md](AGENTS.md) 的 Commands 表。

## 部署與設定

後端是單一執行檔，資料存在 PostgreSQL，照片存在 Google Cloud Storage（本機開發時存在資料夾）。

| 環境變數 | 預設 | 說明 |
|----------|------|------|
| `DATABASE_URL` | （必填） | PostgreSQL 連線字串 |
| `DESIGNER_PASSWORD` | （無） | 設計師登入密碼，沒設定就無法登入 |
| `PHOTO_BUCKET` | （無） | Cloud Storage bucket 名稱；沒設定時照片存在 `DATA_DIR/uploads` |
| `DATA_DIR` | `./data` | 本機照片資料夾的上層目錄 |
| `ADDR` / `PORT` | `:8080` | 監聽位址（Cloud Run 會自動給 `PORT`） |
| `COOKIE_SECURE` | `false` | 走 HTTPS 時設為 `true` |
| `STATIC_DIR` | （無） | 指向 `frontend/dist`，由後端直接提供前端頁面 |

本機開發指令見 [AGENTS.md](AGENTS.md)。也可以用根目錄的 `Dockerfile` 建置映像：`docker build -t interior-design .`。

### 正式上線（免費方案）

| 部分 | 服務 | 免費額度 |
|------|------|----------|
| 網站與 API | Google Cloud Run（`us-central1`） | 每月 200 萬次請求、18 萬 vCPU 秒，閒置時不計費 |
| 資料庫 | [Neon](https://neon.com) PostgreSQL（AWS US East 2） | 每個專案 1GB、每月 100 CU 小時，免綁卡 |
| 照片 | Google Cloud Storage（`us-central1`） | 5GB |
| 映像檔 | Artifact Registry（`us-central1`） | 0.5GB，只保留最新 3 版 |

全部放在美國機房是為了吃免費額度，從台灣連線每次操作大約多 0.2 秒。Google Cloud 一定要綁卡才能開通，正常用量不會產生費用，建議設定預算提醒。Cloud Run 閒置時會關機，隔一段時間第一次打開會慢 1～2 秒。

`main` 有新 commit 且 CI 通過後，`.github/workflows/deploy.yml` 會自動部署；也可以在 Actions → Deploy → Run workflow 手動執行。GitHub secrets 沒設齊時會自動跳過部署。

第一次上線的設定（只做一次）：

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
5. 到 Actions → Deploy → Run workflow，跑完後在該次執行的 Summary 會看到網址（`https://interior-design-....run.app`）。

要改密碼：更新 `DESIGNER_PASSWORD` secret，再手動執行一次 Deploy。

要重新產生部署金鑰（例如 `GCP_SA_KEY` 貼錯）：在 Cloud Shell 執行下面三行，把印出的一整行貼到 `GCP_SA_KEY`。

```bash
gcloud iam service-accounts keys create key.json --iam-account="github-deploy@$(gcloud config get-value project).iam.gserviceaccount.com"
base64 -w0 key.json; echo
rm key.json
```

備份：Neon 免費方案可還原到 1 天內任一時間點；要自己留一份，可在電腦上執行 `pg_dump "<DATABASE_URL>" > backup.sql`。照片在 Cloud Storage，可用 `gcloud storage cp -r gs://<專案ID>-photos ./photos` 下載。

## AI 協作

本專案用 [ai-workflow](https://github.com/Jyunlion/ai-workflow) 範本，Claude Code、Codex、Gemini CLI 共用 `AGENTS.md` 的規則與 `.agents/skills/` 的流程。執行 `.agents/doctor.sh` 可檢查設定是否完整。
