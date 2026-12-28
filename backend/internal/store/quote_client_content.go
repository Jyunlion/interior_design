package store

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
)

type quoteClientInstallment struct {
	Name            string
	Amount          int64
	RetentionMonths int
}

func (s *Store) quoteClientContent(ctx context.Context, id int64) (string, error) {
	quote, err := s.loadQuote(ctx, id)
	if err != nil {
		return "", err
	}
	payments, err := s.ListPaymentsForQuote(ctx, quote)
	if err != nil {
		return "", err
	}
	installments := make([]quoteClientInstallment, len(payments))
	for i, payment := range payments {
		installments[i] = quoteClientInstallment{Name: payment.Name, Amount: payment.Amount, RetentionMonths: payment.RetentionMonths}
	}
	encoded, err := json.Marshal(struct {
		Items        []LineItemView
		Discount     int64
		DesignCredit int64 `json:",omitempty"`
		TaxRate      int
		Terms        string
		Exclusions   []string `json:",omitempty"`
		Installments []quoteClientInstallment
	}{ItemsForClient(quote.Items), quote.Discount, quote.DesignCredit, quote.TaxRate, quote.Terms, quote.Exclusions, installments})
	if err != nil {
		return "", fmt.Errorf("encode quote content: %w", err)
	}
	sum := sha256.Sum256(encoded)
	return hex.EncodeToString(sum[:]), nil
}

func (s *Store) contentIfWithdrawnBefore(ctx context.Context, id int64) (string, error) {
	var withdrawn bool
	if err := s.db.QueryRowContext(ctx, `SELECT withdrawn_content <> '' FROM quotes WHERE id = ?`, id).Scan(&withdrawn); err != nil {
		return "", notFoundIfNoRows(err)
	}
	if !withdrawn {
		return "", nil
	}
	return s.quoteClientContent(ctx, id)
}
