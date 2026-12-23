package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) calendarFeedToken(method string) string {
	tc.t.Helper()
	var feed calendarFeedResponse
	tc.do(method, "/api/calendar-feed", nil, http.StatusOK, &feed)
	return feed.Token
}

func (tc *testClient) getCalendar(path, ip string, wantStatus int) (http.Header, string) {
	tc.t.Helper()
	request, err := http.NewRequest(http.MethodGet, tc.server.URL+path, nil)
	if err != nil {
		tc.t.Fatal(err)
	}
	if ip != "" {
		request.Header.Set("X-Forwarded-For", ip)
	}
	response, err := tc.client.Do(request)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, _ := io.ReadAll(response.Body)
	if response.StatusCode != wantStatus {
		tc.t.Fatalf("GET %s: status %d, want %d, body %s", path, response.StatusCode, wantStatus, body)
	}
	return response.Header, string(body)
}

func calendarPath(token string) string {
	return "/api/calendar/" + token + ".ics"
}

func TestCalendarFeedSecretCanBeRotatedAndDisabled(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	client := tc.anonymous()
	client.do(http.MethodGet, "/api/calendar-feed", nil, http.StatusUnauthorized, nil)
	client.do(http.MethodPost, "/api/calendar-feed", nil, http.StatusUnauthorized, nil)
	tc.login()

	if token := tc.calendarFeedToken(http.MethodGet); token != "" {
		t.Fatalf("feed should start disabled, got %q", token)
	}
	client.getCalendar(calendarPath(""), "", http.StatusNotFound)
	client.getCalendar(calendarPath("guess"), "", http.StatusNotFound)

	first := tc.calendarFeedToken(http.MethodPost)
	if len(first) < 40 || tc.calendarFeedToken(http.MethodGet) != first {
		t.Fatalf("token = %q", first)
	}
	header, body := client.getCalendar(calendarPath(first), "", http.StatusOK)
	if header.Get("Content-Type") != "text/calendar; charset=utf-8" || header.Get("Cache-Control") != "private, max-age=900" {
		t.Fatalf("headers: %v", header)
	}
	if !strings.HasPrefix(body, "BEGIN:VCALENDAR\r\n") || !strings.HasSuffix(body, "END:VCALENDAR\r\n") {
		t.Fatalf("body: %q", body)
	}
	client.getCalendar("/api/calendar/"+first, "", http.StatusNotFound)

	second := tc.calendarFeedToken(http.MethodPost)
	if second == first {
		t.Fatal("rotating must issue a new secret")
	}
	var failure errorResponse
	client.do(http.MethodGet, calendarPath(first), nil, http.StatusNotFound, &failure)
	if failure.Message != "行事曆網址已失效，請到工作室資料重新複製訂閱網址" {
		t.Fatalf("message: %q", failure.Message)
	}
	client.getCalendar(calendarPath(second), "", http.StatusOK)

	tc.do(http.MethodDelete, "/api/calendar-feed", nil, http.StatusNoContent, nil)
	client.getCalendar(calendarPath(second), "", http.StatusNotFound)
	if token := tc.calendarFeedToken(http.MethodGet); token != "" {
		t.Fatalf("disabled feed token = %q", token)
	}
}

