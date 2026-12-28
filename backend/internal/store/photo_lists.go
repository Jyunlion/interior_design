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
)

const (
	maxPhotoLists         = 20
	maxPhotoListTradeRune = 20
	maxPhotoListNames     = 12
	maxPhotoListNameRune  = 30
)

type PhotoListInput struct {
	Trade string   `json:"trade"`
	Names []string `json:"names"`
}

type PhotoList = PhotoListInput

var DefaultPhotoLists = []PhotoList{
	{Trade: "水電", Names: []string{"給水管走向", "排水管走向", "電線管路", "出線盒位置", "試壓表"}},
	{Trade: "弱電", Names: []string{"網路與弱電線走向", "弱電箱接線"}},
	{Trade: "防水/泥作", Names: []string{"管線根部與地排", "防水層與轉角", "試水水位"}},
	{Trade: "空調/冷氣", Names: []string{"冷媒管走向", "管路保溫包覆", "排水管與坡度"}},
	{Trade: "輕隔間/隔間", Names: []string{"骨架與補強位置", "牆內管線", "隔音棉"}},
	{Trade: "木作", Names: []string{"天花板骨架與吊筋", "天花板內管線", "壁板補強位置"}},
}

func normalizePhotoNames(names []string) ([]string, error) {
	return distinctLines(names, "photo item", maxPhotoListNames, maxPhotoListNameRune)
}

func distinctLines(lines []string, what string, maxLines, maxRunes int) ([]string, error) {
	distinct := make([]string, 0, len(lines))
	for _, line := range lines {
		line = strings.Join(strings.Fields(line), " ")
		if line == "" || slices.Contains(distinct, line) {
			continue
		}
		if utf8.RuneCountInString(line) > maxRunes {
			return nil, fmt.Errorf("%w: %s is too long", ErrInvalid, what)
		}
		distinct = append(distinct, line)
	}
	if len(distinct) > maxLines {
		return nil, fmt.Errorf("%w: too many %ss", ErrInvalid, what)
	}
	return distinct, nil
}

func (input PhotoListInput) normalized() (PhotoList, error) {
	list := PhotoList{Trade: strings.TrimSpace(input.Trade)}
	if list.Trade == "" {
		return list, fmt.Errorf("%w: photo list trade is required", ErrInvalid)
	}
	if utf8.RuneCountInString(list.Trade) > maxPhotoListTradeRune {
		return list, fmt.Errorf("%w: photo list trade is too long", ErrInvalid)
	}
	var err error
	if list.Names, err = normalizePhotoNames(input.Names); err != nil {
		return list, err
	}
	if len(list.Names) == 0 {
		return list, fmt.Errorf("%w: photo list needs at least one item", ErrInvalid)
	}
	return list, nil
}

func (s *Store) ListPhotoLists(ctx context.Context) ([]PhotoList, error) {
	lists, err := s.savedPhotoLists(ctx)
	if err == nil && lists == nil {
		return DefaultPhotoLists, nil
	}
	return lists, err
}

func (s *Store) savedPhotoLists(ctx context.Context) ([]PhotoList, error) {
	var raw string
	err := s.db.QueryRowContext(ctx, `SELECT lists FROM studio_photo_lists WHERE id = 1`).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get photo lists: %w", err)
	}
	lists := []PhotoList{}
	if err := json.Unmarshal([]byte(raw), &lists); err != nil {
		return nil, fmt.Errorf("decode photo lists: %w", err)
	}
	return lists, nil
}

func (s *Store) ReplacePhotoLists(ctx context.Context, inputs []PhotoListInput) ([]PhotoList, error) {
	if len(inputs) > maxPhotoLists {
		return nil, fmt.Errorf("%w: too many photo lists", ErrInvalid)
	}
	lists := make([]PhotoList, 0, len(inputs))
	for _, input := range inputs {
		list, err := input.normalized()
		if err != nil {
			return nil, err
		}
		if slices.ContainsFunc(lists, func(other PhotoList) bool { return other.Trade == list.Trade }) {
			return nil, fmt.Errorf("%w: photo list trade is duplicated", ErrInvalid)
		}
		lists = append(lists, list)
	}
	raw, err := json.Marshal(lists)
	if err != nil {
		return nil, fmt.Errorf("encode photo lists: %w", err)
	}
	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO studio_photo_lists (id, lists, updated_at) VALUES (1, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET lists = EXCLUDED.lists, updated_at = EXCLUDED.updated_at`,
		string(raw), s.timestamp()); err != nil {
		return nil, fmt.Errorf("save photo lists: %w", err)
	}
	return lists, nil
}

func (s *Store) ResetPhotoLists(ctx context.Context) ([]PhotoList, error) {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM studio_photo_lists WHERE id = 1`); err != nil {
		return nil, fmt.Errorf("reset photo lists: %w", err)
	}
	return DefaultPhotoLists, nil
}
