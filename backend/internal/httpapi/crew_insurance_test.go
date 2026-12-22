package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) newContact(input store.CrewContactInput) store.CrewContact {
	tc.t.Helper()
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", input, http.StatusCreated, &contact)
	return contact
}

func (tc *testClient) scheduleLinkFor(contactID int64) string {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contactID), nil, http.StatusOK, &link)
	return link.Token
}

func (tc *testClient) crewContactDetail(contactID int64) store.CrewContactDetail {
	tc.t.Helper()
	var detail store.CrewContactDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", contactID), nil, http.StatusOK, &detail)
	return detail
}

func TestDesignerRecordsCrewInsurance(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	ming := tc.newContact(store.CrewContactInput{Name: "阿明", Phone: "0911-000-111"})
	path := fmt.Sprintf("/api/crew-contacts/%d/insurance", ming.ID)

	var saved store.CrewContact
	tc.do(http.MethodPut, path, store.CrewInsuranceInput{ExpiresOn: "2027-03-31", Note: " 富邦產險 "}, http.StatusOK, &saved)
	if saved.Insurance.ExpiresOn != "2027-03-31" || saved.Insurance.Note != "富邦產險" || saved.Insurance.UpdatedBy != store.CrewInsuranceByDesigner || saved.Insurance.UpdatedAt == nil {
		t.Fatalf("insurance = %+v", saved.Insurance)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d", ming.ID), store.CrewContactInput{Name: "阿明", Phone: "0911-000-111", Note: "週日不接"}, http.StatusOK, nil)
	if got := tc.crewContactDetail(ming.ID).Contact.Insurance.ExpiresOn; got != "2027-03-31" {
		t.Fatalf("editing contact details cleared insurance: %q", got)
	}

	for _, bad := range []store.CrewInsuranceInput{{ExpiresOn: "2027/03/31"}, {ExpiresOn: "1999-12-31"}, {ExpiresOn: "2027-02-30"}, {Note: strings.Repeat("保", 101)}} {
		tc.do(http.MethodPut, path, bad, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPut, "/api/crew-contacts/99999/insurance", store.CrewInsuranceInput{}, http.StatusNotFound, nil)
	tc.do(http.MethodPut, path, store.CrewInsuranceInput{}, http.StatusOK, &saved)
	if saved.Insurance.ExpiresOn != "" || saved.Insurance.Note != "" {
		t.Fatalf("clearing insurance kept %+v", saved.Insurance)
	}
	tc.anonymous().do(http.MethodPut, path, store.CrewInsuranceInput{ExpiresOn: "2027-03-31"}, http.StatusUnauthorized, nil)
}

func TestCrewFillsOwnInsuranceFromScheduleLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	ming := tc.newContact(store.CrewContactInput{Name: "阿明"})
	hua := tc.newContact(store.CrewContactInput{Name: "阿華"})
	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d/insurance", hua.ID), store.CrewInsuranceInput{ExpiresOn: "2027-01-10", Note: "阿華的保單"}, http.StatusOK, nil)
	token := tc.scheduleLinkFor(ming.ID)
	client := tc.anonymous()

	var view crewScheduleView
	client.do(http.MethodPost, "/api/share/"+token+"/insurance", store.CrewInsuranceInput{ExpiresOn: "2027-06-30", Note: "國泰產險"}, http.StatusOK, &view)
	if view.Schedule.Insurance.ExpiresOn != "2027-06-30" || view.Schedule.Insurance.Note != "國泰產險" {
		t.Fatalf("schedule view insurance = %+v", view.Schedule.Insurance)
	}
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.Schedule.Insurance.ExpiresOn != "2027-06-30" {
		t.Fatalf("reloaded schedule insurance = %+v", view.Schedule.Insurance)
	}
	own := tc.crewContactDetail(ming.ID).Contact.Insurance
	if own.ExpiresOn != "2027-06-30" || own.UpdatedBy != store.CrewInsuranceByCrew {
		t.Fatalf("crew-filled insurance = %+v", own)
	}
	if other := tc.crewContactDetail(hua.ID).Contact.Insurance; other.ExpiresOn != "2027-01-10" || other.Note != "阿華的保單" {
		t.Fatalf("another crew's insurance changed: %+v", other)
	}

	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) != 1 || activities[0].Kind != store.ActivityCrewInsurance || activities[0].CrewContactID != ming.ID || activities[0].By != "阿明" || activities[0].Detail != "國泰產險" {
		t.Fatalf("crew-filled insurance activity = %+v", activities)
	}
	client.do(http.MethodPost, "/api/share/"+token+"/insurance", store.CrewInsuranceInput{ExpiresOn: "明年"}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, "/api/share/"+token+"/insurance", map[string]any{"expiresOn": "2027-06-30", "contactId": hua.ID}, http.StatusBadRequest, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", ming.ID), nil, http.StatusNoContent, nil)
	client.do(http.MethodPost, "/api/share/"+token+"/insurance", store.CrewInsuranceInput{ExpiresOn: "2028-01-01"}, http.StatusNotFound, nil)
	if got := tc.crewContactDetail(ming.ID).Contact.Insurance.ExpiresOn; got != "2027-06-30" {
		t.Fatalf("revoked link still wrote insurance: %q", got)
	}
}

func TestScheduleListsCarryMatchedCrewInsurance(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	ming := tc.newContact(store.CrewContactInput{Name: "阿明", Phone: "0911-000-111", Aliases: []string{"水電阿明"}})
	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d/insurance", ming.ID), store.CrewInsuranceInput{ExpiresOn: "2026-12-05", Note: "富邦"}, http.StatusOK, nil)
	caseID := tc.newCase("林宅")
	byAlias := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "水電阿明", StartsOn: "2026-12-03", EndsOn: "2026-12-08"})
	byPhone := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "明哥", CrewPhone: "0911000111", StartsOn: "2026-12-10"})
	unknown := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿木", StartsOn: "2026-12-04"})

	var entries []caseCrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &entries)
	found := map[int64]*store.CrewAssignmentInsurance{}
	for _, entry := range entries {
		found[entry.ID] = entry.Insurance
	}
	for _, id := range []int64{byAlias, byPhone} {
		got := found[id]
		if got == nil || got.ContactID != ming.ID || got.ExpiresOn != "2026-12-05" || got.Note != "富邦" || got.Phone != "0911-000-111" {
			t.Fatalf("assignment %d insurance = %+v", id, got)
		}
	}
	if found[unknown] != nil {
		t.Fatalf("unmatched crew got insurance %+v", found[unknown])
	}

	var week []scheduledCrew
	tc.do(http.MethodGet, "/api/schedule?from=2026-12-01&to=2026-12-14", nil, http.StatusOK, &week)
	if len(week) != 3 {
		t.Fatalf("week schedule = %d entries", len(week))
	}
	for _, entry := range week {
		if (entry.ID == unknown) != (entry.Insurance == nil) {
			t.Fatalf("week entry %d insurance = %+v", entry.ID, entry.Insurance)
		}
	}

	shareToken := tc.assignmentLink(byAlias)
	body := tc.anonymous().rawGet("/api/share/" + shareToken)
	if strings.Contains(body, "富邦") || strings.Contains(body, `"insurance"`) {
		t.Fatalf("crew assignment link shows contact insurance: %s", body)
	}
}

