package store

import (
	"context"
	"fmt"
	"strings"
	"sync"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type caseReadsKey struct{}

type caseReads struct {
	caseID      int64
	tokensMu    sync.Mutex
	shareTokens map[ShareKind]map[int64]string
	photosMu    sync.Mutex
	photos      map[photoOwner]map[int64][]int64
	itemsMu     sync.Mutex
	items       map[ownerKind]map[int64][]domain.LineItem
}

func WithCaseReads(ctx context.Context, caseID int64) context.Context {
	return context.WithValue(ctx, caseReadsKey{}, &caseReads{caseID: caseID})
}

func caseReadsFor(ctx context.Context, scope caseScope) (*caseReads, bool) {
	reads, ok := ctx.Value(caseReadsKey{}).(*caseReads)
	return reads, ok && !scope.all && reads.caseID == scope.id
}

func (r *caseReads) shareTokensOf(ctx context.Context, q queryer, kind ShareKind) (map[int64]string, error) {
	r.tokensMu.Lock()
	defer r.tokensMu.Unlock()
	if r.shareTokens == nil {
		tokens := map[ShareKind]map[int64]string{}
		err := eachRow(ctx, q, "case share tokens",
			`SELECT kind, target_id, token FROM share_links WHERE case_id = ? AND revoked_at IS NULL ORDER BY created_at`, []any{r.caseID},
			func(row rowScanner) error {
				var kind ShareKind
				var targetID int64
				var token string
				if err := row.Scan(&kind, &targetID, &token); err != nil {
					return err
				}
				if tokens[kind] == nil {
					tokens[kind] = map[int64]string{}
				}
				tokens[kind][targetID] = token
				return nil
			})
		if err != nil {
			return nil, err
		}
		r.shareTokens = tokens
	}
	if tokens := r.shareTokens[kind]; tokens != nil {
		return tokens, nil
	}
	return map[int64]string{}, nil
}

var casePhotoOwners = []photoOwner{
	photoOwnerSiteLog, photoOwnerChangeOrder, photoOwnerPunchItem, photoOwnerSelection, photoOwnerExpense, photoOwnerRepair,
	photoOwnerCrew, photoOwnerClientRequest, photoOwnerPunchFix, photoOwnerCrewRequest, photoOwnerCrewClaim, photoOwnerClientTodo,
	photoOwnerCrewHandoff, photoOwnerCrewRework, photoOwnerCrewIssue,
}

func casePhotoOwnersQuery() string {
	columns := make([]string, len(casePhotoOwners))
	for i, owner := range casePhotoOwners {
		columns[i] = photoOwnerColumns[owner]
	}
	return `SELECT id, ` + strings.Join(columns, ", ") + ` FROM photos WHERE case_id = ? AND COALESCE(` + strings.Join(columns, ", ") + `) IS NOT NULL ORDER BY id`
}

func (r *caseReads) photoIDsOf(ctx context.Context, q queryer, owner photoOwner) (map[int64][]int64, error) {
	r.photosMu.Lock()
	defer r.photosMu.Unlock()
	if r.photos == nil {
		photos := map[photoOwner]map[int64][]int64{}
		for _, owner := range casePhotoOwners {
			photos[owner] = map[int64][]int64{}
		}
		err := eachRow(ctx, q, "case photo owners", casePhotoOwnersQuery(), []any{r.caseID},
			func(row rowScanner) error {
				var id int64
				owners := make([]*int64, len(casePhotoOwners))
				targets := make([]any, 0, len(casePhotoOwners)+1)
				targets = append(targets, &id)
				for i := range owners {
					targets = append(targets, &owners[i])
				}
				if err := row.Scan(targets...); err != nil {
					return err
				}
				for i, ownerID := range owners {
					if ownerID != nil {
						photos[casePhotoOwners[i]][*ownerID] = append(photos[casePhotoOwners[i]][*ownerID], id)
					}
				}
				return nil
			})
		if err != nil {
			return nil, err
		}
		r.photos = photos
	}
	if photos, ok := r.photos[owner]; ok {
		return photos, nil
	}
	return nil, fmt.Errorf("photo owner %d is not loaded per case", owner)
}

func (r *caseReads) itemsOf(ctx context.Context, q queryer, kind ownerKind) (map[int64][]domain.LineItem, error) {
	r.itemsMu.Lock()
	defer r.itemsMu.Unlock()
	if r.items == nil {
		items := map[ownerKind]map[int64][]domain.LineItem{ownerQuote: {}, ownerChangeOrder: {}}
		err := eachRow(ctx, q, "case line items",
			`SELECT owner_kind, owner_id, position, trade, name, unit, quantity_milli, unit_price, brand_model, note, unit_cost, COALESCE(selection_id, 0), space, outlet_kind, outlet_count
			 FROM line_items WHERE owner_kind = ? AND owner_id IN (SELECT id FROM quotes WHERE case_id = ?)
			 UNION ALL
			 SELECT owner_kind, owner_id, position, trade, name, unit, quantity_milli, unit_price, brand_model, note, unit_cost, COALESCE(selection_id, 0), space, outlet_kind, outlet_count
			 FROM line_items WHERE owner_kind = ? AND owner_id IN (SELECT id FROM change_orders WHERE case_id = ?)
			 ORDER BY owner_kind, owner_id, position`, []any{ownerQuote, r.caseID, ownerChangeOrder, r.caseID},
			func(row rowScanner) error {
				var kind ownerKind
				var ownerID int64
				var position int
				var item domain.LineItem
				if err := row.Scan(&kind, &ownerID, &position, &item.Trade, &item.Name, &item.Unit, &item.QuantityMilli, &item.UnitPrice, &item.BrandModel, &item.Note, &item.UnitCost, &item.SelectionID, &item.Space, &item.OutletKind, &item.OutletCount); err != nil {
					return err
				}
				items[kind][ownerID] = append(items[kind][ownerID], item)
				return nil
			})
		if err != nil {
			return nil, err
		}
		r.items = items
	}
	if items, ok := r.items[kind]; ok {
		return items, nil
	}
	return nil, fmt.Errorf("line items of %s are not loaded per case", kind)
}
