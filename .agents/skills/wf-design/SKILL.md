---
name: wf-design
description: Define the UX and visual design direction for any task with a user interface (web, desktop, mobile, TUI or CLI output) before planning or building it. Researches widely in external UX and visual sources, starts from the baseline UX rules below, then writes project-specific UX rules (flows, navigation, screen states, interaction, forms, accessibility) and a visual system to docs/design.md and the plan. Use during wf-plan whenever the task adds or reshapes UI.
---

# Design

Goal: every interface starts from a deliberate, project-specific direction for how it works (UX) and how it looks (visual), grounded in real research, not generic defaults. The baseline UX rules below are a floor, not the design: each project researches its own domain and users and writes its own UX rules in `docs/design.md`. The direction is decided once per project and extended by later tasks, so the product stays consistent.

## Steps

1. **Check existing direction.** If `docs/design.md` exists, read it. Follow it for this task and only extend it (new flows, screens, components). Rework it only when the owner asks or the task changes the product's audience or purpose.
2. **Understand the content and needs.** From the request, code and docs, write down in a few lines:
   - Product type and subject matter, target users, their main jobs, how often and under what pressure (time, stress, distraction), and context (desk, on the go, at a terminal).
   - The key tasks users come to do, as journeys from start to success.
   - Platform: web, desktop (Tauri/Wails), mobile (Tauri), TUI or CLI.
   - Nature of the content: data-dense, content/reading, form/workflow, marketing, creative.
   - Constraints: brand assets, domain conventions and regulations, legal accessibility requirements (e.g. Taiwan government sites must pass the MODA accessibility check), dark mode, locales (zh-TW text needs CJK-capable fonts).
3. **Research UX widely before deciding.** Consult at least one source from every row of the UX table below that applies, domain-specific research for this product's domain, and the real flows of 3–5 comparable products, typically 10 or more sources in total. For each, note what applies to this project. If you cannot browse or a site needs login, say so, use another source or your knowledge of well-known products, and mark those notes 「未查證」.
4. **Study visual references.** Pick 3–5 concrete references (specific products, screens or pages) from the visual table below, and note what to borrow and what to avoid. Never copy a design or brand; extract principles (hierarchy, density, type pairing, color logic).
5. **Define the UX.** Start from the baseline UX rules below, then adapt and extend them with what steps 2–3 found:
   - core journeys as numbered flows: steps, screens, success and exit points;
   - information architecture and navigation, in the users' words and mental model;
   - every screen's states: loading, empty, error, partial and success;
   - interaction and feedback: response times, undo and confirmation, validation timing;
   - forms and input, content and microcopy, responsive behavior, accessibility.
   Write project-specific rules where the domain needs them (e.g. checkout, booking, data entry under time pressure). Where the project deliberately departs from a baseline rule, write why.
6. **Think before writing.** Draft two contrasting directions in one or two lines each, covering both UX (e.g. guided steps vs. one dense screen) and visuals, compare them against the users and content from step 2, and pick one. Then check the visuals against the generic traits listed in the `frontend-design` skill; revise anything that would look the same for any similar product, and say what changed.
7. **Write the direction** (zh-TW, Taiwan usage) to `docs/design.md` using the template below, and put a 3–6 line summary plus a link in the plan's 「設計方向」 section, naming the flows and screen states this task touches.
8. **Build with it.** While implementing, follow `docs/design.md` and the `frontend-design` skill; `wf-verify` and `wf-review` check the result against it.

## Baseline UX rules

Every project starts here and refines them in `docs/design.md`.

