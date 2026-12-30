package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) noticeCall(method, path string, caseID int64, body any, wantStatus int) neighborNoticeDesk {
	tc.t.Helper()
	var desk neighborNoticeDesk
	var into any
	if wantStatus == http.StatusOK {
		into = &desk
	}
	tc.do(method, fmt.Sprintf("/api/cases/%d/neighbor-notice%s", caseID, path), body, wantStatus, into)
	return desk
}

func (tc *testClient) notice(caseID int64) neighborNoticeDesk {
	tc.t.Helper()
	return tc.noticeCall(http.MethodGet, "", caseID, nil, http.StatusOK)
}

func (tc *testClient) chooseNotice(caseID int64, input store.NeighborNoticeInput, wantStatus int) neighborNoticeDesk {
	tc.t.Helper()
	return tc.noticeCall(http.MethodPut, "", caseID, input, wantStatus)
}

func (tc *testClient) giveNotice(caseID int64, key string, kept bool, wantStatus int) neighborNoticeDesk {
	tc.t.Helper()
	return tc.noticeCall(http.MethodPost, "/given", caseID, store.NeighborNoticeGivenInput{Key: key, Kept: kept}, wantStatus)
}

func (tc *testClient) noticeCase() (caseID, demolitionID int64) {
	tc.t.Helper()
	tc.do(http.MethodPatch, "/api/studio", map[string]any{"name": "木光設計", "phone": "02-27001234"}, http.StatusOK, nil)
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "大安陳宅", "clientName": "陳美玲", "clientPhone": "0912345678",
		"address": "台北市大安區和平東路一段 10 號 A棟5樓之2", "workHours": "09:00–17:00", "finishOn": "2027-02-26"}, http.StatusCreated, &c)
	demolition := tc.assign(c.ID, demolitionDates("2026-12-07", "2026-12-11"))
	tc.assign(c.ID, store.CrewAssignmentInput{Trade: "水電", CrewName: "王水電", CrewPhone: "0922000111", StartsOn: "2026-12-14", EndsOn: "2026-12-22", SundayWork: true})
	tc.assign(c.ID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "陳油漆", StartsOn: "2027-01-11", EndsOn: "2027-01-15"})
	return c.ID, demolition
}

func demolitionDates(startsOn, endsOn string) store.CrewAssignmentInput {
	return store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿國", CrewPhone: "0933000111", StartsOn: startsOn, EndsOn: endsOn, AgreedPay: agreedPay(48321)}
}

func TestNeighborNoticeIsFilledInFromTheSchedule(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, _ := tc.noticeCase()

	desk := tc.notice(caseID)
	if desk.From != "2026-12-07" || desk.To != "2027-02-26" || desk.WorkHours != "09:00–17:00" || len(desk.Missing) != 0 {
		t.Errorf("period %s to %s, hours %q, missing %v", desk.From, desk.To, desk.WorkHours, desk.Missing)
	}
	if len(desk.Noise) != 3 || !slices.Equal(desk.Noise[0].Ranges, []domain.DayRange{{From: "2026-12-07", To: "2026-12-11"}}) || !slices.Equal(desk.Noise[1].Ranges, []domain.DayRange{{From: "2026-12-14", To: "2026-12-16"}}) || desk.Noise[2].On {
		t.Errorf("noise = %+v", desk.Noise)
	}
	if desk.Place != "5樓" || !slices.Equal(desk.Places, []string{"5樓", "A棟5樓", "A棟5樓之2"}) || desk.ContactName != "木光設計" || desk.ContactPhone != "02-27001234" {
		t.Errorf("place %q of %q, contact %q %q", desk.Place, desk.Places, desk.ContactName, desk.ContactPhone)
	}
	if !slices.Equal(desk.SundayTrades, []string{"水電"}) || desk.Given != nil {
		t.Errorf("sunday trades %v, given %+v", desk.SundayTrades, desk.Given)
	}
	var raw json.RawMessage
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/neighbor-notice", caseID), nil, http.StatusOK, &raw)
	for _, private := range []string{"陳", "0912345678", "和平東路", "阿國", "王水電", "0933000111", "0922000111", "48321"} {
		if strings.Contains(string(raw), private) {
			t.Errorf("the notice carries %q", private)
		}
	}
}

