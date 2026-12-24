package httpapi

import (
	"net/http"
	"strconv"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var signatureKinds = map[string]store.SignatureKind{
	string(store.SignQuote):       store.SignQuote,
	string(store.SignChangeOrder): store.SignChangeOrder,
	string(store.SignAcceptance):  store.SignAcceptance,
	string(store.SignSettlement):  store.SignSettlement,
	string(store.SignDrawing):     store.SignDrawing,
	string(store.SignHandover):    store.SignHandover,

	string(store.SignDesignAgreement): store.SignDesignAgreement,

	string(store.SignConstructionContract): store.SignConstructionContract,
}

func (a *api) getSignature(w http.ResponseWriter, r *http.Request) {
	kind, known := signatureKinds[r.PathValue("kind")]
	if !known {
		writeError(w, http.StatusNotFound, "not_found", "找不到簽名")
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	a.serveSignature(w, r, kind, id)
}

func (a *api) getShareSignature(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	switch link.Kind {
	case store.ShareQuote:
		a.serveSignature(w, r, store.SignQuote, link.TargetID)
	case store.ShareChangeOrder:
		a.serveSignature(w, r, store.SignChangeOrder, link.TargetID)
	case store.ShareAcceptance:
		a.serveSignature(w, r, store.SignAcceptance, link.CaseID)
	case store.ShareSettlement:
		a.serveSignature(w, r, store.SignSettlement, link.TargetID)
	case store.ShareDrawingApproval:
		a.serveSignature(w, r, store.SignDrawing, link.TargetID)
	case store.ShareHandover:
		a.serveSignature(w, r, store.SignHandover, link.CaseID)
	case store.ShareDesignAgreement:
		a.serveSignature(w, r, store.SignDesignAgreement, link.TargetID)
	case store.ShareConstructionContract:
		a.serveSignature(w, r, store.SignConstructionContract, link.TargetID)
	default:
		writeError(w, http.StatusNotFound, "not_found", "找不到簽名")
	}
}

func (a *api) serveSignature(w http.ResponseWriter, r *http.Request, kind store.SignatureKind, targetID int64) {
	signature, err := a.store.GetSignature(r.Context(), kind, targetID)
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "找不到簽名")
		return
	}
	image := signature.PNG()
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Cache-Control", "private, max-age=86400")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Length", strconv.Itoa(len(image)))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(image)
}
