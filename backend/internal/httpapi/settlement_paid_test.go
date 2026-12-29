package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type signedSettlement struct {
	tc         *testClient
	caseID     int64
	milestones []store.PaymentMilestone
	record     store.SettlementRecord
}

func (s signedSettlement) path() string {
	return fmt.Sprintf("/api/cases/%d/settlement", s.caseID)
}

func (s signedSettlement) sign(token string) {
	s.tc.t.Helper()
	s.tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王小明"}, http.StatusOK, nil)
}

func (s signedSettlement) shared() *store.SettlementRecord {
	s.tc.t.Helper()
	return s.tc.settlementShare(s.record.ShareToken).Settlement
}

func newSignedSettlement(t *testing.T) signedSettlement {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	caseID := tc.discountedCase()
	milestones := tc.setMilestones(caseID, 200000, 275000, 25000)
	tc.recordPayment(milestones[0].ID, 200000, "2026-12-01", "AB-1")
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/retention", milestones[2].ID), map[string]int{"retentionMonths": 12}, http.StatusOK, nil)
	signed := signedSettlement{tc: tc, caseID: caseID, milestones: milestones}
	tc.do(http.MethodPost, signed.path(), nil, http.StatusOK, &signed.record)
	signed.sign(signed.record.ShareToken)
	*tc.clock = tc.clock.Add(time.Hour)
	return signed
}

func TestPayingWhatTheSignedSettlementAskedForNeedsNoNewVersion(t *testing.T) {
	t.Parallel()
	signed := newSignedSettlement(t)
	tc := signed.tc
	tc.recordPayment(signed.milestones[1].ID, 100000, "2026-12-08", "")

	partial := signed.shared()
	if partial.Changed || partial.Paid == nil || partial.Paid.Total != 100000 || partial.Paid.Due != 175000 || partial.Paid.RetentionHeld != 25000 {
		t.Fatalf("after a partial payment: changed %v, paid %+v", partial.Changed, partial.Paid)
	}

	tc.recordPayment(signed.milestones[1].ID, 175000, "2026-12-09", "AB-2")
	latest := tc.settlementOverview(signed.caseID).Latest
	if latest.Changed {
		t.Fatal("paying the final bill must not ask for another signature")
	}
	paid := signed.shared().Paid
	if paid == nil || paid.Total != 275000 || paid.Due != 0 || paid.RetentionHeld != 25000 {
		t.Fatalf("client sees %+v", paid)
	}
	if len(paid.Payments) != 1 || paid.Payments[0].Name != "第 2 期" || paid.Payments[0].Amount != 275000 || paid.Payments[0].PaidOn != "2026-12-09" || paid.Payments[0].ReceiptNo != "AB-2" {
		t.Fatalf("what was paid = %+v", paid.Payments)
	}
	if snapshot := signed.shared().Settlement; snapshot.DueNow != 275000 || snapshot.PaidTotal != 200000 || len(snapshot.Payments) != 1 {
		t.Fatalf("signed content was rewritten: %+v", snapshot)
	}

	var again store.SettlementRecord
	tc.do(http.MethodPost, signed.path(), nil, http.StatusOK, &again)
	if again.ID != signed.record.ID || again.Version != 1 || again.ConfirmedAt == nil {
		t.Fatalf("issuing again must reuse the signed version: %+v", again)
	}

	tc.recordPayment(signed.milestones[2].ID, 25000, "2026-12-10", "")
	collected := signed.shared()
	if collected.Changed || collected.Paid.Due != 0 || collected.Paid.RetentionHeld != 0 || collected.Paid.Total != 300000 {
		t.Fatalf("after the retention came in: changed %v, paid %+v", collected.Changed, collected.Paid)
	}
}

func TestDeletingAMistakenPaymentBringsTheSignedAmountBack(t *testing.T) {
	t.Parallel()
	signed := newSignedSettlement(t)
	tc := signed.tc
	recorded := tc.recordPayment(signed.milestones[1].ID, 275000, "2026-12-09", "")
	tc.do(http.MethodPost, fmt.Sprintf("/api/payment-records/%d/delete", recorded.Payments[0].ID), store.PaymentRecordDeleteInput{}, http.StatusOK, nil)
	if after := signed.shared(); after.Changed || after.Paid != nil || after.Settlement.DueNow != 275000 {
		t.Fatalf("after deleting the payment: %+v", after)
	}
}

