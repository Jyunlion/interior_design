package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

type (
	ClientItemPlan    string
	ClientItemVoltage string
	ClientItemSizeGap string
)

const (
	ClientItemKeep      ClientItemPlan = "keep"
	ClientItemBuy       ClientItemPlan = "buy"
	ClientItemUndecided ClientItemPlan = "undecided"

	ClientItemVoltage110     ClientItemVoltage = "110"
	ClientItemVoltage220     ClientItemVoltage = "220"
	ClientItemVoltageUnknown ClientItemVoltage = "unknown"

	sizeGapPlan   ClientItemSizeGap = "plan"
	sizeGapWidth  ClientItemSizeGap = "width"
	sizeGapDepth  ClientItemSizeGap = "depth"
	sizeGapHeight ClientItemSizeGap = "height"

	minClientItemMm           = 10
	maxClientItemMm           = 5000
	maxClientItemBrandRunes   = 60
	maxClientItemPhotos       = 1
	maxClientItemsAskedAtOnce = 20
)

type ClientItemSpec struct {
	Plan       ClientItemPlan    `json:"plan"`
	BrandModel string            `json:"brandModel"`
	WidthMm    int               `json:"widthMm"`
	DepthMm    int               `json:"depthMm"`
	HeightMm   int               `json:"heightMm"`
	Voltage    ClientItemVoltage `json:"voltage"`
}

type ClientItemSize struct {
	ClientItemSpec
	PhotoIDs []int64             `json:"photoIds"`
	Gaps     []ClientItemSizeGap `json:"gaps"`
	Revision int                 `json:"revision"`
	By       string              `json:"by"`
	At       *time.Time          `json:"at"`
	Used     *ClientItemSpec     `json:"used"`
	Changed  bool                `json:"changed"`
}

type ClientItemSizeInput struct {
	ClientItemSpec
	Seen int `json:"seen"`
}

type ClientItemSizeReplyInput struct {
	ClientItemSpec
	PhotoIDs []int64 `json:"photoIds"`
	Seen     int     `json:"seen"`
}

type ClientItemsAskInput struct {
	Names []string `json:"names"`
}

type SeenClientItemSize struct {
	ID   int64 `json:"id"`
	Seen int   `json:"seen"`
}

type ClientItemSizesUsedInput struct {
	Items []SeenClientItemSize `json:"items"`
	Used  bool                 `json:"used"`
}

type SizesShare struct {
	SentAt *time.Time
	SelectionsReminder
}

func (item ClientItem) SizeOnly() bool {
	return item.NeedsSize && item.NeededBy == "" && item.Trade == "" && item.Status == ClientItemPending
}

func (item ClientItem) ToBuy() bool {
	return item.Status == ClientItemPending && !item.SizeOnly() && item.Size.Plan != ClientItemKeep
}

func (item ClientItem) SizeMissing() bool {
	return len(item.Size.Gaps) > 0
}

func (item ClientItem) AwaitsClientSize() bool {
	return item.SizeMissing() && item.Size.Plan != ClientItemUndecided
}

func (item ClientItem) SizeText() string {
	parts := []string{}
	for _, side := range []struct {
		label string
		mm    int
	}{{"寬", item.Size.WidthMm}, {"深", item.Size.DepthMm}, {"高", item.Size.HeightMm}} {
		if side.mm > 0 {
			parts = append(parts, fmt.Sprintf("%s %s cm", side.label, centimeters(side.mm)))
		}
	}
	if item.Size.Voltage == ClientItemVoltage110 || item.Size.Voltage == ClientItemVoltage220 {
		parts = append(parts, string(item.Size.Voltage)+"V")
	}
	return strings.Join(parts, " ")
}

func centimeters(mm int) string {
	if mm%10 == 0 {
		return fmt.Sprint(mm / 10)
	}
	return fmt.Sprintf("%d.%d", mm/10, mm%10)
}

