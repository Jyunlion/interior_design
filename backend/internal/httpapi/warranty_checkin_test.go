package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) caseWarrantyEndingOn(name, start string, months int) int64 {
	tc.t.Helper()
	var c store.Case
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": name, "warrantyStart": start, "warrantyMonths": months}, http.StatusCreated, &c)
	return c.ID
}

func TestWarrantyCheckinDueUntilMarkedSent(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	soon := tc.caseWarrantyEndingOn("林宅", "2025-12-15", 12)
	later := tc.caseWarrantyEndingOn("王宅", "2026-06-01", 12)
	expired := tc.caseWarrantyEndingOn("陳宅", "2025-01-01", 12)
	noWarranty := tc.newCase("無保固")
	due := func(id int64) int { return tc.listedCases()[id].WarrantyCheckinDue }

	if due(soon) != 1 || due(later) != 0 || due(expired) != 0 || due(noWarranty) != 0 {
		t.Fatalf("due: soon %d later %d expired %d none %d", due(soon), due(later), due(expired), due(noWarranty))
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/warranty-checkin-sent", later), nil, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/warranty-checkin-sent", expired), nil, http.StatusConflict, nil)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/cases/%d/warranty-checkin-sent", soon), nil, http.StatusUnauthorized, nil)

	var first, second warrantyCheckinView
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/warranty-checkin-sent", soon), nil, http.StatusOK, &first)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/warranty-checkin-sent", soon), nil, http.StatusOK, &second)
	if first.SentAt == nil || second.SentAt == nil || !first.SentAt.Equal(*second.SentAt) {
		t.Fatalf("sent time must be stored once: %v then %v", first.SentAt, second.SentAt)
	}
	if due(soon) != 0 {
		t.Fatal("marking the check-in sent removes it from today's tasks")
	}
	*tc.clock = tc.clock.Add(5 * 24 * time.Hour)
	tc.login()
	if due(soon) != 0 {
		t.Fatal("a second reminder must not appear")
	}
	var c store.Case
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", soon), nil, http.StatusOK, &c)
	if c.WarrantyCheckinSentAt == nil {
		t.Fatal("case must report when the check-in was sent")
	}
}

func TestWarrantyCheckinViewCarriesProgressLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	id := tc.caseWarrantyEndingOn("林宅", "2025-12-15", 12)
	var view warrantyCheckinView
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/warranty-checkin", id), nil, http.StatusOK, &view)
	if view.SentAt != nil || view.ProgressToken != "" {
		t.Fatalf("before link: %+v", view)
	}
	token := tc.progressToken(id)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/warranty-checkin", id), nil, http.StatusOK, &view)
	if view.ProgressToken != token {
		t.Fatalf("token = %q, want %q", view.ProgressToken, token)
	}
	tc.do(http.MethodGet, "/api/cases/9999/warranty-checkin", nil, http.StatusNotFound, nil)
}

func TestChangingWarrantyDatesReopensCheckin(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	id := tc.caseWarrantyEndingOn("林宅", "2025-12-15", 12)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/warranty-checkin-sent", id), nil, http.StatusOK, nil)
	update := func(months int) {
		tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", id), map[string]any{"name": "林宅", "warrantyStart": "2025-12-15", "warrantyMonths": months}, http.StatusOK, nil)
	}
	update(12)
	if tc.listedCases()[id].WarrantyCheckinDue != 0 {
		t.Fatal("saving the same warranty keeps the sent mark")
	}
	update(13)
	if tc.listedCases()[id].WarrantyCheckinDue != 0 {
		t.Fatal("extended warranty is no longer within 30 days")
	}
	update(12)
	if tc.listedCases()[id].WarrantyCheckinDue != 1 {
		t.Fatal("changing the warranty dates resets the sent mark")
	}
}

func TestWarrantyCheckinDueAddsNoListQueries(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	tc.caseWarrantyEndingOn("林宅", "2025-12-15", 12)
	queries := func() int64 {
		before := counter.count.Load()
		tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	few := queries()
	for i := range 4 {
		tc.caseWarrantyEndingOn(fmt.Sprintf("案%d", i), "2025-12-20", 12)
	}
	if many := queries(); many != few {
		t.Fatalf("GET /api/cases ran %d queries with one due case and %d with five", few, many)
	}
}
