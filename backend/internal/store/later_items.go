package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type LaterItemInput struct {
	Key  string          `json:"key"`
	Left int             `json:"left"`
	Item domain.LineItem `json:"item"`
}

type LaterItemsInput struct {
	Batch   string           `json:"batch"`
	TaxRate int              `json:"taxRate"`
	Items   []LaterItemInput `json:"items"`
}

type LaterItemUse struct {
	Kind     string `json:"kind"`
	ID       int64  `json:"id"`
	Number   int64  `json:"number"`
	CaseID   int64  `json:"caseId"`
	CaseName string `json:"caseName"`
}

type LaterItemView struct {
	Key         string          `json:"key"`
	Item        domain.LineItem `json:"item"`
	Amount      int64           `json:"amount"`
	TaxRate     int             `json:"taxRate"`
	PostponedAt string          `json:"postponedAt"`
	Used        *LaterItemUse   `json:"used,omitempty"`
}

type EarlierLaterItems struct {
	CaseID   int64           `json:"caseId"`
	CaseName string          `json:"caseName"`
	Items    []LaterItemView `json:"items"`
}

type LaterItems struct {
	Items   []LaterItemView     `json:"items"`
	Earlier []EarlierLaterItems `json:"earlier"`
}

const (
	maxLaterItems    = 300
	maxLaterKeyRunes = 80
)

const sameClientCases = `SELECT c.id, c.name, c.later_items, c.accepted_at IS NOT NULL OR c.archived_at IS NOT NULL
	 FROM cases own JOIN cases c ON c.id = own.id OR (NOT own.is_sample AND NOT c.is_sample AND TRIM(own.client_name) <> '' AND TRIM(c.client_name) = TRIM(own.client_name)
	  AND ((TRIM(own.client_phone) <> '' AND TRIM(c.client_phone) = TRIM(own.client_phone))
	   OR (TRIM(own.address) <> '' AND TRIM(c.address) = TRIM(own.address))
	   OR (TRIM(own.client_phone || own.address) = '' AND TRIM(c.client_phone || c.address) = '')))
	 WHERE own.id = ? ORDER BY c.id`

const laterItemLines = `SELECT o.case_id, l.owner_kind, o.id, o.number, l.trade, l.name, l.space
	 FROM (SELECT DISTINCT ON (case_id) case_id, '` + string(ownerQuote) + `' AS kind, id, version AS number FROM quotes WHERE case_id = ANY(?) ORDER BY case_id, version DESC) o
	 JOIN line_items l ON l.owner_kind = o.kind AND l.owner_id = o.id
	 UNION ALL
	 SELECT o.case_id, l.owner_kind, o.id, o.number, l.trade, l.name, l.space
	 FROM change_orders o JOIN line_items l ON l.owner_kind = '` + string(ownerChangeOrder) + `' AND l.owner_id = o.id
	 WHERE o.case_id = ANY(?) AND o.status <> '` + string(ChangeOrderRejected) + `' AND l.quantity_milli > 0
	 ORDER BY 1, 2, 3`

type laterCase struct {
	id     int64
	name   string
	closed bool
	items  []domain.LaterItem
}

type laterLine struct {
	use  LaterItemUse
	item domain.LineItem
}

func parseLaterItems(encoded string) ([]domain.LaterItem, error) {
	items := []domain.LaterItem{}
	if err := json.Unmarshal([]byte(encoded), &items); err != nil {
		return nil, fmt.Errorf("decode later items: %w", err)
	}
	return items, nil
}

func (s *Store) LaterItems(ctx context.Context, caseID int64) (LaterItems, error) {
	cases := []laterCase{}
	names := map[int64]string{}
	ids := []int64{}
	err := eachRow(ctx, s.db, "later items", sameClientCases, []any{caseID}, func(row rowScanner) error {
		var c laterCase
		var encoded string
		if err := row.Scan(&c.id, &c.name, &encoded, &c.closed); err != nil {
			return err
		}
		var err error
		if c.items, err = parseLaterItems(encoded); err != nil {
			return err
		}
		cases, ids = append(cases, c), append(ids, c.id)
		names[c.id] = c.name
		return nil
	})
	if err != nil {
		return LaterItems{}, err
	}
	if len(cases) == 0 {
		return LaterItems{}, ErrNotFound
	}
	listed := LaterItems{Items: []LaterItemView{}, Earlier: []EarlierLaterItems{}}
	if !slices.ContainsFunc(cases, func(c laterCase) bool { return len(c.items) > 0 }) {
		return listed, nil
	}
	lines := []laterLine{}
	err = eachRow(ctx, s.db, "later item lines", laterItemLines, []any{ids, ids}, func(row rowScanner) error {
		var line laterLine
		if err := row.Scan(&line.use.CaseID, &line.use.Kind, &line.use.ID, &line.use.Number, &line.item.Trade, &line.item.Name, &line.item.Space); err != nil {
			return err
		}
		line.use.CaseName = names[line.use.CaseID]
		lines = append(lines, line)
		return nil
	})
	if err != nil {
		return LaterItems{}, err
	}
	for _, c := range cases {
		views := laterItemViews(c, lines)
		if c.id == caseID {
			listed.Items = views
			continue
		}
		waiting := slices.DeleteFunc(views, func(view LaterItemView) bool { return view.Used != nil })
		if c.id < caseID && c.closed && len(waiting) > 0 {
			listed.Earlier = append(listed.Earlier, EarlierLaterItems{CaseID: c.id, CaseName: c.name, Items: waiting})
		}
	}
	return listed, nil
}

