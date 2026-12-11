package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) confirmedQuoteForClient(ctx context.Context, caseID int64) (*store.Quote, error) {
	quotes, err := a.store.ListQuotes(ctx, caseID)
	if err != nil {
		return nil, err
	}
	for _, quote := range quotes {
		if quote.Status == store.QuoteConfirmed {
			quote.Items = store.WithoutCosts(quote.Items)
			quote.ShareToken = ""
			return &quote, nil
		}
	}
	return nil, nil
}

func (a *api) getShareProgressSignature(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if link.Kind != store.ShareProgress || !a.progressSignatureVisible(r.Context(), link.CaseID, r.PathValue("kind"), id) {
		writeError(w, http.StatusNotFound, "not_found", "找不到簽名")
		return
	}
	a.serveSignature(w, r, store.SignatureKind(r.PathValue("kind")), id)
}

func (a *api) progressSignatureVisible(ctx context.Context, caseID int64, kind string, id int64) bool {
	switch store.SignatureKind(kind) {
	case store.SignQuote:
		quote, err := a.store.GetQuote(ctx, id)
		return err == nil && quote.CaseID == caseID && quote.Status == store.QuoteConfirmed
	case store.SignChangeOrder:
		return a.changeOrderVisibleToClient(ctx, caseID, id)
	default:
		return false
	}
}

func (a *api) changeOrderVisibleToClient(ctx context.Context, caseID, orderID int64) bool {
	order, err := a.store.GetChangeOrder(ctx, orderID)
	return err == nil && order.CaseID == caseID && order.Status != store.ChangeOrderDraft
}

func (a *api) sharePhotoVisible(ctx context.Context, link store.ShareLink, photo store.Photo) bool {
	if photoVisible(link, photo) {
		return true
	}
	if link.Kind == store.ShareCrew || link.Kind == store.SharePunch {
		return a.punchPhotoVisible(ctx, link, photo)
	}
	if link.Kind != store.ShareProgress || photo.CaseID != link.CaseID || photo.ExpenseID != nil || photo.ChangeOrderID == nil {
		return false
	}
	return a.changeOrderVisibleToClient(ctx, link.CaseID, *photo.ChangeOrderID)
}
