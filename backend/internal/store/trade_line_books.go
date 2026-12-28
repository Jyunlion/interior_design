package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type tradeLineBook struct {
	table    string
	what     string
	maxLines int
	defaults []WorkStandardList
}

func (book tradeLineBook) normalized(input WorkStandardListInput) (WorkStandardList, error) {
	list := WorkStandardList{Trade: strings.TrimSpace(input.Trade)}
	if domain.TradeKey(list.Trade) == "" {
		return list, fmt.Errorf("%w: %s trade is required", ErrInvalid, book.what)
	}
	if utf8.RuneCountInString(list.Trade) > maxStandardTradeRune {
		return list, fmt.Errorf("%w: %s trade is too long", ErrInvalid, book.what)
	}
	var err error
	if list.Lines, err = distinctLines(input.Lines, book.what, book.maxLines, maxStandardRune); err != nil {
		return list, err
	}
	if len(list.Lines) == 0 {
		return list, fmt.Errorf("%w: %s list needs at least one line", ErrInvalid, book.what)
	}
	return list, nil
}

func (s *Store) tradeLines(ctx context.Context, book tradeLineBook) ([]WorkStandardList, error) {
	var raw string
	err := s.db.QueryRowContext(ctx, `SELECT lists FROM `+book.table+` WHERE id = 1`).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return book.defaults, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get %ss: %w", book.what, err)
	}
	return decodeTradeLines(book, raw)
}

func decodeTradeLines(book tradeLineBook, raw string) ([]WorkStandardList, error) {
	if raw == "" {
		return book.defaults, nil
	}
	lists := []WorkStandardList{}
	if err := json.Unmarshal([]byte(raw), &lists); err != nil {
		return nil, fmt.Errorf("decode %ss: %w", book.what, err)
	}
	return lists, nil
}

func (s *Store) replaceTradeLines(ctx context.Context, book tradeLineBook, inputs []WorkStandardListInput) ([]WorkStandardList, error) {
	if len(inputs) > maxStandardLists {
		return nil, fmt.Errorf("%w: too many %s lists", ErrInvalid, book.what)
	}
	lists := make([]WorkStandardList, 0, len(inputs))
	for _, input := range inputs {
		list, err := book.normalized(input)
		if err != nil {
			return nil, err
		}
		if slices.ContainsFunc(lists, func(other WorkStandardList) bool { return domain.SameTrade(other.Trade, list.Trade) }) {
			return nil, fmt.Errorf("%w: %s trade is duplicated", ErrInvalid, book.what)
		}
		lists = append(lists, list)
	}
	raw, err := json.Marshal(lists)
	if err != nil {
		return nil, fmt.Errorf("encode %ss: %w", book.what, err)
	}
	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO `+book.table+` (id, lists, updated_at) VALUES (1, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET lists = EXCLUDED.lists, updated_at = EXCLUDED.updated_at`,
		string(raw), s.timestamp()); err != nil {
		return nil, fmt.Errorf("save %ss: %w", book.what, err)
	}
	return lists, nil
}

func (s *Store) resetTradeLines(ctx context.Context, book tradeLineBook) ([]WorkStandardList, error) {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM `+book.table+` WHERE id = 1`); err != nil {
		return nil, fmt.Errorf("reset %ss: %w", book.what, err)
	}
	return book.defaults, nil
}
