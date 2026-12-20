package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestBackupReminderFollowsExportsAndChanges(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/backup-status", nil, http.StatusUnauthorized, nil)
	tc.login()
	var status store.BackupStatus
	tc.do(http.MethodGet, "/api/backup-status", nil, http.StatusOK, &status)
	if status.Due || status.LastExportAt != nil {
		t.Fatalf("empty database should not ask for a backup: %+v", status)
	}

	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅"}, http.StatusCreated, &c)
	tc.do(http.MethodGet, "/api/backup-status", nil, http.StatusOK, &status)
	if status.Due {
		t.Fatal("a lone draft case is not worth a first backup reminder")
	}

	tc.caseWithConfirmedQuote(300000)
	tc.do(http.MethodGet, "/api/backup-status", nil, http.StatusOK, &status)
	if !status.Due {
		t.Fatal("never backed up with a confirmed quote should be due")
	}

	tc.do(http.MethodGet, "/api/export", nil, http.StatusOK, nil)
	tc.do(http.MethodGet, "/api/backup-status", nil, http.StatusOK, &status)
	if status.Due || status.LastExportAt == nil || !status.LastExportAt.Equal(*tc.clock) {
		t.Fatalf("after export: %+v", status)
	}

	*tc.clock = tc.clock.Add(31 * 24 * time.Hour)
	tc.login()
	tc.do(http.MethodGet, "/api/backup-status", nil, http.StatusOK, &status)
	if status.Due {
		t.Fatal("nothing changed since the last backup, so no reminder")
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", c.ID), map[string]any{"name": "王宅（改）"}, http.StatusOK, nil)
	tc.do(http.MethodGet, "/api/backup-status", nil, http.StatusOK, &status)
	if !status.Due {
		t.Fatal("old backup with newer changes should be due")
	}
}

func TestFirstBackupReminderWaitsForQuoteOrPayment(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	milestones := tc.setMilestones(caseID, 100000)
	var status store.BackupStatus
	tc.do(http.MethodGet, "/api/backup-status", nil, http.StatusOK, &status)
	if status.Due {
		t.Fatal("a case with only an unpaid milestone should not ask for a first backup")
	}
	tc.recordPayment(milestones[0].ID, 50000, "2026-12-01", "")
	tc.do(http.MethodGet, "/api/backup-status", nil, http.StatusOK, &status)
	if !status.Due {
		t.Fatal("a recorded payment makes the first backup worth reminding")
	}
}
