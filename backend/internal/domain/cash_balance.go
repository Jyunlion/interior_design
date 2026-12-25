package domain

import "time"

const (
	CashBalanceCheckAfterDays  = 14
	CashBalanceCheckAfterMoves = 20

	LongOverdueAfterDays     = 30
	LongOverdueReceiptInDays = 14
)

type CashBalanceCheck string

const (
	CashBalanceFromPhone CashBalanceCheck = "from_phone"
	CashBalanceOld       CashBalanceCheck = "old"
	CashBalanceManyMoves CashBalanceCheck = "many_moves"
)

func CashBalanceCheckNeeded(enteredOn, today time.Time, moves int, fromPhone bool) CashBalanceCheck {
	switch {
	case fromPhone:
		return CashBalanceFromPhone
	case daysFrom(enteredOn, today) > CashBalanceCheckAfterDays:
		return CashBalanceOld
	case moves >= CashBalanceCheckAfterMoves:
		return CashBalanceManyMoves
	default:
		return ""
	}
}

func LongOverdueDays(due, today time.Time) int {
	if days := daysFrom(due, today); days > LongOverdueAfterDays {
		return days
	}
	return 0
}

func daysFrom(earlier, later time.Time) int {
	return int(calendarDay(later).Sub(calendarDay(earlier)).Hours() / 24)
}
