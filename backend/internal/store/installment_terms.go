package store

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type InstallmentTermsChange struct {
	ID     int64                   `json:"id"`
	Before domain.InstallmentTerms `json:"before"`
	After  domain.InstallmentTerms `json:"after"`
}

type InstallmentTermsInput struct {
	Changes []InstallmentTermsChange `json:"changes"`
}

type changeableInstallment struct {
	terms     domain.InstallmentTerms
	retention bool
	billed    bool
}

func (input InstallmentTermsInput) normalized() (InstallmentTermsInput, error) {
	if len(input.Changes) == 0 {
		return input, fmt.Errorf("%w: no installment to change", ErrInvalid)
	}
	changes := slices.Clone(input.Changes)
	var before, after int64
	for i := range changes {
		change := &changes[i]
		if slices.ContainsFunc(changes[:i], func(other InstallmentTermsChange) bool { return other.ID == change.ID }) {
			return input, fmt.Errorf("%w: an installment is changed twice", ErrInvalid)
		}
		change.After.Name = strings.TrimSpace(change.After.Name)
		if change.After.Name == "" || change.After.Amount < 0 || change.After.PercentMilli < 0 || change.After.PercentMilli > domain.WholeMilliPercent {
			return input, fmt.Errorf("%w: an installment needs a name, an amount and a valid percent", ErrInvalid)
		}
		trigger, err := MilestoneTriggerInput{Kind: change.After.Kind, Trade: change.After.Trade}.normalized()
		if err != nil {
			return input, err
		}
		change.After.Trade = trigger.Trade
		before += change.Before.Amount
		after += change.After.Amount
	}
	if before != after {
		return input, fmt.Errorf("%w: the total of the installments must stay the same", ErrInvalid)
	}
	return InstallmentTermsInput{Changes: changes}, nil
}

func (s *Store) ChangeInstallmentTerms(ctx context.Context, caseID int64, input InstallmentTermsInput) error {
	input, err := input.normalized()
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		current, err := lockInstallmentTerms(ctx, tx, caseID)
		if err != nil {
			return err
		}
		billing := false
		for _, installment := range current {
			billing = billing || installment.billed
		}
		triggers := map[int64]MilestoneTriggerInput{}
		ids := make([]int64, len(input.Changes))
		for i, change := range input.Changes {
			installment, found := current[change.ID]
			if err := installment.accepts(change, found, billing); err != nil {
				return err
			}
			ids[i], triggers[change.ID] = change.ID, MilestoneTriggerInput{Kind: change.After.Kind, Trade: change.After.Trade}
		}
		if err := ensureTriggerTradesScheduled(ctx, tx, caseID, ids, triggers); err != nil {
			return err
		}
		for _, change := range input.Changes {
			tx.later(`UPDATE payment_milestones SET name = ?, amount = ?, percent_milli = ?, trigger_kind = ?, trigger_trade = ? WHERE id = ?`,
				change.After.Name, change.After.Amount, change.After.PercentMilli, change.After.Kind, change.After.Trade, change.ID)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (current changeableInstallment) accepts(change InstallmentTermsChange, found, billing bool) error {
	switch {
	case !found:
		return ErrNotFound
	case current.billed:
		return fmt.Errorf("%w: a billed installment cannot change", ErrWrongState)
	case current.retention:
		return fmt.Errorf("%w: retention milestones follow their own billing rule", ErrInvalid)
	case current.terms != change.Before:
		return fmt.Errorf("%w: the installments changed since this was suggested", ErrWrongState)
	case billing && change.Before.Amount != change.After.Amount:
		return fmt.Errorf("%w: amounts cannot move after billing has started", ErrWrongState)
	}
	return nil
}

func lockInstallmentTerms(ctx context.Context, tx *Tx, caseID int64) (map[int64]changeableInstallment, error) {
	installments := map[int64]changeableInstallment{}
	err := eachRow(ctx, tx, "installment terms",
		`SELECT id, name, amount, percent_milli, trigger_kind, trigger_trade, retention_months, requested_at IS NOT NULL OR paid_at IS NOT NULL OR paid_amount > 0
		 FROM payment_milestones WHERE case_id = ? AND kind = ? ORDER BY id FOR UPDATE`, []any{caseID, MilestoneConstruction},
		func(row rowScanner) error {
			var id int64
			var retentionMonths int
			var installment changeableInstallment
			terms := &installment.terms
			if err := row.Scan(&id, &terms.Name, &terms.Amount, &terms.PercentMilli, &terms.Kind, &terms.Trade, &retentionMonths, &installment.billed); err != nil {
				return err
			}
			installment.retention = domain.RetentionLikeMilestone(terms.Name, retentionMonths)
			installments[id] = installment
			return nil
		})
	return installments, err
}
