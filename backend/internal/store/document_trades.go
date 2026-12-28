package store

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type DocumentTradesInput struct {
	Trades []string `json:"trades"`
}

type tradeDrawing struct {
	title  string
	trades []string
}

func checkDocumentTrades(category DocumentCategory, trades []string) error {
	if category != DocumentDrawing && len(trades) > 0 {
		return fmt.Errorf("%w: only drawings can be tagged with trades", ErrInvalid)
	}
	return checkTradeLimits(trades)
}

func taggedForTrade(tags []string, trade string) bool {
	return slices.ContainsFunc(tags, func(tag string) bool { return domain.SameTrade(tag, trade) })
}

func (s *Store) SetDocumentTrades(ctx context.Context, id int64, input DocumentTradesInput) (CaseDocument, error) {
	trades := normalizedTrades(input.Trades)
	err := s.inTx(ctx, func(tx *Tx) error {
		var caseID, groupID int64
		var category DocumentCategory
		err := tx.QueryRowContext(ctx, `SELECT case_id, group_id, category FROM case_documents WHERE id = ?`, id).Scan(&caseID, &groupID, &category)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := checkDocumentTrades(category, trades); err != nil {
			return err
		}
		if err := retagRevisions(ctx, tx, groupID, trades); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE case_documents SET trades = ? WHERE group_id = ?`, strings.Join(trades, crewListSeparator), groupID); err != nil {
			return fmt.Errorf("set document trades: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return CaseDocument{}, err
	}
	return s.GetDocument(ctx, id)
}

func tagsWithRevision(tags string, revision []string) (string, error) {
	if tags == "" {
		return tags, nil
	}
	merged := normalizedTrades(append(splitLines(tags), revision...))
	return strings.Join(merged, crewListSeparator), checkTradeLimits(merged)
}

func retagRevisions(ctx context.Context, tx *Tx, groupID int64, tags []string) error {
	type revision struct {
		id              int64
		before, affects []string
	}
	revisions := []revision{}
	err := eachRow(ctx, tx, "drawing revisions to retag",
		`SELECT id, trades, revision_trades FROM case_documents WHERE group_id = ? AND needs_crew_check FOR UPDATE`, []any{groupID},
		func(row rowScanner) error {
			var entry revision
			var before, affects string
			if err := row.Scan(&entry.id, &before, &affects); err != nil {
				return fmt.Errorf("scan drawing revision: %w", err)
			}
			entry.before, entry.affects = splitLines(before), splitLines(affects)
			revisions = append(revisions, entry)
			return nil
		})
	if err != nil {
		return err
	}
	for _, entry := range revisions {
		affects := retaggedRevision(entry.affects, entry.before, tags)
		stillAffects := len(affects) > 0 || len(entry.affects) == 0
		if _, err := tx.ExecContext(ctx, `UPDATE case_documents SET revision_trades = ?, needs_crew_check = ? WHERE id = ?`,
			strings.Join(affects, crewListSeparator), stillAffects, entry.id); err != nil {
			return fmt.Errorf("retag drawing revision: %w", err)
		}
	}
	return nil
}

func retaggedRevision(affects, before, after []string) []string {
	switch {
	case len(before) == 0 && len(affects) == 0:
		return after
	case len(before) == 0 || len(affects) == 0 || len(after) == 0:
		return affects
	}
	kept := slices.DeleteFunc(slices.Clone(affects), func(trade string) bool { return !taggedForTrade(after, trade) })
	for _, trade := range after {
		if !taggedForTrade(before, trade) {
			kept = append(kept, trade)
		}
	}
	return kept
}

type CrewDrawingNames struct {
	Drawings    []string `json:"drawings"`
	HasDrawings bool     `json:"hasDrawings"`
}

func (s *Store) CrewDrawingNames(ctx context.Context, caseID int64, trade string) (CrewDrawingNames, error) {
	drawings, err := s.latestDrawings(ctx, []int64{caseID})
	return drawingNamesFor(drawings.of(caseID), trade), err
}

func (s *Store) latestDrawings(ctx context.Context, caseIDs []int64) (byCase[tradeDrawing], error) {
	drawings := byCase[tradeDrawing]{}
	if len(caseIDs) == 0 {
		return drawings, nil
	}
	err := eachRow(ctx, s.db, "latest drawings",
		`SELECT case_id, title, trades FROM case_documents
		 WHERE case_id = ANY(?) AND category = ?
		   AND version = (SELECT MAX(version) FROM case_documents newest WHERE newest.group_id = case_documents.group_id)
		 ORDER BY title, group_id`, []any{caseIDs, DocumentDrawing},
		func(row rowScanner) error {
			var caseID int64
			var title, trades string
			if err := row.Scan(&caseID, &title, &trades); err != nil {
				return fmt.Errorf("scan latest drawing: %w", err)
			}
			drawings.add(caseID, tradeDrawing{title: title, trades: splitLines(trades)})
			return nil
		})
	return drawings, err
}

func drawingNamesFor(drawings []tradeDrawing, trade string) CrewDrawingNames {
	names := CrewDrawingNames{Drawings: []string{}}
	for _, drawing := range drawings {
		tagged := taggedForTrade(drawing.trades, trade)
		if tagged {
			names.Drawings = append(names.Drawings, drawing.title)
		}
		names.HasDrawings = names.HasDrawings || tagged || len(drawing.trades) == 0
	}
	return names
}
