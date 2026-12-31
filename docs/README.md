# 文件索引

每份文件只負責一件事，其他地方用連結指過去。

| 文件 | 給誰看 | 用途 |
|------|--------|------|
| [README.md](../README.md) | 你 | 專案介紹、功能總覽、技術架構、AI 協作模式與要你核准的事 |
| [docs/deploy.md](deploy.md) | 你、AI | 環境變數、正式站與測試站設定、分支與 CI、備份還原、LINE 每日整理、查日誌 |
| [AGENTS.md](../AGENTS.md) | AI | 所有 AI 共用的規則：指令表、專案規則、參與模式、工作流程、分支與 commit 規則（英文） |
| [CLAUDE.md](../CLAUDE.md) | AI | 只指向 `AGENTS.md`，放 Claude 專屬設定 |
| [docs/product.md](product.md) | 你、AI | 產品方向：目標使用者、核心價值、現階段的順序、不要做的事與選擇結果 |
| [docs/trial-guide.md](trial-guide.md) | 你 | 找人試用：可直接貼給設計師的說明、開始前要準備的事、怎麼看回報 |
| [docs/design.md](design.md) | 你、AI | 設計方向：使用情境、使用體驗（主要流程、導覽、畫面狀態、互動與表單規則、元件慣例）與視覺設計（色彩、字體、版面） |
| [docs/architecture.md](architecture.md) | 你、AI | 架構：資料夾與模組職責、依賴方向、資料表與 schema 變更方式、API 與錯誤格式、與範本基本規則不同處、決策紀錄 |
| [docs/autopilot.md](autopilot.md) | 你、AI | 自主開發：狀態、加快開發的試行做法、還沒做的需求、需要你執行或核准的事、提案、沒有計畫檔的重大決策、各輪摘要 |
| [docs/plans/](plans/README.md) | 你、AI | 實作計畫與各功能的細部規則、決策紀錄，索引可用需求編號查 |
| [docs/user-feedback.md](user-feedback.md) | 你、AI | 模擬使用者測試：角色與歷次測試採納的需求編號與不採納理由 |
| `docs/research-updates.md` | 你、AI | 每週研究的產品建議（每週一排程有實質新資訊時才用 PR 建立或更新，所以檔案可能還不存在） |
| [.agents/skills/](../.agents/skills/) | AI | 工作流程技能；`e2e-specs`、`repo-operations` 是本專案自己的，其他說「更新 AI 工作流程」從 [ai-workflow](https://github.com/Jyunlion/ai-workflow) 同步（`wf-update`） |

repo 外的研究文件：[設計師流程研究](https://claude.ai/artifact/4ZfgYZWpAUc7pWCD5u1cq5)、[競品系統比較](https://claude.ai/artifact/CMBqPfjDUtpqxb53Z75Rmw)。
