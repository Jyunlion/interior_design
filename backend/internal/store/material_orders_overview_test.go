package store

import (
	"fmt"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

func TestSortOpenMaterialOrdersPutsUrgentFirstAndUndatedLast(t *testing.T) {
	order := func(id int64, expectedOn string, warnings ...domain.MaterialOrderWarning) OpenMaterialOrder {
		return OpenMaterialOrder{MaterialOrder: MaterialOrder{ID: id, ExpectedOn: expectedOn, Warnings: warnings}}
	}
	orders := []OpenMaterialOrder{
		order(1, ""),
		order(2, "2026-12-22"),
		order(3, "2026-12-30", domain.MaterialOrderLateForCrew),
		order(4, "2026-12-18", domain.MaterialOrderLateForCrew, domain.MaterialOrderOverdue),
		order(5, "2026-12-15", domain.MaterialOrderOverdue),
		order(6, "2026-12-21"),
		order(7, "2026-12-25", domain.MaterialOrderLateForCrew),
		order(8, ""),
	}
	sortOpenMaterialOrders(orders)
	ids := []int64{}
	for _, o := range orders {
		ids = append(ids, o.ID)
	}
	if got := fmt.Sprint(ids); got != "[5 4 7 3 6 2 1 8]" {
		t.Fatalf("order = %s", got)
	}
}
