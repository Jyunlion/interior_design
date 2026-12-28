package domain

import "testing"

func together(t *testing.T, amount int64, memo string, candidates ...ExpenseCandidate) []int {
	t.Helper()
	matches := MatchWithdrawals([]BankWithdrawal{{Date: "2026-12-25", Amount: amount, Memo: memo}}, candidates)
	found := []int{}
	for _, option := range matches[0].Together {
		found = append(found, option.Candidate)
	}
	return found
}

func TestOneTransferForSeveralExpensesOfAPersonIsAlreadyRecorded(t *testing.T) {
	paid := func(payee string, amount int64, paidOn string) ExpenseCandidate {
		return ExpenseCandidate{Payee: payee, Amount: amount, Paid: true, SpentOn: "2026-12-10", PaidOn: paidOn}
	}
	first, second := paid("阿明", 30000, "2026-12-25"), paid("阿明", 12000, "2026-12-25")
	unpaid := second
	unpaid.Paid, unpaid.PaidOn = false, ""
	cases := []struct {
		name       string
		candidates []ExpenseCandidate
		want       int
	}{
		{"same person and day", []ExpenseCandidate{first, second}, 2},
		{"another person", []ExpenseCandidate{first, paid("阿國", 12000, "2026-12-25")}, 0},
		{"another day", []ExpenseCandidate{first, paid("阿明", 12000, "2026-12-24")}, 0},
		{"another total", []ExpenseCandidate{first, second, paid("阿明", 500, "2026-12-25")}, 0},
		{"not paid yet", []ExpenseCandidate{first, unpaid}, 0},
		{"too long ago", []ExpenseCandidate{paid("阿明", 30000, "2026-11-01"), paid("阿明", 12000, "2026-11-01")}, 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := together(t, 42000, "轉帳", tc.candidates...); len(got) != tc.want {
				t.Errorf("together = %v, want %d expenses", got, tc.want)
			}
		})
	}
}

func TestAnExpenseOfTheWholeAmountWinsOverSeveralSmallOnes(t *testing.T) {
	paid := func(amount int64) ExpenseCandidate {
		return ExpenseCandidate{Payee: "阿明", Amount: amount, Paid: true, SpentOn: "2026-12-25", PaidOn: "2026-12-25"}
	}
	if got := together(t, 42000, "阿明", paid(42000), paid(30000), paid(12000)); len(got) != 0 {
		t.Errorf("together = %v, want the single expense", got)
	}
}