func TestCalendarFeedListsScheduleBillingWarrantyAndTodos(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	var c store.Case
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), store.CaseInput{
		Name: c.Name, ClientName: "林小姐", ClientPhone: "0912-345-678", Address: "台北市大安區仁愛路 1 號, 5 樓",
		StartOn: "2026-12-07", FinishOn: "2027-02-10",
	}, http.StatusOK, nil)
	ms := tc.setMilestones(caseID, 950000, 50000)
	tc.setRetention(ms[1].ID, 12, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[0].ID), nil, http.StatusOK, nil)
	var crew store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{
		Trade: "水電", CrewName: "王師傅", CrewPhone: "0911-000-111", StartsOn: "2026-12-14", EndsOn: "2026-12-16", Note: "先關總水; 帶管線",
	}, http.StatusCreated, &crew)
	var todo, done store.Todo
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", caseID), store.TodoInput{Title: "確認磁磚色號", DueOn: "2026-12-20"}, http.StatusCreated, &todo)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", caseID), store.TodoInput{Title: "已完成的事", DueOn: "2026-12-21"}, http.StatusCreated, &done)
	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/done", done.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", caseID), store.TodoInput{Title: "太久以前", DueOn: "2026-09-01"}, http.StatusCreated, nil)
	tc.acceptCase(caseID)

	archived := tc.newCase("封存案")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", archived), store.TodoInput{Title: "封存案待辦", DueOn: "2026-12-20"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)

	token := tc.calendarFeedToken(http.MethodPost)
	_, body := tc.anonymous().getCalendar(calendarPath(token), "", http.StatusOK)
	for _, line := range strings.Split(strings.TrimSuffix(body, "\r\n"), "\r\n") {
		if len(line) > 75 {
			t.Fatalf("line over 75 octets: %q", line)
		}
	}
	unfolded := strings.ReplaceAll(body, "\r\n ", "")
	wants := []string{
		fmt.Sprintf("UID:crew-%d@interior-design\r\n", crew.ID),
		"DTSTART;VALUE=DATE:20261214\r\nDTEND;VALUE=DATE:20261217\r\nSUMMARY:水電｜王師傅｜追加減測試\r\n",
		`LOCATION:台北市大安區仁愛路 1 號\, 5 樓`,
		`DESCRIPTION:師傅尚未確認進場\n電話：0911-000-111\n備註：先關總水\; 帶管線`,
		fmt.Sprintf("UID:case-%d-start@interior-design\r\n", caseID),
		"DTSTART;VALUE=DATE:20261207\r\nDTEND;VALUE=DATE:20261208\r\nSUMMARY:預計開工｜追加減測試\r\n",
		"DTSTART;VALUE=DATE:20270210\r\nDTEND;VALUE=DATE:20270211\r\nSUMMARY:預計完工｜追加減測試\r\n",
		fmt.Sprintf("UID:payment-%d-due@interior-design\r\n", ms[0].ID),
		"DTSTART;VALUE=DATE:20261208\r\nDTEND;VALUE=DATE:20261209\r\nSUMMARY:請款到期｜追加減測試 工程款（第 1 期） NT$950\\,000\r\n",
		fmt.Sprintf("UID:retention-%d@interior-design\r\n", ms[1].ID),
		"DTSTART;VALUE=DATE:20271201\r\nDTEND;VALUE=DATE:20271202\r\nSUMMARY:保留款可請款｜追加減測試 工程款（第 2 期） NT$50\\,000\r\n",
		fmt.Sprintf("UID:warranty-%d-revisit@interior-design\r\n", caseID),
		"DTSTART;VALUE=DATE:20271101\r\nDTEND;VALUE=DATE:20271102\r\nSUMMARY:保固回訪｜追加減測試\r\n",
		`業主：林小姐 0912-345-678`,
		fmt.Sprintf("UID:todo-%d@interior-design\r\n", todo.ID),
		"DTSTART;VALUE=DATE:20261220\r\nDTEND;VALUE=DATE:20261221\r\nSUMMARY:待辦｜確認磁磚色號（追加減測試）\r\n",
	}
	for _, want := range wants {
		if !strings.Contains(unfolded, want) {
			t.Errorf("feed missing %q", want)
		}
	}
	for _, unwanted := range []string{"已完成的事", "太久以前", "封存案"} {
		if strings.Contains(unfolded, unwanted) {
			t.Errorf("feed should not contain %q", unwanted)
		}
	}
	if t.Failed() {
		t.Log(unfolded)
	}
}

func TestCalendarFeedIsRateLimitedPerIP(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	token := tc.calendarFeedToken(http.MethodPost)
	client := tc.anonymous()
	for range calendarReadsPerIP.burst {
		client.getCalendar(calendarPath("wrong"), "203.0.113.9", http.StatusNotFound)
	}
	header, _ := client.getCalendar(calendarPath(token), "203.0.113.9", http.StatusTooManyRequests)
	if header.Get("Retry-After") == "" {
		t.Fatal("missing Retry-After")
	}
	client.getCalendar(calendarPath(token), "203.0.113.10", http.StatusOK)
}

func TestFormatNTD(t *testing.T) {
	t.Parallel()
	for amount, want := range map[int64]string{0: "NT$0", 999: "NT$999", 1000: "NT$1,000", 1234567: "NT$1,234,567", -50000: "-NT$50,000"} {
		if got := formatNTD(amount); got != want {
			t.Errorf("formatNTD(%d) = %q, want %q", amount, got, want)
		}
	}
}
