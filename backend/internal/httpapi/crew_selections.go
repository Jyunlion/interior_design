package httpapi

import (
	"context"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareCrewSelection struct {
	Location string   `json:"location"`
	Item     string   `json:"item"`
	Spec     string   `json:"spec,omitempty"`
	Note     string   `json:"note,omitempty"`
	PhotoIDs []int64  `json:"photoIds"`
	Waiting  bool     `json:"waiting"`
	Surfaces []string `json:"surfaces,omitempty"`

	PriceUnsigned bool `json:"priceUnsigned,omitempty"`
	Changing      bool `json:"changing,omitempty"`
}

func (a *api) shareCrewSelections(ctx context.Context, assignment store.CrewAssignment) ([]shareCrewSelection, error) {
	selections, err := a.store.CrewSelectionsWithSurfaces(ctx, assignment.CaseID, assignment.Trade)
	if err != nil {
		return nil, err
	}
	shown := make([]shareCrewSelection, len(selections))
	for i, selection := range selections {
		shown[i] = shareCrewSelection(selection)
	}
	return shown, nil
}
