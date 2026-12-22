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
}

type CrewSelectionCount struct {
	Confirmed int `json:"confirmed"`
	Waiting   int `json:"waiting"`
}

type selectionPlace struct {
	location string
	item     string
}

func (s *Store) CrewSelections(ctx context.Context, caseID int64, trade string) ([]CrewSelection, error) {
	selections, err := s.ListSelections(ctx, caseID)
	if err != nil {
		return nil, err
	}
	return crewSelectionsOf(selections, trade), nil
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
		if selection.Waiting {
			count.Waiting++
		} else {
			count.Confirmed++
		}
	}
	return count
}

func crewSelectionsOf(selections []Selection, trade string) []CrewSelection {
	waiting, confirmed := []CrewSelection{}, []CrewSelection{}
	drafts := map[selectionPlace]bool{}
	listed := map[selectionPlace]bool{}
	latest := map[selectionPlace]Selection{}
	places := []selectionPlace{}
	for _, selection := range selections {
		place := selectionPlace{location: selection.Location, item: selection.Item}
		switch selection.Status {
		case SelectionDraft:
			drafts[place] = true
			if !listed[place] && domain.SameTrade(selection.Trade, trade) {
				listed[place] = true
				waiting = append(waiting, CrewSelection{Location: selection.Location, Item: selection.Item, PhotoIDs: []int64{}, Waiting: true})
			}
		case SelectionConfirmed:
			previous, seen := latest[place]
			if !seen {
				places = append(places, place)
			}
			if !seen || confirmedAfter(selection, previous) {
				latest[place] = selection
			}
		}
	}
	for _, place := range places {
		selection := latest[place]
		if drafts[place] || !domain.SameTrade(selection.Trade, trade) {
			continue
		}
		confirmed = append(confirmed, CrewSelection{
			Location: selection.Location, Item: selection.Item, Spec: selection.Spec, Note: selection.Note, PhotoIDs: selection.PhotoIDs,
		})
	}
	return append(waiting, confirmed...)
}

func confirmedAfter(a, b Selection) bool {
	if a.ConfirmedAt == nil || b.ConfirmedAt == nil || a.ConfirmedAt.Equal(*b.ConfirmedAt) {
		return a.ID > b.ID
	}
	return a.ConfirmedAt.After(*b.ConfirmedAt)
}
