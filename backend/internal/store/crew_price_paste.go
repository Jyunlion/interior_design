package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const maxCrewPriceSourceRunes = 5000

type CrewPricePastedLine struct {
	LineID              int    `json:"lineId"`
	Name                string `json:"name"`
	Spec                string `json:"spec"`
	Space               string `json:"space"`
	Unit                string `json:"unit"`
	QuantityMilli       int64  `json:"quantityMilli"`
	PricedQuantityMilli int64  `json:"pricedQuantityMilli"`
	UnitPrice           int64  `json:"unitPrice"`
	Declined            bool   `json:"declined"`
}

type CrewPricePasteInput struct {
	RequestID     int64                 `json:"requestId"`
	Trade         string                `json:"trade"`
	Location      string                `json:"location"`
	CrewContactID int64                 `json:"crewContactId"`
	CrewName      string                `json:"crewName"`
	Mode          domain.CrewPriceMode  `json:"mode"`
	LumpSum       int64                 `json:"lumpSum"`
	WithMaterials *bool                 `json:"withMaterials"`
	Remark        string                `json:"remark"`
	SourceText    string                `json:"sourceText"`
	Lines         []CrewPricePastedLine `json:"lines"`
}

func (s *Store) PasteCrewPrice(ctx context.Context, caseID int64, input CrewPricePasteInput) error {
	c, err := s.GetCase(ctx, caseID)
	if err != nil {
		return err
	}
	source := strings.TrimSpace(input.SourceText)
	if source == "" || tooLong(source, maxCrewPriceSourceRunes) {
		return fmt.Errorf("%w: a pasted crew price needs its message", ErrInvalid)
	}
	added := []CrewPriceLineInput{}
	for _, line := range input.Lines {
		if line.PricedQuantityMilli < 0 || line.PricedQuantityMilli > maxCrewPriceQuantityMilli {
			return fmt.Errorf("%w: crew price quantity is out of range", ErrInvalid)
		}
		if line.LineID == 0 {
			added = append(added, CrewPriceLineInput{Name: line.Name, Spec: line.Spec, Space: line.Space, Unit: line.Unit, QuantityMilli: line.QuantityMilli})
		}
	}
	newLines := []domain.CrewPriceLine{}
	if len(added) > 0 || input.RequestID == 0 {
		ask := CrewPriceAskInput{Trade: input.Trade, Location: input.Location, Lines: added}
		if ask, newLines, err = ask.normalized(c, nil); err != nil {
			return err
		}
		input.Trade, input.Location = ask.Trade, ask.Location
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		requestID, lines, err := s.pastedRequest(ctx, tx, caseID, input, newLines)
		if err != nil {
			return err
		}
		answer, err := s.pastedAnswer(input, lines, len(lines)-len(newLines))
		if err != nil {
			return err
		}
		stored, err := encodeCrewPrice(answer)
		if err != nil {
			return err
		}
		quoteID, err := s.pastedQuote(ctx, tx, caseID, requestID, input)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_price_quotes SET revision = revision + CASE WHEN answer = ? THEN 0 ELSE 1 END, answer = ?, submitted_at = ?, source_text = ? WHERE id = ?`,
			stored, stored, s.timestamp(), source, quoteID); err != nil {
			return fmt.Errorf("save pasted crew price: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_price_quotes SET seen_revision = revision, pasted_revision = revision WHERE id = ?`, quoteID); err != nil {
			return fmt.Errorf("mark pasted crew price: %w", err)
		}
		return nil
	})
}