func TestHomeListsCrewInsuranceDueForScheduledCrews(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	soon := tc.newContact(store.CrewContactInput{Name: "快到期"})
	expired := tc.newContact(store.CrewContactInput{Name: "已過期"})
	later := tc.newContact(store.CrewContactInput{Name: "還很久"})
	idle := tc.newContact(store.CrewContactInput{Name: "沒排工"})
	for contact, expiresOn := range map[int64]string{soon.ID: "2026-12-15", expired.ID: "2026-11-20", later.ID: "2026-12-16", idle.ID: "2026-12-02"} {
		tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d/insurance", contact), store.CrewInsuranceInput{ExpiresOn: expiresOn}, http.StatusOK, nil)
	}
	caseID := tc.newCase("林宅")
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "快到期", StartsOn: "2026-12-15"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "已過期", StartsOn: "2026-11-28", EndsOn: "2026-12-01"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "還很久", StartsOn: "2026-12-03"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "沒排工", StartsOn: "2026-12-16"})
	other := tc.newCase("王宅")
	tc.assign(other, store.CrewAssignmentInput{Trade: "泥作", CrewName: "已過期", StartsOn: "2026-11-20", EndsOn: "2026-11-30"})

	if got := tc.caseSummary(caseID).CrewInsuranceDue; got != 2 {
		t.Fatalf("crew insurance due = %d, want 2", got)
	}
	if got := tc.caseSummary(other).CrewInsuranceDue; got != 0 {
		t.Fatalf("finished schedule still counted: %d", got)
	}
	third := tc.newCase("陳宅")
	tc.assign(third, store.CrewAssignmentInput{Trade: "水電", CrewName: "快到期", StartsOn: "2026-12-15"})
	first, second := tc.caseSummary(caseID).CrewInsuranceContactIDs, tc.caseSummary(third).CrewInsuranceContactIDs
	if len(first) != 2 || len(second) != 1 || second[0] != soon.ID || (first[0] != soon.ID && first[1] != soon.ID) {
		t.Fatalf("contact ids = %v and %v, want the same crew %d on both cases", first, second, soon.ID)
	}
}
