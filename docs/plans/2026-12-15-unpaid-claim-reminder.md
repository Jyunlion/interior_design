# 師傅請款未付提醒（#280）

## 目標

設計師把師傅請款記成「未付支出」卻沒填預計付款日時，首頁什麼都不顯示，容易忘記付。讓這類款項在一段時間後自動進入「該付款」。

## 規則

- 來源：`crew_claims.expense_id` 連到的支出，且 `paid = 0`、`expected_pay_on` 為空。
- 付款日：請款記帳時間（`crew_claims.resolved_at`）換成台北日期 + 7 天（與工程款 7 天期限一致）。用記帳日而不用支出日期，因為支出日期常回填施工日，用它會一記帳就跳出提醒，也和「記帳已 N 天」的文字對不上。
- 有填預計付款日的照填的日期；已付款的不列。
- 設計師自己記的未付支出（不是來自請款）沒填日期，維持不提醒。
- 60 天現金流不變：這類款項仍排在支出日期，不當成預計付款。

## 實作

- 後端 `store.Payable` 新增 `claimRecordedOn`、`dueOn`；`listPayables` LEFT JOIN `crew_claims` 算出兩者，`ListDuePayables` 改成以 `dueOn ≤ 今天（台北）` 篩選、依 `dueOn` 排序。
- 前端 `duePayables` 改用 `dueOn`；`duePayableText` 對請款款項顯示「師傅請款記帳已 N 天、還沒付」。
- 單筆與批次記成支出的預計付款日欄位提示「沒填的話，記帳 7 天後首頁會提醒你付款」。

## 測試

- `TestUnpaidCrewClaimExpenseBecomesDueSevenTaipeiDaysAfterRecording`：台北日界、有填日期、已付、自己記的支出、標已付後消失。
- `expenses.test.ts`：`duePayables` 排序含請款款項、`duePayableText` 兩種文字。
