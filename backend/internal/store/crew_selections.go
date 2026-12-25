package store

import (
	"context"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewSelection struct {
	Location string
	Item     string
	Spec     string
	Note     string
	PhotoIDs []int64
	Waiting  bool
	Surfaces []string

	PriceUnsigned bool
	Changing      bool
}

type CrewSelectionCount struct {
	Confirmed int `json:"confirmed"`
	Waiting   int `json:"waiting"`
	Unsigned  int `json:"unsigned"`
	Changing  int `json:"changing,omitempty"`
}

func (s *Store) CrewSelections(ctx context.Context, caseID int64, trade string) ([]CrewSelection, error) {
	selections, err := s.ListSelections(ctx, caseID)
	if err != nil {
		return nil, err
	}
	return crewSelectionsOf(selections, trade), nil
}

func (s *Store) CrewSelectionsWithSurfaces(ctx context.Context, caseID int64, trade string) ([]CrewSelection, error) {
	var selections []Selection
	var finishes []SurfaceFinish
	err := s.TogetherWithMain(ctx, readOf(&selections, caseID, s.ListSelections), readOf(&finishes, caseID, s.surfaceFinishes))
	if err != nil {
		return nil, err
	}
	shown, covered := crewSelectionsOf(selections, trade), surfacesByPlace(finishes, selections)
	for i, selection := range shown {
		if !selection.Waiting && !selection.PriceUnsigned {
			shown[i].Surfaces = covered[selectionPlace{location: selection.Location, item: selection.Item}]
		}
	}
	return shown, nil
}

func (s *Store) CrewSelectionPhotoVisible(ctx context.Context, assignmentID, photoID int64) bool {
	assignment, err := s.GetCrewAssignment(ctx, assignmentID)
	if err != nil {
		return false
	}
	selections, err := s.CrewSelections(ctx, assignment.CaseID, assignment.Trade)
	if err != nil {
		return false
	}
	return slices.ContainsFunc(selections, func(selection CrewSelection) bool {
		return slices.Contains(selection.PhotoIDs, photoID)
	})
}

func (s *Store) CrewSelectionCount(ctx context.Context, caseID int64, trade string) (CrewSelectionCount, error) {
	selections, err := s.CrewSelections(ctx, caseID, trade)
	return countCrewSelections(selections), err
}

func (s *Store) selectionsForCases(ctx context.Context, caseIDs []int64) (byCase[Selection], error) {
	selections := byCase[Selection]{}
	if len(caseIDs) == 0 {
		return selections, nil
	}
	err := eachRow(ctx, s.db, "crew selections", `SELECT `+selectionColumns+` FROM material_selections WHERE case_id = ANY(?) ORDER BY id`, []any{caseIDs},
		func(row rowScanner) error {
			selection, err := scanSelection(row)
			if err != nil {
				return fmt.Errorf("scan crew selection: %w", err)
			}
			selections.add(selection.CaseID, selection)
			return nil
		})
	return selections, err
}

func countCrewSelections(selections []CrewSelection) CrewSelectionCount {
	count := CrewSelectionCount{}
	for _, selection := range selections {
		switch {
		case selection.Waiting:
			count.Waiting++
		case selection.Changing:
			count.Changing++
		case selection.PriceUnsigned:
			count.Unsigned++
		default:
			count.Confirmed++
		}
	}
	return count
}

func crewSelectionsOf(selections []Selection, trade string) []CrewSelection {
	waiting, changing, unsigned, confirmed := []CrewSelection{}, []CrewSelection{}, []CrewSelection{}, []CrewSelection{}
	places := selectionProgressByPlace(selections)
	listed := map[selectionPlace]bool{}
	for _, selection := range selections {
		place := selection.place()
		progress := places[place]
		if listed[place] {
			continue
		}
		if progress.undecided() {
			open := selection.Status == SelectionDraft || (!progress.hasDraft && selection.Status == SelectionRejected)
			if open && domain.SameTrade(selection.Trade, trade) {
				listed[place] = true
				waiting = append(waiting, CrewSelection{Location: selection.Location, Item: selection.Item, PhotoIDs: []int64{}, Waiting: true})
			}
			continue
		}
		listed[place] = true
		if latest := progress.confirmed; latest != nil && domain.SameTrade(latest.Trade, trade) {
			shown := CrewSelection{Location: latest.Location, Item: latest.Item, Spec: latest.Spec, Note: latest.Note, PhotoIDs: latest.PhotoIDs, PriceUnsigned: latest.priceUnsigned(), Changing: progress.changing()}
			switch {
			case shown.Changing:
				changing = append(changing, shown)
			case shown.PriceUnsigned:
				unsigned = append(unsigned, shown)
			default:
				confirmed = append(confirmed, shown)
			}
		}
	}
	return slices.Concat(waiting, changing, unsigned, confirmed)
}
