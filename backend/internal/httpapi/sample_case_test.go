package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) createSample() int64 {
	tc.t.Helper()
	var created sampleCaseResponse
	tc.do(http.MethodPost, "/api/sample-case", nil, http.StatusOK, &created)
	return created.ID
}

func (tc *testClient) read(path string) string {
	tc.t.Helper()
	response, err := tc.client.Get(tc.server.URL + path)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		tc.t.Fatal(err)
	}
	if response.StatusCode != http.StatusOK {
		tc.t.Fatalf("GET %s: status %d, body %s", path, response.StatusCode, body)
	}
	return string(body)
}

func TestSampleCaseKeepsItsMark(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	id := tc.createSample()
	if again := tc.createSample(); again != id {
		t.Fatalf("a second tap made case %d beside %d", again, id)
	}
	path := fmt.Sprintf("/api/cases/%d", id)
	var c store.CaseWithSummary
	tc.do(http.MethodGet, path, nil, http.StatusOK, &c)
	tc.do(http.MethodPut, path, store.CaseInput{Name: "王宅", ClientName: "王小姐", StartOn: c.StartOn, FinishOn: c.FinishOn}, http.StatusOK, &c)
	if !c.Sample || c.Name != "範例・王宅" {
		t.Fatalf("renamed sample = %q, sample %v", c.Name, c.Sample)
	}
	tc.do(http.MethodPost, path+"/archive", nil, http.StatusNotFound, nil)

	var links store.SampleLinks
	tc.do(http.MethodGet, "/api/sample-case/links", nil, http.StatusOK, &links)
	if links.Client != tc.progressToken(id) {
		t.Fatalf("the client link is %q", links.Client)
	}
	client := tc.anonymous()
	if view := client.shareView(links.Client); view.Kind != store.ShareProgress || !view.Case.Sample {
		t.Fatalf("the client page is %s and does not say it is a sample: %+v", view.Kind, view.Case)
	}
	if view := client.shareView(links.Crew); view.Crew == nil || view.Crew.Trade != "木作" || !view.Case.Sample {
		t.Fatalf("the crew page is not the carpenter's: %s %+v", view.Kind, view.Case)
	}
	tc.do(http.MethodDelete, "/api/sample-case", nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, "/api/sample-case/links", nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, path, nil, http.StatusNotFound, nil)
}

func TestSampleCaseNeedsTheDesigner(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.do(http.MethodPost, "/api/sample-case", nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, "/api/sample-case/links", nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodDelete, "/api/sample-case", nil, http.StatusUnauthorized, nil)
}

var phoneNumber = regexp.MustCompile(`0\d{1,3}-?\d{3}-?\d{3,4}\b`)

func TestSampleCaseHasNoPhoneNumbers(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	exported := tc.read(fmt.Sprintf("/api/cases/%d/export", tc.createSample()))
	if found := phoneNumber.FindString(exported); found != "" {
		t.Fatalf("the sample shows the number %q", found)
	}
}

