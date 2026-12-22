package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestSetCrewAgreedPayKeepsEverythingElse(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodPut, "/api/schedule/1/agreed-pay", map[string]any{"agreedPay": 1000}, http.StatusUnauthorized, nil)
	tc.login()
	caseID := tc.newCase("王宅")
	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", CrewPhone: "0912-000-111", StartsOn: "2026-12-16", EndsOn: "2026-12-18", Note: "帶切割機"})
	token := tc.assignmentLink(id)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	path := fmt.Sprintf("/api/schedule/%d/agreed-pay", id)

	tc.do(http.MethodPut, path, map[string]any{"agreedPay": 1000, "note": ""}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]any{"agreedPay": -1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]any{"agreedPay": store.MaxCrewClaimAmount + 1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/schedule/999999/agreed-pay", map[string]any{"agreedPay": 1000}, http.StatusNotFound, nil)

	var saved store.CrewAssignment
	tc.do(http.MethodPut, path, map[string]any{"agreedPay": 65000}, http.StatusOK, &saved)
	if saved.AgreedPay == nil || *saved.AgreedPay != 65000 {
		t.Fatalf("agreed pay = %v", saved.AgreedPay)
	}
	if saved.Trade != "水電" || saved.CrewName != "阿明" || saved.CrewPhone != "0912-000-111" || saved.StartsOn != "2026-12-16" || saved.EndsOn != "2026-12-18" || saved.Note != "帶切割機" {
		t.Fatalf("other fields changed: %+v", saved)
	}
	if saved.ConfirmedAt == nil || saved.ConfirmedBy != "阿明" {
		t.Fatalf("confirmation lost: %+v", saved)
	}

	var reminders store.DayReminders
	tc.do(http.MethodGet, "/api/day-reminders?day=2026-12-16", nil, http.StatusOK, &reminders)
	if len(reminders.Crews) != 1 || reminders.Crews[0].AgreedPay == nil || *reminders.Crews[0].AgreedPay != 65000 {
		t.Fatalf("reminder agreed pay = %+v", reminders.Crews)
	}

	tc.do(http.MethodPut, path, map[string]any{"agreedPay": 0}, http.StatusOK, &saved)
	if saved.AgreedPay != nil {
		t.Fatalf("zero should clear agreed pay, got %v", *saved.AgreedPay)
	}
}

func TestSetCrewAgreedPayReturnsActiveCrewLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-16", EndsOn: "2026-12-18"})
	path := fmt.Sprintf("/api/schedule/%d/agreed-pay", id)

	var saved struct {
		ID         int64  `json:"id"`
		AgreedPay  *int64 `json:"agreedPay"`
		ShareToken string `json:"shareToken"`
	}
	tc.do(http.MethodPut, path, map[string]any{"agreedPay": 65000}, http.StatusOK, &saved)
	if saved.ID != id || saved.AgreedPay == nil || *saved.AgreedPay != 65000 || saved.ShareToken != "" {
		t.Fatalf("without link = %+v", saved)
	}

	token := tc.assignmentLink(id)
	tc.do(http.MethodPut, path, map[string]any{"agreedPay": 66000}, http.StatusOK, &saved)
	if saved.ShareToken != token {
		t.Fatalf("share token = %q, want %q", saved.ShareToken, token)
	}
}

func TestUpdateCrewAssignmentReturnsActiveCrewLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	input := store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-16", EndsOn: "2026-12-18"}
	id := tc.assign(caseID, input)
	path := fmt.Sprintf("/api/schedule/%d", id)

	var saved struct {
		ID         int64  `json:"id"`
		AgreedPay  *int64 `json:"agreedPay"`
		ShareToken string `json:"shareToken"`
	}
	pay := int64(65000)
	input.AgreedPay = &pay
	tc.do(http.MethodPut, path, input, http.StatusOK, &saved)
	if saved.ID != id || saved.AgreedPay == nil || *saved.AgreedPay != 65000 || saved.ShareToken != "" {
		t.Fatalf("without link = %+v", saved)
	}

	token := tc.assignmentLink(id)
	tc.do(http.MethodPut, path, input, http.StatusOK, &saved)
	if saved.ShareToken != token {
		t.Fatalf("share token = %q, want %q", saved.ShareToken, token)
	}
	tc.do(http.MethodPut, "/api/schedule/999999", input, http.StatusNotFound, nil)
}

func TestSetCrewAgreedPaySwitchesToDayRate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	id := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿明", StartsOn: "2026-12-16", EndsOn: "2026-12-18", Note: "先打底"})
	path := fmt.Sprintf("/api/schedule/%d/agreed-pay", id)

	tc.do(http.MethodPut, path, map[string]any{"dayRate": store.MaxCrewDayRate + 1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]any{"dayRate": -1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]any{"agreedPay": 65000, "dayRate": 2800}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/schedule/999999/agreed-pay", map[string]any{"dayRate": 2800}, http.StatusNotFound, nil)

	tc.do(http.MethodPut, path, map[string]any{"agreedPay": 65000}, http.StatusOK, nil)
	var saved store.CrewAssignment
	tc.do(http.MethodPut, path, map[string]any{"agreedPay": nil, "dayRate": 2800}, http.StatusOK, &saved)
	if saved.DayRate == nil || *saved.DayRate != 2800 || saved.AgreedPay != nil {
		t.Fatalf("day rate = %v, agreed pay = %v", saved.DayRate, saved.AgreedPay)
	}
	if saved.Trade != "泥作" || saved.CrewName != "阿明" || saved.Note != "先打底" || saved.EndsOn != "2026-12-18" {
		t.Fatalf("other fields changed: %+v", saved)
	}
	tc.do(http.MethodPut, path, map[string]any{"agreedPay": 65000}, http.StatusConflict, nil)
}
