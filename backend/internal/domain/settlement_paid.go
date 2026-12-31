package domain

import (
	"reflect"
	"slices"
)

type SettlementReceived struct {
	Name      string `json:"name"`
	Amount    int64  `json:"amount"`
	PaidOn    string `json:"paidOn"`
	ReceiptNo string `json:"receiptNo,omitempty"`
}

type SettlementPaid struct {
	Payments      []SettlementReceived `json:"payments"`
	Total         int64                `json:"total"`
	Due           int64                `json:"due"`
	RetentionHeld int64                `json:"retentionHeld,omitempty"`
	DesignDue     int64                `json:"designDue,omitempty"`
	AdvanceDue    int64                `json:"advanceDue,omitempty"`
}

func (s Settlement) StillHolds(current Settlement, refunded int64) bool {
	signed, now := s.Normalized(), current.Normalized()
	if !reflect.DeepEqual(signed.agreedTerms(), now.agreedTerms()) {
		return false
	}
	if now.Balance < min(signed.Balance, -refunded) || now.DesignBalance < min(signed.DesignBalance, 0) || now.AdvanceBalance < min(signed.AdvanceBalance, 0) {
		return false
	}
	construction, ok := receivedAfter(signed.Payments, now.Payments)
	if !ok || !sameRetentionTerms(signed.Retention, now.Retention, construction) {
		return false
	}
	design, ok := receivedAfter(signed.DesignFees, now.DesignFees)
	if !ok || len(design) > 0 {
		return false
	}
	_, ok = receivedAfter(signed.AdvancePayments, now.AdvancePayments)
	return ok
}

func (s Settlement) agreedTerms() Settlement {
	return Settlement{
		Quote: s.Quote, Changes: s.Changes, AddedTotal: s.AddedTotal, DeductedTotal: s.DeductedTotal, ContractTotal: s.ContractTotal,
		WaivedTotal: s.WaivedTotal, DesignFeeTotal: s.DesignFeeTotal, Advances: s.Advances, AdvanceTotal: s.AdvanceTotal,
	}
}

func receivedAfter(signed, now []SettlementPayment) (added []SettlementPayment, ok bool) {
	left := slices.Clone(now)
	grown := []SettlementPayment{}
	for _, before := range signed {
		if index := slices.Index(left, before); index >= 0 {
			left = slices.Delete(left, index, index+1)
		} else {
			grown = append(grown, before)
		}
	}
	for _, before := range grown {
		index := slices.IndexFunc(left, before.grewInto)
		if index < 0 {
			return nil, false
		}
		left = slices.Delete(left, index, index+1)
	}
	discounted := func(payment SettlementPayment) bool { return payment.WaivedAmount != 0 }
	return left, !slices.ContainsFunc(left, discounted)
}

func (p SettlementPayment) grewInto(now SettlementPayment) bool {
	return now.Name == p.Name && now.Amount == p.Amount && now.RetentionMonths == p.RetentionMonths && now.WaivedAmount == p.WaivedAmount && now.PaidAmount > p.PaidAmount
}

func sameRetentionTerms(signed, now, received []SettlementPayment) bool {
	collected := slices.Clone(signed)
	for _, held := range now {
		index := slices.Index(collected, held)
		if index < 0 {
			return false
		}
		collected = slices.Delete(collected, index, index+1)
	}
	for _, payment := range received {
		if payment.RetentionMonths == 0 {
			continue
		}
		index := slices.IndexFunc(collected, func(held SettlementPayment) bool { return held.grewInto(payment) })
		if index < 0 {
			return false
		}
		collected = slices.Delete(collected, index, index+1)
	}
	return len(collected) == 0
}

func (s Settlement) PaidSince(current Settlement, refunded int64) *SettlementPaid {
	total := current.PaidTotal - s.PaidTotal + current.DesignPaidTotal - s.DesignPaidTotal + current.AdvancePaidTotal - s.AdvancePaidTotal
	if total <= 0 {
		return nil
	}
	left := current
	left.Balance = s.Balance - (current.PaidTotal + current.WaivedTotal - s.PaidTotal - s.WaivedTotal)
	left = left.AfterRefunds(refunded)
	paid := &SettlementPaid{
		Payments: slices.Concat(paidSince(s.Payments, current.Payments), paidSince(s.DesignFees, current.DesignFees), paidSince(s.AdvancePayments, current.AdvancePayments)),
		Total:    total, Due: max(left.DueNow, 0), RetentionHeld: left.RetentionHeld,
		DesignDue: max(current.DesignBalance, 0), AdvanceDue: max(current.AdvanceBalance, 0),
	}
	var listed int64
	for _, payment := range paid.Payments {
		listed += payment.Amount
	}
	if listed != total {
		paid.Payments = []SettlementReceived{}
	}
	return paid
}

func paidSince(before, now []SettlementPayment) []SettlementReceived {
	left := slices.Clone(before)
	received := []SettlementReceived{}
	for _, payment := range now {
		amount := payment.PaidAmount
		if index := slices.IndexFunc(left, func(earlier SettlementPayment) bool {
			return earlier.Name == payment.Name && earlier.Amount == payment.Amount
		}); index >= 0 {
			amount -= left[index].PaidAmount
			left = slices.Delete(left, index, index+1)
		}
		if amount > 0 {
			received = append(received, SettlementReceived{Name: payment.Name, Amount: amount, PaidOn: payment.PaidOn, ReceiptNo: payment.ReceiptNo})
		}
	}
	return received
}
