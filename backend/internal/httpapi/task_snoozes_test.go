package httpapi

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestTaskSnoozesHideUntilTheirDateThenExpire(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	today := tc.clock.In(domain.Taipei)
	day := func(offset int) string { return today.AddDate(0, 0, offset).Format(time.DateOnly) }
	var snoozes []store.TaskSnooze
	tc.do(http.MethodGet, "/api/task-snoozes", nil, http.StatusOK, &snoozes)
	if snoozes == nil || len(snoozes) != 0 {
		t.Fatalf("initial snoozes should be an empty list: %#v", snoozes)
	}

	tc.do(http.MethodPut, "/api/task-snoozes", store.TaskSnoozeInput{TaskKey: "billing", Fingerprint: "可以請款 1 期|林宅", Until: day(3)}, http.StatusNoContent, nil)
	tc.do(http.MethodPut, "/api/task-snoozes", store.TaskSnoozeInput{TaskKey: "billing", Fingerprint: "可以請款 1 期|林宅", Until: day(1)}, http.StatusNoContent, nil)
	tc.do(http.MethodPut, "/api/task-snoozes", store.TaskSnoozeInput{TaskKey: "billing", Fingerprint: "可以請款 2 期|林宅、陳宅", Until: day(2)}, http.StatusNoContent, nil)
	tc.do(http.MethodGet, "/api/task-snoozes", nil, http.StatusOK, &snoozes)
	if len(snoozes) != 2 || snoozes[0].Until != day(1) || snoozes[1].Until != day(2) {
		t.Fatalf("same task and fingerprint should update in place: %#v", snoozes)
	}

	tc.do(http.MethodPost, "/api/task-snoozes/clear", store.TaskSnoozeClearInput{TaskKey: "billing", Fingerprint: "可以請款 1 期|林宅"}, http.StatusNoContent, nil)
	tc.do(http.MethodGet, "/api/task-snoozes", nil, http.StatusOK, &snoozes)
	if len(snoozes) != 1 || snoozes[0].Fingerprint != "可以請款 2 期|林宅、陳宅" {
		t.Fatalf("clear should remove only that snooze: %#v", snoozes)
	}

	*tc.clock = tc.clock.Add(2 * 24 * time.Hour)
	tc.do(http.MethodGet, "/api/task-snoozes", nil, http.StatusOK, &snoozes)
	if len(snoozes) != 0 {
		t.Fatalf("a snooze should come back on its date: %#v", snoozes)
	}
}

func TestTaskSnoozesLimitRiskyTasksToTomorrow(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	today := tc.clock.In(domain.Taipei)
	day := func(offset int) string { return today.AddDate(0, 0, offset).Format(time.DateOnly) }
	for _, key := range []string{"delayRisk", "payables", "crewReadiness"} {
		tc.do(http.MethodPut, "/api/task-snoozes", store.TaskSnoozeInput{TaskKey: key, Fingerprint: "x", Until: day(1)}, http.StatusNoContent, nil)
		tc.do(http.MethodPut, "/api/task-snoozes", store.TaskSnoozeInput{TaskKey: key, Fingerprint: "y", Until: day(2)}, http.StatusBadRequest, nil)
	}
}

func TestTaskSnoozesRejectBadInput(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	today := tc.clock.In(domain.Taipei)
	day := func(offset int) string { return today.AddDate(0, 0, offset).Format(time.DateOnly) }
	bad := []store.TaskSnoozeInput{
		{TaskKey: "", Fingerprint: "x", Until: day(1)},
		{TaskKey: "billing", Fingerprint: "", Until: day(1)},
		{TaskKey: "billing", Fingerprint: strings.Repeat("忠", 501), Until: day(1)},
		{TaskKey: "billing", Fingerprint: "x", Until: day(0)},
		{TaskKey: "billing", Fingerprint: "x", Until: day(-1)},
		{TaskKey: "billing", Fingerprint: "x", Until: day(15)},
		{TaskKey: "billing", Fingerprint: "x", Until: "下週一"},
	}
	for _, input := range bad {
		tc.do(http.MethodPut, "/api/task-snoozes", input, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPut, "/api/task-snoozes", map[string]any{"taskKey": "billing", "fingerprint": "x", "until": day(1), "extra": 1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/task-snoozes/clear", store.TaskSnoozeClearInput{TaskKey: "billing"}, http.StatusBadRequest, nil)
}
