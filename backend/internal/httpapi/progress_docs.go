package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func confirmedQuoteForClient(quotes []store.Quote) *store.Quote {
	for _, quote := range quotes {
		if quote.Status == store.QuoteConfirmed {
			quote = quote.ForClient()
			quote.ShareToken = ""
			return &quote
		}
	}
	return nil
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

func (a *api) selectionConfirmed(ctx context.Context, selectionID int64) bool {
	selection, err := a.store.GetSelection(ctx, selectionID)
	return err == nil && selection.Status == store.SelectionConfirmed
}

func (a *api) sharePhotoVisible(ctx context.Context, link store.ShareLink, photo store.Photo) bool {
	if link.Kind == store.SharePeer {
		return photoVisible(link, photo) && a.store.PhotoInUse(ctx, photo.ID)
	}
	if photoVisible(link, photo) {
		return true
	}
	if link.Kind == store.ShareCrew && photo.CrewHandoffID != nil {
		return a.crewHandoffPhotoVisible(ctx, link, photo)
	}
	if link.Kind == store.ShareCrew && photo.SelectionID != nil && photo.CaseID == link.CaseID && photo.ExpenseID == nil {
		return a.store.CrewSelectionPhotoVisible(ctx, link.TargetID, photo.ID)
	}
	if link.Kind == store.ShareCrew || link.Kind == store.SharePunch {
		return a.punchPhotoVisible(ctx, link, photo)
	}
	if link.Kind == store.ShareAcceptance {
		return a.store.PassedPunchPhoto(ctx, link.CaseID, photo)
	}
	if link.Kind == store.ShareQuote {
		return photo.CaseID == link.CaseID && photo.ExpenseID == nil && a.store.QuotePhotoVisible(ctx, link.CaseID, link.TargetID, photo.ID)
	}
	if link.Kind == store.ShareProposal {
		return photo.CaseID == link.CaseID && photo.ExpenseID == nil && a.store.ProposalPhotoVisible(ctx, link.TargetID, photo.ID)
	}
	if link.Kind == store.ShareHandover {
		return photo.CaseID == link.CaseID && photo.ExpenseID == nil && a.store.HandoverPhotoVisible(ctx, link.CaseID, photo.ID)
	}
	if link.Kind != store.ShareProgress || photo.CaseID != link.CaseID {
		return false
	}
	if photo.ExpenseID == nil && photo.ChangeOrderID != nil && a.changeOrderVisibleToClient(ctx, link.CaseID, *photo.ChangeOrderID) {
		return true
	}
	if photo.ExpenseID == nil && photo.SelectionID != nil && a.selectionConfirmed(ctx, *photo.SelectionID) {
		return true
	}
	return a.beforeAfterPhotoVisible(ctx, link, photo) || a.store.ClientPhotoVisible(ctx, link.CaseID, photo.ID) || a.store.WeeklyReportPhotoVisible(ctx, link.CaseID, photo.ID)
}
