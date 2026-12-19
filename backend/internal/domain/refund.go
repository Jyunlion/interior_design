package domain

func RefundableAmount(balance, refunded int64) int64 {
	return max(0, -balance-refunded)
}

func DueAfterRefunds(dueNow, refunded int64) int64 {
	return dueNow + refunded
}
