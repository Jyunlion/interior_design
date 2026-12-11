package store

import (
	"errors"
	"strings"
	"testing"
	"time"
)

func TestAutoBackupErrorSummaryHidesCredentialsAndStaysShort(t *testing.T) {
	summary := AutoBackupErrorSummary(errors.New("dial postgres://owner:s3cret@db.example.com/app: timeout"))
	if strings.Contains(summary, "s3cret") || !strings.Contains(summary, "postgres://***@db.example.com") {
		t.Fatalf("credentials must be hidden: %q", summary)
	}
	long := AutoBackupErrorSummary(errors.New(strings.Repeat("錯", 500)))
	if len([]rune(long)) != autoBackupErrorLimit+1 || !strings.HasSuffix(long, "…") {
		t.Fatalf("long errors are cut: %d runes", len([]rune(long)))
	}
}

func TestAutoBackupHealthUsesTaipeiDays(t *testing.T) {
	success := time.Date(2026, 12, 1, 15, 30, 0, 0, time.UTC)
	cases := []struct {
		name    string
		now     time.Time
		success *time.Time
		failure *time.Time
		want    string
		days    int
	}{
		{name: "never set up", now: success, want: AutoBackupHealthy, days: -1},
		{name: "failed before any success", now: success, failure: &success, want: AutoBackupFailing, days: -1},
		{name: "past Taipei midnight", now: time.Date(2026, 12, 1, 16, 30, 0, 0, time.UTC), success: &success, want: AutoBackupHealthy, days: 1},
		{name: "second Taipei midnight", now: time.Date(2026, 12, 2, 16, 0, 0, 0, time.UTC), success: &success, want: AutoBackupStale, days: 2},
		{name: "failure after success", now: success.Add(time.Hour), success: &success, failure: ptr(success.Add(time.Hour)), want: AutoBackupFailing, days: 1},
		{name: "success after failure", now: success.Add(time.Hour), success: &success, failure: ptr(success.Add(-time.Hour)), want: AutoBackupHealthy, days: 1},
	}
	for _, tc := range cases {
		s := &Store{now: func() time.Time { return tc.now }}
		status := BackupStatus{LastAutoBackupAt: tc.success}
		if tc.failure != nil {
			status.LastAutoBackupFailure = &AutoBackupFailure{At: *tc.failure, Error: "boom"}
		}
		s.judgeAutoBackupHealth(&status)
		days := -1
		if status.AutoBackupDaysWithoutSuccess != nil {
			days = *status.AutoBackupDaysWithoutSuccess
		}
		if status.AutoBackupHealth != tc.want || days != tc.days {
			t.Fatalf("%s: got %s %d, want %s %d", tc.name, status.AutoBackupHealth, days, tc.want, tc.days)
		}
	}
}

func ptr(t time.Time) *time.Time {
	return &t
}
