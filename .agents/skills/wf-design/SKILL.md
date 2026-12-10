---
name: wf-design
description: Define the design direction for any task with a user interface (web, desktop, mobile, TUI or CLI output) before planning or building it. Studies the project's content and needs, consults curated reference sites, thinks through options, then writes the direction to docs/design.md and the plan. Use during wf-plan whenever the task adds or reshapes UI.
---

# Design

Goal: every interface starts from a deliberate, project-specific design direction grounded in real references, not from generic defaults. The direction is decided once per project in `docs/design.md` and extended by later tasks, so the product stays consistent.

## Steps

1. **Check existing direction.** If `docs/design.md` exists, read it. Follow it for this task and only extend it (new components, new screens). Rework it only when the owner asks or the task changes the product's audience or purpose.
2. **Understand the content and needs.** From the request, code and docs, write down in a few lines:
   - Product type and subject matter, target users, their main job and context (desk, on the go, at a terminal).
   - Platform: web, desktop (Tauri/Wails), mobile (Tauri), TUI or CLI.
   - Nature of the content: data-dense, content/reading, form/workflow, marketing, creative.
   - Constraints: brand assets, accessibility needs, dark mode, locales (zh-TW text needs CJK-capable fonts).
3. **Study references.** Choose sources that match step 2 from the table below. If you can browse, open them and pick 3–5 concrete references (specific products, screens or pages). If a site needs login or cannot be reached, say so and use another source or your knowledge of well-known products. For each reference, note what to borrow and what to avoid. Never copy a design or brand; extract principles (hierarchy, density, navigation, type pairing, color logic).
4. **Think before writing.** Draft two contrasting directions in one or two lines each, compare them against the users and content from step 2, and pick one. Then check the pick against the generic traits listed in the `frontend-design` skill; revise anything that would look the same for any similar product, and say what changed.
5. **Write the direction** (zh-TW, Taiwan usage) to `docs/design.md` using the template below, and put a 3–6 line summary plus a link in the plan's 「設計方向」 section.
6. **Build with it.** While implementing, follow `docs/design.md` and the `frontend-design` skill. For GUI work, review the result against the direction (screenshots if your environment allows) during `wf-verify`.

## Reference sources

| Need | Sources |
|------|---------|
| Real product screens and flows (web and mobile apps) | Mobbin (mobbin.com), Refero (refero.design) |
| Dashboards, admin panels, SaaS | Muzli dashboard roundups (muz.li), SaaSUI (saasui.design), Dribbble dashboard collections |
| Marketing sites, landing pages, visual polish | Awwwards (awwwards.com), Siteinspire (siteinspire.com), Land-book (land-book.com), Lapa Ninja (lapa.ninja) |
| Broad visual exploration | Dribbble (dribbble.com), Behance (behance.net), Figma Community |
| Typography | Typewolf (typewolf.com); for zh-TW text, pair with Noto Sans TC / Noto Serif TC or another CJK family |
| Color | Coolors (coolors.co); verify contrast (WCAG AA) for every text/background pair |
| Mobile platform conventions | Apple Human Interface Guidelines, Material Design 3 |
| Component patterns (React) | shadcn/ui docs and examples (ui.shadcn.com) |
| CLI and TUI | Command Line Interface Guidelines (clig.dev), Charm (charm.sh) for Go, Ratatui (ratatui.rs) for Rust |

## `docs/design.md` template

```markdown
# 設計方向

## 產品與使用者
<產品是什麼、給誰用、在什麼情境下使用、最重要的任務>

## 參考案例
| 參考 | 連結 | 借鏡 | 避免 |
|------|------|------|------|
| <產品／頁面> | <URL> | <要學的原則> | <不適合本專案的地方> |

## 考慮過的方向
- A：<一句話>
- B：<一句話>
- 選擇：<A 或 B，以及理由>

## 設計系統
- 配色：<4–6 個具名色碼與用途，例如 `--primary #1F6FEB` 主要操作>；深色模式對應色
- 字體：<字體家族與角色（標題、內文、數字）、字級比例>；中文字體
- 版面：<版面概念、對齊方式、間距節奏、資訊密度>；必要時附 ASCII 線框
- 元件：<採用的 shadcn/ui 元件與客製方向；TUI／CLI 則為對應元件與輸出格式>
- 動態：<唯一的重點動態，以及回應使用者操作的動態>
- 文案語氣：<語氣、用詞原則、錯誤與空狀態的寫法>
- 無障礙：<對比、鍵盤操作、焦點樣式、減少動態>

## 原則
- <讓這個產品與眾不同的 2–4 條原則>
```

## Rules

- The owner's explicit design instructions or brand guidelines always win over references and defaults.
- In Involved mode the design direction is approved together with the plan. In Autonomous mode, record it and continue.
- Keep `docs/design.md` short and decisive; it is a reference for future tasks, not an essay. `wf-docs` rules apply.
- CLI-only tasks: apply the same steps at a smaller scale (output layout, color usage, messages, help text) following clig.dev.