func (s *Store) pastedRequest(ctx context.Context, tx *Tx, caseID int64, input CrewPricePasteInput, added []domain.CrewPriceLine) (int64, []domain.CrewPriceLine, error) {
	requestID := input.RequestID
	if requestID == 0 {
		encoded, err := encodeCrewPrice(added)
		if err != nil {
			return 0, nil, err
		}
		requestID, err = s.insertPriceRequest(ctx, tx, caseID, CrewPriceAskInput{Trade: input.Trade, Location: input.Location}, encoded)
		return requestID, added, err
	}
	var encoded, trade string
	if err := tx.QueryRowContext(ctx, `SELECT lines, trade FROM crew_price_requests WHERE id = ? AND case_id = ? FOR UPDATE`, requestID, caseID).Scan(&encoded, &trade); err != nil {
		return 0, nil, notFoundIfNoRows(err)
	}
	if !domain.SameTrade(trade, input.Trade) {
		return 0, nil, fmt.Errorf("%w: the price request is for another trade", ErrInvalid)
	}
	lines, err := decodePriceLines(encoded)
	if err != nil || len(added) == 0 {
		return requestID, lines, err
	}
	last := 0
	for _, line := range lines {
		last = max(last, line.ID)
	}
	for _, line := range added {
		last++
		line.ID = last
		lines = append(lines, line)
	}
	if len(lines) > maxCrewPriceLines {
		return 0, nil, fmt.Errorf("%w: ask a price for 1 to 60 lines", ErrInvalid)
	}
	if encoded, err = encodeCrewPrice(lines); err != nil {
		return 0, nil, err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE crew_price_requests SET lines = ? WHERE id = ?`, encoded, requestID); err != nil {
		return 0, nil, fmt.Errorf("add pasted price lines: %w", err)
	}
	return requestID, lines, nil
}

func (s *Store) pastedAnswer(input CrewPricePasteInput, lines []domain.CrewPriceLine, asked int) (domain.CrewPriceAnswer, error) {
	reply := CrewPriceReplyInput{Mode: input.Mode, LumpSum: input.LumpSum, WithMaterials: input.WithMaterials, Remark: input.Remark, Submit: true}
	quantities := map[int]int64{}
	next := asked
	for _, line := range input.Lines {
		id := line.LineID
		if id == 0 {
			id = lines[next].ID
			next++
		}
		quantities[id] = line.PricedQuantityMilli
		reply.Lines = append(reply.Lines, CrewLinePriceInput{LineID: id, UnitPrice: line.UnitPrice, Declined: line.Declined})
	}
	answer, err := s.normalizedPriceReply(reply, lines)
	if err != nil {
		return answer, err
	}
	for index, line := range answer.Lines {
		if quantity := quantities[line.LineID]; quantity > 0 {
			answer.Lines[index].PricedQuantityMilli = quantity
		}
	}
	return answer, nil
}

func (s *Store) pastedQuote(ctx context.Context, tx *Tx, caseID, requestID int64, input CrewPricePasteInput) (int64, error) {
	contactID, name, err := pastedCrew(ctx, tx, input)
	if err != nil {
		return 0, err
	}
	var quoteID int64
	err = tx.QueryRowContext(ctx, `SELECT id FROM crew_price_quotes WHERE request_id = ? AND (crew_contact_id = ? OR (crew_contact_id IS NULL AND crew_name = ?)) ORDER BY crew_contact_id NULLS LAST LIMIT 1 FOR UPDATE`,
		requestID, contactID, name).Scan(&quoteID)
	if err == nil {
		return quoteID, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return 0, fmt.Errorf("find crew price quote: %w", err)
	}
	var asked int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM crew_price_quotes WHERE request_id = ?`, requestID).Scan(&asked); err != nil {
		return 0, fmt.Errorf("count asked crews: %w", err)
	}
	if asked >= maxCrewsPerPriceRequest {
		return 0, fmt.Errorf("%w: ask 1 to 10 crews", ErrInvalid)
	}
	if err := tx.QueryRowContext(ctx, `INSERT INTO crew_price_quotes (case_id, request_id, crew_contact_id, crew_name, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id`,
		caseID, requestID, contactID, name, s.timestamp()).Scan(&quoteID); err != nil {
		return 0, fmt.Errorf("insert pasted crew price quote: %w", err)
	}
	return quoteID, nil
}

func pastedCrew(ctx context.Context, tx *Tx, input CrewPricePasteInput) (sql.NullInt64, string, error) {
	var contactID sql.NullInt64
	if input.CrewContactID != 0 {
		var name string
		if err := tx.QueryRowContext(ctx, `SELECT name FROM crew_contacts WHERE id = ?`, input.CrewContactID).Scan(&name); err != nil {
			return contactID, "", notFoundIfNoRows(err)
		}
		return sql.NullInt64{Int64: input.CrewContactID, Valid: true}, name, nil
	}
	name := strings.TrimSpace(input.CrewName)
	if name == "" || tooLong(name, maxCrewPriceTradeRunes) {
		return contactID, "", fmt.Errorf("%w: choose the crew who gave the price", ErrInvalid)
	}
	err := tx.QueryRowContext(ctx, `SELECT k.id, k.name FROM crew_contacts k WHERE k.name = ? OR ? = ANY(`+crewAliasesOf+`) ORDER BY k.name = ? DESC, k.id LIMIT 1`, name, name, name).Scan(&contactID, &name)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return contactID, "", fmt.Errorf("find crew contact: %w", err)
	}
	return contactID, name, nil
}
