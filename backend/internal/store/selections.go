package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SelectionStatus string

const (
	SelectionDraft     SelectionStatus = "draft"
	SelectionConfirmed SelectionStatus = "confirmed"
	SelectionDeclined  SelectionStatus = "declined"
	SelectionRejected  SelectionStatus = "rejected"
)

type SelectionInput struct {
	Location string  `json:"location"`
	Item     string  `json:"item"`
	Spec     string  `json:"spec"`
	Note     string  `json:"note"`
	Trade    string  `json:"trade"`
	PhotoIDs []int64 `json:"photoIds"`

	PriceDelta *int64 `json:"priceDelta"`

	QuantityMilli int64  `json:"quantityMilli,omitempty"`
	Unit          string `json:"unit,omitempty"`
}

type NewSelectionInput struct {
	SelectionInput
	DecideBy *string `json:"decideBy"`
	LeadDays *int    `json:"leadDays"`

	ClientItemID int64 `json:"clientItemId"`
}

type SelectionTradeInput struct {
	Trade string `json:"trade"`
}

type Selection struct {
	ID          int64           `json:"id"`
	CaseID      int64           `json:"caseId"`
	Location    string          `json:"location"`
	Item        string          `json:"item"`
	Spec        string          `json:"spec"`
	Note        string          `json:"note"`
	Trade       string          `json:"trade"`
	Status      SelectionStatus `json:"status"`
	ConfirmedAt *time.Time      `json:"confirmedAt"`
	ConfirmedBy string          `json:"confirmedBy"`
	CreatedAt   time.Time       `json:"createdAt"`
	PhotoIDs    []int64         `json:"photoIds"`

	PriceDelta    *int64     `json:"priceDelta"`
	ClientComment string     `json:"clientComment"`
	RejectedAt    *time.Time `json:"rejectedAt"`
	RejectedBy    string     `json:"rejectedBy"`

	InPersonAt   *time.Time `json:"inPersonAt,omitempty"`
	InPersonUndo bool       `json:"inPersonUndo,omitempty"`

	ChangeOrderID     *int64            `json:"changeOrderId,omitempty"`
	ChangeOrderNumber int64             `json:"changeOrderNumber,omitempty"`
	ChangeOrderStatus ChangeOrderStatus `json:"changeOrderStatus,omitempty"`
	PriceSettled      bool              `json:"priceSettled,omitempty"`
	PriceCovered      int64             `json:"priceCovered,omitempty"`
	QuantityMilli     int64             `json:"quantityMilli,omitempty"`
	Unit              string            `json:"unit,omitempty"`
	coveredUnsigned   bool
	replacedSpec      string

	Quoted    *SelectionQuoted `json:"quoted,omitempty"`
	LeftQuote bool             `json:"leftQuote,omitempty"`
	Unasked   bool             `json:"unasked,omitempty"`
	Seen      *SelectionSeen   `json:"seenAtShop,omitempty"`

	Fingerprint   string     `json:"fingerprint,omitempty"`
	TakeBackUntil *time.Time `json:"takeBackUntil,omitempty"`
	AnswerID      int64      `json:"-"`
	TakenBackAt   *time.Time `json:"-"`

	TakeBackBlocked TakeBackBlocked `json:"takeBackBlocked,omitempty"`

	ClientBuys bool `json:"clientBuys,omitempty"`
	Furnishing bool `json:"furnishing,omitempty"`

	Decision     *SelectionDecision `json:"decision,omitempty"`
	LeadDays     *int               `json:"leadDays,omitempty"`
	decideSeenOn string
}

func (s Selection) priceUnsigned() bool {
	return s.coveredUnsigned || s.priceOwed() != 0 && s.ChangeOrderStatus != ChangeOrderApproved && !s.PriceSettled
}

func (s Selection) priceOwed() int64 {
	if s.PriceDelta == nil {
		return 0
	}
	return *s.PriceDelta - s.PriceCovered
}

func SelectionsForClient(selections []Selection) []Selection {
	fingerprints := draftFingerprints(selections)
	shown := make([]Selection, len(selections))
	for i, selection := range selections {
		if selection.Status == SelectionDraft {
			selection.Fingerprint = fingerprints[selection.place()]
		}
		selection.ChangeOrderID, selection.ChangeOrderNumber, selection.ChangeOrderStatus = nil, 0, ""
		selection.PriceSettled, selection.PriceCovered = false, 0
		selection.QuantityMilli, selection.Unit = 0, ""
		selection.Quoted, selection.LeftQuote, selection.Unasked = nil, false, false
		selection.Seen = nil
		selection.Decision = selection.Decision.forClient()
		selection.LeadDays = nil
		selection.Furnishing = domain.FurnishingFitOf(selection.Trade, selection.Item) == domain.FurnishingYes
		shown[i] = selection
	}
	return shown
}

