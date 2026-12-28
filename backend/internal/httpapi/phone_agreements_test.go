package httpapi

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) phoneAgreement(place store.PhoneAgreementPlace, kind store.PhoneAgreementKind, text string) store.PlacedPhoneAgreement {
	tc.t.Helper()
	var saved store.PlacedPhoneAgreement
	tc.do(http.MethodPost, "/api/phone-agreements", store.PhoneAgreementInput{PhoneAgreementPlace: place, Kind: kind, Text: text}, http.StatusCreated, &saved)
	return saved
}

func (tc *testClient) phoneAgreementDraft(query string) store.PhoneAgreementDraft {
	tc.t.Helper()
	var draft store.PhoneAgreementDraft
	tc.do(http.MethodGet, "/api/phone-agreements/draft?"+query, nil, http.StatusOK, &draft)
	return draft
}

func (tc *testClient) crewDetail(contactID int64) store.CrewContactDetail {
	tc.t.Helper()
	var detail store.CrewContactDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", contactID), nil, http.StatusOK, &detail)
	return detail
}

func onPhoneVisit(id int64) store.PhoneAgreementPlace {
	return store.PhoneAgreementPlace{VisitID: id}
}

func TestPhoneAgreementIsKeptOnTheVisitWithoutChangingDatesOrPay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	pay := int64(36000)
	visitID := tc.newVisit(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", CrewPhone: "0911-222-333", StartsOn: "2026-12-14", EndsOn: "2026-12-16", AgreedPay: &pay})
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "王大明", Aliases: []string{"阿明"}, Phone: "0911-222-333"}, http.StatusCreated, &contact)

	saved := tc.phoneAgreement(onPhoneVisit(visitID), store.AgreedPrice, "  加一個迴路\n 3000  ")
	if saved.Text != "加一個迴路 3000" || saved.CrewName != "阿明" || saved.ToldAt != nil || saved.CaseID != caseID || saved.Visit == nil || saved.Visit.ID != visitID || saved.Visit.StartsOn != "2026-12-14" {
		t.Fatalf("saved = %+v", saved)
	}
	entry := tc.caseScheduleEntry(caseID, visitID)
	if len(entry.PhoneAgreements) != 1 || entry.PhoneAgreements[0].Text != saved.Text || entry.StartsOn != "2026-12-14" || *entry.AgreedPay != pay {
		t.Fatalf("visit = %+v", entry)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/phone-agreements/%d/told", saved.ID), nil, http.StatusNoContent, nil)
	link := tc.assignmentLink(visitID)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link+"/crew-claims", store.CrewClaimInput{Name: "阿明", Amount: 39000, Description: "工錢"}, http.StatusCreated, nil)
	var claims []store.CrewClaim
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", caseID), nil, http.StatusOK, &claims)
	if len(claims) != 1 || len(claims[0].Pay.PhoneAgreements) != 1 || claims[0].Pay.PhoneAgreements[0].ToldAt == nil {
		t.Fatalf("claim = %+v", claims)
	}
	detail := tc.crewDetail(contact.ID)
	if len(detail.PhoneAgreements) != 1 || detail.PhoneAgreements[0].CaseName != "王宅" || len(detail.Claims) != 1 || len(detail.Claims[0].Pay.PhoneAgreements) != 1 {
		t.Fatalf("crew page = %+v", detail)
	}

	found := false
	for _, line := range historyLinesOf(tc.history(caseID)) {
		found = found || line == "phone_agreed 設計師 記下和水電師傅電話講好的價錢 | 這是設計師記的，師傅沒有在連結上確認。 | 加一個迴路 3000"
	}
	if !found {
		t.Fatalf("history = %v", historyLinesOf(tc.history(caseID)))
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/phone-agreements/%d", saved.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/phone-agreements/%d", saved.ID), nil, http.StatusNotFound, nil)
	if left := tc.caseScheduleEntry(caseID, visitID).PhoneAgreements; len(left) != 0 {
		t.Fatalf("left after deleting = %+v", left)
	}
}

