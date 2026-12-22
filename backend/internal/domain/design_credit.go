package domain

type DesignCreditMode string

const (
	DesignCreditNone    DesignCreditMode = "none"
	DesignCreditPercent DesignCreditMode = "percent"
	DesignCreditAmount  DesignCreditMode = "amount"
)

type DesignCreditTerms struct {
	Mode    DesignCreditMode
	Percent int64
	Amount  int64
}

func DesignCreditOf(terms DesignCreditTerms, fee int64) int64 {
	switch terms.Mode {
	case DesignCreditPercent:
		return roundDiv(fee*terms.Percent, 100)
	case DesignCreditAmount:
		return terms.Amount
	default:
		return 0
	}
}

func UsableDesignCredit(agreed, base int64) int64 {
	return max(min(agreed, base), 0)
}
