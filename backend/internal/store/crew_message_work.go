package store

import (
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewMessageItem struct {
	Name          string      `json:"name"`
	Unit          string      `json:"unit"`
	QuantityMilli int64       `json:"quantityMilli"`
	ExtraPay      CrewWorkPay `json:"extraPay,omitempty"`
}

func CrewMessageItems(work []CrewWorkItem) []CrewMessageItem {
	var quoteItems, changes []domain.LineItem
	apart := []CrewMessageItem{}
	for _, item := range work {
		line := domain.LineItem{Name: strings.TrimSpace(item.Name), Unit: strings.TrimSpace(item.Unit), QuantityMilli: item.QuantityMilli}
		if item.ExtraPay != "" {
			apart = append(apart, CrewMessageItem{Name: line.Name, Unit: line.Unit, QuantityMilli: line.QuantityMilli, ExtraPay: item.ExtraPay})
		} else if item.ChangeOrderNumber == 0 {
			quoteItems = append(quoteItems, line)
		} else {
			changes = append(changes, line)
		}
	}
	items := []CrewMessageItem{}
	for _, line := range domain.CombinedScope(quoteItems, [][]domain.LineItem{changes}) {
		if line.QuantityMilli > 0 {
			items = append(items, CrewMessageItem{Name: line.Name, Unit: line.Unit, QuantityMilli: line.QuantityMilli})
		}
	}
	return append(items, apart...)
}
