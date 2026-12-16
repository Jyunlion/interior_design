package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewAcknowledgesAgreedPayUntilItChanges(t *testing.T) {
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