func (input SelectionInput) normalized() (SelectionInput, error) {
	input.Location = strings.TrimSpace(input.Location)
	input.Item = strings.TrimSpace(input.Item)
	input.Spec = strings.TrimSpace(input.Spec)
	input.Note = strings.TrimSpace(input.Note)
	input.Trade = strings.TrimSpace(input.Trade)
	if input.Item == "" || input.Spec == "" {
		return input, fmt.Errorf("%w: selection item and spec are required", ErrInvalid)
	}
	input.Unit = strings.TrimSpace(input.Unit)
	if input.QuantityMilli < 0 || input.QuantityMilli > maxCrewPriceQuantityMilli || tooLong(input.Unit, maxMaterialUnitRunes) {
		return input, fmt.Errorf("%w: selection quantity is out of range", ErrInvalid)
	}
	if input.QuantityMilli == 0 || input.Unit == "" {
		input.QuantityMilli, input.Unit = 0, ""
	}
	return input, nil
}

func (s *Store) ListSelections(ctx context.Context, caseID int64) ([]Selection, error) {
	return listOfCase(ctx, s, caseID, s.listSelections)
}

func (s *Store) listSelections(ctx context.Context, scope caseScope) (byCase[Selection], error) {
	where, args := scope.filter("case_id")
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerSelection, scope)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+selectionColumns+selectionDecisionColumns+` FROM material_selections WHERE `+where+` ORDER BY CASE WHEN status = ? THEN 0 ELSE 1 END, id`, append(args, SelectionDraft)...)
	if err != nil {
		return nil, fmt.Errorf("list selections: %w", err)
	}
	defer func() { _ = rows.Close() }()
	selections, decisions := byCase[Selection]{}, newSelectionDecisions()
	for rows.Next() {
		selection, err := decisions.scan(rows)
		if err != nil {
			return nil, fmt.Errorf("scan selection: %w", err)
		}
		selection.PhotoIDs = nonNilIDs(photos[selection.ID])
		selections.add(selection.CaseID, selection)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate selections: %w", err)
	}
	for _, listed := range selections {
		decisions.addTo(listed)
	}
	return selections, nil
}

var selectionColumns = `id, case_id, location, item, spec, note, status, confirmed_at, confirmed_by, created_at, trade,
	price_delta, client_comment, rejected_at, rejected_by, change_order_id,
	COALESCE((SELECT o.number FROM change_orders o WHERE o.id = material_selections.change_order_id), 0),
	COALESCE((SELECT o.status FROM change_orders o WHERE o.id = material_selections.change_order_id), ''), price_settled_at IS NOT NULL,
	COALESCE(answer_id, 0), taken_back_at, in_person_at, ` + coveredPriceOf("material_selections") + `, ` + coveredPriceUnsignedOf("material_selections") + `, quantity_milli, unit,
	` + quotedLineOf("material_selections") + `, quoted_at IS NOT NULL, ` + selectionUnaskedOf("material_selections") + ` AS unasked,
	seen_vendor, seen_price, seen_unit, ` + clientBuysOf("material_selections")

func scanSelection(row rowScanner, also ...any) (Selection, error) {
	var selection Selection
	var createdAt string
	var confirmedAt, rejectedAt, takenBackAt, inPersonAt sql.NullString
	var priceDelta, changeOrderID sql.NullInt64
	var quoted sql.NullString
	var quotedBefore bool
	var seen SelectionSeen
	targets := []any{&selection.ID, &selection.CaseID, &selection.Location, &selection.Item, &selection.Spec, &selection.Note,
		&selection.Status, &confirmedAt, &selection.ConfirmedBy, &createdAt, &selection.Trade,
		&priceDelta, &selection.ClientComment, &rejectedAt, &selection.RejectedBy, &changeOrderID, &selection.ChangeOrderNumber, &selection.ChangeOrderStatus, &selection.PriceSettled,
		&selection.AnswerID, &takenBackAt, &inPersonAt, &selection.PriceCovered, &selection.coveredUnsigned, &selection.QuantityMilli, &selection.Unit,
		&quoted, &quotedBefore, &selection.Unasked, &seen.Vendor, &seen.Price, &seen.Unit, &selection.ClientBuys}
	if err := row.Scan(append(targets, also...)...); err != nil {
		return Selection{}, err
	}
	if quoted.Valid {
		if err := json.Unmarshal([]byte(quoted.String), &selection.Quoted); err != nil {
			return Selection{}, fmt.Errorf("decode the quote line of a selection: %w", err)
		}
	}
	selection.LeftQuote = quotedBefore && selection.Quoted == nil && selection.Status == SelectionConfirmed && selection.ChangeOrderID == nil && !selection.PriceSettled
	if seen != (SelectionSeen{}) {
		selection.Seen = &seen
	}
	selection.CreatedAt = mustParseTime(createdAt)
	selection.ConfirmedAt = parseTime(confirmedAt)
	selection.RejectedAt = parseTime(rejectedAt)
	selection.TakenBackAt = parseTime(takenBackAt)
	selection.InPersonAt = parseTime(inPersonAt)
	if priceDelta.Valid {
		selection.PriceDelta = &priceDelta.Int64
	}
	if changeOrderID.Valid {
		selection.ChangeOrderID = &changeOrderID.Int64
	}
	return selection, nil
}

