package httpapi

import (
	"context"
	"net/http"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type searchAnswer struct {
	store.SearchAnswer

	MoveIn []moveInItem `json:"moveIn,omitempty"`
}

type searchAnswers struct {
	Answers []searchAnswer `json:"answers"`
}

func (a *api) registerSearch(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/search", a.requireDesigner(a.search))
	mux.HandleFunc("GET /api/search/answers", a.requireDesigner(a.searchAnswers))
}

func (a *api) search(w http.ResponseWriter, r *http.Request) {
	results, err := a.store.Search(r.Context(), r.URL.Query().Get("q"))
	respond(w, http.StatusOK, results, err)
}

func (a *api) searchAnswers(w http.ResponseWriter, r *http.Request) {
	found, err := a.store.SearchAnswers(r.Context(), r.URL.Query().Get("q"))
	if err != nil {
		writeStoreError(w, err)
		return
	}
	answers, err := a.withMoveIn(r.Context(), found)
	respond(w, http.StatusOK, searchAnswers{Answers: answers}, err)
}

func (a *api) withMoveIn(ctx context.Context, found store.SearchAnswers) ([]searchAnswer, error) {
	answers := make([]searchAnswer, len(found.Answers))
	caseIDs := make([]int64, len(found.Answers))
	for i, answer := range found.Answers {
		answers[i], caseIDs[i] = searchAnswer{SearchAnswer: answer}, answer.CaseID
	}
	if found.MoveInWord == "" {
		return answers, nil
	}
	records, err := a.store.MoveInRecords(ctx, caseIDs)
	if err != nil {
		return nil, err
	}
	today := a.todayInTaipei()
	for i, answer := range answers {
		answers[i].MoveIn = moveInAskedBy(found.MoveInWord, moveInItems(moveInSources{MoveInRecord: records[answer.CaseID], Today: today}))
	}
	return slices.DeleteFunc(answers, func(answer searchAnswer) bool {
		return !found.NamesCase && !slices.ContainsFunc(answer.MoveIn, func(item moveInItem) bool { return item.On != "" })
	}), nil
}

func moveInAskedBy(word string, items []moveInItem) []moveInItem {
	kind := string(domain.MoveInAskedBy(word))
	asked, moving := []moveInItem{}, []moveInItem{}
	for _, item := range items {
		switch {
		case item.Hidden:
		case item.Key == kind || (item.Own && strings.Contains(item.Name, word)):
			asked = append(asked, item)
		case item.Key == string(domain.MoveInMoving):
			moving = append(moving, item)
		}
	}
	return append(asked, moving...)
}
