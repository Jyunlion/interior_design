package httpapi

import (
	"context"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareCrewClaim struct {
	ID           int64                 `json:"id"`
	Amount       int64                 `json:"amount"`
	Description  string                `json:"description"`
	Claimant     string                `json:"claimant"`
	Status       store.CrewClaimStatus `json:"status"`
	ReturnReason string                `json:"returnReason"`
	CreatedAt    time.Time             `json:"createdAt"`
	ResolvedAt   *time.Time            `json:"resolvedAt"`
	PhotoIDs     []int64               `json:"photoIds"`
	Resubmitted  bool                  `json:"resubmitted"`
	Resubmission bool                  `json:"resubmission"`

	RecordedAmount *int64 `json:"recordedAmount,omitempty"`
	AdjustReason   string `json:"adjustReason,omitempty"`
}

func (a *api) registerCrewClaims(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/crew-claims":   a.listCrewClaims,
		"POST /api/crew-claims/{id}/record": a.recordCrewClaim,
		"POST /api/crew-claims/{id}/return": a.returnCrewClaim,

		"POST /api/crew-contacts/{id}/claims/record": a.recordCrewContactClaims,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/crew-claim-photos", a.limitShareWrite(a.uploadCrewClaimPhoto))
	mux.HandleFunc("POST /api/share/{token}/crew-claims", a.limitShareWrite(a.submitCrewClaim))
	mux.HandleFunc("POST /api/share/{token}/crew-claims/{id}/withdraw", a.limitShareWrite(a.withdrawCrewClaim))
}

func (a *api) shareCrewClaims(ctx context.Context, assignment store.CrewAssignment) ([]shareCrewClaim, error) {
	claims, err := a.store.ListAssignmentCrewClaims(ctx, assignment)
	if err != nil {
		return nil, err
	}
	shared := make([]shareCrewClaim, 0, len(claims))
	for _, claim := range claims {
		shared = append(shared, shareCrewClaim{ID: claim.ID, Amount: claim.Amount, Description: claim.Description, Claimant: claim.Claimant,
			Status: claim.CrewStatus(), ReturnReason: claim.ReturnReason, CreatedAt: claim.CreatedAt, ResolvedAt: claim.ResolvedAt, PhotoIDs: claim.PhotoIDs,
			Resubmitted: claim.Resubmitted, Resubmission: claim.ResubmittedFrom != nil, RecordedAmount: claim.AdjustedAmount(), AdjustReason: claim.ShortfallReason()})
	}
	return shared, nil
}

func (a *api) listCrewClaims(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	claims, err := a.store.ListCrewClaims(r.Context(), id)
	respond(w, http.StatusOK, claims, err)
}

func (a *api) recordCrewClaim(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewClaimRecordInput
	if !decodeJSON(w, r, &input) {
		return
	}
	claim, _, err := a.store.RecordCrewClaim(r.Context(), id, input)
	respond(w, http.StatusOK, claim, err)
}

func (a *api) recordCrewContactClaims(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewClaimBatchRecordInput
	if !decodeJSON(w, r, &input) {
		return
	}
	claims, err := a.store.RecordCrewContactClaims(r.Context(), id, input)
	respond(w, http.StatusOK, claims, err)
}

func (a *api) returnCrewClaim(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewClaimReturnInput
	if !decodeJSON(w, r, &input) {
		return
	}
	claim, err := a.store.ReturnCrewClaim(r.Context(), id, input)
	respond(w, http.StatusOK, claim, err)
}

func (a *api) uploadCrewClaimPhoto(w http.ResponseWriter, r *http.Request) {
	_, assignment, ok := a.crewAssignmentToPay(w, r)
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxPhotoBytes+(1<<20))
	file, header, err := r.FormFile("photo")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇照片（15 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	a.shareUploads.Lock()
	photo, err := a.store.SaveCrewClaimPhoto(r.Context(), assignment, header.Header.Get("Content-Type"), file)
	a.shareUploads.Unlock()
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]int64{"id": photo.ID})
}

func (a *api) submitCrewClaim(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignmentToPay(w, r)
	if !ok {
		return
	}
	var input store.CrewClaimInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.CreateCrewClaim(r.Context(), assignment, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusCreated, view, err)
}

func (a *api) withdrawCrewClaim(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignmentToPay(w, r)
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.WithdrawCrewClaim(r.Context(), assignment, id); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
