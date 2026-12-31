package httpapi

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestReplacingInstallmentsWaitsForAPaymentBeingRecorded(t *testing.T) {
	t.Parallel()
	url := storetest.SchemaURL(t)
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	dataStore, err := store.Open(context.Background(), url, photos)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = dataStore.Close() })
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	tc := newTestClientWithStore(t, dataStore)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	milestone := tc.setMilestones(caseID, 100000)[0]

	recording, err := db.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = recording.Rollback() }()
	if _, err := recording.Exec(`UPDATE payment_milestones SET paid_at = '2026-12-01T00:00:00Z', paid_amount = 100000, requested_at = '2026-12-01T00:00:00Z' WHERE id = $1`, milestone.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := recording.Exec(`INSERT INTO milestone_payments (milestone_id, paid_at, amount, receipt_no, recorded_at) VALUES ($1, '2026-12-01T00:00:00Z', 100000, '', '2026-12-01T00:00:00Z')`, milestone.ID); err != nil {
		t.Fatal(err)
	}
	replaced := make(chan error, 1)
	go func() {
		_, err := dataStore.ReplacePayments(context.Background(), caseID, []store.MilestoneInput{{Name: "訂金", Amount: 50000}, {Name: "尾款", Amount: 50000}})
		replaced <- err
	}()
	waitUntilBlocked(t, db)
	if err := recording.Commit(); err != nil {
		t.Fatal(err)
	}

	if err := <-replaced; err == nil {
		t.Error("installments were replaced although a payment had just been recorded")
	}
	if kept := tc.milestones(caseID); len(kept) != 1 || kept[0].PaidAmount != 100000 || len(kept[0].Payments) != 1 {
		t.Fatalf("installments after the race = %+v", kept)
	}
}

func waitUntilBlocked(t *testing.T, db *sql.DB) {
	t.Helper()
	for range 200 {
		var blocked bool
		if err := db.QueryRow(`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pg_backend_pid() <> pid AND cardinality(pg_blocking_pids(pid)) > 0
			AND datname = current_database() AND query LIKE '%payment_milestones%')`).Scan(&blocked); err != nil {
			t.Fatal(err)
		}
		if blocked {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("nothing waited for the payment")
}

func TestReplacingInstallmentsKeepsDeletedPayments(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	milestones := tc.setMilestones(caseID, 40000, 60000)
	for _, milestone := range milestones {
		recorded := tc.recordPayment(milestone.ID, 30000, "2026-12-01", "")
		tc.deletePaymentRecord(recorded.Payments[0].ID, "記錯", http.StatusOK)
		tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/withdraw", milestone.ID), nil, http.StatusOK, nil)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", caseID), paymentsRequest{Milestones: []store.MilestoneInput{{Name: "訂金", Amount: 30000}, {Name: "第 1 期", Amount: 70000}}}, http.StatusOK, nil)

	listed := tc.milestones(caseID)
	if len(listed) != 2 || len(listed[0].DeletedPayments) != 0 || len(listed[1].DeletedPayments) != 2 {
		t.Fatalf("installments after replacing = %+v", listed)
	}
	for i, want := range []string{"記錯", "（原「第 2 期」）記錯"} {
		if deleted := listed[1].DeletedPayments[i]; deleted.Reason != want || deleted.Amount != 30000 {
			t.Errorf("deleted payment %d = %+v, want reason %s", i, deleted, want)
		}
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", caseID), paymentsRequest{Milestones: []store.MilestoneInput{}}, http.StatusConflict, nil)

	otherID := tc.caseWithConfirmedQuote(50000)
	tc.setMilestones(otherID, 50000)
	if cleared := tc.setMilestones(otherID); len(cleared) != 0 {
		t.Fatalf("installments after clearing = %+v", cleared)
	}
}
