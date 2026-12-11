# 文件索引

每份文件只負責一件事，其他地方用連結指過去。

| 文件 | 給誰看 | 用途 |
|------|--------|------|
| [README.md](../README.md) | 你 | 專案介紹、功能規劃（目前有哪些功能）、部署與環境變數、測試站、LINE 對話整理設定、AI 協作模式 |
| [AGENTS.md](../AGENTS.md) | AI | 所有 AI 共用的規則：指令表、專案規則、參與模式、工作流程、分支與 commit 規則（英文） |
| [CLAUDE.md](../CLAUDE.md) | AI | 只指向 `AGENTS.md`，放 Claude 專屬設定 |
| [docs/design.md](design.md) | 你、AI | 介面設計方向：使用情境、色彩與字體 token、版面與元件慣例 |
| [docs/autopilot.md](autopilot.md) | 你、AI | 自主開發紀錄：產品願景、開發方式（類別與並行規則）、待辦、需求清單、重大決策、每輪 PR、需要你處理的事、未實作的提案 |
| [docs/plans/](plans/README.md) | 你、AI | 較大變更的實作計畫與決策紀錄，附索引 |
| `docs/research-updates.md` | 你、AI | 每週研究更新的產品建議（每週一的排程會用 PR 建立與更新，第一次執行前還不存在） |
| [docs/user-feedback.md](user-feedback.md) | 你、AI | 模擬使用者測試的紀錄：使用者角色、每輪試用發現的問題與願望、哪些轉成需求 |
| [.agents/skills/](../.agents/skills/) | AI | 工作流程技能（計畫、驗證、審查、文件、說明、交付、發布、自主開發、設計、CI、每週研究、使用者測試、新專案初始化），用 [ai-workflow](https://github.com/Jyunlion/ai-workflow) 的 `scripts/bootstrap.sh` 同步 |

repo 外的研究文件：[設計師流程研究](https://claude.ai/artifact/4ZfgYZWpAUc7pWCD5u1cq5)、[競品系統比較](https://claude.ai/artifact/CMBqPfjDUtpqxb53Z75Rmw)。

## 目前的協作規則（摘要）

詳細規則在 `AGENTS.md`，這裡只列重點：

- **一定要問你的事**：上線（合併發布 PR 到 `main`）、花錢、動到正式資料或外部系統、建立或更換金鑰。其他事 AI 照建議直接做，重大決策記在 `docs/autopilot.md` 與發布 PR。
- **CI**：repo 自 2026-12-11 起公開，Actions 不限分鐘數。所有 PR（功能 PR 到 `develop`、發布 PR 到 `main`）都跑完整 CI，只改文件的 PR 不跑；功能 PR 仍先在本機跑完指令表的檢查，CI 通過後才合併。
- **發布**：只有你說「上線」「發布」時才開發布 PR；來源是從 `develop` 切出的暫時分支 `release/<日期>`，不是 `develop` 本身（repo 開了「合併後自動刪除來源分支」）。
- **保護與安全**：repo 公開後 ruleset 生效，`develop` 不能刪除或 force push，`main` 只能透過 PR 合併且 `backend`、`frontend` 檢查要通過；fork PR 要你核准才跑 Actions；CodeQL、Secret scanning、Dependabot alerts 已開啟。細節見 README「部署與設定」。
- **自主開發**：一直做下去，做完一批不停；只有你的訊息有結束的意思（「結束」「收尾」「先上線結束」等）才收尾，需要上線就先開發布 PR 再停。
- **使用者測試**：說「使用者測試」「試用看看」時，AI 扮成不看程式碼的使用者（例如第一次用的設計師、業主）實際操作測試站，回報卡住的地方與想要的功能，再決定哪些變成需求；自主開發時也會定期做。
- **並行**：發想與開發同時進行，需求分成五類（業主端、工班端、金流、設計師日常、後台與基礎設施），同一類一次只做一項，不同類可以同時做。
