package store

import (
	"context"
	"sort"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type OpenMaterialOrder struct {
	MaterialOrder
	CaseName    string `json:"caseName"`
	CaseAddress string `json:"caseAddress"`
}

func materialOrderUrgency(order MaterialOrder) int {
	switch {
	case order.has(domain.MaterialOrderOverdue):
		return 0
	case order.has(domain.MaterialOrderLateForCrew):
		return 1
	case order.ExpectedOn != "":
		return 2
	default:
		return 3
	}
}

func sortOpenMaterialOrders(orders []OpenMaterialOrder) {
	sort.SliceStable(orders, func(i, j int) bool {
		a, b := orders[i], orders[j]
		if ua, ub := materialOrderUrgency(a.MaterialOrder), materialOrderUrgency(b.MaterialOrder); ua != ub {
			return ua < ub
		}
		if a.ExpectedOn != b.ExpectedOn {
			return a.ExpectedOn < b.ExpectedOn
		}
		if a.OrderedOn != b.OrderedOn {
			return a.OrderedOn < b.OrderedOn
		}
		return a.ID < b.ID
	})
}

func (s *Store) OpenMaterialOrders(ctx context.Context) ([]OpenMaterialOrder, error) {
	today := s.today()
	orders := []OpenMaterialOrder{}
	err := eachRow(ctx, s.db, "open material orders",
		`SELECT `+materialOrderColumns+`, c.name, c.address FROM material_orders mo JOIN `+realCases+` c ON c.id = mo.case_id
		 WHERE c.archived_at IS NULL AND mo.arrived_on = ''`, nil,
		func(row rowScanner) error {
			var open OpenMaterialOrder
			order, err := scanMaterialOrder(row, today, &open.CaseName, &open.CaseAddress)
			if err != nil {
				return err
			}
			open.MaterialOrder = order
			orders = append(orders, open)
			return nil
		})
	if err != nil {
		return nil, err
	}
	sortOpenMaterialOrders(orders)
	return orders, nil
}
