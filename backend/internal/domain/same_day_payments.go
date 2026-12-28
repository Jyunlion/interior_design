package domain

const AskBookkeeperFrom = 20000

type UninvoicedPayment struct {
	ExpenseID int64
	Payee     string
	Amount    int64
	Paid      bool
	DueOn     string
}

type PaymentsOfDay struct {
	PayOn string
	Count int
	Total int64
}

func (payment UninvoicedPayment) payOn(today string) string {
	if payment.Paid || payment.DueOn <= today {
		return today
	}
	return payment.DueOn
}

func (payment UninvoicedPayment) hasPayday() bool {
	return payment.Paid || payment.DueOn != ""
}

func ReachedTogether(payments []UninvoicedPayment, book PayeeBook, today string) map[int64]PaymentsOfDay {
	type personDay struct{ person, day string }
	dayOf := func(payment UninvoicedPayment) personDay {
		return personDay{book.PersonKey(payment.Payee), payment.payOn(today)}
	}
	sums := map[personDay]PaymentsOfDay{}
	for _, payment := range payments {
		if payment.Amount < AskBookkeeperFrom && payment.hasPayday() {
			sum := sums[dayOf(payment)]
			sums[dayOf(payment)] = PaymentsOfDay{PayOn: payment.payOn(today), Count: sum.Count + 1, Total: sum.Total + payment.Amount}
		}
	}
	reached := map[int64]PaymentsOfDay{}
	for _, payment := range payments {
		if payment.Paid || payment.Amount >= AskBookkeeperFrom {
			continue
		}
		together := sums[dayOf(payment)]
		if !payment.hasPayday() {
			together = PaymentsOfDay{PayOn: today, Count: together.Count + 1, Total: together.Total + payment.Amount}
		}
		if together.Count > 1 && together.Total >= AskBookkeeperFrom {
			reached[payment.ExpenseID] = together
		}
	}
	return reached
}
