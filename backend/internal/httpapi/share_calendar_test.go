package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func unfoldICS(body string) string {
	return strings.ReplaceAll(body, "\r\n ", "")
}

func TestCrewVisitCalendarIsScopedToTheCrewLinkWithoutLeaks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	visitor := tc.anonymous()
	var home store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{
		"name": "王宅, 二樓", "clientName": "王大明", "clientPhone": "0922000111", "address": "台北市信義路 1 號; 5 樓",
		"siteRules": "管委會：上午 9 點後才能施工\n\n電梯要鋪保護板\n垃圾自行帶走\n停車請停 B2",
	}, http.StatusCreated, &home)
	var plumbing store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", home.ID), map[string]any{
		"trade": "水電", "crewName": "阿明", "crewPhone": "0911000222", "startsOn": "2026-12-14", "endsOn": "2026-12-16", "note": "預算 NT$50,000",
	}, http.StatusCreated, &plumbing)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", plumbing.ID), nil, http.StatusOK, &link)
	tc.crewLink(home.ID, "木作")

	header, body := visitor.getCalendar("/api/share/"+link.Token+"/calendar.ics", "203.0.113.5", http.StatusOK)
	if header.Get("Content-Type") != "text/calendar; charset=utf-8" || header.Get("Cache-Control") != "no-store" ||
		header.Get("Content-Disposition") != fmt.Sprintf(`attachment; filename="crew-visit-%d.ics"`, plumbing.ID) {
		t.Fatalf("headers: %v", header)
	}
	unfolded := unfoldICS(body)
	for _, want := range []string{
		fmt.Sprintf("UID:crew-visit-%d@interior-design\r\n", plumbing.ID),
		`SUMMARY:進場｜水電（王宅\, 二樓）` + "\r\n",
		"DTSTART;VALUE=DATE:20261214\r\nDTEND;VALUE=DATE:20261217\r\n",
		`LOCATION:台北市信義路 1 號\; 5 樓` + "\r\n",
		`DESCRIPTION:工地須知：管委會：上午 9 點後才能施工\n電梯要鋪保護板\n垃圾自行帶走\n進場資訊與回報：http://`,
		"/s/" + link.Token + "\r\n",
		"TRANSP:OPAQUE\r\n",
	} {
		if !strings.Contains(unfolded, want) {
			t.Fatalf("crew ics missing %q:\n%s", want, unfolded)
		}
	}
	for _, leak := range []string{"0911000222", "0911222333", "王大明", "0922000111", "NT$", "停車", "木作", "X-WR-CALNAME"} {
		if strings.Contains(unfolded, leak) {
			t.Fatalf("crew ics leaks %q:\n%s", leak, unfolded)
		}
	}
	if strings.Count(unfolded, "BEGIN:VEVENT") != 1 {
		t.Fatalf("want a single event:\n%s", unfolded)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", home.ID), nil, http.StatusOK, &progress)
	visitor.getCalendar("/api/share/"+progress.Token+"/calendar.ics", "203.0.113.5", http.StatusNotFound)
	visitor.getCalendar("/api/share/guess/calendar.ics", "203.0.113.5", http.StatusNotFound)
	tc.do(http.MethodDelete, "/api/share-links/"+link.Token, nil, http.StatusNoContent, nil)
	visitor.getCalendar("/api/share/"+link.Token+"/calendar.ics", "203.0.113.5", http.StatusNotFound)
}

