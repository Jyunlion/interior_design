package domain

const BusinessTaxPercent = 5

func ValidTaxRate(percent int) bool {
	return percent == 0 || percent == BusinessTaxPercent
}

func Tax(base int64, percent int) int64 {
	return roundDiv(base*int64(percent), 100)
}

type QuoteAmounts struct {
	Subtotal     int64
	Discount     int64
	DesignCredit int64
	Tax          int64
	Total        int64
}

func QuoteAmountsOf(items []LineItem, discount, agreedDesignCredit int64, taxPercent int) QuoteAmounts {
	subtotal := Total(items)
	credit := UsableDesignCredit(agreedDesignCredit, subtotal-discount)
	taxable := subtotal - discount - credit
	tax := Tax(taxable, taxPercent)
	return QuoteAmounts{Subtotal: subtotal, Discount: discount, DesignCredit: credit, Tax: tax, Total: taxable + tax}
}

func SplitTaxIncluded(amount int64) (net, tax int64) {
	net = roundDiv(amount*100, 100+BusinessTaxPercent)
	return net, amount - net
}
