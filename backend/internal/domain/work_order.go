package domain

import "slices"

type WorkOrderLine struct {
	Name          string `json:"name"`
	Space         string `json:"space"`
	Unit          string `json:"unit"`
	QuantityMilli int64  `json:"quantityMilli"`
	UnitPrice     int64  `json:"unitPrice"`

	SourceKey         string `json:"sourceKey"`
	ChangeOrderNumber int64  `json:"changeOrderNumber"`
}

func (line WorkOrderLine) Amount() int64 {
	return LineItem{QuantityMilli: line.QuantityMilli, UnitPrice: line.UnitPrice}.Amount()
}

type WorkOrderPayment string

const (
	WorkOrderPaymentUnset        WorkOrderPayment = ""
	WorkOrderPaymentOnFinish     WorkOrderPayment = "on_finish"
	WorkOrderPaymentInstallments WorkOrderPayment = "installments"
)

type WorkOrderTerms struct {
	Mode          CrewPriceMode    `json:"mode"`
	Lines         []WorkOrderLine  `json:"lines"`
	LumpSum       int64            `json:"lumpSum"`
	WithMaterials bool             `json:"withMaterials"`
	StartsOn      string           `json:"startsOn"`
	EndsOn        string           `json:"endsOn"`
	Payment       WorkOrderPayment `json:"payment"`
	PayStages     []WorkOrderStage `json:"payStages,omitempty"`
	PaymentNote   string           `json:"paymentNote"`
	Note          string           `json:"note"`
}

func (terms WorkOrderTerms) Total() int64 {
	if terms.Mode == CrewPriceLumpSum {
		return terms.LumpSum
	}
	var total int64
	for _, line := range terms.Lines {
		total += line.Amount()
	}
	return total
}

func (terms WorkOrderTerms) Equal(other WorkOrderTerms) bool {
	return slices.Equal(terms.Lines, other.Lines) && terms.Mode == other.Mode && terms.LumpSum == other.LumpSum && terms.WithMaterials == other.WithMaterials &&
		terms.StartsOn == other.StartsOn && terms.EndsOn == other.EndsOn && terms.Payment == other.Payment && slices.Equal(terms.PayStages, other.PayStages) && terms.PaymentNote == other.PaymentNote && terms.Note == other.Note
}

type WorkOrderState struct {
	Series    int
	Total     int64
	Confirmed bool
	Payment   WorkOrderPayment
	PayStages []WorkOrderStage
}

func latestConfirmed(oldestFirst []WorkOrderState) map[int]WorkOrderState {
	confirmed := map[int]WorkOrderState{}
	for _, order := range oldestFirst {
		if order.Confirmed {
			confirmed[order.Series] = order
		}
	}
	return confirmed
}

func AgreedWorkOrderPay(oldestFirst []WorkOrderState) (int64, bool) {
	confirmed := latestConfirmed(oldestFirst)
	if _, agreed := confirmed[0]; !agreed {
		return 0, false
	}
	var total int64
	for _, order := range confirmed {
		total += order.Total
	}
	return total, true
}