- **System status:** responses under 0.1 s feel instant; after about 1 s show a spinner or skeleton; beyond about 10 s show progress and a way to cancel (NN/g response-time limits).
- **No blank screens:** every data view designs loading, empty (say why and offer the next action), error (what happened, how to fix, retry) and success states.
- **User control:** prefer undo for destructive actions; confirm only when undo is impossible, naming the object and the consequence, with no default "yes"; require typing the name for severe, irreversible actions.
- **Error prevention and recovery:** constrain inputs and use sensible defaults; error messages say what went wrong and how to fix it, in plain language, next to the field, with a linked summary on long forms; never "invalid", "error occurred" or bare codes; keep what the user entered.
- **Forms:** one column, labels above fields, mark optional fields instead of required ones, validate when a field is left or on submit (not while first typing), and use the right input types and autocomplete.
- **Consistency and conventions:** follow platform conventions users already know (Jakob's law); the same word always means the same action; one primary action per screen.
- **Recognition over recall:** visible navigation, the current location shown, key actions never hidden behind gestures alone.
- **Choices:** keep choices per step few (Hick's law); move advanced options behind progressive disclosure.
- **Targets:** at least 24×24 CSS px (WCAG 2.2 AA), 44×44 for touch; primary actions large and within thumb reach on mobile (Fitts's law).
- **Navigation:** organized by users' mental model, not the code or org chart; every screen has a clear way back.
- **Accessibility:** WCAG 2.2 AA: keyboard operable, visible focus never hidden, sufficient contrast, labeled controls, no puzzle-style authentication, reduced-motion support.
- **Responsive:** works from 360 px wide up to desktop without horizontal scrolling; layouts and tables adapt instead of shrinking.
- **Content:** plain zh-TW in the users' words, no internal jargon; buttons start with a verb and say what happens.
- **Onboarding:** show value before asking for effort; ask for permissions in context; no forced tours.
- **Honesty:** no dark patterns (hidden costs, confirmshaming, forced continuity, preselected upsells).

## UX sources

| Need | Sources |
|------|---------|
| Principles and heuristics | NN/g 10 usability heuristics and articles (nngroup.com), Laws of UX (lawsofux.com) |
| Forms, validation, errors, question flows | GOV.UK Design System patterns and components (design-system.service.gov.uk), GOV.UK Service Manual |
| Screen states, feedback, UX writing | Carbon patterns (carbondesignsystem.com), Atlassian Design content guidelines (atlassian.design), Shopify Polaris content (polaris.shopify.com), Material Design 3 |
| Real product flows | Mobbin flows (mobbin.com), Refero (refero.design) |
| Domain research | Baymard Institute (baymard.com) for e-commerce, checkout and forms; NN/g reports for the product's domain |
| Interaction patterns | UI-Patterns.com, Smashing Magazine UX articles (smashingmagazine.com) |
| Psychology and onboarding case studies | Growth.design |
| Accessibility | WCAG 2.2 (w3.org/WAI), WebAIM (webaim.org); Taiwan government sites: MODA accessibility service and FreeGo checker |
| Mobile platform conventions | Apple Human Interface Guidelines, Material Design 3 |
| CLI and TUI | Command Line Interface Guidelines (clig.dev), Charm (charm.sh) for Go, Ratatui (ratatui.rs) for Rust |

## Visual sources

| Need | Sources |
|------|---------|
| Real product screens | Mobbin (mobbin.com), Refero (refero.design) |
| Dashboards, admin panels, SaaS | Muzli dashboard roundups (muz.li), SaaSUI (saasui.design), Dribbble dashboard collections |
| Marketing sites, landing pages, visual polish | Awwwards (awwwards.com), Siteinspire (siteinspire.com), Land-book (land-book.com), Lapa Ninja (lapa.ninja) |
| Broad visual exploration | Dribbble (dribbble.com), Behance (behance.net), Figma Community |
| Typography | Typewolf (typewolf.com); for zh-TW text, pair with Noto Sans TC / Noto Serif TC or another CJK family |
| Color | Coolors (coolors.co); verify contrast (WCAG AA) for every text/background pair |
| Component patterns (React) | shadcn/ui docs and examples (ui.shadcn.com) |

## `docs/design.md` template

```markdown
# 設計方向

## 產品與使用者
<產品是什麼、給誰用、在什麼情境下使用、最重要的任務>

## 參考資料
| 類型 | 參考 | 連結 | 借鏡 | 避免 |
|------|------|------|------|------|
| 使用體驗／視覺 | <來源、產品或頁面> | <URL> | <適用本專案的原則> | <不適合的地方> |

## 考慮過的方向
- A：<一句話，含使用體驗與視覺>
- B：<一句話>
- 選擇：<A 或 B，以及理由>

## 使用體驗
### 主要使用流程
1. <流程名稱>：<步驟 → 畫面 → 成功點／離開點>

### 資訊架構與導覽
<主要區塊、導覽方式、使用者用語>

### 畫面狀態
<載入、空資料、錯誤、部分資料、成功的處理方式>

### 互動與回饋
<回應時間、復原與確認、驗證時機、操作回饋>

### 表單與輸入
<欄位、預設值、錯誤訊息寫法>

### 文案語氣
<語氣、用詞原則、錯誤與空狀態的寫法>

### 響應式與無障礙
<斷點與版面變化、鍵盤操作、焦點樣式、對比、減少動態>

### 本專案的使用體驗規則
- <依專案內容與研究訂出的規則；偏離基本規則時寫明理由>

## 視覺設計
- 配色：<4–6 個具名色碼與用途，例如 `--primary #1F6FEB` 主要操作>；深色模式對應色
- 字體：<字體家族與角色（標題、內文、數字）、字級比例>；中文字體
- 版面：<版面概念、對齊方式、間距節奏、資訊密度>；必要時附 ASCII 線框
- 元件：<採用的 shadcn/ui 元件與客製方向；TUI／CLI 則為對應元件與輸出格式>
- 動態：<唯一的重點動態，以及回應使用者操作的動態>

## 原則
- <讓這個產品與眾不同的 2–4 條原則>
```

## Rules

- The owner's explicit design instructions or brand guidelines always win over references and defaults.
- The baseline UX rules never replace project research: a `docs/design.md` whose UX section only restates the baseline is incomplete.
- In Involved mode the design direction is approved together with the plan. Otherwise, record it and continue.
- Keep `docs/design.md` short and decisive; it is a reference for future tasks, not an essay. `wf-docs` rules apply.
- CLI-only tasks: apply the same steps at a smaller scale (commands and flags, output layout, messages, errors, help text) following clig.dev.
