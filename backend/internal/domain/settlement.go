package domain

type SettlementQuote struct {
	Version  int64 `json:"version"`
	Subtotal int64 `json:"subtotal"`
	Discount int64 `json:"discount"`
	Credit   int64 `json:"designCredit,omitempty"`
	Tax      int64 `json:"tax,omitempty"`
	Total    int64 `json:"total"`
}

type SettlementChange struct {
	Number    int64  `json:"number"`
	Title     string `json:"title"`
	Total     int64  `json:"total"`
	DecidedOn string `json:"decidedOn"`
}

type SettlementPayment struct {
	Name            string `json:"name"`
	Amount          int64  `json:"amount"`
	PaidAmount      int64  `json:"paidAmount"`
	PaidOn          string `json:"paidOn"`
	ReceiptNo       string `json:"receiptNo"`
	RetentionMonths int    `json:"retentionMonths"`
	WaivedAmount    int64  `json:"waivedAmount,omitempty"`
}

func (p SettlementPayment) Paid() bool {
	return p.PaidOn != ""
}

type Settlement struct {
	Quote           SettlementQuote     `json:"quote"`
	Changes         []SettlementChange  `json:"changes"`
	AddedTotal      int64               `json:"addedTotal"`
	DeductedTotal   int64               `json:"deductedTotal"`
	ContractTotal   int64               `json:"contractTotal"`
	Payments        []SettlementPayment `json:"payments"`
	PaidTotal       int64               `json:"paidTotal"`
	WaivedTotal     int64               `json:"waivedTotal,omitempty"`
	Balance         int64               `json:"balance"`
	Retention       []SettlementPayment `json:"retention"`
	RetentionHeld   int64               `json:"retentionHeld"`
	DueNow          int64               `json:"dueNow"`
	DesignFees      []SettlementPayment `json:"designFees"`
	DesignFeeTotal  int64               `json:"designFeeTotal"`
	DesignPaidTotal int64               `json:"designPaidTotal"`
	DesignBalance   int64               `json:"designBalance"`

	Advances         []SettlementAdvance `json:"advances"`
	AdvancePayments  []SettlementPayment `json:"advancePayments"`
	AdvanceTotal     int64               `json:"advanceTotal"`
	AdvancePaidTotal int64               `json:"advancePaidTotal"`
	AdvanceBalance   int64               `json:"advanceBalance"`
}

type SettlementAdvance struct {
	SpentOn string `json:"spentOn"`
	Payee   string `json:"payee"`
	Note    string `json:"note"`
	Amount  int64  `json:"amount"`
}

func NewSettlement(quote SettlementQuote, changes []SettlementChange, milestones, designFees []SettlementPayment) Settlement {
	s := Settlement{Quote: quote, Changes: nonNil(changes), Payments: []SettlementPayment{}, Retention: []SettlementPayment{}, DesignFees: nonNil(designFees)}
	for _, change := range s.Changes {
		if change.Total > 0 {
			s.AddedTotal += change.Total
		} else {
			s.DeductedTotal += change.Total
		}
	}
	s.ContractTotal = quote.Total + s.AddedTotal + s.DeductedTotal
	var unpaidRetention int64
	for _, milestone := range milestones {
		switch {
		case milestone.Paid():
			s.Payments = append(s.Payments, milestone)
			s.PaidTotal += milestone.PaidAmount
			s.WaivedTotal += milestone.WaivedAmount
		case milestone.RetentionMonths > 0:
			s.Retention = append(s.Retention, milestone)
			unpaidRetention += milestone.Amount
		}
	}
	s.Balance = s.ContractTotal - s.PaidTotal - s.WaivedTotal
	s.RetentionHeld = HeldRetention(unpaidRetention, s.Balance)
	s.DueNow = s.Balance - s.RetentionHeld
	var designWaived int64
	for _, fee := range s.DesignFees {
		s.DesignFeeTotal += fee.Amount
		s.DesignPaidTotal += fee.PaidAmount
		designWaived += fee.WaivedAmount
	}
	s.DesignBalance = s.DesignFeeTotal - s.DesignPaidTotal - designWaived
	return s.WithAdvances(nil, nil)
}

func (s Settlement) AfterRefunds(refunded int64) Settlement {
	var unpaidRetention int64
	for _, milestone := range s.Retention {
		unpaidRetention += milestone.Amount
	}
	s.Balance = DueAfterRefunds(s.Balance, refunded)
	s.RetentionHeld = HeldRetention(unpaidRetention, s.Balance)
	s.DueNow = s.Balance - s.RetentionHeld
	return s
}

func (s Settlement) Uncovered(milestones []SettlementPayment, refunded int64) int64 {
	var open int64
	for _, milestone := range milestones {
		if milestone.Paid() || milestone.RetentionMonths == 0 {
			open += max(milestone.Amount-milestone.PaidAmount-milestone.WaivedAmount, 0)
		}
	}
	return max(s.AfterRefunds(refunded).DueNow-open, 0)
}

func HeldRetention(unpaidRetention, balance int64) int64 {
	return min(unpaidRetention, max(balance, 0))
}

func (s Settlement) WithAdvances(advances []SettlementAdvance, requests []SettlementPayment) Settlement {
	s.Advances = nonNil(advances)
	s.AdvancePayments = []SettlementPayment{}
	s.AdvanceTotal, s.AdvancePaidTotal = 0, 0
	for _, advance := range s.Advances {
		s.AdvanceTotal += advance.Amount
	}
	var waived int64
	for _, request := range requests {
		waived += request.WaivedAmount
		if request.Paid() {
			request.RetentionMonths = 0
			s.AdvancePayments = append(s.AdvancePayments, request)
			s.AdvancePaidTotal += request.PaidAmount
		}
	}
	s.AdvanceBalance = s.AdvanceTotal - s.AdvancePaidTotal - waived
	return s
}

func (s Settlement) Normalized() Settlement {
	s.Changes = nonNil(s.Changes)
	s.Payments = nonNil(s.Payments)
	s.Retention = nonNil(s.Retention)
	s.DesignFees = nonNil(s.DesignFees)
	s.Advances = nonNil(s.Advances)
	s.AdvancePayments = nonNil(s.AdvancePayments)
	return s
}

func nonNil[T any](items []T) []T {
	if items == nil {
		return []T{}
	}
	return items
}
