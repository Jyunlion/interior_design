package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

const (
	maxBelongings           = 9999
	StorageNeedSourcePrefix = "storage:"
)

var (
	BelongingKeys = []string{"adultHanging", "adultFolded", "childHanging", "childFolded", "elderHanging", "elderFolded", "shoes", "books", "bedding", "appliances"}

	storageQuestions = []string{"household", "storage"}
)

type Belongings map[string]int

type BelongingsInput struct {
	Amounts Belongings `json:"amounts"`
}

type CabinetHoldsInput struct {
	ID    int64        `json:"id"`
	Holds CabinetHolds `json:"holds"`
}

type CabinetsHoldInput struct {
	Cabinets []CabinetHoldsInput `json:"cabinets"`
}

type StorageCheck struct {
	CaseName string               `json:"caseName"`
	Answers  []FirstMeetingAnswer `json:"answers"`
	Intake   *IntakeLifestyle     `json:"intake"`
	Amounts  Belongings           `json:"amounts"`
	Cabinets []Cabinet            `json:"cabinets"`
	Needs    []Need               `json:"needs"`
	Rooms    []string             `json:"rooms"`
}

func (input BelongingsInput) check() error {
	if len(input.Amounts) == 0 {
		return fmt.Errorf("%w: no belongings given", ErrInvalid)
	}
	for key, amount := range input.Amounts {
		if !slices.Contains(BelongingKeys, key) || amount < 0 || amount > maxBelongings {
			return fmt.Errorf("%w: unknown belongings", ErrInvalid)
		}
	}
	return nil
}

func (s *Store) listBelongings(ctx context.Context, scope caseScope) (map[int64]Belongings, error) {
	where, args := scope.filter("case_id")
	found := map[int64]Belongings{}
	err := eachRow(ctx, s.db, "belongings", `SELECT case_id, amounts FROM case_belongings WHERE `+where, args, func(row rowScanner) error {
		var caseID int64
		var raw string
		if err := row.Scan(&caseID, &raw); err != nil {
			return err
		}
		amounts := Belongings{}
		if err := json.Unmarshal([]byte(raw), &amounts); err != nil {
			return fmt.Errorf("decode belongings: %w", err)
		}
		found[caseID] = amounts
		return nil
	})
	return found, err
}

func (s *Store) CaseStorageCheck(ctx context.Context, caseID int64) (StorageCheck, error) {
	check := StorageCheck{Answers: []FirstMeetingAnswer{}, Amounts: Belongings{}, Needs: []Need{}}
	err := s.Together(ctx,
		func(ctx context.Context) error {
			var meeting FirstMeeting
			if err := s.readFirstMeetingCase(ctx, caseID, &meeting); err != nil {
				return err
			}
			check.CaseName = meeting.Case.Name
			if meeting.Intake != nil {
				check.Intake = &meeting.Intake.Lifestyle
			}
			return nil
		},
		func(ctx context.Context) error {
			records, err := s.listFirstMeetingAnswers(ctx, oneCase(caseID))
			for _, record := range records.of(caseID) {
				if slices.Contains(storageQuestions, record.Key) {
					check.Answers = append(check.Answers, record.FirstMeetingAnswer)
				}
			}
			return err
		},
		func(ctx context.Context) error {
			found, err := s.listBelongings(ctx, oneCase(caseID))
			if amounts, ok := found[caseID]; ok {
				check.Amounts = amounts
			}
			return err
		},
		func(ctx context.Context) error {
			cabinets, err := s.listCabinets(ctx, oneCase(caseID))
			check.Cabinets = cabinets.of(caseID)
			return err
		},
		func(ctx context.Context) error {
			needs, err := s.listNeeds(ctx, oneCase(caseID))
			for _, need := range needs.of(caseID) {
				if strings.HasPrefix(need.SourceKey, StorageNeedSourcePrefix) {
					check.Needs = append(check.Needs, need)
				}
			}
			return err
		},
		func(ctx context.Context) (err error) {
			check.Rooms, err = s.roomsNamedInCase(ctx, caseID)
			return err
		})
	if err != nil {
		return StorageCheck{}, err
	}
	return check, nil
}

func (s *Store) SaveBelongings(ctx context.Context, caseID int64, input BelongingsInput) (Belongings, error) {
	if err := input.check(); err != nil {
		return nil, err
	}
	amounts, err := json.Marshal(input.Amounts)
	if err != nil {
		return nil, fmt.Errorf("encode belongings: %w", err)
	}
	saved := Belongings{}
	return saved, s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		var merged string
		if err := tx.QueryRowContext(ctx, `INSERT INTO case_belongings AS kept (case_id, amounts, updated_at) VALUES (?, ?, ?)
			ON CONFLICT (case_id) DO UPDATE SET amounts = CAST(CAST(kept.amounts AS jsonb) || CAST(EXCLUDED.amounts AS jsonb) AS TEXT), updated_at = EXCLUDED.updated_at
			RETURNING amounts`, caseID, string(amounts), s.timestamp()).Scan(&merged); err != nil {
			return fmt.Errorf("save belongings: %w", err)
		}
		if err := json.Unmarshal([]byte(merged), &saved); err != nil {
			return fmt.Errorf("decode belongings: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (s *Store) SetCabinetHolds(ctx context.Context, caseID int64, input CabinetsHoldInput) (StorageCheck, error) {
	if len(input.Cabinets) == 0 || len(input.Cabinets) > maxListItems {
		return StorageCheck{}, fmt.Errorf("%w: name 1 to 150 cabinets", ErrInvalid)
	}
	for _, cabinet := range input.Cabinets {
		if !cabinet.Holds.known() {
			return StorageCheck{}, fmt.Errorf("%w: unknown cabinet use", ErrInvalid)
		}
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		for _, cabinet := range input.Cabinets {
			tx.later(`UPDATE case_cabinets SET holds = ? WHERE id = ? AND case_id = ?`, string(cabinet.Holds), cabinet.ID, caseID)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return StorageCheck{}, err
	}
	return s.CaseStorageCheck(ctx, caseID)
}
