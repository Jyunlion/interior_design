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

部署範例：`cd frontend && npm ci && npm run build`，再 `cd backend && go build -o bin/server ./cmd/server`，最後 `DESIGNER_PASSWORD=... STATIC_DIR=../frontend/dist ./bin/server`。分享連結要讓業主在手機打開，伺服器必須有公開網址並走 HTTPS。

備份：定期複製整個 `DATA_DIR` 資料夾即可（建議先停止服務，或用 `sqlite3 app.db ".backup backup.db"`）。

## AI 協作

本專案用 [ai-workflow](https://github.com/Jyunlion/ai-workflow) 範本，Claude Code、Codex、Gemini CLI 共用 `AGENTS.md` 的規則與 `.agents/skills/` 的流程。執行 `.agents/doctor.sh` 可檢查設定是否完整。
