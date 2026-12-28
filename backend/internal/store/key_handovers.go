package store

import (
	"context"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type KeyHandover struct {
	ID         int64            `json:"id"`
	Quantity   int              `json:"quantity"`
	From       domain.KeyHolder `json:"from"`
	To         domain.KeyHolder `json:"to"`
	PreparedAt string           `json:"preparedAt"`
}

type KeyAmount struct {
	ID       int64 `json:"id"`
	Quantity int   `json:"quantity"`
}

type KeyHandoverInput struct {
	From domain.KeyHolder `json:"from"`
	To   domain.KeyHolder `json:"to"`
	Keys []KeyAmount      `json:"keys"`
}

type KeyHandoverIDs struct {
	IDs []int64 `json:"ids"`
}

type ledgerHandover struct {
	ledgerMove
	PreparedAt string `json:"preparedAt"`
}

func (ledger *keyLedger) stillToPassOn(key ledgerKey, holder domain.KeyHolder) int {
	if ledger.Accepted {
		return 0
	}
	quantity := 0
	for _, handover := range key.Handovers {
		if handover.from() == holder && !ledger.finishedHere(handover.to()) {
			quantity += handover.Quantity
		}
	}
	return quantity
}

func (key CaseKey) promisedBy(holder domain.KeyHolder) int {
	quantity := 0
	for _, handover := range key.Handovers {
		if handover.From == holder {
			quantity += handover.Quantity
		}
	}
	return quantity
}

func (key CaseKey) brokenPromises() []int64 {
	var broken []int64
	kept := map[domain.KeyHolder]int{}
	for _, handover := range key.Handovers {
		if kept[handover.From]+handover.Quantity > key.heldBy(handover.From) {
			broken = append(broken, handover.ID)
			continue
		}
		kept[handover.From] += handover.Quantity
	}
	return broken
}

func keysAfterMove(ctx context.Context, tx *Tx, caseID, keyID int64) ([]CaseKey, error) {
	keys, err := readCaseKeys(ctx, tx, caseID)
	if err != nil {
		return nil, err
	}
	at := slices.IndexFunc(keys, func(key CaseKey) bool { return key.ID == keyID })
	if at < 0 {
		return keys, nil
	}
	broken := keys[at].brokenPromises()
	if len(broken) == 0 {
		return keys, nil
	}
	for _, id := range broken {
		tx.later(`UPDATE case_key_handovers SET move_id = ? WHERE id = ?`, keys[at].Moves[0].ID, id)
	}
	return readCaseKeys(ctx, tx, caseID)
}

func (s *Store) changeKeyHandovers(ctx context.Context, caseID int64, change func(tx *Tx, keys []CaseKey) error) (keys []CaseKey, err error) {
	err = s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, `SELECT id FROM case_keys WHERE case_id = ? ORDER BY id FOR UPDATE`, caseID); err != nil {
			return fmt.Errorf("lock case keys: %w", err)
		}
		before, err := readCaseKeys(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if err := change(tx, before); err != nil {
			return err
		}
		keys, err = readCaseKeys(ctx, tx, caseID)
		return err
	})
	return keys, err
}

func (s *Store) PrepareKeyHandover(ctx context.Context, caseID int64, input KeyHandoverInput) ([]CaseKey, error) {
	from, err := normalizedHolder(input.From)
	if err != nil {
		return nil, err
	}
	to, err := normalizedHolder(input.To)
	if err != nil {
		return nil, err
	}
	if from == to || len(input.Keys) == 0 || len(input.Keys) > maxKeysPerCase {
		return nil, fmt.Errorf("%w: choose who has the key", ErrInvalid)
	}
	return s.changeKeyHandovers(ctx, caseID, func(tx *Tx, keys []CaseKey) error {
		seen := map[int64]bool{}
		for _, amount := range input.Keys {
			at := slices.IndexFunc(keys, func(key CaseKey) bool { return key.ID == amount.ID })
			switch {
			case at < 0:
				return ErrNotFound
			case amount.Quantity < 1 || seen[amount.ID]:
				return fmt.Errorf("%w: choose who has the key", ErrInvalid)
			case keys[at].heldBy(from) < amount.Quantity:
				return fmt.Errorf("%w: the key is no longer with this holder", ErrWrongState)
			case keys[at].heldBy(from) < keys[at].promisedBy(from)+amount.Quantity:
				return fmt.Errorf("%w: the key is already promised to someone", ErrWrongState)
			}
			seen[amount.ID] = true
			same := slices.IndexFunc(keys[at].Handovers, func(handover KeyHandover) bool { return handover.From == from && handover.To == to })
			if same >= 0 {
				tx.later(`UPDATE case_key_handovers SET quantity = quantity + ? WHERE id = ?`, amount.Quantity, keys[at].Handovers[same].ID)
				continue
			}
			tx.later(`INSERT INTO case_key_handovers (key_id, quantity, from_kind, from_name, to_kind, to_name, prepared_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
				amount.ID, amount.Quantity, from.Kind, from.Name, to.Kind, to.Name, s.timestamp())
		}
		return nil
	})
}

func (s *Store) closeKeyHandovers(ctx context.Context, caseID int64, input KeyHandoverIDs, shut func(tx *Tx, keyID int64, handover KeyHandover) error) ([]CaseKey, error) {
	if len(input.IDs) == 0 {
		return nil, fmt.Errorf("%w: choose who has the key", ErrInvalid)
	}
	return s.changeKeyHandovers(ctx, caseID, func(tx *Tx, keys []CaseKey) error {
		waiting := map[int64]bool{}
		for _, id := range input.IDs {
			waiting[id] = true
		}
		for _, key := range keys {
			for _, handover := range key.Handovers {
				if !waiting[handover.ID] {
					continue
				}
				delete(waiting, handover.ID)
				if err := shut(tx, key.ID, handover); err != nil {
					return err
				}
			}
		}
		if len(waiting) > 0 {
			return fmt.Errorf("%w: this handover is no longer waiting", ErrWrongState)
		}
		return nil
	})
}

func (s *Store) ReceiveKeyHandover(ctx context.Context, caseID int64, input KeyHandoverIDs) ([]CaseKey, error) {
	return s.closeKeyHandovers(ctx, caseID, input, func(tx *Tx, keyID int64, handover KeyHandover) error {
		_, err := tx.ExecContext(ctx, `WITH moved AS (INSERT INTO case_key_moves (key_id, quantity, from_kind, from_name, to_kind, to_name, moved_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id)
			UPDATE case_key_handovers SET move_id = moved.id FROM moved WHERE case_key_handovers.id = ?`,
			keyID, handover.Quantity, handover.From.Kind, handover.From.Name, handover.To.Kind, handover.To.Name, s.timestamp(), handover.ID)
		if err != nil {
			return fmt.Errorf("record key handover: %w", err)
		}
		return nil
	})
}

func (s *Store) CancelKeyHandover(ctx context.Context, caseID int64, input KeyHandoverIDs) ([]CaseKey, error) {
	return s.closeKeyHandovers(ctx, caseID, input, func(tx *Tx, _ int64, handover KeyHandover) error {
		tx.later(`DELETE FROM case_key_handovers WHERE id = ?`, handover.ID)
		return nil
	})
}
