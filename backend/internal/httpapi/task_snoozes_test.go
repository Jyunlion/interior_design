package httpapi

import (
	"io/fs"
	"net/http"
	"os"
	"regexp"
	"slices"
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
	for _, key := range frontendSnoozeKeys(t, "tomorrowOnlyKeys") {
		tc.do(http.MethodPut, "/api/task-snoozes", store.TaskSnoozeInput{TaskKey: key, Fingerprint: "x", Until: day(1)}, http.StatusNoContent, nil)
		tc.do(http.MethodPut, "/api/task-snoozes", store.TaskSnoozeInput{TaskKey: key, Fingerprint: "y", Until: day(2)}, http.StatusBadRequest, nil)
	}
}

func TestTaskSnoozesRefuseTasksAStoppedCrewWaitsOn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tomorrow := tc.clock.In(domain.Taipei).AddDate(0, 0, 1).Format(time.DateOnly)
	keys := frontendSnoozeKeys(t, "neverSnoozedKeys")
	if strings.Join(keys, ",") != "crewIssuesWaiting,crewChangeDrafts" {
		t.Fatalf("never snoozed keys = %v", keys)
	}
	for _, key := range keys {
		tc.do(http.MethodPut, "/api/task-snoozes", store.TaskSnoozeInput{TaskKey: key, Fingerprint: "x", Until: tomorrow}, http.StatusBadRequest, nil)
	}
	var snoozes []store.TaskSnooze
	tc.do(http.MethodGet, "/api/task-snoozes", nil, http.StatusOK, &snoozes)
	if len(snoozes) != 0 {
		t.Fatalf("refused snoozes were stored: %+v", snoozes)
	}
}

func TestTaskSnoozesLetOtherTasksWaitAsLongAsTheFrontendOffers(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	nextMondayAtMost := tc.clock.In(domain.Taipei).AddDate(0, 0, 8).Format(time.DateOnly)
	limited := append(frontendSnoozeKeys(t, "neverSnoozedKeys"), frontendSnoozeKeys(t, "tomorrowOnlyKeys")...)
	for _, key := range frontendStringArray(t, "todayTasks.ts", "todayTaskOrder") {
		if !slices.Contains(limited, key) {
			tc.do(http.MethodPut, "/api/task-snoozes", store.TaskSnoozeInput{TaskKey: key, Fingerprint: "x", Until: nextMondayAtMost}, http.StatusNoContent, nil)
		}
	}
}

func frontendSnoozeKeys(t *testing.T, name string) []string {
	t.Helper()
	return frontendStringArray(t, "taskSnooze.ts", name)
}

func frontendStringArray(t *testing.T, file, name string) []string {
	t.Helper()
	source, err := fs.ReadFile(os.DirFS("../../../frontend/src/lib"), file)
	if err != nil {
		t.Fatal(err)
	}
	list := regexp.MustCompile(`(?s)const ` + name + `[^=]*= \[(.*?)\]`).FindSubmatch(source)
	if list == nil {
		t.Fatalf("%s has no %s", file, name)
	}
	var keys []string
	for _, match := range regexp.MustCompile(`'([^']+)'`).FindAllSubmatch(list[1], -1) {
		keys = append(keys, string(match[1]))
	}
	if len(keys) == 0 {
		t.Fatalf("%s is empty", name)
	}
	return keys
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
