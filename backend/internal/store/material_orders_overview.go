package store

import (
	"context"
	"database/sql"
	"sort"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type OpenMaterialOrder struct {
	MaterialOrder
	CaseName    string `json:"caseName"`
	CaseAddress string `json:"caseAddress"`
	PhotoID     *int64 `json:"photoId,omitempty"`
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

const orderedSelectionPhotoColumn = `(SELECT MIN(p.id) FROM photos p WHERE p.case_id = mo.case_id AND p.selection_id = mo.selection_id)`

func (s *Store) OpenMaterialOrders(ctx context.Context) ([]OpenMaterialOrder, error) {
	today := s.today()
	orders := []OpenMaterialOrder{}
	err := eachRow(ctx, s.db, "open material orders",
		`SELECT `+materialOrderColumns+`, c.name, c.address, `+orderedSelectionPhotoColumn+` FROM material_orders mo JOIN `+realCases+` c ON c.id = mo.case_id
		 WHERE c.archived_at IS NULL AND mo.arrived_on = ''`, nil,
		func(row rowScanner) error {
			var open OpenMaterialOrder
			var photoID sql.NullInt64
			order, err := scanMaterialOrder(row, today, &open.CaseName, &open.CaseAddress, &photoID)
			if err != nil {
				return err
			}
			open.MaterialOrder = order
			open.PhotoID = nullableID(photoID)
			orders = append(orders, open)
			return nil
		})
	if err != nil {
		return nil, err
	}
	sortOpenMaterialOrders(orders)
	return orders, nil
}
