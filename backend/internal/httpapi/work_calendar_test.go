package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCaseWorkCalendarDefaultsAndValidation(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var created store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "大樓案"}, http.StatusCreated, &created)
	if !slices.Equal(created.OffWeekdays, []int{0}) || created.WorkOnHolidays || len(created.ExtraOffDates) != 0 || created.WorkHours != "" {
		t.Fatalf("default calendar: %+v", created.CaseInput)
	}

	path := fmt.Sprintf("/api/cases/%d", created.ID)
	input := created.CaseInput
	input.OffWeekdays = []int{7}
	tc.do(http.MethodPut, path, input, http.StatusBadRequest, nil)
	input.OffWeekdays = []int{0}
	input.ExtraOffDates = []string{"12/23"}
	tc.do(http.MethodPut, path, input, http.StatusBadRequest, nil)

	input.OffWeekdays = []int{6, 0, 6}
	input.ExtraOffDates = []string{"2026-12-30", " 2026-12-23 ", "2026-12-30"}
	input.WorkHours = " 平日 08:30–17:30 "
	tc.do(http.MethodPut, path, input, http.StatusOK, nil)
	var saved store.CaseWithSummary
	tc.do(http.MethodGet, path, nil, http.StatusOK, &saved)
	if !slices.Equal(saved.OffWeekdays, []int{0, 6}) || !slices.Equal(saved.ExtraOffDates, []string{"2026-12-23", "2026-12-30"}) || saved.WorkHours != "平日 08:30–17:30" {
		t.Fatalf("saved calendar: %+v", saved.CaseInput)
	}
	if saved.WorkCalendar == nil || !slices.Contains(saved.WorkCalendar.OffDates, domain.OffDay{Date: "2026-12-25", Reason: "行憲紀念日"}) ||
		!slices.Contains(saved.WorkCalendar.OffDates, domain.OffDay{Date: "2026-12-23", Reason: domain.ExtraOffDayReason}) {
		t.Fatalf("resolved calendar: %+v", saved.WorkCalendar)
	}
}

func TestApprovedChangeOrderExtendsFinishByWorkingDays(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "大樓案", "finishOn": "2026-12-22", "extraOffDates": []string{"2026-12-24"}}, http.StatusCreated, &c)
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "追加櫃體", "extraDays": 3, "items": []map[string]any{item("木作", "層板", "片", 1000, 800)},
	}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	tc.anonymous().do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)

	var after store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &after)
	if after.FinishOn != "2026-12-28" {
		t.Fatalf("finish on = %q, want 2026-12-28 (skips 12/24 extra, 12/25 holiday, 12/27 Sunday)", after.FinishOn)
	}
}

func TestCrewLinkShowsWorkHoursAndCalendar(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "大樓案", "workHours": "平日 08:30–17:30", "extraOffDates": []string{"2026-12-23"}}, http.StatusCreated, &c)
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), map[string]any{"trade": "泥作", "startsOn": "2026-12-21", "endsOn": "2026-12-29"}, http.StatusCreated, &assignment)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Crew == nil || view.Crew.WorkHours != "平日 08:30–17:30" {
		t.Fatalf("crew work hours: %+v", view.Crew)
	}
	calendar := view.Crew.WorkCalendar
	if calendar == nil || !slices.Equal(calendar.OffWeekdays, []int{0}) || calendar.OffReason("2026-12-23") != domain.ExtraOffDayReason || calendar.OffReason("2026-12-25") != "行憲紀念日" {
		t.Fatalf("crew calendar: %+v", calendar)
	}
}
