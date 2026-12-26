package store

import (
	"context"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewPriceMaterial struct {
	SelectionID int64     `json:"selectionId"`
	Location    string    `json:"location"`
	Item        string    `json:"item"`
	Trade       string    `json:"trade"`
	Text        string    `json:"text"`
	ConfirmedAt time.Time `json:"confirmedAt"`
	ReplacedIDs []int64   `json:"replacedIds"`
}

func (s *Store) crewPriceMaterials(ctx context.Context, c Case) ([]CrewPriceMaterial, error) {
	selections, err := s.ListSelections(ctx, c.ID)
	if err != nil {
		return nil, err
	}
	return crewPriceMaterialsOf(selections, c), nil
}

func crewPriceMaterialsOf(selections []Selection, c Case) []CrewPriceMaterial {
	places := selectionProgressByPlace(selections)
	materials := []CrewPriceMaterial{}
	for _, selection := range selections {
		progress := places[selection.place()]
		if progress.hasDraft || progress.undecided() || progress.confirmed == nil || progress.confirmed.ID != selection.ID || selection.ConfirmedAt == nil || selection.Spec == sameAsProposalPhoto || selection.Spec == specOnTag {
			continue
		}
		material := CrewPriceMaterial{SelectionID: selection.ID, Location: domain.ItemSpace(selection.Location), Item: selection.Item, Trade: selection.Trade,
			Text: selection.Item + "：" + selection.Spec, ConfirmedAt: *selection.ConfirmedAt, ReplacedIDs: []int64{}}
		if strings.Contains(material.Text, c.Name) || domain.RevealsHome(material.Text, c.Address, c.ClientName, c.ClientPhone) {
			continue
		}
		for _, other := range selections {
			if other.ID != selection.ID && other.place() == selection.place() {
				material.ReplacedIDs = append(material.ReplacedIDs, other.ID)
			}
		}
		materials = append(materials, material)
	}
	return materials
}

func priceMaterialText(materials []CrewPriceMaterial, selectionID int64) (string, bool) {
	if selectionID == 0 {
		return "", true
	}
	index := slices.IndexFunc(materials, func(material CrewPriceMaterial) bool { return material.SelectionID == selectionID })
	if index < 0 {
		return "", false
	}
	return materials[index].Text, true
}