func TestChangesToWhatWasSignedStillNeedANewVersion(t *testing.T) {
	t.Parallel()
	for name, change := range map[string]func(signedSettlement){
		"change order": func(s signedSettlement) { s.tc.approvedChangeOrder(s.caseID, "追加層板", 1000, 30000) },
		"expense paid for the client": func(s signedSettlement) {
			s.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", s.caseID),
				map[string]any{"spentOn": "2026-12-09", "payee": "全國電子", "amount": 32000, "reimbursable": true}, http.StatusCreated, nil)
		},
		"discount on the final bill": func(s signedSettlement) {
			s.tc.recordPayment(s.milestones[1].ID, 270000, "2026-12-09", "")
			s.tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/waive-shortfall", s.milestones[1].ID), nil, http.StatusOK, nil)
		},
		"paid more than asked": func(s signedSettlement) {
			s.tc.recordPayment(s.milestones[1].ID, 310000, "2026-12-09", "")
		},
		"different retention": func(s signedSettlement) {
			s.tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/retention", s.milestones[2].ID), map[string]int{"retentionMonths": 6}, http.StatusOK, nil)
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			signed := newSignedSettlement(t)
			change(signed)
			if latest := signed.tc.settlementOverview(signed.caseID).Latest; !latest.Changed {
				t.Fatalf("still counts as signed: %+v", latest)
			}
			var next store.SettlementRecord
			signed.tc.do(http.MethodPost, signed.path(), nil, http.StatusOK, &next)
			if next.Version != 2 || next.ConfirmedAt != nil {
				t.Fatalf("next version = %+v", next)
			}
			if old := signed.shared(); !old.Superseded || old.Paid != nil || old.Settlement.DueNow != 275000 {
				t.Fatalf("replaced version = %+v", old)
			}
		})
	}
}

func TestClientWhoAlreadyPaidIsNeverAskedAgain(t *testing.T) {
	t.Parallel()
	signed := newSignedSettlement(t)
	signed.tc.recordPayment(signed.milestones[1].ID, 270000, "2026-12-09", "")
	signed.tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/waive-shortfall", signed.milestones[1].ID), nil, http.StatusOK, nil)
	if shared := signed.shared(); shared.Paid == nil || shared.Paid.Due != 0 || shared.Paid.Total != 270000 {
		t.Fatalf("settled with a discount: %+v", shared.Paid)
	}
}

func TestSignedHandoverSaysHowMuchRetentionIsStillHeld(t *testing.T) {
	t.Parallel()
	signed := newSignedSettlement(t)
	tc, caseID := signed.tc, signed.caseID
	key := tc.handoverItem(caseID, store.HandoverItemInput{Name: "大門鑰匙", Quantity: 3})
	token := tc.handoverLink(caseID)
	tc.acceptCase(caseID)
	client := tc.anonymous()
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/handover-items/%d/received", token, key.ID), map[string]bool{"received": true}, http.StatusOK, nil)
	held := func() (forClient, forDesigner *store.HeldRetention) {
		var view shareView
		client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
		var handover caseHandover
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/handover", caseID), nil, http.StatusOK, &handover)
		return view.HeldRetention, handover.HeldRetention
	}
	if forClient, forDesigner := held(); forClient != nil || forDesigner != nil {
		t.Fatalf("before signing = %+v / %+v", forClient, forDesigner)
	}
	signature, _ := signaturePNG(t)
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王小姐", "signature": signature}, http.StatusOK, nil)
	want := store.HeldRetention{Amount: 25000, Months: 12, DueOn: "2027-12-10"}
	if forClient, forDesigner := held(); forClient == nil || *forClient != want || forDesigner == nil || *forDesigner != want {
		t.Fatalf("after signing = %+v / %+v", forClient, forDesigner)
	}
	tc.recordPayment(signed.milestones[2].ID, 25000, "2026-12-10", "")
	if forClient, forDesigner := held(); forClient != nil || forDesigner != nil {
		t.Fatalf("after the retention came in = %+v / %+v", forClient, forDesigner)
	}
}
