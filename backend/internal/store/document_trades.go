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

func (s *Store) CrewDrawingTitles(ctx context.Context, caseID int64, trade string) ([]string, error) {
	drawings, err := s.taggedDrawings(ctx, []int64{caseID})
	return drawingTitlesFor(drawings.of(caseID), trade), err
}

func (s *Store) taggedDrawings(ctx context.Context, caseIDs []int64) (byCase[tradeDrawing], error) {
	drawings := byCase[tradeDrawing]{}
	if len(caseIDs) == 0 {
		return drawings, nil
	}
	err := eachRow(ctx, s.db, "tagged drawings",
		`SELECT case_id, title, trades FROM case_documents
		 WHERE case_id = ANY(?) AND category = ? AND trades <> ''
		   AND version = (SELECT MAX(version) FROM case_documents newest WHERE newest.group_id = case_documents.group_id)
		 ORDER BY title, group_id`, []any{caseIDs, DocumentDrawing},
		func(row rowScanner) error {
			var caseID int64
			var title, trades string
			if err := row.Scan(&caseID, &title, &trades); err != nil {
				return fmt.Errorf("scan tagged drawing: %w", err)
			}
			drawings.add(caseID, tradeDrawing{title: title, trades: splitLines(trades)})
			return nil
		})
	return drawings, err
}

func drawingTitlesFor(drawings []tradeDrawing, trade string) []string {
	titles := []string{}
	for _, drawing := range drawings {
		if taggedForTrade(drawing.trades, trade) {
			titles = append(titles, drawing.title)
		}
	}
	return titles
}
