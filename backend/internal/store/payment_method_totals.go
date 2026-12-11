package store

type MethodTotal struct {
	Method PaymentMethod `json:"method"`
	Amount int64         `json:"amount"`
	Count  int           `json:"count"`
}

var methodTotalOrder = []PaymentMethod{PaymentMethodTransfer, PaymentMethodCash, PaymentMethodCheck, PaymentMethodOther, PaymentMethodUnrecorded}

func totalsByMethod(methods []PaymentMethod, amounts []int64) []MethodTotal {
	sums := map[PaymentMethod]*MethodTotal{}
	for i, method := range methods {
		if sums[method] == nil {
			sums[method] = &MethodTotal{Method: method}
		}
		sums[method].Amount += amounts[i]
		sums[method].Count++
	}
	result := []MethodTotal{}
	for _, method := range methodTotalOrder {
		if total := sums[method]; total != nil {
			result = append(result, *total)
		}
	}
	return result
}
