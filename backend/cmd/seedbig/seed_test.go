package main

import (
	"context"
	"database/sql"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func seededStore(t *testing.T) *store.Store {
	t.Helper()
	ctx := context.Background()
	url := storetest.SchemaURL(t)
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	dataStore, err := store.Open(ctx, url, photos)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	t.Cleanup(func() { _ = dataStore.Close() })
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := seed(ctx, db, 8, 2, time.Date(2026, 12, 15, 0, 0, 0, 0, time.UTC)); err != nil {
		t.Fatalf("seed: %v", err)
	}
	return dataStore
}

func seededCaseIDs(t *testing.T, dataStore *store.Store) []int64 {
	t.Helper()
	var ids []int64
	for _, archived := range []bool{false, true} {
		cases, err := dataStore.ListCases(context.Background(), archived)
		if err != nil {
			t.Fatal(err)
		}
		for _, c := range cases {
			ids = append(ids, c.ID)
		}
	}
	if len(ids) != 8 {
		t.Fatalf("got %d seeded cases, want 8", len(ids))
	}
	return ids
}

func TestSeededPaymentsReadAsPaidEverywhere(t *testing.T) {
	ctx := context.Background()
	dataStore := seededStore(t)
	for _, caseID := range seededCaseIDs(t, dataStore) {
		summary, err := dataStore.ClientCaseSummary(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		totals, _, err := dataStore.PaymentTotals(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		if summary.PaidTotal == 0 || totals.PaidTotal != summary.PaidTotal {
			t.Fatalf("case %d: settlement paid %d, summary paid %d", caseID, totals.PaidTotal, summary.PaidTotal)
		}
		payments, err := dataStore.ListPayments(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		for _, payment := range payments {
			if payment.PaidAmount > 0 && (payment.PaidAt == nil || payment.Status != domain.PaymentPaid) {
				t.Fatalf("case %d payment %q: paid %d but status %s, paidAt %v", caseID, payment.Name, payment.PaidAmount, payment.Status, payment.PaidAt)
			}
		}
	}
}

func TestSeededQuotesLeaveNoOlderVersionAwaitingConfirmation(t *testing.T) {
	ctx := context.Background()
	dataStore := seededStore(t)
	for _, caseID := range seededCaseIDs(t, dataStore) {
		quotes, err := dataStore.ListQuotes(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		var latestConfirmed int64
		for _, quote := range quotes {
			if quote.Status == store.QuoteConfirmed {
				latestConfirmed = max(latestConfirmed, quote.Version)
			}
		}
		if latestConfirmed == 0 {
			t.Fatalf("case %d has no confirmed quote", caseID)
		}
		for _, quote := range quotes {
			if quote.Status != store.QuoteConfirmed && quote.Version < latestConfirmed {
				t.Fatalf("case %d: v%d is %s although v%d is confirmed", caseID, quote.Version, quote.Status, latestConfirmed)
			}
		}
	}
}
