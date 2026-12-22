package httpapi

import (
	"context"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareCrewMaterial struct {
	Item        string `json:"item"`
	Note        string `json:"note"`
	ExpectedOn  string `json:"expectedOn"`
	ArrivedOn   string `json:"arrivedOn"`
	LateForCrew bool   `json:"lateForCrew"`
}

func (a *api) shareCrewMaterials(ctx context.Context, assignment store.CrewAssignment) ([]shareCrewMaterial, error) {
	orders, err := a.store.CrewMaterialOrders(ctx, assignment.CaseID, assignment.Trade, assignment.StartsOn)
	if err != nil {
		return nil, err
	}
	materials := make([]shareCrewMaterial, len(orders))
	for i, order := range orders {
		materials[i] = shareCrewMaterial{
			Item: order.Item, Note: order.Note, ExpectedOn: order.ExpectedOn, ArrivedOn: order.ArrivedOn,
			LateForCrew: assignment.DoneAt == nil && slices.Contains(order.Warnings, domain.MaterialOrderLateForCrew),
		}
	}
	return materials, nil
}