func laterItemViews(c laterCase, lines []laterLine) []LaterItemView {
	quote, used := []domain.LineItem{}, []domain.LineItem{}
	uses := []LaterItemUse{}
	for _, line := range lines {
		if line.use.CaseID == c.id && line.use.Kind == string(ownerQuote) {
			quote = append(quote, line.item)
		} else if line.use.CaseID >= c.id {
			used, uses = append(used, line.item), append(uses, line.use)
		}
	}
	views := []LaterItemView{}
	for i, outcome := range domain.LaterOutcomes(c.items, quote, used) {
		if outcome.State == domain.LaterBackInQuote {
			continue
		}
		later := c.items[i]
		view := LaterItemView{Key: later.Key, Item: later.Item, Amount: later.Item.Amount(), TaxRate: later.TaxRate, PostponedAt: later.PostponedAt}
		if outcome.State == domain.LaterUsed {
			view.Used = &uses[outcome.Use]
		}
		views = append(views, view)
	}
	return views
}

func (input LaterItemsInput) checked(now string) ([]domain.LaterItem, error) {
	if strings.TrimSpace(input.Batch) == "" || tooLong(input.Batch, maxLaterKeyRunes) {
		return nil, fmt.Errorf("%w: invalid batch", ErrInvalid)
	}
	if !domain.ValidTaxRate(input.TaxRate) {
		return nil, fmt.Errorf("%w: tax rate must be 0 or %d", ErrInvalid, domain.BusinessTaxPercent)
	}
	lines := make([]domain.LineItem, len(input.Items))
	keys := map[string]bool{}
	for i, item := range input.Items {
		if strings.TrimSpace(item.Key) == "" || tooLong(item.Key, maxLaterKeyRunes) || keys[item.Key] {
			return nil, fmt.Errorf("%w: item %d has an invalid key", ErrInvalid, i+1)
		}
		if item.Left < 0 || item.Left > maxLaterItems {
			return nil, fmt.Errorf("%w: item %d has an invalid count", ErrInvalid, i+1)
		}
		keys[item.Key] = true
		lines[i] = item.Item.WithoutListSource().WithoutSelection()
	}
	lines, err := normalizeItems(lines, false)
	if err != nil {
		return nil, err
	}
	later := make([]domain.LaterItem, len(lines))
	for i, line := range lines {
		later[i] = domain.LaterItem{Key: input.Items[i].Key, Left: input.Items[i].Left, Item: line, Batch: input.Batch, TaxRate: input.TaxRate, PostponedAt: now}
	}
	return later, nil
}

func (s *Store) PostponeItems(ctx context.Context, caseID int64, input LaterItemsInput) (LaterItems, error) {
	added, err := input.checked(s.timestamp())
	if err != nil {
		return LaterItems{}, err
	}
	return s.changeLaterItems(ctx, caseID, func(items []domain.LaterItem) ([]domain.LaterItem, error) {
		kept := slices.DeleteFunc(items, func(item domain.LaterItem) bool {
			return item.Batch == input.Batch || slices.ContainsFunc(added, func(other domain.LaterItem) bool { return other.Key == item.Key })
		})
		if len(kept)+len(added) > maxLaterItems {
			return nil, fmt.Errorf("%w: too many later items", ErrInvalid)
		}
		return append(kept, added...), nil
	})
}

func (s *Store) DropLaterItem(ctx context.Context, caseID int64, key string) (LaterItems, error) {
	return s.changeLaterItems(ctx, caseID, func(items []domain.LaterItem) ([]domain.LaterItem, error) {
		return slices.DeleteFunc(items, func(item domain.LaterItem) bool { return item.Key == key }), nil
	})
}

func (s *Store) changeLaterItems(ctx context.Context, caseID int64, change func([]domain.LaterItem) ([]domain.LaterItem, error)) (LaterItems, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var stored string
		if err := tx.QueryRowContext(ctx, `SELECT later_items FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&stored); err != nil {
			return notFoundIfNoRows(err)
		}
		items, err := parseLaterItems(stored)
		if err != nil {
			return err
		}
		if items, err = change(items); err != nil {
			return err
		}
		encoded, err := json.Marshal(items)
		if err != nil {
			return fmt.Errorf("encode later items: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE cases SET later_items = ? WHERE id = ?`, string(encoded), caseID); err != nil {
			return fmt.Errorf("save later items: %w", err)
		}
		return nil
	})
	if err != nil {
		return LaterItems{}, err
	}
	return s.LaterItems(ctx, caseID)
}
