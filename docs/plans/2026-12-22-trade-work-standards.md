# 各工種的施工要求：存一次，排程帶入，師傅逐條看（需求 #470）

- 日期：2026-12-22
- 狀態：完成
- 來源：自主開發 #470
- PR：[#538](https://github.com/Jyunlion/interior_design/pull/538)

## 目標
設計師每個案子都要跟同一工種重講一樣的要求（磁磚留縫、插座高度、防水做法）。存一次，排程時帶進去，師傅在連結上逐條看得到。

## 規則
- 工作室 → 各工種的施工要求：一行一條，每工種最多 20 條、每條 60 字；工種可用「/」寫多個，同義工種（`TradeKey`）不能重複。沒存過就用內建預設，內容是設計師對師傅的要求，不寫法規。
- 排程表單依工種帶入並全部勾選，可取消，也可加這個案子才有的一條。只有新排程自動勾選；編輯舊排程時保留原本存的，清單上其他條列出但不勾。改成別的工種時換成新工種的清單。
- 存在該筆排程（`crew_assignments.work_standards`），之後改工作室清單不影響。和「備註／設計師交代」各自獨立。
- 師傅連結：`crewFocus.ts` 的 `standards` 區塊，排在工地須知與設計師交代之後；完工前與補做時展開，完工後收合並寫條數。
- 師傅確認進場時記下當時那一份（`confirmed_standards`）；之後新增或改過的條目標「新」，再次確認後消失。只改日期、還沒重新確認時標示仍保留；改日期又換師傅時不標。只刪除的條目不提示。
- 師傅開著舊頁面按確認時，施工要求改過就先換成新內容再請他確認（內容指紋），沒有施工要求的排程指紋不變。
- 傳給師傅的 LINE 文字有施工要求時加一行「施工要求 N 條在連結裡。」
- 設計師確認完工前可展開「對照施工要求 N 條」，只供對照，不必逐條簽核。

## 重大決策（已照建議處理）
- 預設內容沒改過也會先勾選帶入；表單直接攤開讓設計師送出前看得到，不收合。
- 快照存成排程的 JSON 欄位，不另開資料表：不需要單條的狀態或照片，備份、匯出、刪案隨排程走。

## 技術設計
- 資料表 `studio_work_standards`；欄位 `crew_assignments.work_standards`、`confirmed_standards`。升級前已確認的排程視為確認時沒有施工要求。
- API：`GET/PUT/DELETE /api/work-standards`；排程輸入多 `standards`（不送就不變）；師傅連結多 `standards: [{ text, new }]`。
- 前端：`lib/{tradeLists,workStandards}.ts`、`components/TradeLinesEditor.tsx`（與拍照清單共用的編輯頁）、`components/case/{StandardsField,StandardsReminder}.tsx`、`components/case/tradeChoice.ts`（與拍照清單共用）、`components/share/CrewStandards.tsx`。

## 文件整理
- README、`design.md`、`architecture.md`、師傅連結重排計畫各補一句。

## 驗證方式
- `work_standards_test.go`、還原與分享外洩掃描、`stale_page_confirm_test.go`；前端單元測試；e2e `work-standards`。

## 已知限制
- 師傅從「我的行程」或回報出工完成確認時，也算確認過當時的施工要求，「新」標示會消失。
- 確認後改施工要求不會自動通知師傅，要由設計師再按「傳給師傅」。