func (item *ClientItem) noteSizeGaps() {
	item.Size.Gaps = []ClientItemSizeGap{}
	if !item.NeedsSize || item.Size.Used != nil {
		return
	}
	if item.Size.Plan == "" || item.Size.Plan == ClientItemUndecided {
		item.Size.Gaps = append(item.Size.Gaps, sizeGapPlan)
	}
	item.Size.Gaps = append(item.Size.Gaps, item.Size.dimensionGaps()...)
}

func (spec ClientItemSpec) dimensionGaps() []ClientItemSizeGap {
	gaps := []ClientItemSizeGap{}
	for _, side := range []struct {
		gap ClientItemSizeGap
		mm  int
	}{{sizeGapWidth, spec.WidthMm}, {sizeGapDepth, spec.DepthMm}, {sizeGapHeight, spec.HeightMm}} {
		if side.mm == 0 {
			gaps = append(gaps, side.gap)
		}
	}
	return gaps
}

func (spec ClientItemSpec) normalized() (ClientItemSpec, error) {
	spec.BrandModel = strings.TrimSpace(spec.BrandModel)
	if utf8.RuneCountInString(spec.BrandModel) > maxClientItemBrandRunes {
		return spec, fmt.Errorf("%w: brand and model is too long", ErrInvalid)
	}
	if !slices.Contains([]ClientItemPlan{"", ClientItemKeep, ClientItemBuy, ClientItemUndecided}, spec.Plan) {
		return spec, fmt.Errorf("%w: unknown client item plan", ErrInvalid)
	}
	if !slices.Contains([]ClientItemVoltage{"", ClientItemVoltage110, ClientItemVoltage220, ClientItemVoltageUnknown}, spec.Voltage) {
		return spec, fmt.Errorf("%w: unknown client item voltage", ErrInvalid)
	}
	for _, mm := range []int{spec.WidthMm, spec.DepthMm, spec.HeightMm} {
		if mm != 0 && (mm < minClientItemMm || mm > maxClientItemMm) {
			return spec, fmt.Errorf("%w: client item size is out of range", ErrInvalid)
		}
	}
	return spec, nil
}

