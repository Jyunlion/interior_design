package httpapi

import (
	"context"
	"fmt"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerConstructionContracts(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/construction-contracts":     a.listConstructionContracts,
		"POST /api/cases/{id}/construction-contracts":    a.contractAction(http.StatusCreated, a.store.StartConstructionContract),
		"GET /api/construction-contracts/{id}":           a.contractAction(http.StatusOK, a.store.GetConstructionContract),
		"PUT /api/construction-contracts/{id}":           a.updateConstructionContract,
		"DELETE /api/construction-contracts/{id}":        a.deleteConstructionContract,
		"POST /api/construction-contracts/{id}/send":     a.contractAction(http.StatusOK, a.store.SendConstructionContract),
		"POST /api/construction-contracts/{id}/withdraw": a.contractAction(http.StatusOK, a.store.WithdrawConstructionContract),
		"POST /api/construction-contracts/{id}/stop":     a.contractAction(http.StatusOK, a.store.StopConstructionContract),
		"POST /api/construction-contracts/{id}/reminded": a.contractAction(http.StatusOK, a.store.RecordConstructionContractReminder),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) contractAction(status int, act func(context.Context, int64) (store.ConstructionContract, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		contract, err := act(r.Context(), id)
		respond(w, status, contract, err)
	}
}

func (a *api) listConstructionContracts(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	contracts, err := a.store.ListConstructionContracts(r.Context(), id)
	respond(w, http.StatusOK, contracts, err)
}

func (a *api) updateConstructionContract(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ConstructionContractInput
	if !decodeJSON(w, r, &input) {
		return
	}
	contract, err := a.store.UpdateConstructionContract(r.Context(), id, input)
	respond(w, http.StatusOK, contract, err)
}

func (a *api) deleteConstructionContract(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteConstructionContract(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type shareConstructionContract struct {
	store.ConstructionContract
	LatestVersion int    `json:"latestVersion"`
	LatestSigned  bool   `json:"latestSigned"`
	LatestToken   string `json:"latestToken,omitempty"`
}

func (a *api) buildShareConstructionContract(ctx context.Context, link store.ShareLink) (*shareConstructionContract, error) {
	contract, err := a.store.GetConstructionContract(ctx, link.TargetID)
	if err != nil {
		return nil, err
	}
	view := &shareConstructionContract{ConstructionContract: contract.ForClient(), LatestVersion: contract.Version}
	if contract.Superseded {
		latest, err := a.store.LatestSentConstructionContract(ctx, contract.CaseID)
		if err != nil {
			return nil, err
		}
		view.LatestVersion, view.LatestSigned, view.LatestToken = latest.Version, latest.Status == store.DocumentConfirmed, latest.ShareToken
	}
	return view, nil
}

func contractOpen(contract store.ConstructionContract) bool {
	return contract.Status == store.DocumentSent && !contract.Superseded
}

func signedContract(contracts []store.ConstructionContractBrief) *shareSignedAgreement {
	for _, contract := range contracts {
		if contract.Status == store.DocumentConfirmed {
			return &shareSignedAgreement{Version: contract.Version, Total: contract.Total, ConfirmedAt: contract.ConfirmedAt, Token: contract.ShareToken}
		}
	}
	return nil
}

func contractTodos(contracts []store.ConstructionContractBrief) []clientTodo {
	todos := []clientTodo{}
	for _, contract := range contracts {
		if contract.Status == store.DocumentSent && !contract.QuoteOutdated {
			todos = append(todos, clientTodo{Kind: todoContract, Title: fmt.Sprintf("工程合約書 第 %d 版", contract.Version), Amount: contract.Total, Token: contract.ShareToken,
				SignFrom: contract.SignableFrom, targetID: contract.ID, since: contract.SentAt, remindedAt: contract.LastRemindedAt, remindCount: contract.RemindCount})
		}
	}
	return todos
}
