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
		totals, _, _, err := dataStore.PaymentTotals(ctx, caseID)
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

func TestSeededHistoryNeverReachesIntoTheFuture(t *testing.T) {
	ctx := context.Background()
	dataStore := seededStore(t)
	today := time.Date(2026, 12, 15, 23, 59, 59, 0, time.UTC)
	for _, caseID := range seededCaseIDs(t, dataStore) {
		payments, err := dataStore.ListPayments(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		for _, payment := range payments {
			happened := []*time.Time{payment.RequestedAt, payment.PaidAt, payment.PaidRecordedAt}
			for _, at := range happened {
				if at != nil && at.After(today) {
					t.Fatalf("case %d payment %q: %s is after today", caseID, payment.Name, at.Format(time.DateOnly))
				}
			}
		}
		orders, err := dataStore.ListChangeOrders(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		for _, order := range orders {
			for _, at := range []*time.Time{order.SentAt, order.DecidedAt} {
				if at != nil && at.After(today) {
					t.Fatalf("case %d change order %d: %s is after today", caseID, order.Number, at.Format(time.DateOnly))
				}
			}
		}
		logs, err := dataStore.ListSiteLogs(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		for _, log := range logs {
			if log.LogDate > today.Format(time.DateOnly) {
				t.Fatalf("case %d site log %s is after today", caseID, log.LogDate)
			}
		}
	}
}

func TestSeededMilestonesMatchTheContractIncludingSignedChangeOrders(t *testing.T) {
	ctx := context.Background()
	dataStore := seededStore(t)
	signedSomewhere := false
	for _, caseID := range seededCaseIDs(t, dataStore) {
		planned, err := dataStore.PlannedQuote(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		payments, err := dataStore.ListPayments(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		var total int64
		for _, payment := range payments {
			total += payment.Amount
		}
		if base := planned.SplitBase(); total != base.Total {
			t.Fatalf("case %d: milestones total %d, contract %d", caseID, total, base.Total)
		}
		orders, err := dataStore.ListChangeOrders(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		for _, order := range orders {
			signedSomewhere = signedSomewhere || order.Status == store.ChangeOrderApproved
		}
	}
	if !signedSomewhere {
		t.Fatal("no seeded case has a signed change order")
	}
}

func TestSeededDesignDocumentsWaitOnActiveCasesAndAreAnsweredOnArchivedOnes(t *testing.T) {
	ctx := context.Background()
	dataStore := seededStore(t)
	for _, caseID := range seededCaseIDs(t, dataStore) {
		c, err := dataStore.GetCase(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		active := c.ArchivedAt == nil
		proposals, err := dataStore.ListProposals(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		waiting := 0
		for _, proposal := range proposals {
			if len(proposal.Options) != 2 || len(proposal.Options[0].Sections) != 2 || len(proposal.Options[0].Sections[0].Items) != 4 || proposal.ShareToken == "" {
				t.Fatalf("case %d proposal %d is not a complete board: %+v", caseID, proposal.ID, proposal)
			}
			if proposal.Status == store.ProposalSent && !proposal.Superseded {
				waiting++
			}
		}
		if active && waiting != 2 || !active && waiting != 0 {
			t.Errorf("case %d (active %v) has %d proposals waiting", caseID, active, waiting)
		}
		agreements, err := dataStore.ListDesignAgreements(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		if unsigned := agreements[0].Status == store.DesignAgreementSent; unsigned != active {
			t.Errorf("case %d (active %v): latest agreement is %s", caseID, active, agreements[0].Status)
		}
	}
	materials, err := dataStore.ListMaterials(ctx)
	if err != nil || len(materials) != 80 || len(materials[0].PhotoIDs) != 2 {
		t.Fatalf("seeded %d materials, error %v", len(materials), err)
	}
}

func TestSeededClientListsAndCrewChangesWaitOnActiveCases(t *testing.T) {
	ctx := context.Background()
	dataStore := seededStore(t)
	dataStore.SetClock(func() time.Time { return time.Date(2026, 12, 15, 4, 0, 0, 0, time.UTC) })
	cases, err := dataStore.ListCases(ctx, false)
	if err != nil {
		t.Fatal(err)
	}
	movedDates, drawingUpdates, contentChanges := 0, 0, 0
	for _, c := range cases {
		needs, err := dataStore.CaseNeeds(ctx, c.ID)
		if err != nil {
			t.Fatal(err)
		}
		outlets, err := dataStore.CaseOutlets(ctx, c.ID)
		if err != nil {
			t.Fatal(err)
		}
		if len(needs.Needs) != 20 || !needs.Awaiting || len(needs.Confirmations) != 2 || needs.ShareToken == "" {
			t.Errorf("case %d needs: %d lines, awaiting %v, %d confirmations", c.ID, len(needs.Needs), needs.Awaiting, len(needs.Confirmations))
		}
		if len(outlets.Outlets) != 40 || !outlets.Awaiting || len(outlets.Confirmations) != 2 || outlets.ShareToken == "" {
			t.Errorf("case %d outlets: %d lines, awaiting %v, %d confirmations", c.ID, len(outlets.Outlets), outlets.Awaiting, len(outlets.Confirmations))
		}
		cabinets, err := dataStore.CaseCabinets(ctx, c.ID)
		if err != nil {
			t.Fatal(err)
		}
		if len(cabinets.Cabinets) != 15 || !cabinets.Awaiting || len(cabinets.Confirmations) != 2 || cabinets.ShareToken == "" {
			t.Errorf("case %d cabinets: %d lines, awaiting %v, %d confirmations", c.ID, len(cabinets.Cabinets), cabinets.Awaiting, len(cabinets.Confirmations))
		}
		lights, err := dataStore.CaseLights(ctx, c.ID)
		if err != nil {
			t.Fatal(err)
		}
		if len(lights.Lights) != 20 || !lights.Awaiting || len(lights.Confirmations) != 2 || lights.ShareToken == "" {
			t.Errorf("case %d lights: %d lines, awaiting %v, %d confirmations", c.ID, len(lights.Lights), lights.Awaiting, len(lights.Confirmations))
		}
		doors, err := dataStore.CaseDoors(ctx, c.ID)
		if err != nil {
			t.Fatal(err)
		}
		if len(doors.Doors) != 8 || !doors.Awaiting || len(doors.Confirmations) != 2 || doors.ShareToken == "" {
			t.Errorf("case %d doors: %d lines, awaiting %v, %d confirmations", c.ID, len(doors.Doors), doors.Awaiting, len(doors.Confirmations))
		}
		aircons, err := dataStore.CaseAircons(ctx, c.ID)
		if err != nil {
			t.Fatal(err)
		}
		if len(aircons.Aircons) != 4 || !aircons.Awaiting || len(aircons.Confirmations) != 2 || aircons.ShareToken == "" {
			t.Errorf("case %d aircons: %d lines, awaiting %v, %d confirmations", c.ID, len(aircons.Aircons), aircons.Awaiting, len(aircons.Confirmations))
		}
		surfaces, err := dataStore.CaseSurfaces(ctx, c.ID)
		if err != nil {
			t.Fatal(err)
		}
		if len(surfaces.Rooms) != 7 || len(surfaces.Finishes) != 21 || surfaces.Finishes[0].SelectionID == 0 {
			t.Errorf("case %d surfaces: %d rooms, %d finishes", c.ID, len(surfaces.Rooms), len(surfaces.Finishes))
		}
		selections, err := dataStore.ListSelections(ctx, c.ID)
		if err != nil {
			t.Fatal(err)
		}
		if len(store.OpenDecisions(selections)) == 0 {
			t.Errorf("case %d has no selection with a decision date", c.ID)
		}
		schedule, err := dataStore.ListCaseSchedule(ctx, c.ID)
		if err != nil {
			t.Fatal(err)
		}
		for _, assignment := range schedule {
			if len(assignment.Standards) != 3 {
				t.Fatalf("case %d assignment %d has %d work standards", c.ID, assignment.ID, len(assignment.Standards))
			}
			if assignment.DateChange != nil {
				movedDates++
			}
			if assignment.ContentChange != nil {
				contentChanges++
			}
		}
		statuses, err := dataStore.CrewDrawingStatuses(ctx, c.ID)
		if err != nil {
			t.Fatal(err)
		}
		drawingUpdates += len(statuses)
	}
	if len(cases) == 0 || movedDates == 0 || drawingUpdates == 0 || contentChanges == 0 {
		t.Fatalf("%d active cases, %d moved dates, %d drawing updates, %d content changes", len(cases), movedDates, drawingUpdates, contentChanges)
	}
}

func TestSeededShareLinksOpenLikeRealOnes(t *testing.T) {
	ctx := context.Background()
	dataStore := seededStore(t)
	for _, caseID := range seededCaseIDs(t, dataStore) {
		token, err := dataStore.EnsureShareLink(ctx, caseID, store.ShareProgress, caseID)
		if err != nil {
			t.Fatal(err)
		}
		preview, err := dataStore.SharePreview(ctx, token)
		if err != nil || preview.Kind != store.ShareProgress {
			t.Fatalf("case %d progress link: preview %+v, error %v; without a kind the page does not preload its view", caseID, preview, err)
		}
	}
}
