package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type WrapUpMissingDrawings struct {
	CaseID   int64    `json:"caseId"`
	CaseName string   `json:"caseName"`
	Trades   []string `json:"trades"`
	Names    []string `json:"names"`
}

type WrapUpUnseenChange struct {
	CaseID       int64                `json:"caseId"`
	CaseName     string               `json:"caseName"`
	AssignmentID int64                `json:"assignmentId"`
	Trade        string               `json:"trade"`
	CrewName     string               `json:"crewName"`
	Drawings     []string             `json:"drawings"`
	Sections     []CrewContentSection `json:"sections"`
}

type crewsArriving struct {
	missing []WrapUpMissingDrawings
	unseen  []WrapUpUnseenChange
}

func (s *Store) crewsArrivingOn(ctx context.Context, day string) (crewsArriving, error) {
	arriving := crewsArriving{missing: []WrapUpMissingDrawings{}, unseen: []WrapUpUnseenChange{}}
	err := eachRow(ctx, s.db, "what the arriving crews miss",
		`SELECT id, name, `+drawingSetWithVisits+`,`+drawingUpdatesColumn+`,`+unseenCrewContentColumn+` FROM `+realCases+` cases
		 WHERE archived_at IS NULL AND accepted_at IS NULL AND EXISTS (SELECT 1 FROM `+siteVisits+` a
			WHERE a.case_id = cases.id AND a.done_at IS NULL AND a.starts_on <= ? AND a.ends_on >= ?)
		 ORDER BY id`, append(unseenCrewContentArgs(day), day, day),
		func(row rowScanner) error {
			var caseID int64
			var caseName string
			var drawingSet, updates, content sql.NullString
			if err := row.Scan(&caseID, &caseName, &drawingSet, &updates, &content); err != nil {
				return err
			}
			missing, err := missingOn(day, drawingSet)
			if err != nil {
				return err
			}
			if missing.CaseID, missing.CaseName = caseID, caseName; len(missing.Names) > 0 {
				arriving.missing = append(arriving.missing, missing)
			}
			unseen, err := unseenOn(day, updates, content)
			for _, change := range unseen {
				change.CaseID, change.CaseName = caseID, caseName
				arriving.unseen = append(arriving.unseen, change)
			}
			return err
		})
	return arriving, err
}

func missingOn(day string, raw sql.NullString) (WrapUpMissingDrawings, error) {
	missing := WrapUpMissingDrawings{Trades: []string{}, Names: []string{}}
	sources := drawingSetSources{}
	if err := json.Unmarshal([]byte(raw.String), &sources); err != nil {
		return missing, fmt.Errorf("decode the drawing set of an arriving crew: %w", err)
	}
	visits := []domain.SheetVisit{}
	for _, visit := range sources.Visits {
		if !visit.Done && string(visit.StartsOn) == day {
			visits = append(visits, domain.SheetVisit{ID: visit.ID, Trade: visit.Trade, StartsOn: day})
		}
	}
	sheets, err := sources.missingFor(visits)
	for _, sheet := range sheets {
		missing.Names = append(missing.Names, sheet.Name)
		if !slices.Contains(missing.Trades, sheet.Need.Trade) {
			missing.Trades = append(missing.Trades, sheet.Need.Trade)
		}
	}
	return missing, err
}

func unseenOn(day string, drawings, content sql.NullString) ([]WrapUpUnseenChange, error) {
	updates, err := parseDrawingUpdates(drawings)
	if err != nil {
		return nil, err
	}
	changes, err := unseenCrewChanges(content, day)
	if err != nil {
		return nil, err
	}
	unseen := []WrapUpUnseenChange{}
	of := func(assignmentID int64, trade, crewName string) *WrapUpUnseenChange {
		at := slices.IndexFunc(unseen, func(known WrapUpUnseenChange) bool { return known.AssignmentID == assignmentID })
		if at < 0 {
			unseen = append(unseen, WrapUpUnseenChange{AssignmentID: assignmentID, Trade: trade, CrewName: crewName, Drawings: []string{}, Sections: []CrewContentSection{}})
			at = len(unseen) - 1
		}
		return &unseen[at]
	}
	for _, status := range updates.statuses() {
		if status.StartsOn == day && !status.rework && (status.State == DrawingWaiting || status.State == DrawingUnopened) {
			change := of(status.AssignmentID, status.Trade, status.CrewName)
			change.Drawings = append(change.Drawings, versionedTitle(status.Title, status.Version))
		}
	}
	for _, crew := range changes {
		if crew.StartsOn == day {
			of(crew.AssignmentID, crew.Trade, crew.CrewName).Sections = crew.Sections
		}
	}
	return unseen, nil
}
