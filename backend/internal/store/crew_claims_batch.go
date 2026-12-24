package store

import (
	"context"
	"fmt"
	"slices"
	"strings"
)

const maxCrewClaimBatch = 50

type CrewClaimBatchRecordInput struct {
	ClaimIDs []int64 `json:"claimIds"`
	Paid     bool    `json:"paid"`
	PaidOn   string  `json:"paidOn"`

	ExpectedPayOn string `json:"expectedPayOn"`
}

func (s *Store) RecordCrewContactClaims(ctx context.Context, contactID int64, input CrewClaimBatchRecordInput) ([]CrewClaim, error) {
	ids := slices.Clone(input.ClaimIDs)
	slices.Sort(ids)
	if len(ids) == 0 || len(ids) > maxCrewClaimBatch {
		return nil, fmt.Errorf("%w: choose between 1 and %d claims", ErrInvalid, maxCrewClaimBatch)
	}
	if len(slices.Compact(slices.Clone(ids))) != len(ids) {
		return nil, fmt.Errorf("%w: duplicate claim ids", ErrInvalid)
	}
	if err := s.crewContactExists(ctx, contactID); err != nil {
		return nil, err
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		for _, id := range ids {
			if err := lockPendingCrewClaim(ctx, tx, id); err != nil {
				return err
			}
			claim, err := crewContactClaimInTx(ctx, tx, contactID, id)
			if err != nil {
				return err
			}
			expenseInput, err := s.newExpenseInput(ExpenseInput{SpentOn: s.today(), Payee: claim.Payee(), Trade: strings.TrimSpace(claim.Trade), Amount: claim.Amount,
				Note: claim.Description, Paid: input.Paid, PaidOn: input.PaidOn, ExpectedPayOn: input.ExpectedPayOn})
			if err != nil {
				return err
			}
			if _, err := recordCrewClaimExpense(ctx, tx, claim, expenseInput, "", now); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	claims := make([]CrewClaim, 0, len(input.ClaimIDs))
	for _, id := range input.ClaimIDs {
		claim, err := s.GetCrewClaim(ctx, id)
		if err != nil {
			return nil, err
		}
		claims = append(claims, claim)
	}
	return claims, nil
}

func (s *Store) crewContactExists(ctx context.Context, contactID int64) error {
	var id int64
	return notFoundIfNoRows(s.db.QueryRowContext(ctx, `SELECT id FROM crew_contacts WHERE id = ?`, contactID).Scan(&id))
}

func crewContactClaimInTx(ctx context.Context, tx *Tx, contactID, id int64) (CrewClaim, error) {
	var matches bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM crew_claims cl JOIN crew_assignments a ON a.id = cl.crew_assignment_id
		JOIN crew_contacts k ON `+crewClaimMatch+` WHERE cl.id = ? AND k.id = ?)`, id, contactID).Scan(&matches); err != nil {
		return CrewClaim{}, fmt.Errorf("match crew contact claim: %w", err)
	}
	if !matches {
		return CrewClaim{}, fmt.Errorf("%w: claim %d is not from this crew", ErrInvalid, id)
	}
	claim, err := scanCrewClaim(tx.QueryRowContext(ctx, `SELECT `+crewClaimColumns+crewClaimFrom+` WHERE k.id = ?`, id))
	if err != nil {
		return CrewClaim{}, fmt.Errorf("get crew contact claim: %w", err)
	}
	return claim, nil
}
