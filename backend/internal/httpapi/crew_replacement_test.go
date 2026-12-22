package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	firstCrewPhone = "0912-345-678"
	firstCrewDay   = "2026-12-28"
	nextCrewDay    = "2026-12-22"
)

func newKnownCrewFixture(t *testing.T) dateChangeFixture {
	t.Helper()
	f := newDateChangeFixture(t)
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", f.id), store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿強", CrewPhone: firstCrewPhone, StartsOn: firstCrewDay, AgreedPay: agreedPay(65000)}, http.StatusOK, nil)
	f.confirm()
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/pay-ack", map[string]any{"name": "阿強", "amount": 65000}, http.StatusOK, nil)
	return f
}

func (f dateChangeFixture) assertStartsFresh(t *testing.T) {
	t.Helper()
	row := f.tc.caseScheduleEntry(f.designerView().CaseID, f.id)
	if row.DateChange != nil || row.DatesSeenAt != nil || row.ConfirmedAt != nil || row.ConfirmedBy != "" || row.PayAck != nil || row.Reschedule != nil {
		t.Fatalf("the new crew inherits %+v", row)
	}
	if status, _, _ := f.tc.closedLink(f.caseLink); status == http.StatusOK {
		t.Fatal("the previous crew can still open the schedule")
	}
	link := f.tc.assignmentLink(f.id)
	if link == f.caseLink {
		t.Fatal("the new crew gets the link the previous crew still holds")
	}
	var page json.RawMessage
	f.crew.do(http.MethodGet, "/api/share/"+link, nil, http.StatusOK, &page)
	for _, private := range []string{"阿強", firstCrewDay, "statementLink"} {
		if strings.Contains(string(page), private) {
			t.Fatalf("the new crew sees %q in %s", private, page)
		}
	}
}

func TestANewCrewNeverSeesThePreviousOnesDatesOrPayAgreement(t *testing.T) {
	t.Parallel()
	next := store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿忠", CrewPhone: firstCrewPhone}
	on := func(input store.CrewAssignmentInput, day string) store.CrewAssignmentInput {
		input.StartsOn = day
		return input
	}
	cleared := store.CrewAssignmentInput{Trade: "磁磚"}
	first := store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿強", CrewPhone: firstCrewPhone}
	for name, saves := range map[string][]store.CrewAssignmentInput{
		"renamed and moved together": {on(next, nextCrewDay)},
		"renamed, then moved":        {on(next, firstCrewDay), on(next, nextCrewDay)},
		"moved, then renamed":        {on(first, nextCrewDay), on(next, nextCrewDay)},
		"name cleared, then moved":   {on(cleared, firstCrewDay), on(next, firstCrewDay), on(next, nextCrewDay)},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			f := newKnownCrewFixture(t)
			for _, input := range saves {
				f.save(input)
			}
			f.assertStartsFresh(t)
		})
	}
}

func TestANewCrewDoesNotInheritARescheduleRequest(t *testing.T) {
	t.Parallel()
	f := newKnownCrewFixture(t)
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/reschedule", map[string]any{"name": "阿強", "startsOn": "2026-12-30", "reason": "前一場延誤"}, http.StatusOK, nil)
	f.save(store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿忠", StartsOn: firstCrewDay})
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/accept", f.id), nil, http.StatusConflict, nil)
	f.save(store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿忠", StartsOn: nextCrewDay})
	f.assertStartsFresh(t)
}

func TestCorrectingTheNameOfTheSameCrewKeepsItsLinkAndAgreements(t *testing.T) {
	t.Parallel()
	for name, input := range map[string]store.CrewAssignmentInput{
		"the designer says so": {CrewName: "阿強師傅", SameCrew: true},
		"only spaces changed":  {CrewName: "阿 強"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			f := newKnownCrewFixture(t)
			input.Trade, input.StartsOn, input.AgreedPay = "磁磚", nextCrewDay, agreedPay(65000)
			saved := f.save(input)
			assertChangedFrom(t, saved.DateChange, firstCrewDay)
			if saved.PayAck == nil || f.tc.assignmentLink(f.id) != f.caseLink {
				t.Fatalf("the same crew has to agree again: %+v", saved)
			}
		})
	}
}

func TestAScheduleWithReportsStaysWithTheCrewWhoMadeThem(t *testing.T) {
	t.Parallel()
	f := newKnownCrewFixture(t)
	f.crew.do(http.MethodPost, "/api/share/"+f.caseLink+"/crew-requests", store.CrewRequestInput{Name: "阿強", Item: "益膠泥", Quantity: "10 包"}, http.StatusCreated, nil)
	var refused errorResponse
	path := fmt.Sprintf("/api/schedule/%d", f.id)
	f.tc.do(http.MethodPut, path, store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿忠", StartsOn: firstCrewDay}, http.StatusConflict, &refused)
	if !strings.Contains(refused.Message, "另外新增一筆排程") {
		t.Fatalf("the designer is told %q", refused.Message)
	}
	f.tc.do(http.MethodPut, path, store.CrewAssignmentInput{Trade: "磁磚", CrewName: "阿強師傅", StartsOn: firstCrewDay, SameCrew: true}, http.StatusOK, nil)
}