func (s *Store) GetSelection(ctx context.Context, id int64) (Selection, error) {
	selection, err := scanSelection(s.db.QueryRowContext(ctx, `SELECT `+selectionColumns+` FROM material_selections WHERE id = ?`, id))
	if err != nil {
		return Selection{}, notFoundIfNoRows(err)
	}
	selection.PhotoIDs, err = photoIDsFor(ctx, s.db, photoOwnerSelection, id)
	if err != nil {
		return Selection{}, err
	}
	return selection, nil
}

func (s *Store) CreateSelection(ctx context.Context, caseID int64, input NewSelectionInput) (Selection, error) {
	ids, err := s.CreateSelections(ctx, caseID, []NewSelectionInput{input})
	if err != nil {
		return Selection{}, err
	}
	return s.GetSelection(ctx, ids[0])
}

func (s *Store) CreateSelections(ctx context.Context, caseID int64, inputs []NewSelectionInput) ([]int64, error) {
	selections := make([]NewSelectionInput, len(inputs))
	for i, input := range inputs {
		var err error
		if input.SelectionInput, err = input.normalized(); err != nil {
			return nil, err
		}
		if err := (SelectionDecideByInput{DecideBy: input.DecideBy, LeadDays: input.LeadDays}).validate(); err != nil {
			return nil, err
		}
		selections[i] = input
	}
	var ids []int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		rows := make([]selectionRow, len(selections))
		for i, selection := range selections {
			rows[i] = selectionRow{SelectionInput: selection.SelectionInput, leadDays: selection.LeadDays}
		}
		var err error
		if ids, err = insertSelections(ctx, tx, caseID, rows, now); err != nil {
			return err
		}
		for i, selection := range selections {
			if selection.ClientItemID != 0 {
				if err := letClientItemHaveOptions(ctx, tx, caseID, selection.ClientItemID, ids[i]); err != nil {
					return err
				}
			}
			if selection.DecideBy == nil {
				continue
			}
			if err := decidePlaceBy(ctx, tx, ids[i], SelectionDecideByInput{DecideBy: selection.DecideBy}); err != nil {
				return err
			}
		}
		return touchCase(ctx, tx, caseID, now)
	})
	return ids, err
}

type selectionRow struct {
	SelectionInput
	leadDays       *int
	proposalItemID sql.NullInt64
	seen           SelectionSeen
}

func insertSelections(ctx context.Context, tx *Tx, caseID int64, selections []selectionRow, now string) ([]int64, error) {
	if err := startSelectionRound(ctx, tx, caseID); err != nil {
		return nil, err
	}
	rows := make([][]any, len(selections))
	for i, selection := range selections {
		rows[i] = []any{caseID, selection.Location, selection.Item, selection.Spec, selection.Note, selection.Trade, SelectionDraft, now, selection.proposalItemID, selection.PriceDelta, selection.QuantityMilli, selection.Unit, selection.leadDays, selection.seen.Vendor, selection.seen.Price, selection.seen.Unit,
			caseID, selection.Location, selection.Item, SelectionDraft}
	}
	ids, err := addRows(ctx, tx, "selections", `material_selections (case_id, location, item, spec, note, trade, status, created_at, proposal_item_id, price_delta, quantity_milli, unit, lead_days, seen_vendor, seen_price, seen_unit, decide_by_set)`,
		`(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT MAX(s.decide_by_set) FROM material_selections s WHERE s.case_id = ? AND s.location = ? AND s.item = ? AND s.status = ?))`, rows)
	if err != nil {
		return nil, err
	}
	photoIDs, ownerIDs := []int64{}, []int64{}
	for i, selection := range selections {
		photoIDs, ownerIDs = append(photoIDs, selection.PhotoIDs...), append(ownerIDs, slices.Repeat([]int64{ids[i]}, len(selection.PhotoIDs))...)
	}
	return ids, attachPhotosToOwners(ctx, tx, caseID, photoIDs, photoOwnerSelection, ownerIDs)
}

