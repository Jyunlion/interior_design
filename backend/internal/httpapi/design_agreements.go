package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerDesignAgreements(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/design-agreements":           a.listDesignAgreements,
		"POST /api/cases/{id}/design-agreements":          a.startDesignAgreement,
		"GET /api/design-agreements/{id}":                 a.designAgreementAction(a.store.GetDesignAgreement),
		"PUT /api/design-agreements/{id}":                 a.updateDesignAgreement,
		"DELETE /api/design-agreements/{id}":              a.deleteDesignAgreement,
		"POST /api/design-agreements/{id}/send":           a.designAgreementAction(a.store.SendDesignAgreement),
		"POST /api/design-agreements/{id}/withdraw":       a.designAgreementAction(a.store.WithdrawDesignAgreement),
		"POST /api/design-agreements/{id}/stop":           a.designAgreementAction(a.store.StopDesignAgreement),
		"PUT /api/design-agreements/{id}/valid-until":     a.setDesignAgreementValidUntil,
		"POST /api/cases/{id}/design-fees/extra-revision": a.addExtraRevision,
		"POST /api/design-agreements/{id}/reminded":       a.designAgreementAction(a.store.RecordDesignAgreementReminder),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) designAgreementAction(act func(context.Context, int64) (store.DesignAgreement, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		agreement, err := act(r.Context(), id)
		respond(w, http.StatusOK, agreement, err)
	}
}

func (a *api) listDesignAgreements(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	agreements, err := a.store.ListDesignAgreements(r.Context(), id)
	respond(w, http.StatusOK, agreements, err)
}

func (a *api) startDesignAgreement(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	agreement, err := a.store.StartDesignAgreement(r.Context(), id)
	respond(w, http.StatusCreated, agreement, err)
}

func (a *api) updateDesignAgreement(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DesignAgreementInput
	if !decodeJSON(w, r, &input) {
		return
	}
	agreement, err := a.store.UpdateDesignAgreement(r.Context(), id, input)
	respond(w, http.StatusOK, agreement, err)
}

func (a *api) setDesignAgreementValidUntil(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ValidUntilInput
	if !decodeJSON(w, r, &input) {
		return
	}
	agreement, err := a.store.SetDesignAgreementValidUntil(r.Context(), id, input)
	respond(w, http.StatusOK, agreement, err)
}

func (a *api) addExtraRevision(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ExtraRevisionInput
	if !decodeJSON(w, r, &input) {
		return
	}
	fee, err := a.store.AddExtraRevision(r.Context(), id, input)
	respond(w, http.StatusCreated, fee, err)
}

func (a *api) deleteDesignAgreement(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteDesignAgreement(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type shareDesignAgreement struct {
	store.DesignAgreement
	LatestVersion int    `json:"latestVersion"`
	LatestSigned  bool   `json:"latestSigned"`
	LatestToken   string `json:"latestToken,omitempty"`
}

func (a *api) buildShareDesignAgreement(ctx context.Context, link store.ShareLink) (*shareDesignAgreement, error) {
	agreement, err := a.store.GetDesignAgreement(ctx, link.TargetID)
	if err != nil {
		return nil, err
	}
	view := &shareDesignAgreement{DesignAgreement: agreement.ForClient(), LatestVersion: agreement.Version}
	if agreement.Superseded {
		latest, err := a.store.LatestSentDesignAgreement(ctx, agreement.CaseID)
		if err != nil {
			return nil, err
		}
		view.LatestVersion, view.LatestSigned, view.LatestToken = latest.Version, latest.Status == store.DesignAgreementConfirmed, latest.ShareToken
	}
	return view, nil
}

type shareSignedAgreement struct {
	Version     int        `json:"version"`
	Total       int64      `json:"total"`
	ConfirmedAt *time.Time `json:"confirmedAt"`
	Token       string     `json:"token"`
}

func signedAgreement(agreements []store.DesignAgreementBrief) *shareSignedAgreement {
	for _, agreement := range agreements {
		if agreement.Status == store.DesignAgreementConfirmed {
			return &shareSignedAgreement{Version: agreement.Version, Total: agreement.Total, ConfirmedAt: agreement.ConfirmedAt, Token: agreement.ShareToken}
		}
	}
	return nil
}

type shareSeparateDesignFee struct {
	Version int   `json:"version"`
	Total   int64 `json:"total"`
	Credit  int64 `json:"credit,omitempty"`
	Unpaid  int64 `json:"unpaid,omitempty"`
}

func separateDesignFee(signed *store.SignedDesignFee) *shareSeparateDesignFee {
	if signed == nil {
		return nil
	}
	fee := &shareSeparateDesignFee{Version: signed.Version, Total: signed.Total, Credit: signed.Credit}
	if signed.Credit > 0 {
		fee.Unpaid = signed.Unpaid
	}
	return fee
}

func designAgreementTodos(today string, agreements []store.DesignAgreementBrief) []clientTodo {
	todos := []clientTodo{}
	for _, agreement := range agreements {
		if agreement.Status == store.DesignAgreementSent {
			todos = append(todos, clientTodo{Kind: todoDesignAgreement, Title: fmt.Sprintf("設計委託單 第 %d 版", agreement.Version), Amount: agreement.Total, Token: agreement.ShareToken,
				DueOn: agreement.ValidUntil, Overdue: agreement.ExpiredOn(today), targetID: agreement.ID, since: agreement.SentAt, remindedAt: agreement.LastRemindedAt, remindCount: agreement.RemindCount})
		}
	}
	return todos
}