func TestSampleCaseStaysOutOfTheRestOfTheStudio(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	env.login()
	realCase := env.createSample()
	if _, err := env.db.Exec(`UPDATE cases SET is_sample = FALSE, name = '信義區老屋翻新' WHERE id = $1`, realCase); err != nil {
		t.Fatal(err)
	}
	var contact store.CrewContact
	env.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿昌師傅（範例）"}, http.StatusCreated, &contact)
	paths := studioWidePaths(realCase, env.newCase("新接的案子"), contact.ID)
	paths = append(paths, fmt.Sprintf("/api/quotes/%d/usual-items", env.draftQuoteVersion(env.newCase("正在報價的案子")).ID))
	paths = append(paths, fmt.Sprintf("/api/cases/%d/later-items", env.newCase("同一位業主的案子")))
	paths = append(paths, fmt.Sprintf("/api/cases/%d/showroom-trip", env.newCase("要去挑材料的案子")))
	paths = append(paths, fmt.Sprintf("/api/schedule/%d/stand-in", env.newVisit(env.newCase("要找師傅的案子"), store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-10"})))
	paths = append(paths, fmt.Sprintf("/api/phone-agreements/draft?contact=%d", contact.ID))
	paths = append(paths, calendarPath(env.calendarFeedToken(http.MethodPost)))
	var away store.AwayPeriod
	env.do(http.MethodPost, "/api/away-periods", store.AwayPeriodInput{StartsOn: "2026-11-20", EndsOn: "2027-01-10"}, http.StatusCreated, &away)
	paths = append(paths, "/api/away-periods", fmt.Sprintf("/api/away-periods/%d", away.ID))
	for _, kind := range []string{"schedule", "statement"} {
		var link shareLinkResponse
		env.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/%s-link", contact.ID, kind), nil, http.StatusOK, &link)
		paths = append(paths, "/api/share/"+link.Token)
	}
	before := map[string]string{}
	for _, path := range paths {
		before[path] = env.read(path)
	}
	for path, want := range map[string]string{fmt.Sprintf("/api/away-periods/%d", away.ID): "信義區老屋翻新", "/api/receivables": "信義區老屋翻新", "/api/crews": "阿昌師傅", "/api/activity": "信義區老屋翻新", paths[len(paths)-3]: "信義區老屋翻新"} {
		if !strings.Contains(before[path], want) {
			t.Fatalf("%s does not show the real case: %s", path, before[path])
		}
	}

	if sample := env.createSample(); sample == realCase {
		t.Fatal("the real case is still taken for the sample")
	}
	for _, path := range paths {
		if after := env.read(path); after != before[path] {
			t.Errorf("%s changed with the sample:\n%s", path, firstDifference(before[path], after))
		}
	}
}

func studioWidePaths(realCase, newCase, contact int64) []string {
	paths := []string{
		"/api/activity", "/api/day-wrap-up", "/api/todos/due", "/api/client-intakes", "/api/backup-status", "/api/studio", "/api/studio/next-quote", "/api/receivables", "/api/leads", "/api/design-board", "/api/crews",
		"/api/crew-contacts", "/api/crew-book", "/api/crew-name-dismissals", "/api/stop-notices", "/api/payables/due", "/api/payouts", "/api/overpayments", "/api/material-orders", "/api/site-materials", "/api/materials",
		"/api/borrowed-samples", "/api/borrowed-samples/due", "/api/archived-replies", "/api/inspirations", "/api/portfolio", "/api/task-snoozes", "/api/shift-notices", "/api/work-standards", "/api/catalog", "/api/expense-payees", "/api/feedback", "/api/holiday-coverage",
		"/api/vendor-checks?month=2026-11", "/api/vendor-checks?month=2026-12",
		"/api/photo-lists", "/api/quote-bundles", "/api/site-log-phrases", "/api/todo-templates", "/api/care-guides", "/api/ledger.csv?month=2026-11", "/api/ledger.csv?month=2026-12",
		"/api/uninvoiced-payments", "/api/features-in-use", "/api/cash-flow?days=60", "/api/cash-flow?days=182", "/api/workload", "/api/year-goal", "/api/studio-costs", "/api/reports/annual?year=2026", "/api/reports/annual.csv?year=2026", "/api/reports/payees?year=2026",
		"/api/reports/payees.csv?year=2026", "/api/reports/year-end?year=2026", "/api/reports/tax-period?period=2026-11", "/api/reports/tax-period.csv?period=2026-11",
		"/api/reports/accepted-margins.csv?month=2026-11", "/api/cases?archived=true", "/api/crew-week?from=2026-11-30", "/api/crew-week?from=2026-12-07",
		"/api/search/answers?q=" + url.QueryEscape("主臥"), "/api/search/answers?q=" + url.QueryEscape("老屋 水電"), "/api/search/answers?q=" + url.QueryEscape("老屋 請款"),
		"/api/search/answers?q=" + url.QueryEscape("冰箱"), "/api/search/answers?q=" + url.QueryEscape("老屋 搬家"),
		"/api/schedule?from=2026-11-20&to=2027-01-10", "/api/schedule/sites?from=2026-11-20&to=2027-01-10", "/api/appointments?from=2026-11-20&to=2027-01-10",
		fmt.Sprintf("/api/cases/%d/crew-last-pay?trade=%s&crewName=%s", newCase, url.QueryEscape("木作"), url.QueryEscape("阿昌師傅（範例）")),
		fmt.Sprintf("/api/crew-contacts/%d", contact),
	}
	for _, month := range []string{"2026-10", "2026-11", "2026-12"} {
		paths = append(paths, "/api/reports/monthly?month="+month, "/api/uninvoiced-payments?month="+month)
	}
	for _, day := range []string{"2026-12-01", "2026-12-02", "2026-12-09"} {
		paths = append(paths, "/api/day-reminders?day="+day)
	}
	for _, part := range []string{"/schedule-draft", "/quote-sources", "/outlets/sources", "/cabinets/sources", "/lights/sources", "/doors/sources", "/aircons/sources"} {
		paths = append(paths, fmt.Sprintf("/api/cases/%d%s", newCase, part))
	}
	for _, part := range []string{"", "/payments", "/export", "/lookback"} {
		paths = append(paths, fmt.Sprintf("/api/cases/%d%s", realCase, part))
	}
	return paths
}

func firstDifference(before, after string) string {
	was, is := []rune(before), []rune(after)
	at := 0
	for at < min(len(was), len(is)) && was[at] == is[at] {
		at++
	}
	from := max(at-120, 0)
	return fmt.Sprintf("was %s\nnow %s", string(was[from:min(at+120, len(was))]), string(is[from:min(at+120, len(is))]))
}
