# 對帳單預計匯款日與單筆該付款（#288）

## 目標

#280 讓沒填付款日的請款支出在記帳 7 天後列入該付款，但師傅對帳單上這些款項只寫「未付」，首頁也只寫「該付款 1 筆」。讓師傅知道哪天會收到錢，設計師一眼看出該付給誰。

## 規則

- 對帳單每筆未付款項：有填預計付款日寫那天；沒填但來自師傅請款的，寫請款記帳日（台北）+7 天，都顯示「預計 M/D 匯款」。設計師自己記、沒填日期的不寫；已付不變。
- 只多一個日期欄位，不帶出成本或其他人的款項。
- 首頁「今天要做的事」只有一筆該付款時寫「該付 王師傅 NT$ 12,000（已過 3 天）」，當天到期寫「（今天到期）」，下方寫案名與工種（沒工種寫備註）；兩筆以上維持「該付款 N 筆、合計」。

## 實作

- 後端：`store.unpaidDueOn` 共用 #280 的算法，`Payable.setDueOn` 與對帳單都用它；`CrewStatementEntry` 新增 `dueOn`。
- 前端：`CrewStatementView` 改讀 `dueOn`；`todayTasks` 加 `today` 參數（預設台北今天），單筆時用 `dueOn` 算天數。

## 測試

- `TestCrewStatementShowsDueDateForUnpaidClaimExpenses`：沒填、有填、已付、自己記的四種。
- `SharePage.test.tsx`、`todayTasks.test.ts`、`CaseListPage.test.tsx`。
