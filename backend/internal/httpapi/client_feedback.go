package httpapi

import (
	"context"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const todoFeedback clientTodoKind = "feedback"

type caseFeedback struct {
	Feedback       *store.ClientFeedback `json:"feedback"`
	Accepted       bool                  `json:"accepted"`
	ProgressToken  string                `json:"progressToken"`
	EditableUntil  *time.Time            `json:"editableUntil"`
	LastRemindedAt *time.Time            `json:"lastRemindedAt"`
	RemindCount    int                   `json:"remindCount"`
}

type shareFeedback struct {
	Submitted     bool       `json:"submitted"`
	Rating        int        `json:"rating"`
	Comment       string     `json:"comment"`
	DisplayName   string     `json:"displayName"`
	ConsentPhotos bool       `json:"consentPhotos"`
	ConsentQuote  bool       `json:"consentQuote"`
	SubmittedAt   *time.Time `json:"submittedAt"`
	EditableUntil *time.Time `json:"editableUntil"`
	Editable      bool       `json:"editable"`
}

func (a *api) registerClientFeedback(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/feedback":           a.getCaseFeedback,
		"POST /api/cases/{id}/feedback-reminded": a.recordFeedbackReminder,
		"GET /api/feedback":                      a.listStudioFeedback,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/feedback", a.limitShareWrite(a.submitShareFeedback))
}

func (a *api) getCaseFeedback(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	c, err := a.store.GetCase(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	feedback, err := a.store.CaseFeedback(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	reminder, err := a.store.FeedbackReminder(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	view := caseFeedback{Feedback: feedback, Accepted: c.AcceptedAt != nil, ProgressToken: a.store.ActiveShareToken(r.Context(), store.ShareProgress, id),
		LastRemindedAt: reminder.LastRemindedAt, RemindCount: reminder.RemindCount}
	if feedback != nil {
		until := feedback.EditableUntil()
		view.EditableUntil = &until
	}
	writeJSON(w, http.StatusOK, view)
}

func (a *api) recordFeedbackReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	reminder, err := a.store.RecordFeedbackReminder(r.Context(), id)
	respond(w, http.StatusOK, reminder, err)
}

func (a *api) listStudioFeedback(w http.ResponseWriter, r *http.Request) {
	list, err := a.store.ListStudioFeedback(r.Context())
	respond(w, http.StatusOK, list, err)
}

func caseAccepted(c store.Case) bool {
	return c.AcceptedAt != nil
}

func (a *api) submitShareFeedback(w http.ResponseWriter, r *http.Request) {
	link, ok := a.progressLinkFor(w, r, caseAccepted, "驗收完成後才能留下回饋")
	if !ok {
		return
	}
	var input store.ClientFeedbackInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.SubmitClientFeedback(r.Context(), link.CaseID, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) progressFeedback(ctx context.Context, c store.Case) (*shareFeedback, error) {
	if c.AcceptedAt == nil {
		return nil, nil
	}
	feedback, err := a.store.CaseFeedback(ctx, c.ID)
	if err != nil || feedback == nil {
		return &shareFeedback{}, err
	}
	until := feedback.EditableUntil()
	submittedAt := feedback.SubmittedAt
	return &shareFeedback{Submitted: true, Rating: feedback.Rating, Comment: feedback.Comment, DisplayName: feedback.DisplayName,
		ConsentPhotos: feedback.ConsentPhotos, ConsentQuote: feedback.ConsentQuote, SubmittedAt: &submittedAt, EditableUntil: &until,
		Editable: feedback.EditableAt(a.store.Now())}, nil
}

func withFeedbackTodo(todos []clientTodo, feedback *shareFeedback) []clientTodo {
	if feedback == nil || feedback.Submitted {
		return todos
	}
	return append(todos, clientTodo{Kind: todoFeedback, Title: "完工回饋"})
}