func TestNeighborNoticeKeepsWhatTheDesignerChose(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, _ := tc.noticeCase()
	words := func(place, name, phone string) store.NeighborNoticeWords {
		return store.NeighborNoticeWords{Place: &place, ContactName: &name, ContactPhone: &phone}
	}

	desk := tc.chooseNotice(caseID, store.NeighborNoticeInput{NeighborNoticeWords: words(" A棟 5樓 ", "工地主任 小林", "0955 666 777"),
		Noise: []store.NeighborNoticeNoise{{Trade: "水電"}, {Trade: "油漆", On: true, Days: 2}}}, http.StatusOK)
	if desk.Place != "A棟 5樓" || desk.ContactName != "工地主任 小林" || desk.ContactPhone != "0955 666 777" {
		t.Errorf("chosen words = %+v", desk)
	}
	if days := desk.Noise[2].Dates; len(days) != desk.Noise[2].WorkDays || days[0] != "2027-01-11" {
		t.Fatalf("every working day can be picked: %v", days)
	}
	if desk.Noise[1].On || !slices.Equal(desk.Noise[2].Ranges, []domain.DayRange{{From: "2027-01-11", To: "2027-01-12"}}) {
		t.Errorf("chosen noise = %+v", desk.Noise)
	}
	if untouched := tc.chooseNotice(caseID, store.NeighborNoticeInput{}, http.StatusOK); untouched.Place != "A棟 5樓" || untouched.Noise[1].On {
		t.Errorf("sending nothing changed %+v", untouched)
	}
	back := tc.chooseNotice(caseID, store.NeighborNoticeInput{NeighborNoticeWords: words("5樓", "木光設計", "02-27001234"), Noise: []store.NeighborNoticeNoise{{Trade: "水電", On: true, Days: 3}}}, http.StatusOK)
	if back.Place != "5樓" || back.ContactName != "木光設計" || !back.Noise[1].On || !back.Noise[2].On {
		t.Errorf("back to the usual = %+v", back)
	}

	tc.do(http.MethodPatch, "/api/studio", map[string]any{"phone": "02-88889999"}, http.StatusOK, nil)
	if desk := tc.notice(caseID); desk.ContactPhone != "02-88889999" {
		t.Errorf("the usual contact does not follow the studio: %+v", desk)
	}

	for name, bad := range map[string]store.NeighborNoticeInput{
		"client name":     {NeighborNoticeWords: words("5樓 陳美玲", "", "")},
		"client phone":    {NeighborNoticeWords: words("5樓", "主任", "0912-345-678")},
		"phone elsewhere": {NeighborNoticeWords: words("5樓 0955666777", "", "")},
		"too long":        {NeighborNoticeWords: words(strings.Repeat("樓", 31), "", "")},
		"no trade":        {Noise: []store.NeighborNoticeNoise{{On: true}}},
		"negative days":   {Noise: []store.NeighborNoticeNoise{{Trade: "水電", On: true, Days: -1}}},
	} {
		tc.chooseNotice(caseID, bad, http.StatusBadRequest)
		if desk := tc.notice(caseID); desk.Place != "5樓" {
			t.Errorf("%s was saved: %+v", name, desk)
		}
	}
	tc.noticeCall(http.MethodGet, "", 999999, nil, http.StatusNotFound)
	tc.anonymous().noticeCall(http.MethodGet, "", caseID, nil, http.StatusUnauthorized)
}

func TestNeighborNoticeSaysWhatIsMissing(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("空宅")
	if desk := tc.notice(caseID); !slices.Equal(desk.Missing, []noticeGap{noticeNeedsSchedule, noticeNeedsHours, noticeNeedsContact}) || desk.Noise == nil || desk.Places == nil {
		t.Errorf("empty case = %+v", desk)
	}
	tc.giveNotice(caseID, tc.notice(caseID).Key, false, http.StatusConflict)

	tc.assign(caseID, demolitionDates("2026-12-07", "2026-12-08"))
	var c store.CaseWithSummary
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "空宅", "workHours": "九點後，先打 0912345678"}, http.StatusOK, &c)
	*tc.clock = time.Date(2026, 12, 10, 1, 0, 0, 0, time.UTC)
	desk := tc.notice(caseID)
	if !slices.Equal(desk.Missing, []noticeGap{noticeScheduleOver, noticeHoursPrivate, noticeNeedsContact}) || desk.WorkHours != "" {
		t.Errorf("over = %v, hours %q", desk.Missing, desk.WorkHours)
	}
}

func TestDesignerIsToldTheNoticeIsOutOfDate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, demolitionID := tc.noticeCase()
	outdated := func() bool { return tc.caseSummary(caseID).NoticeOutdated }

	tc.moveVisit(caseID, demolitionID, "2026-12-08", "2026-12-11")
	if outdated() {
		t.Fatal("nothing was printed yet")
	}
	first := tc.notice(caseID)
	given := tc.giveNotice(caseID, first.Key, false, http.StatusOK)
	if given.Given == nil || given.Given.On != "2026-12-01" || len(given.Given.Changes) != 0 || outdated() {
		t.Fatalf("just given = %+v", given.Given)
	}

	tc.moveVisit(caseID, demolitionID, "2026-12-09", "2026-12-12")
	*tc.clock = time.Date(2026, 12, 3, 1, 0, 0, 0, time.UTC)
	changed := tc.notice(caseID)
	if !outdated() || !slices.Equal(changed.Given.Changes, []domain.NoticeChange{domain.NoticePeriodChanged, domain.NoticeNoisyChanged}) || changed.Given.From != "2026-12-08" {
		t.Fatalf("after moving demolition = %+v", changed.Given)
	}
	tc.giveNotice(caseID, first.Key, false, http.StatusConflict)

	kept := tc.giveNotice(caseID, changed.Key, true, http.StatusOK)
	if outdated() || kept.Given.On != "2026-12-01" || len(kept.Given.Changes) != 0 {
		t.Fatalf("keeping the old paper = %+v", kept.Given)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	if !tc.notice(caseID).Ended {
		t.Error("an archived case still asks for a notice")
	}
}

func TestClientSeesTheNoisyDaysOfTheComingWeek(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 1, 0, 0, 0, time.UTC)
	caseID, demolitionID := tc.noticeCase()
	noisyDays := func() string {
		days := []string{}
		for _, day := range tc.progressView(caseID).Progress.WeekAhead {
			if day.Noisy {
				days = append(days, day.Date[5:])
			}
		}
		return strings.Join(days, " ")
	}
	if got := noisyDays(); got != "12-10 12-11 12-14 12-15 12-16" {
		t.Errorf("noisy days = %s", got)
	}
	tc.chooseNotice(caseID, store.NeighborNoticeInput{Noise: []store.NeighborNoticeNoise{{Trade: "水電"}}}, http.StatusOK)
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.assignmentLink(demolitionID)+"/done", store.CrewDoneInput{Name: "阿國", PhotosMissingReason: "沒有要封"}, http.StatusOK, nil)
	if got := noisyDays(); got != "" {
		t.Errorf("after demolition was finished = %s", got)
	}
}
