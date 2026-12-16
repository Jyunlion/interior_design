package ical

import (
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

func day(value string) time.Time {
	t, err := time.Parse(time.DateOnly, value)
	if err != nil {
		panic(err)
	}
	return t
}

func TestEscapeText(t *testing.T) {
	got := EscapeText("a\\b;c,d\r\ne\nf")
	want := `a\\b\;c\,d\ne\nf`
	if got != want {
		t.Fatalf("EscapeText = %q, want %q", got, want)
	}
}

func TestFoldKeepsLinesWithin75OctetsAndRunesWhole(t *testing.T) {
	line := "SUMMARY:" + strings.Repeat("木作工程進場，", 20)
	folded := Fold(line)
	parts := strings.Split(folded, "\r\n")
	if len(parts) < 2 {
		t.Fatalf("expected folding, got %q", folded)
	}
	for i, part := range parts {
		if len(part) > 75 {
			t.Fatalf("part %d has %d octets", i, len(part))
		}
		if !utf8.ValidString(part) {
			t.Fatalf("part %d splits a character: %q", i, part)
		}
		if i > 0 && !strings.HasPrefix(part, " ") {
			t.Fatalf("continuation %d must start with a space: %q", i, part)
		}
	}
	unfolded := strings.ReplaceAll(folded, "\r\n ", "")
	if unfolded != line {
		t.Fatalf("unfolded line differs")
	}
}

func TestFoldLeavesShortLines(t *testing.T) {
	line := strings.Repeat("a", 75)
	if Fold(line) != line {
		t.Fatal("a 75-octet line must not be folded")
	}
	if !strings.Contains(Fold(line+"b"), "\r\n b") {
		t.Fatal("a 76-octet line must be folded")
	}
}

func TestEncodeAllDayEvents(t *testing.T) {
	calendar := Calendar{
		Name:     "案場行事曆",
		TimeZone: "Asia/Taipei",
		Stamp:    time.Date(2026, 12, 11, 8, 30, 0, 0, time.UTC),
		Events: []Event{
			{UID: "crew-1@x", Summary: "木作, 王師傅; 林宅", Location: "台北市信義路 1 段", Description: "第一行\n第二行", StartsOn: day("2026-12-14"), EndsOn: day("2026-12-16")},
			{UID: "todo-2@x", Summary: "待辦", StartsOn: day("2026-12-31"), EndsOn: day("2026-12-31")},
		},
	}
	out := calendar.Encode()
	if !strings.HasSuffix(out, "END:VCALENDAR\r\n") || !strings.HasPrefix(out, "BEGIN:VCALENDAR\r\n") {
		t.Fatalf("calendar must start and end with CRLF-terminated VCALENDAR lines: %q", out)
	}
	if strings.Contains(strings.ReplaceAll(out, "\r\n", ""), "\n") {
		t.Fatal("every line break must be CRLF")
	}
	for _, want := range []string{
		"VERSION:2.0\r\n",
		"X-WR-TIMEZONE:Asia/Taipei\r\n",
		"DTSTAMP:20261211T083000Z\r\n",
		"DTSTART;VALUE=DATE:20261214\r\nDTEND;VALUE=DATE:20261217\r\n",
		`SUMMARY:木作\, 王師傅\; 林宅`,
		`DESCRIPTION:第一行\n第二行`,
		"DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n",
		"UID:todo-2@x\r\n",
	} {
		if !strings.Contains(out, want) {
			t.Fatalf("calendar missing %q:\n%s", want, out)
		}
	}
	if strings.Count(out, "BEGIN:VEVENT") != 2 || strings.Count(out, "END:VEVENT") != 2 {
		t.Fatal("expected two events")
	}
	for _, line := range strings.Split(strings.TrimSuffix(out, "\r\n"), "\r\n") {
		if len(line) > 75 {
			t.Fatalf("line longer than 75 octets: %q", line)
		}
	}
}

func TestEncodeTimedEventInUTC(t *testing.T) {
	taipei := time.FixedZone("Asia/Taipei", 8*60*60)
	calendar := Calendar{Name: "行事曆", TimeZone: "Asia/Taipei", Stamp: time.Date(2026, 12, 13, 0, 0, 0, 0, time.UTC), Events: []Event{{
		UID: "appointment-1", Summary: "丈量", StartsOn: day("2026-12-15"),
		StartsAt: time.Date(2026, 12, 15, 9, 30, 0, 0, taipei), Duration: time.Hour,
	}}}
	encoded := calendar.Encode()
	for _, want := range []string{"DTSTART:20261215T013000Z\r\n", "DTEND:20261215T023000Z\r\n"} {
		if !strings.Contains(encoded, want) {
			t.Fatalf("missing %q in %s", want, encoded)
		}
	}
	if strings.Contains(encoded, "VALUE=DATE") {
		t.Fatalf("timed event should not be all-day: %s", encoded)
	}
}

func TestEncodeDownloadOmitsSubscriptionHeadersAndMarksBusy(t *testing.T) {
	calendar := Calendar{TimeZone: "Asia/Taipei", Stamp: time.Date(2026, 12, 13, 0, 0, 0, 0, time.UTC), Download: true, Events: []Event{
		{UID: "crew-visit-1@x", Summary: "進場", StartsOn: day("2026-12-14"), Busy: true},
	}}
	encoded := calendar.Encode()
	for _, unwanted := range []string{"X-WR-CALNAME", "REFRESH-INTERVAL", "X-PUBLISHED-TTL", "TRANSP:TRANSPARENT"} {
		if strings.Contains(encoded, unwanted) {
			t.Fatalf("download must not contain %q: %s", unwanted, encoded)
		}
	}
	for _, want := range []string{"METHOD:PUBLISH\r\n", "TRANSP:OPAQUE\r\n", "DTSTART;VALUE=DATE:20261214\r\nDTEND;VALUE=DATE:20261215\r\n"} {
		if !strings.Contains(encoded, want) {
			t.Fatalf("missing %q in %s", want, encoded)
		}
	}
}