func (s *Store) AskClientItemSizes(ctx context.Context, caseID int64, input ClientItemsAskInput) ([]ClientItem, error) {
	names := []string{}
	for _, name := range input.Names {
		if name = strings.TrimSpace(name); name != "" && !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	if len(names) == 0 || len(names) > maxClientItemsAskedAtOnce {
		return nil, fmt.Errorf("%w: choose client items to ask about", ErrInvalid)
	}
	for _, name := range names {
		if _, err := (ClientItemInput{Name: name, Quantity: 1}).normalized(); err != nil {
			return nil, err
		}
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		if err := askSizesOf(ctx, tx, caseID, names, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return nil, err
	}
	return answer(s, nil, func() ([]ClientItem, error) { return s.CaseClientItems(ctx, caseID) })
}

func lockCase(ctx context.Context, tx *Tx, caseID int64) error {
	if tx.forSample {
		return nil
	}
	var id int64
	return notFoundIfNoRows(tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&id))
}

func askSizesOf(ctx context.Context, tx *Tx, caseID int64, names []string, now string) error {
	listed := map[string]bool{}
	err := eachRow(ctx, tx, "client items asked about", `UPDATE client_supplied_items SET size_asked_at = CASE WHEN needs_size THEN size_asked_at ELSE ? END, needs_size = TRUE, updated_at = ?
		 WHERE case_id = ? AND name = ANY(?) RETURNING name`, []any{now, now, caseID, names}, func(row rowScanner) error {
		var name string
		err := row.Scan(&name)
		listed[name] = true
		return err
	})
	if err != nil {
		return err
	}
	rows := [][]any{}
	for _, name := range names {
		if !listed[name] {
			rows = append(rows, []any{caseID, name, now, now, now})
		}
	}
	_, err = addRows(ctx, tx, "client items to ask about", `client_supplied_items (case_id, name, needs_size, size_asked_at, created_at, updated_at)`, `(?, ?, TRUE, ?, ?, ?)`, rows)
	return err
}

func lockClientItemSize(ctx context.Context, tx *Tx, caseID, id int64, seen int) (ClientItem, error) {
	items, err := lockClientItemSizes(ctx, tx, caseID, []SeenClientItemSize{{ID: id, Seen: seen}})
	if err != nil {
		return ClientItem{}, err
	}
	return items[id], nil
}

func lockClientItemSizes(ctx context.Context, tx *Tx, caseID int64, seen []SeenClientItemSize) (map[int64]ClientItem, error) {
	ids := make([]int64, len(seen))
	for i, item := range seen {
		ids[i] = item.ID
	}
	items := map[int64]ClientItem{}
	err := eachRow(ctx, tx, "client items to lock", `SELECT `+clientItemColumns+` FROM client_supplied_items WHERE id = ANY(?) ORDER BY id FOR UPDATE`, []any{ids}, func(row rowScanner) error {
		item, err := scanClientItem(row)
		items[item.ID] = item
		return err
	})
	if err != nil {
		return nil, err
	}
	for _, shown := range seen {
		item, found := items[shown.ID]
		if !found || item.CaseID != caseID {
			return nil, ErrNotFound
		}
		if !item.NeedsSize {
			return nil, fmt.Errorf("%w: the size of this item is not asked for", ErrWrongState)
		}
		if item.Size.Revision != shown.Seen {
			return nil, fmt.Errorf("%w: the client item size changed since the page was opened", ErrContentChanged)
		}
	}
	return items, nil
}

func (s *Store) SetClientItemSize(ctx context.Context, id int64, input ClientItemSizeInput) (ClientItem, error) {
	current, err := s.getClientItem(ctx, id)
	if err != nil {
		return ClientItem{}, err
	}
	return s.saveClientItemSize(ctx, current.CaseID, id, input, ClientItemByDesigner, nil)
}

func (s *Store) ReplyClientItemSize(ctx context.Context, caseID, id int64, input ClientItemSizeReplyInput) (ClientItem, error) {
	if len(input.PhotoIDs) > maxClientItemPhotos {
		return ClientItem{}, fmt.Errorf("%w: too many client item photos", ErrInvalid)
	}
	return s.saveClientItemSize(ctx, caseID, id, ClientItemSizeInput{ClientItemSpec: input.ClientItemSpec, Seen: input.Seen}, ClientItemByClient,
		func(tx *Tx, item ClientItem) error {
			return replaceClientItemPhotos(ctx, tx, item, input.PhotoIDs)
		})
}

func (s *Store) saveClientItemSize(ctx context.Context, caseID, id int64, input ClientItemSizeInput, by string, withPhotos func(*Tx, ClientItem) error) (ClientItem, error) {
	spec, err := input.normalized()
	if err != nil {
		return ClientItem{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		item, err := lockClientItemSize(ctx, tx, caseID, id, input.Seen)
		if err != nil {
			return err
		}
		used := item.Size.Used
		if used != nil && by == ClientItemByDesigner {
			used = &spec
		}
		usedText, err := usedSpecText(used)
		if err != nil {
			return err
		}
		now := s.timestamp()
		tx.later(`UPDATE client_supplied_items SET size_plan = ?, brand_model = ?, width_mm = ?, depth_mm = ?, height_mm = ?, voltage = ?,
			   size_revision = size_revision + 1, size_by = ?, size_at = ?, size_used = ?, size_changed = ?, updated_at = ? WHERE id = ?`,
			spec.Plan, spec.BrandModel, spec.WidthMm, spec.DepthMm, spec.HeightMm, spec.Voltage, by, now, usedText, used != nil && *used != spec, now, id)
		if withPhotos != nil {
			if err := withPhotos(tx, item); err != nil {
				return err
			}
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ClientItem{}, err
	}
	return answer(s, ClientItem{ID: id}, func() (ClientItem, error) { return s.getClientItem(ctx, id) })
}

func usedSpecText(used *ClientItemSpec) (sql.NullString, error) {
	if used == nil {
		return sql.NullString{}, nil
	}
	encoded, err := json.Marshal(used)
	if err != nil {
		return sql.NullString{}, fmt.Errorf("encode used client item size: %w", err)
	}
	return sql.NullString{String: string(encoded), Valid: true}, nil
}

func replaceClientItemPhotos(ctx context.Context, tx *Tx, item ClientItem, photoIDs []int64) error {
	tx.later(`UPDATE photos SET client_item_id = NULL WHERE client_item_id = ? AND NOT (id = ANY(?))`, item.ID, nonNilIDs(photoIDs))
	added := slices.DeleteFunc(slices.Clone(photoIDs), func(id int64) bool { return slices.Contains(item.Size.PhotoIDs, id) })
	return attachUnclaimedClientPhotos(ctx, tx, item.CaseID, added, photoOwnerClientItem, item.ID)
}

func (s *Store) MarkClientItemSizesUsed(ctx context.Context, caseID int64, input ClientItemSizesUsedInput) ([]ClientItem, error) {
	if len(input.Items) == 0 {
		return nil, fmt.Errorf("%w: choose client items to mark", ErrInvalid)
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		items, err := lockClientItemSizes(ctx, tx, caseID, input.Items)
		if err != nil {
			return err
		}
		ids, sizes := []int64{}, []string{}
		for id, item := range items {
			var used *ClientItemSpec
			if input.Used {
				if len(item.Size.dimensionGaps()) > 0 {
					return fmt.Errorf("%w: only an item with all three sizes can be used", ErrWrongState)
				}
				used = &item.Size.ClientItemSpec
			}
			usedText, err := usedSpecText(used)
			if err != nil {
				return err
			}
			ids, sizes = append(ids, id), append(sizes, usedText.String)
		}
		tx.later(`UPDATE client_supplied_items item SET size_used = NULLIF(marked.size, ''), size_changed = FALSE, updated_at = ?
			 FROM unnest(CAST(? AS BIGINT[]), CAST(? AS TEXT[])) marked(id, size) WHERE item.id = marked.id`, now, ids, sizes)
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return nil, err
	}
	return answer(s, nil, func() ([]ClientItem, error) { return s.CaseClientItems(ctx, caseID) })
}

func (s *Store) RecordClientSizesAsked(ctx context.Context, caseID int64) (SelectionsReminder, error) {
	var reminder SelectionsReminder
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		items, err := queryClientItemsIn(ctx, tx, `case_id = ?`, caseID)
		if err != nil {
			return err
		}
		var sentAt, remindedAt sql.NullString
		if err := tx.QueryRowContext(ctx, `SELECT sizes_sent_at, sizes_reminded_at, sizes_remind_count FROM cases WHERE id = ?`, caseID).
			Scan(&sentAt, &remindedAt, &reminder.RemindCount); err != nil {
			return fmt.Errorf("read sizes reminder: %w", err)
		}
		missing := slices.DeleteFunc(items, func(item ClientItem) bool { return !item.AwaitsClientSize() })
		if len(missing) == 0 {
			return fmt.Errorf("%w: no client item size is missing", ErrWrongState)
		}
		now := s.timestamp()
		if SizesUnsent(missing, parseTime(sentAt)) {
			remindedAt, reminder.RemindCount = sql.NullString{}, 0
			sentAt = sql.NullString{String: now, Valid: true}
		} else {
			remindedAt = sql.NullString{String: now, Valid: true}
			reminder.RemindCount++
		}
		reminder.LastRemindedAt = parseTime(remindedAt)
		tx.later(`UPDATE cases SET sizes_sent_at = ?, sizes_reminded_at = ?, sizes_remind_count = ? WHERE id = ?`,
			sentAt, remindedAt, reminder.RemindCount, caseID)
		return nil
	})
	return reminder, err
}

func SizesUnsent(missing []ClientItem, sentAt *time.Time) bool {
	return sentAt == nil || slices.ContainsFunc(missing, func(item ClientItem) bool {
		return item.SizeAskedAt != nil && item.SizeAskedAt.After(*sentAt)
	})
}
