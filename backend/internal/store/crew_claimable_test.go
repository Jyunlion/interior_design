package store

import (
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

func TestFinishedCrewIsNotAskedToClaimWhatWaitsForAcceptance(t *testing.T) {
	agreed, confirmedAt := int64(100_000), time.Now()
	terms := domain.WorkOrderTerms{Payment: domain.WorkOrderPaymentInstallments, PayStages: []domain.WorkOrderStage{{At: domain.CrewPayAtFinish, Percent: 90}, {At: domain.CrewPayAtAcceptance, Percent: 10}}}
	visit := CrewAssignment{ClaimedPay: 95_000, ChargedPay: 90_000, CrewAssignmentInput: CrewAssignmentInput{AgreedPay: &agreed},
		WorkOrders: []CrewWorkOrder{{Total: agreed, ConfirmedAt: &confirmedAt, WorkOrderTerms: terms}}}
	if left := (crewVisitLinks{}).claimable(visit); left != 0 {
		t.Errorf("before acceptance = %d, want 0", left)
	}
	if left := (crewVisitLinks{caseAccepted: true}).claimable(visit); left != 10_000 {
		t.Errorf("after acceptance = %d, want 10000", left)
	}
	visit.WorkOrders = nil
	if left := (crewVisitLinks{}).claimable(visit); left != 10_000 {
		t.Errorf("without a work order = %d, want 10000", left)
	}
}

func TestFinishedCrewIsAskedForWhatTheDesignerDidNotRecord(t *testing.T) {
	agreed := int64(100_000)
	visit := CrewAssignment{ClaimedPay: 100_000, ChargedPay: 70_000, DirectPay: 5_000, CrewAssignmentInput: CrewAssignmentInput{AgreedPay: &agreed}}
	if left := (crewVisitLinks{recordedPay: 5_000}).claimable(visit); left != 25_000 {
		t.Errorf("claimable = %d, want 25000 with the direct payment counted once", left)
	}
	if left := (crewVisitLinks{recordedPay: 30_000}).claimable(visit); left != 0 {
		t.Errorf("claimable = %d, want no reminder while other payments may already cover it", left)
	}
}
