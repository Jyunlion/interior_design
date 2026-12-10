# 室內設計案件工具

給單一室內設計師使用的手機優先網頁工具，把案件、報價、變更單、請款和施工日誌集中管理。與業主、師傅的溝通仍在 LINE 一對一私訊，工具負責產生確認連結與訊息，設計師直接貼到私訊即可。

## 為什麼做

- 報價原本手寫，追加減與請款容易對不上
- 業主、師傅分散在各自的 LINE 私訊，沒有群組，確認紀錄不好找
- 第一版不開 LINE 官方帳號（官方帳號讀不到私訊，還得請業主和師傅加好友）

## 功能規劃

| 階段 | 功能 | 說明 |
|------|------|------|
| 第一版 | 案件 | 業主、地址、坪數、是否需室內裝修許可、合約與收款摘要 |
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

後端是單一執行檔，資料存在 SQLite，照片存在本機資料夾。

| 環境變數 | 預設 | 說明 |
|----------|------|------|
| `DESIGNER_PASSWORD` | （無） | 設計師登入密碼，沒設定就無法登入 |
| `DATA_DIR` | `./data` | 資料庫 `app.db` 與照片 `uploads/` 的位置 |
| `ADDR` | `:8080` | 監聽位址 |
| `COOKIE_SECURE` | `false` | 走 HTTPS 時設為 `true` |
| `STATIC_DIR` | （無） | 指向 `frontend/dist`，由後端直接提供前端頁面 |

本機自己跑：`cd frontend && npm ci && npm run build`，再 `cd backend && go build -o bin/server ./cmd/server`，最後 `DESIGNER_PASSWORD=... STATIC_DIR=../frontend/dist ./bin/server`。也可以用根目錄的 `Dockerfile`：`docker build -t interior-design .`，執行時把 `/data` 掛成持久化磁碟。

### 正式上線（Fly.io）

線上環境放在 [Fly.io](https://fly.io) 東京機房（`nrt`），設定在 `fly.toml`：一台 `shared-cpu-1x` 256MB 機器加 1GB 持久化磁碟（掛在 `/data`），自動 HTTPS，網址是 `https://jyunlion-interior-design.fly.dev`。沒人用時機器會自動停機、有人連線再自動開機（第一次開啟約慢 1～2 秒），每月費用約 US$3 以內。

部署由 GitHub Actions 自動完成：`main` 有新 commit 且 CI 通過後，`.github/workflows/deploy.yml` 會自動部署；第一次部署時會自動建立 app 與磁碟。也可以在 GitHub 的 Actions → Deploy → Run workflow 手動觸發。

第一次上線需要的設定（只做一次）：

1. 到 [fly.io](https://fly.io/app/sign-up) 註冊帳號，並在 Billing 綁定信用卡。
2. 在 Fly.io 後台左上角選組織（personal）→ Tokens → 建立一個 Org token，複製下來。
3. 到 GitHub repo 的 Settings → Secrets and variables → Actions → New repository secret，新增兩個：
   - `FLY_API_TOKEN`：上一步的 token
   - `DESIGNER_PASSWORD`：設計師登入密碼（建議 12 字以上）
4. 到 Actions → Deploy → Run workflow 執行一次，完成後打開上面的網址登入。

要改密碼：更新 GitHub 的 `DESIGNER_PASSWORD` secret，再手動執行一次 Deploy。若 app 名稱被別人用走，改 `fly.toml` 的 `app` 與本節網址即可。

備份：Fly.io 每天自動替磁碟做快照，保留 14 天（`fly volumes snapshots list` 可查）。要下載一份到自己電腦，安裝 [flyctl](https://fly.io/docs/flyctl/install/) 後執行 `fly ssh sftp get /data/app.db ./app.db`。

## AI 協作

本專案用 [ai-workflow](https://github.com/Jyunlion/ai-workflow) 範本，Claude Code、Codex、Gemini CLI 共用 `AGENTS.md` 的規則與 `.agents/skills/` 的流程。執行 `.agents/doctor.sh` 可檢查設定是否完整。
