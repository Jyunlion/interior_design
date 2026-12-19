package httpapi

import (
	"context"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareClosing struct {
	Handover   *shareClosingHandover   `json:"handover"`
	Settlement *store.SettlementRecord `json:"settlement"`
}

type shareClosingHandover struct {
	SignedAt *time.Time                 `json:"signedAt"`
	SignedBy string                     `json:"signedBy"`
	Items    []shareClosingHandoverItem `json:"items"`
}

type shareClosingHandoverItem struct {
	Name       string     `json:"name"`
	Quantity   int        `json:"quantity"`
	Note       string     `json:"note"`
	ReceivedAt *time.Time `json:"receivedAt"`
}

func (a *api) getShareClosing(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	c, err := a.store.GetCase(r.Context(), link.CaseID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	if link.Kind != store.ShareProgress || c.AcceptedAt == nil {
		writeError(w, http.StatusNotFound, "not_found", "驗收後才有結案資料")
		return
	}
	closing, err := a.buildClosing(r.Context(), c)
	respond(w, http.StatusOK, closing, err)
}

func (a *api) buildClosing(ctx context.Context, c store.Case) (shareClosing, error) {
	ctx = store.WithLoadedCase(ctx, c)
	closing := shareClosing{}
	handover, err := a.store.CaseHandover(ctx, c.ID)
	if err != nil {
		return closing, err
	}
	if handover.Signed && handover.SignedAt != nil {
		items := make([]shareClosingHandoverItem, len(handover.Items))
		for i, item := range handover.Items {
			items[i] = shareClosingHandoverItem{Name: item.Name, Quantity: item.Quantity, Note: item.Note, ReceivedAt: item.ReceivedAt}
		}
		closing.Handover = &shareClosingHandover{SignedAt: handover.SignedAt, SignedBy: handover.SignedBy, Items: items}
	}
	overview, err := a.store.Settlement(ctx, c.ID)
	if err != nil {
		return closing, err
	}
	if overview.Latest != nil && overview.Latest.ConfirmedAt != nil {
		closing.Settlement = shareSettlement(*overview.Latest)
	}
	return closing, nil
}