func TestAppointmentCalendarBelongsToTheProgressLinkCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	visitor := tc.anonymous()
	*tc.clock = time.Date(2026, 12, 13, 17, 0, 0, 0, time.UTC)
	var home store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "address": "新北市板橋區文化路 2 號"}, http.StatusCreated, &home)
	other := tc.newCase("陳宅")
	var measure, tiles, past, elsewhere store.Appointment
	appointments := fmt.Sprintf("/api/cases/%d/appointments", home.ID)
	tc.do(http.MethodPost, appointments, store.AppointmentInput{StartsOn: "2026-12-15", StartsAt: "09:30", Title: "丈量", Note: "請帶鑰匙\n停車位 B1"}, http.StatusCreated, &measure)
	tc.do(http.MethodPost, appointments, store.AppointmentInput{StartsOn: "2026-12-20", Title: "選磁磚", Place: "冠軍建材, 台北店"}, http.StatusCreated, &tiles)
	tc.do(http.MethodPost, appointments, store.AppointmentInput{StartsOn: "2026-12-10", Title: "看現場"}, http.StatusCreated, &past)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", other), store.AppointmentInput{StartsOn: "2026-12-16", Title: "驗收"}, http.StatusCreated, &elsewhere)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", home.ID), nil, http.StatusOK, &progress)
	path := func(token string, id int64) string {
		return fmt.Sprintf("/api/share/%s/appointments/%d/calendar.ics", token, id)
	}

	header, body := visitor.getCalendar(path(progress.Token, measure.ID), "", http.StatusOK)
	if header.Get("Content-Disposition") != fmt.Sprintf(`attachment; filename="appointment-%d.ics"`, measure.ID) {
		t.Fatalf("headers: %v", header)
	}
	unfolded := unfoldICS(body)
	for _, want := range []string{
		"SUMMARY:到場｜丈量（林宅）\r\n",
		"DTSTART:20261215T013000Z\r\nDTEND:20261215T023000Z\r\n",
		"LOCATION:新北市板橋區文化路 2 號\r\n",
		`DESCRIPTION:請帶鑰匙\n停車位 B1\n工程進度與回覆：http://`,
		"/s/" + progress.Token + "\r\n",
	} {
		if !strings.Contains(unfolded, want) {
			t.Fatalf("appointment ics missing %q:\n%s", want, unfolded)
		}
	}
	_, body = visitor.getCalendar(path(progress.Token, tiles.ID), "", http.StatusOK)
	unfolded = unfoldICS(body)
	for _, want := range []string{"DTSTART;VALUE=DATE:20261220\r\nDTEND;VALUE=DATE:20261221\r\n", `LOCATION:冠軍建材\, 台北店` + "\r\n"} {
		if !strings.Contains(unfolded, want) {
			t.Fatalf("all-day appointment missing %q:\n%s", want, unfolded)
		}
	}

	visitor.getCalendar(path(progress.Token, elsewhere.ID), "", http.StatusNotFound)
	visitor.getCalendar(path(progress.Token, past.ID), "", http.StatusNotFound)
	visitor.getCalendar(path(progress.Token, 999999), "", http.StatusNotFound)
	visitor.getCalendar(fmt.Sprintf("/api/share/%s/appointments/abc/calendar.ics", progress.Token), "", http.StatusNotFound)
	crew := tc.crewLink(home.ID, "水電")
	visitor.getCalendar(path(crew, measure.ID), "", http.StatusNotFound)
	tc.do(http.MethodDelete, "/api/share-links/"+progress.Token, nil, http.StatusNoContent, nil)
	visitor.getCalendar(path(progress.Token, measure.ID), "", http.StatusNotFound)
}

func TestShareCalendarDownloadsAreRateLimitedPerIP(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	token := tc.crewLink(tc.newCase("王宅"), "水電")
	visitor := tc.anonymous()
	for range calendarReadsPerIP.burst {
		visitor.getCalendar("/api/share/"+token+"/calendar.ics", "198.51.100.9", http.StatusOK)
	}
	header, _ := visitor.getCalendar("/api/share/"+token+"/calendar.ics", "198.51.100.9", http.StatusTooManyRequests)
	if header.Get("Retry-After") == "" {
		t.Fatalf("missing Retry-After: %v", header)
	}
	visitor.getCalendar("/api/share/"+token+"/calendar.ics", "198.51.100.10", http.StatusOK)
}
