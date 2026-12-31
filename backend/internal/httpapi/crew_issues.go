package httpapi

import (
	"context"
	"io"
	"net/http"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type crewIssueProgress string

const (
	crewIssueWaiting        crewIssueProgress = "waiting"
	crewIssueReplied        crewIssueProgress = "replied"
	crewIssueArranging      crewIssueProgress = "arranging"
	crewIssueDismissed      crewIssueProgress = "dismissed"
	crewIssuePreparing      crewIssueProgress = "preparing"
	crewIssueClientPending  crewIssueProgress = "client_pending"
	crewIssueClientApproved crewIssueProgress = "client_approved"
	crewIssueClientRejected crewIssueProgress = "client_rejected"
	crewIssueFixing         crewIssueProgress = "fixing"
	crewIssueFixReported    crewIssueProgress = "fix_reported"
	crewIssueFixed          crewIssueProgress = "fixed"
)

type shareCrewIssue struct {
	ID          int64             `json:"id"`
	Description string            `json:"description"`
	Waiting     bool              `json:"waiting"`
	Reporter    string            `json:"reporter"`
	Progress    crewIssueProgress `json:"progress"`
	Reply       string            `json:"reply"`
	CreatedAt   time.Time         `json:"createdAt"`
	PhotoIDs    []int64           `json:"photoIds"`

	ExtraPay store.CrewIssuePay `json:"extraPay,omitempty"`
	FixTrade string             `json:"fixTrade,omitempty"`

	ExtraAmount int64 `json:"extraAmount,omitempty"`
}

func (a *api) registerCrewIssues(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/crew-issues":         a.listCrewIssues,
		"POST /api/crew-issues/{id}/reply":        a.replyCrewIssue,
		"POST /api/crew-issues/{id}/todo":         a.actOnCrewIssue((*store.Store).ConvertCrewIssueToTodo),
		"POST /api/crew-issues/{id}/change-order": a.actOnCrewIssue((*store.Store).ConvertCrewIssueToChangeOrder),
		"POST /api/crew-issues/{id}/dismiss":      a.actOnCrewIssue((*store.Store).DismissCrewIssue),
		"POST /api/crew-issues/{id}/line-sent":    a.actOnCrewIssue((*store.Store).RecordCrewIssueLineSent),
		"POST /api/crew-issues/{id}/fix":          a.askForCrewFix,
		"POST /api/crew-issues/{id}/fix/sent":     a.actOnCrewIssue((*store.Store).RecordCrewFixSent),
		"POST /api/crew-issues/{id}/fix/done":     a.actOnCrewIssue((*store.Store).SettleCrewFix),
		"POST /api/crew-issues/{id}/fix/cancel":   a.actOnCrewIssue((*store.Store).CancelCrewFix),

		"POST /api/crew-issues/{id}/decline-extra":  a.actOnCrewIssue((*store.Store).DeclineCrewIssueExtra),
		"POST /api/crew-issues/{id}/dismiss-result": a.actOnCrewIssue((*store.Store).DismissCrewIssueResult),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/crew-issue-photos", a.limitShareWrite(a.uploadCrewIssuePhoto))
	mux.HandleFunc("POST /api/share/{token}/crew-issues", a.limitShareWrite(a.submitCrewIssue))
	mux.HandleFunc("POST /api/share/{token}/crew-issues/{id}/withdraw", a.limitShareWrite(a.withdrawCrewIssue))
}

func crewIssueProgressOf(issue store.CrewIssue) crewIssueProgress {
	switch {
	case issue.Status == store.CrewIssueOpen:
		return crewIssueWaiting
	case issue.Status == store.CrewIssueDismissed:
		return crewIssueDismissed
	case issue.FixOpen() && issue.Fix.State == store.CrewFixReported:
		return crewIssueFixReported
	case issue.FixOpen() && issue.Fix.State == store.CrewFixWaiting:
		return crewIssueFixing
	case issue.ChangeOrderStatus == store.ChangeOrderApproved:
		return crewIssueClientApproved
	case issue.ChangeOrderStatus == store.ChangeOrderRejected:
		return crewIssueClientRejected
	case issue.ChangeOrderStatus == store.ChangeOrderSent:
		return crewIssueClientPending
	case issue.ChangeOrderStatus == store.ChangeOrderDraft && !issue.ChangeOrderParked:
		return crewIssuePreparing
	case issue.Fix != nil && issue.Fix.DoneAt != nil:
		return crewIssueFixed
	case issue.Reply != "":
		return crewIssueReplied
	default:
		return crewIssueArranging
	}
}

func (a *api) shareCrewIssues(ctx context.Context, assignment store.CrewAssignment) ([]shareCrewIssue, error) {
	issues, err := a.store.ListAssignmentCrewIssues(ctx, assignment)
	if err != nil {
		return nil, err
	}
	shared := make([]shareCrewIssue, 0, len(issues))
	for _, issue := range issues {
		progress, fixTrade := crewIssueProgressOf(issue), ""
		if slices.Contains([]crewIssueProgress{crewIssueFixing, crewIssueFixReported, crewIssueFixed}, progress) {
			fixTrade = issue.Fix.Trade
		}
		shared = append(shared, shareCrewIssue{ID: issue.ID, Description: issue.Description, Waiting: issue.Waiting, Reporter: issue.Reporter,
			Progress: progress, FixTrade: fixTrade, Reply: issue.Reply, CreatedAt: issue.CreatedAt, PhotoIDs: issue.PhotoIDs, ExtraPay: issue.ExtraPay(assignment), ExtraAmount: issue.ExtraAmount})
	}
	return shared, nil
}

func (a *api) listCrewIssues(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	issues, err := a.store.ListCrewIssues(r.Context(), id)
	respond(w, http.StatusOK, issues, err)
}

func (a *api) replyCrewIssue(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewIssueReplyInput
	if !decodeJSON(w, r, &input) {
		return
	}
	issue, err := a.store.ReplyCrewIssue(r.Context(), id, input)
	respond(w, http.StatusOK, issue, err)
}

func (a *api) askForCrewFix(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewFixInput
	if !decodeJSON(w, r, &input) {
		return
	}
	issue, err := a.store.AskForCrewFix(r.Context(), id, input)
	respond(w, http.StatusOK, issue, err)
}

func (a *api) actOnCrewIssue(act func(*store.Store, context.Context, int64) (store.CrewIssue, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		issue, err := act(a.store, r.Context(), id)
		respond(w, http.StatusOK, issue, err)
	}
}

func (a *api) uploadCrewIssuePhoto(w http.ResponseWriter, r *http.Request) {
	_, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	a.receiveSharedPhoto(w, r, choosePhotoPrompt, func(contentType string, file io.Reader) (int64, error) {
		photo, err := a.store.SaveCrewIssuePhoto(r.Context(), assignment, contentType, file)
		return photo.ID, err
	})
}

func (a *api) submitCrewIssue(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	var input store.CrewIssueInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.CreateCrewIssue(r.Context(), assignment, input, sentKey(r)); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusCreated, view, err)
}

func (a *api) withdrawCrewIssue(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.WithdrawCrewIssue(r.Context(), assignment, id); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