func TestPhoneAgreementOutlivesTheVisitButNotTheCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	visitID := tc.newVisit(caseID, store.CrewAssignmentInput{Trade: "木作", CrewName: "阿昌", StartsOn: "2026-12-14"})
	tc.phoneAgreement(onPhoneVisit(visitID), store.AgreedDate, "改 12/20 進場")
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", visitID), store.CrewAssignmentInput{Trade: "木作", CrewName: "阿德", StartsOn: "2026-12-14"}, http.StatusOK, nil)
	if kept := tc.caseScheduleEntry(caseID, visitID).PhoneAgreements; len(kept) != 1 || kept[0].CrewName != "阿昌" {
		t.Fatalf("the crew who said it is lost: %+v", kept)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", visitID), nil, http.StatusNoContent, nil)
	if events := historyLinesOf(tc.history(caseID)); len(events) != 1 || !strings.Contains(events[0], "改 12/20 進場") {
		t.Fatalf("history = %v", events)
	}
	if got := searchSummary(tc.search("12/20")); !strings.HasPrefix(got, "phone_agreement:林宅:阿昌") {
		t.Fatalf("search = %s", got)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	if got := searchSummary(tc.search("12/20")); got != "" {
		t.Fatalf("search after deleting the case = %s", got)
	}
}

func TestPhoneAgreementWithoutAVisitBelongsToTheCrew(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &contact)
	place := store.PhoneAgreementPlace{ContactID: contact.ID}
	if draft := tc.phoneAgreementDraft(fmt.Sprintf("contact=%d", contact.ID)); draft.VisitID != 0 || draft.CrewName != "阿明" || len(draft.Visits) != 0 {
		t.Fatalf("draft = %+v", draft)
	}
	tc.phoneAgreement(place, store.AgreedOther, "明年一天漲 300")
	if listed := tc.crewDetail(contact.ID).PhoneAgreements; len(listed) != 1 || listed[0].Visit != nil || listed[0].CaseID != 0 {
		t.Fatalf("crew page = %+v", listed)
	}
	if hits := tc.search("漲").Groups; len(hits) != 1 || hits[0].Hits[0].ParentID != contact.ID || hits[0].Hits[0].CaseID != 0 {
		t.Fatalf("search = %+v", hits)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/crew-contacts/%d", contact.ID), nil, http.StatusNoContent, nil)
	if got := searchSummary(tc.search("漲")); got != "" {
		t.Fatalf("search after deleting the crew = %s", got)
	}
}

func TestPhoneAgreementDraftPicksTheVisitTheCallWasAbout(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	today := tc.clock.Format("2006-01-02")
	day := func(offset int) string { return tc.clock.AddDate(0, 0, offset).Format("2006-01-02") }
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &contact)
	caseID := tc.newCase("王宅")
	add := func(startsOn, endsOn string) int64 {
		return tc.newVisit(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: startsOn, EndsOn: endsOn, SundayWork: true})
	}
	draft := func() store.PhoneAgreementDraft { return tc.phoneAgreementDraft(fmt.Sprintf("contact=%d", contact.ID)) }
	add(day(-200), day(-199))
	past := add(day(-9), day(-8))
	if got := draft(); got.VisitID != past || len(got.Visits) != 1 {
		t.Fatalf("only a past visit = %+v", got)
	}
	later, soon := add(day(20), day(21)), add(day(6), day(8))
	if got := draft(); got.VisitID != soon || len(got.Visits) != 3 || got.Visits[1].ID != later {
		t.Fatalf("next visit = %+v", got)
	}
	now := add(today, day(1))
	if got := draft(); got.VisitID != now {
		t.Fatalf("visit on site = %+v", got)
	}
	if got := tc.phoneAgreementDraft(fmt.Sprintf("visit=%d", later)); got.VisitID != later || got.Visits[0].ID != later || got.ContactID != contact.ID {
		t.Fatalf("called from a visit = %+v", got)
	}
}

func TestPhoneAgreementRefusesWhatCannotBeKept(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	visitID := tc.newVisit(tc.newCase("王宅"), store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-14"})
	refuse := func(place store.PhoneAgreementPlace, kind store.PhoneAgreementKind, text string, status int) {
		t.Helper()
		tc.do(http.MethodPost, "/api/phone-agreements", store.PhoneAgreementInput{PhoneAgreementPlace: place, Kind: kind, Text: text}, status, nil)
	}
	refuse(onPhoneVisit(visitID), store.AgreedDate, " ", http.StatusBadRequest)
	refuse(onPhoneVisit(visitID), store.AgreedDate, strings.Repeat("好", 201), http.StatusBadRequest)
	refuse(onPhoneVisit(visitID), "weather", "下雨", http.StatusBadRequest)
	refuse(onPhoneVisit(999999), store.AgreedDate, "改期", http.StatusNotFound)
	refuse(store.PhoneAgreementPlace{}, store.AgreedDate, "改期", http.StatusNotFound)
	tc.do(http.MethodGet, "/api/phone-agreements/draft?"+url.Values{"visit": {"x"}}.Encode(), nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/phone-agreements/draft?visit=%d", visitID), nil, http.StatusUnauthorized, nil)
}