func startSelectionRound(ctx context.Context, tx *Tx, caseID int64) error {
	tx.later(`UPDATE share_links SET sent_at = NULL WHERE kind = ? AND target_id = ? AND revoked_at IS NULL AND sent_at IS NOT NULL
		   AND NOT EXISTS (SELECT 1 FROM material_selections s WHERE s.case_id = ? AND s.status = ?)`,
		ShareSelections, caseID, caseID, SelectionDraft)
	return nil
}

func (s *Store) UpdateSelection(ctx context.Context, id int64, input SelectionInput) (Selection, error) {
	input, err := input.normalized()
	if err != nil {
		return Selection{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, err := unansweredSelectionCase(ctx, tx, id)
		if err != nil {
			return err
		}
		var before FurnishingRef
		if err := tx.QueryRowContext(ctx, `SELECT location, item FROM material_selections WHERE id = ?`, id).Scan(&before.Space, &before.Name); err != nil {
			return fmt.Errorf("read the name of a selection: %w", err)
		}
		dropLikesOfOtherSpec(tx, id, input.Spec)
		if _, err := tx.ExecContext(ctx,
			`UPDATE material_selections SET location = ?, item = ?, spec = ?, note = ?, trade = ?, price_delta = ?, quantity_milli = ?, unit = ? WHERE id = ?`,
			input.Location, input.Item, input.Spec, input.Note, input.Trade, input.PriceDelta, input.QuantityMilli, input.Unit, id); err != nil {
			return fmt.Errorf("update selection: %w", err)
		}
		if err := renameWish(ctx, tx, caseID, before, FurnishingRef{Space: input.Location, Name: input.Item}); err != nil {
			return err
		}
		if err := detachSelectionPhotos(ctx, tx, id); err != nil {
			return err
		}
		if err := attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerSelection, id); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return Selection{}, err
	}
	return s.GetSelection(ctx, id)
}

func (s *Store) SetSelectionTrade(ctx context.Context, id int64, input SelectionTradeInput) (Selection, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		err := tx.QueryRowContext(ctx, `UPDATE material_selections SET trade = ? WHERE id = ? RETURNING case_id`, strings.TrimSpace(input.Trade), id).Scan(&caseID)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return Selection{}, err
	}
	return s.GetSelection(ctx, id)
}

func (s *Store) DeleteSelection(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		caseID, err := deletableSelectionCase(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := detachSelectionPhotos(ctx, tx, id); err != nil {
			return err
		}
		if err := keepSurfacesOfPlace(ctx, tx, id); err != nil {
			return err
		}
		if err := keepPinsOfPlace(ctx, tx, id); err != nil {
			return err
		}
		if err := keepClientItemOfPlace(ctx, tx, id); err != nil {
			return err
		}
		keepFamilyCommentsOfPlace(tx, id)
		if _, err := tx.ExecContext(ctx, `DELETE FROM material_selections WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete selection: %w", err)
		}
		if err := clearSelectionsReminderWithoutDrafts(ctx, tx, caseID); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func unansweredSelectionCase(ctx context.Context, tx *Tx, id int64) (int64, error) {
	return selectionCaseIn(ctx, tx, id, SelectionDraft)
}

func deletableSelectionCase(ctx context.Context, tx *Tx, id int64) (int64, error) {
	return selectionCaseIn(ctx, tx, id, SelectionDraft, SelectionRejected)
}

func selectionCaseIn(ctx context.Context, tx *Tx, id int64, allowed ...SelectionStatus) (int64, error) {
	var caseID int64
	var status SelectionStatus
	err := tx.QueryRowContext(ctx, `SELECT case_id, status FROM material_selections WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &status)
	if err != nil {
		return 0, notFoundIfNoRows(err)
	}
	if !slices.Contains(allowed, status) {
		return 0, fmt.Errorf("%w: a confirmed selection cannot be changed", ErrWrongState)
	}
	return caseID, nil
}

func detachSelectionPhotos(ctx context.Context, tx *Tx, id int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE photos SET selection_id = NULL WHERE selection_id = ?`, id); err != nil {
		return fmt.Errorf("detach selection photos: %w", err)
	}
	return nil
}
