package httpapi

import (
	"context"
	"errors"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerClientRequests(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/client-requests":    a.listClientRequests,
		"POST /api/client-requests/{id}/convert": a.convertClientRequest,
		"POST /api/client-requests/{id}/decline": a.declineClientRequest,
		"POST /api/client-requests/{id}/reopen":  a.reopenClientRequest,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/requests", a.limitShareWrite(a.submitClientRequest))
}

func (a *api) listClientRequests(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	requests, err := a.store.ListClientRequests(r.Context(), id)
	respond(w, http.StatusOK, requests, err)
}

func (a *api) convertClientRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	request, err := a.store.ConvertClientRequest(r.Context(), id)
	respond(w, http.StatusOK, request, err)
}

func (a *api) declineClientRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ClientRequestReplyInput
	if !decodeJSON(w, r, &input) {
		return
	}
	request, err := a.store.DeclineClientRequest(r.Context(), id, input)
	respond(w, http.StatusOK, request, err)
}

func (a *api) submitClientRequest(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	var input store.ClientRequestInput
	if !decodeJSON(w, r, &input) {
		return
	}
	source, ok := a.clientRequestSource(w, r, link, input.SelectionID)
	if !ok {
		return
	}
	if _, err := a.store.CreateClientRequest(r.Context(), link.CaseID, input, source, requester(r, input.Name), sentKey(r)); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusCreated, view, err)
}

type shareQuestions struct {
	CanAsk bool                  `json:"canAsk"`
	Items  []store.ClientRequest `json:"items"`
}

func agreementOpen(agreement store.DesignAgreement) bool {
	return agreement.Status == store.DesignAgreementSent && !agreement.Superseded
}

func drawingOpen(drawing store.CaseDocument) bool {
	return drawing.Latest && drawing.Approval != nil && drawing.Approval.ConfirmedAt == nil
}

func meetingOpen(note store.MeetingNote) bool {
	return note.Status == store.MeetingSent
}

func settlementOpen(record store.SettlementRecord) bool {
	return record.ConfirmedAt == nil && !record.Superseded && !record.Changed
}

func (a *api) questionsRead(caseID int64, link store.ShareLink, questions *[]store.ClientRequest) viewRead {
	return readInto(questions, func(ctx context.Context) ([]store.ClientRequest, error) {
		return a.store.ListDocumentQuestions(ctx, caseID, documentSource(link))
	})
}

func (a *api) shareQuestions(ctx context.Context, c store.Case, link store.ShareLink, unsigned bool) (*shareQuestions, error) {
	items, err := a.store.ListDocumentQuestions(ctx, c.ID, documentSource(link))
	return shareQuestionsFor(c, items, unsigned), err
}

func shareQuestionsFor(c store.Case, items []store.ClientRequest, unsigned bool) *shareQuestions {
	return &shareQuestions{CanAsk: unsigned && c.CanRequestChange(), Items: items}
}

func documentSource(link store.ShareLink) store.ClientRequestSource {
	return store.ClientRequestSource{SourceKind: link.Kind, SourceID: link.TargetID}
}

func (a *api) clientRequestSource(w http.ResponseWriter, r *http.Request, link store.ShareLink, selectionID int64) (store.ClientRequestSource, bool) {
	c, err := a.store.GetCase(r.Context(), link.CaseID)
	if err != nil {
		writeStoreError(w, err)
		return store.ClientRequestSource{}, false
	}
	if link.Kind == store.ShareProgress {
		if !c.CanRequestChange() {
			writeError(w, http.StatusConflict, "not_repairable", "完工驗收後請改用報修")
			return store.ClientRequestSource{}, false
		}
		return store.ClientRequestSource{}, true
	}
	if link.Kind.IsClientList() {
		return documentSource(link), a.takesListQuestions(w, c)
	}
	if link.Kind == store.ShareSelections {
		return a.selectionQuestionSource(w, r, c, selectionID)
	}
	source := documentSource(link)
	var unsigned bool
	outlastsAcceptance := link.Kind == store.ShareSettlement
	switch link.Kind {
	case store.ShareQuote:
		quote, quoteErr := a.store.GetQuote(r.Context(), link.TargetID)
		unsigned, err = quoteTakesQuestions(quote), quoteErr
	case store.ShareDesignAgreement:
		agreement, agreementErr := a.store.GetDesignAgreement(r.Context(), link.TargetID)
		unsigned, err = agreementOpen(agreement), agreementErr
	case store.ShareConstructionContract:
		contract, contractErr := a.store.GetConstructionContract(r.Context(), link.TargetID)
		unsigned, err = contractOpen(contract), contractErr
	case store.ShareDrawingApproval:
		drawing, drawingErr := a.store.GetDocument(r.Context(), link.TargetID)
		unsigned, err, source = drawingOpen(drawing), drawingErr, source.About(drawing.Title)
	case store.ShareMeeting:
		note, noteErr := a.store.GetMeeting(r.Context(), link.TargetID)
		unsigned, err, source = meetingOpen(note), noteErr, source.About(note.Title)
	case store.ShareSettlement:
		record, recordErr := a.store.GetSettlement(r.Context(), link.TargetID)
		unsigned, err = settlementOpen(record), recordErr
	default:
		writeError(w, http.StatusBadRequest, "not_askable", "這個連結不能提問")
		return store.ClientRequestSource{}, false
	}
	if err != nil {
		writeStoreError(w, err)
		return store.ClientRequestSource{}, false
	}
	if !unsigned || (!outlastsAcceptance && !c.CanRequestChange()) {
		writeError(w, http.StatusConflict, "not_askable", "這份文件已經不能在這裡提問，有問題請直接 LINE 設計師")
		return store.ClientRequestSource{}, false
	}
	return source, true
}

func (a *api) takesListQuestions(w http.ResponseWriter, c store.Case) bool {
	if !c.CanRequestChange() {
		writeError(w, http.StatusConflict, "not_askable", "完工驗收後請改用報修，有問題請直接 LINE 設計師")
		return false
	}
	return true
}

func (a *api) selectionQuestionSource(w http.ResponseWriter, r *http.Request, c store.Case, selectionID int64) (store.ClientRequestSource, bool) {
	source, err := a.store.SelectionQuestionSource(r.Context(), c.ID, selectionID)
	if errors.Is(err, store.ErrNotFound) || (err == nil && !c.CanRequestChange()) {
		writeError(w, http.StatusConflict, "not_askable", "這一項剛有人回覆了，或設計師拿掉了，有問題請直接 LINE 設計師")
		return store.ClientRequestSource{}, false
	}
	if err != nil {
		writeStoreError(w, err)
		return store.ClientRequestSource{}, false
	}
	return source, true
}

func (a *api) reopenClientRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	request, err := a.store.ReopenClientRequest(r.Context(), id)
	respond(w, http.StatusOK, request, err)
}
