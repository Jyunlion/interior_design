package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewAcknowledgesAgreedPayUntilItChanges(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-16", EndsOn: "2026-12-18"})
	token := tc.assignmentLink(id)
	client := tc.anonymous()
	ackPath := "/api/share/" + token + "/pay-ack"

	client.do(http.MethodPost, ackPath, map[string]any{"name": "阿明", "amount": 0}, http.StatusConflict, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/agreed-pay", id), map[string]any{"agreedPay": 65000}, http.StatusOK, nil)
	client.do(http.MethodPost, ackPath, map[string]any{"name": " ", "amount": 65000}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, ackPath, map[string]any{"name": "阿明", "amount": 60000}, http.StatusConflict, nil)
	client.do(http.MethodPost, ackPath, map[string]any{"name": "阿明", "amount": 65000, "extra": 1}, http.StatusBadRequest, nil)

	var view shareView
	client.do(http.MethodPost, ackPath, map[string]any{"name": "阿明", "amount": 65000}, http.StatusOK, &view)
	ack := view.Crew.Pay.Ack
	if ack == nil || ack.By != "阿明" || ack.Amount != 65000 || !ack.At.Equal(*tc.clock) {
		t.Fatalf("crew sees own acknowledgment: %+v", ack)
	}
	entry := tc.caseScheduleEntry(caseID, id)
	if entry.PayAck == nil || entry.PayAck.Amount != 65000 || entry.PayAck.By != "阿明" {
		t.Fatalf("designer sees acknowledgment: %+v", entry.PayAck)
	}

	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) != 1 || activities[0].Kind != store.ActivityCrewPayAck || activities[0].Title != "水電工錢 NT$ 65,000" || activities[0].By != "阿明" || activities[0].CaseID != caseID {
		t.Fatalf("activity: %+v", activities)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/agreed-pay", id), map[string]any{"agreedPay": 70000}, http.StatusOK, nil)
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.Crew.Pay.Agreed != 70000 || view.Crew.Pay.Ack == nil || view.Crew.Pay.Ack.Amount != 65000 {
		t.Fatalf("changed amount keeps the old acknowledgment for comparison: %+v", view.Crew.Pay)
	}
	client.do(http.MethodPost, ackPath, map[string]any{"name": "阿明", "amount": 70000}, http.StatusOK, &view)
	if view.Crew.Pay.Ack.Amount != 70000 {
		t.Fatalf("re-acknowledged: %+v", view.Crew.Pay.Ack)
	}

	other := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿華", StartsOn: "2026-12-19", AgreedPay: agreedPay(90000)})
	if entry := tc.caseScheduleEntry(caseID, other); entry.PayAck != nil {
		t.Fatalf("another crew is not acknowledged: %+v", entry.PayAck)
	}
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	client.do(http.MethodPost, "/api/share/"+progress.Token+"/pay-ack", map[string]any{"name": "業主", "amount": 70000}, http.StatusBadRequest, nil)
}

func TestCrewAcknowledgesDayRateUntilRateOrKindChanges(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	input := store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-12-16", EndsOn: "2026-12-18", DayRate: agreedPay(2500)}
	id := tc.assign(caseID, input)
	token := tc.assignmentLink(id)
	client := tc.anonymous()
	ackPath := "/api/share/" + token + "/pay-ack"

	client.do(http.MethodPost, ackPath, map[string]any{"name": "阿土", "amount": 2500}, http.StatusConflict, nil)
	var refused errorResponse
	client.do(http.MethodPost, ackPath, map[string]any{"name": "阿土", "amount": 2400, "perDay": true}, http.StatusConflict, &refused)
	if refused.Error != "content_changed" {
		t.Fatalf("a stale pay must make the page reload: %+v", refused)
	}
	var view shareView
	client.do(http.MethodPost, ackPath, map[string]any{"name": "阿土", "amount": 2500, "perDay": true}, http.StatusOK, &view)
	if view.Crew.Pay != nil || view.Crew.Labor == nil {
		t.Fatalf("day-rate crew sees labor, not lump pay: %+v %+v", view.Crew.Pay, view.Crew.Labor)
	}
	if ack := view.Crew.Labor.Ack; ack == nil || ack.Amount != 2500 || !ack.PerDay || ack.By != "阿土" {
		t.Fatalf("crew sees day-rate acknowledgment: %+v", ack)
	}
	if entry := tc.caseScheduleEntry(caseID, id); entry.PayAck == nil || !entry.PayAck.PerDay || entry.PayAck.Amount != 2500 {
		t.Fatalf("designer sees day-rate acknowledgment: %+v", entry.PayAck)
	}
	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) != 1 || activities[0].Kind != store.ActivityCrewPayAck || activities[0].Title != "泥作點工每工 NT$ 2,500" {
		t.Fatalf("activity: %+v", activities)
	}

	input.DayRate = agreedPay(2800)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", id), input, http.StatusOK, nil)
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.Crew.Labor.DayRate != 2800 || view.Crew.Labor.Ack == nil || view.Crew.Labor.Ack.Amount != 2500 {
		t.Fatalf("changed rate keeps the old acknowledgment for comparison: %+v", view.Crew.Labor)
	}

	input.DayRate, input.AgreedPay = nil, agreedPay(2500)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", id), input, http.StatusOK, nil)
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.Crew.Pay == nil || view.Crew.Pay.Ack == nil || !view.Crew.Pay.Ack.PerDay {
		t.Fatalf("switching to lump sum shows the day-rate acknowledgment as different: %+v", view.Crew.Pay)
	}
	client.do(http.MethodPost, ackPath, map[string]any{"name": "阿土", "amount": 2500, "perDay": true}, http.StatusConflict, nil)
	client.do(http.MethodPost, ackPath, map[string]any{"name": "阿土", "amount": 2500}, http.StatusOK, &view)
	if view.Crew.Pay.Ack.PerDay || view.Crew.Pay.Ack.Amount != 2500 {
		t.Fatalf("re-acknowledged as lump sum: %+v", view.Crew.Pay.Ack)
	}
}

func TestCrewLastPayIncludesDayRate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	home := tc.newCase("王宅")
	other := tc.newCase("林宅")
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿土"}, http.StatusCreated, &contact)
	tc.assign(other, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-10-01", AgreedPay: agreedPay(60000)})
	tc.assign(other, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-11-01", DayRate: agreedPay(2500)})

	var response struct {
		Last *store.CrewLastPay `json:"last"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-last-pay?crewName=阿土&trade=泥作", home), nil, http.StatusOK, &response)
	if response.Last == nil || response.Last.Amount != 2500 || !response.Last.PerDay || response.Last.StartsOn != "2026-11-01" {
		t.Fatalf("latest day rate = %+v", response.Last)
	}
	var detail store.CrewContactDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", contact.ID), nil, http.StatusOK, &detail)
	if len(detail.LastPays) != 1 || detail.LastPays[0].Amount != 2500 || !detail.LastPays[0].PerDay {
		t.Fatalf("contact last pays = %+v", detail.LastPays)
	}

	tc.assign(other, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-12-01", AgreedPay: agreedPay(70000)})
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-last-pay?crewName=阿土&trade=泥作", home), nil, http.StatusOK, &response)
	if response.Last == nil || response.Last.Amount != 70000 || response.Last.PerDay {
		t.Fatalf("latest lump sum = %+v", response.Last)
	}
}
