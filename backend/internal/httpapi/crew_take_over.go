package httpapi

import (
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareTakeOver struct {
	store.TakeOverOffer
	Answer *shareTakeOverAnswer `json:"answer,omitempty"`
}

type shareTakeOverAnswer struct {
	By        string    `json:"by"`
	At        time.Time `json:"at"`
	Reported  bool      `json:"reported"`
	Withdrawn bool      `json:"withdrawn"`

	Outcome  store.TakeOverOutcome `json:"outcome,omitempty"`
	FixTrade string                `json:"fixTrade,omitempty"`
}

func (a *api) registerTakeOver(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/take-over-checks", a.requireDesigner(a.listTakeOverChecks))
	mux.HandleFunc("PUT /api/take-over-checks", a.requireDesigner(a.replaceTakeOverChecks))
	mux.HandleFunc("DELETE /api/take-over-checks", a.requireDesigner(a.resetTakeOverChecks))
	mux.HandleFunc("POST /api/share/{token}/take-over", a.limitShareWrite(a.takeOverSite))
}

func (a *api) listTakeOverChecks(w http.ResponseWriter, r *http.Request) {
	lists, err := a.store.ListTakeOverChecks(r.Context())
	respondTemplates(w, lists, err, viewTakeOverCheck)
}

func (a *api) replaceTakeOverChecks(w http.ResponseWriter, r *http.Request) {
	var request workStandardsRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	lists, err := a.store.ReplaceTakeOverChecks(r.Context(), request.Lists)
	respondTemplates(w, lists, err, viewTakeOverCheck)
}

func (a *api) resetTakeOverChecks(w http.ResponseWriter, r *http.Request) {
	lists, err := a.store.ResetTakeOverChecks(r.Context())
	respondTemplates(w, lists, err, viewTakeOverCheck)
}

func sameCrewOrTrade(self, other store.CrewAssignment) bool {
	if self.CrewName != "" && other.CrewName != "" {
		return self.CrewName == other.CrewName
	}
	return domain.SameTrade(self.Trade, other.Trade)
}

func previousOnSite(self store.CrewAssignment, schedule []store.CrewAssignment) *store.CrewAssignment {
	var previous *store.CrewAssignment
	for i, other := range schedule {
		if other.ID == self.ID || other.StartsOn >= self.StartsOn || (other.EndsOn > self.StartsOn && other.DoneAt == nil) {
			continue
		}
		if previous == nil || other.EndsOn >= previous.EndsOn {
			previous = &schedule[i]
		}
	}
	if previous == nil || sameCrewOrTrade(self, *previous) {
		return nil
	}
	return previous
}

func asksTakeOver(self store.CrewAssignment, today string) bool {
	return self.DoneAt == nil && self.CalledOffAt == nil && self.TakeOver == nil && self.StartsOn <= domain.NextDay(today)
}

func takeOverOffer(self store.CrewAssignment, schedule []store.CrewAssignment, lists []store.WorkStandardList, today string) *store.TakeOverOffer {
	if self.DoneAt != nil || self.CalledOffAt != nil {
		return nil
	}
	if taken := self.TakeOver; taken != nil {
		return store.NewTakeOverOffer(taken.AfterTrade, taken.Lines)
	}
	previous := previousOnSite(self, schedule)
	if previous == nil || !asksTakeOver(self, today) {
		return nil
	}
	lines := store.TakeOverLinesAfter(lists, self.Trade, previous.Trade)
	if len(lines) == 0 {
		return nil
	}
	return store.NewTakeOverOffer(previous.Trade, lines)
}

func shareTakeOverOf(self store.CrewAssignment, schedule []store.CrewAssignment, lists []store.WorkStandardList, today string) *shareTakeOver {
	offer := takeOverOffer(self, schedule, lists, today)
	if offer == nil {
		return nil
	}
	shared := &shareTakeOver{TakeOverOffer: *offer}
	if taken := self.TakeOver; taken != nil {
		shared.Answer = &shareTakeOverAnswer{By: taken.By, At: taken.At, Reported: taken.IssueID != nil, Withdrawn: taken.Withdrawn, Outcome: taken.Outcome}
		if taken.Outcome == store.TakeOverFixed || taken.Outcome == store.TakeOverFixReported {
			shared.Answer.FixTrade = taken.FixTrade
		}
	}
	return shared
}

func (a *api) takeOverSite(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	var input store.TakeOverInput
	if !decodeJSON(w, r, &input) {
		return
	}
	var schedule []store.CrewAssignment
	var lists []store.WorkStandardList
	if err := a.store.Together(r.Context(), readByID(&schedule, assignment.CaseID, a.store.ListCaseSchedule), readInto(&lists, a.store.ListTakeOverChecks)); err != nil {
		writeStoreError(w, err)
		return
	}
	if err := a.store.TakeOverSite(r.Context(), assignment, takeOverOffer(assignment, schedule, lists, a.todayInTaipei()), input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
