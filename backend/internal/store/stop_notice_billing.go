package store

import (
	"context"
	"sort"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type StopNoticeBilling struct {
	MilestoneID int64                     `json:"milestoneId"`
	CaseID      int64                     `json:"caseId"`
	Name        string                    `json:"name"`
	Ordinal     int                       `json:"ordinal"`
	Amount      int64                     `json:"amount"`
	ReadyNow    bool                      `json:"readyNow"`
	ReadyOn     string                    `json:"readyOn"`
	TriggerKind domain.BillingTriggerKind `json:"triggerKind"`
	Trade       string                    `json:"trade,omitempty"`
}

func (s *Store) withStopNoticeBilling(ctx context.Context, notices []StopNotice) error {
	today := s.today()
	upcoming := false
	for i := range notices {
		notices[i].Billing = []StopNoticeBilling{}
		upcoming = upcoming || notices[i].StartsOn > today
	}
	if !upcoming {
		return nil
	}
	candidates, err := triggeredMilestones(ctx, s.db, today,
		` AND c.archived_at IS NULL AND m.requested_at IS NULL AND m.paid_at IS NULL AND m.retention_months = 0
		  AND m.kind = ? AND m.case_id IN (SELECT case_id FROM stop_notice_cases)`, MilestoneConstruction)
	if err != nil {
		return err
	}
	for i := range notices {
		if notices[i].StartsOn > today {
			notices[i].Billing = preBreakBilling(notices[i], candidates)
		}
	}
	return nil
}

func preBreakBilling(notice StopNotice, candidates []triggeredMilestone) []StopNoticeBilling {
	caseOrder := make(map[int64]int, len(notice.Cases))
	for i, linked := range notice.Cases {
		caseOrder[linked.CaseID] = i
	}
	billing := []StopNoticeBilling{}
	for _, entry := range candidates {
		if _, applied := caseOrder[entry.CaseID]; !applied || !entry.Open {
			continue
		}
		readyOn, readyNow := entry.Trigger.MetOn, entry.Trigger.Ready
		if !readyNow {
			forecast, ok := domain.BillingTriggerForecastOn(entry.Trigger.Kind, entry.Progress, notice.StartsOn)
			if !ok {
				continue
			}
			readyOn = forecast
		}
		billing = append(billing, StopNoticeBilling{
			MilestoneID: entry.ID, CaseID: entry.CaseID, Name: entry.Name, Ordinal: entry.Ordinal, Amount: entry.Amount,
			ReadyNow: readyNow, ReadyOn: readyOn, TriggerKind: entry.Trigger.Kind, Trade: entry.Trigger.Trade,
		})
	}
	sort.SliceStable(billing, func(i, j int) bool {
		if billing[i].CaseID != billing[j].CaseID {
			return caseOrder[billing[i].CaseID] < caseOrder[billing[j].CaseID]
		}
		return billing[i].Ordinal < billing[j].Ordinal
	})
	return billing
}
