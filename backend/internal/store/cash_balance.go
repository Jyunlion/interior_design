package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const maxCashBalance = 1_000_000_000_000

type CashBalanceInput struct {
	Amount    *int64 `json:"amount"`
	FromPhone bool   `json:"fromPhone"`
}

type CashMoveKind string

const (
	CashMovePayment       CashMoveKind = "payment"
	CashMoveExpense       CashMoveKind = "expense"
	CashMoveDepositPaid   CashMoveKind = "deposit_paid"
	CashMoveDepositRefund CashMoveKind = "deposit_refund"
	CashMoveClientRefund  CashMoveKind = "client_refund"
	CashMoveStudioCost    CashMoveKind = "studio_cost"
)

type CashMove struct {
	Kind        CashMoveKind      `json:"kind"`
	ID          int64             `json:"id"`
	On          string            `json:"on"`
	Direction   CashFlowDirection `json:"direction"`
	CaseID      int64             `json:"caseId"`
	CaseName    string            `json:"caseName"`
	Label       string            `json:"label"`
	Amount      int64             `json:"amount"`
	MilestoneID int64             `json:"milestoneId,omitempty"`

	StudioCost *StudioCostPayment `json:"studioCost,omitempty"`

	replaces []string
}

type CashBalance struct {
	Amount    int64                   `json:"amount"`
	EnteredOn string                  `json:"enteredOn"`
	MoneyIn   int64                   `json:"moneyIn"`
	MoneyOut  int64                   `json:"moneyOut"`
	Now       int64                   `json:"now"`
	Moves     []CashMove              `json:"moves"`
	Check     domain.CashBalanceCheck `json:"check,omitempty"`

	StudioCostsIncluded []StudioCostPayment `json:"studioCostsIncluded"`
}

type enteredCashBalance struct {
	amount         int64
	enteredOn      string
	fromPhone      bool
	countedThatDay []string
}

func (m CashMove) key() string {
	return cashMoveKey(m.Kind, m.ID)
}

func cashMoveKey(kind CashMoveKind, id int64) string {
	return fmt.Sprintf("%s:%d", kind, id)
}

func (b enteredCashBalance) includes(move CashMove) bool {
	if move.On != b.enteredOn {
		return move.On < b.enteredOn
	}
	return slices.ContainsFunc(append([]string{move.key()}, move.replaces...), func(key string) bool {
		return slices.Contains(b.countedThatDay, key)
	})
}

func (b enteredCashBalance) followedBy(moves []CashMove, today string) (CashBalance, error) {
	balance := CashBalance{Amount: b.amount, EnteredOn: b.enteredOn, Moves: []CashMove{}, StudioCostsIncluded: []StudioCostPayment{}}
	for _, move := range moves {
		if b.includes(move) {
			if move.StudioCost != nil && move.Amount > 0 {
				balance.StudioCostsIncluded = append(balance.StudioCostsIncluded, *move.StudioCost)
			}
			continue
		}
		balance.Moves = append(balance.Moves, move)
		if move.Direction == CashIn {
			balance.MoneyIn += move.Amount
		} else {
			balance.MoneyOut += move.Amount
		}
	}
	balance.Now = b.amount + balance.MoneyIn - balance.MoneyOut
	entered, err := time.Parse(time.DateOnly, b.enteredOn)
	if err != nil {
		return CashBalance{}, fmt.Errorf("cash balance date: %w", err)
	}
	on, err := time.Parse(time.DateOnly, today)
	if err != nil {
		return CashBalance{}, fmt.Errorf("today: %w", err)
	}
	balance.Check = domain.CashBalanceCheckNeeded(entered, on, len(balance.Moves), b.fromPhone)
	return balance, nil
}

type cashLedger struct {
	entered enteredCashBalance
	moves   []CashMove
}

func (s *Store) cashLedger(ctx context.Context) (*cashLedger, error) {
	entered, err := loadCashBalance(ctx, s.db)
	if err != nil || entered == nil {
		return nil, err
	}
	moves, err := cashMovesBetween(ctx, s.db, entered.enteredOn, s.today())
	return &cashLedger{entered: *entered, moves: moves}, err
}

func (l *cashLedger) balance(costs plannedStudioCosts, today string) (*CashBalance, error) {
	if l == nil {
		return nil, nil
	}
	paid, err := costs.movesBetween(l.entered.enteredOn, today)
	if err != nil {
		return nil, err
	}
	moves := append(slices.Clone(l.moves), paid...)
	slices.SortStableFunc(moves, func(a, b CashMove) int { return strings.Compare(b.On, a.On) })
	balance, err := l.entered.followedBy(moves, today)
	return &balance, err
}

func (s *Store) cashBalance(ctx context.Context) (*CashBalance, error) {
	ledger, err := s.cashLedger(ctx)
	if err != nil {
		return nil, err
	}
	costs, err := s.plannedStudioCosts(ctx)
	if err != nil {
		return nil, err
	}
	return ledger.balance(costs, s.today())
}

func loadCashBalance(ctx context.Context, q queryer) (*enteredCashBalance, error) {
	var entered *enteredCashBalance
	err := eachRow(ctx, q, "cash balance", `SELECT amount, entered_on, from_phone, counted_that_day FROM cash_balance WHERE id = 1`, nil,
		func(row rowScanner) error {
			var counted string
			entered = &enteredCashBalance{}
			if err := row.Scan(&entered.amount, &entered.enteredOn, &entered.fromPhone, &counted); err != nil {
				return err
			}
			return json.Unmarshal([]byte(counted), &entered.countedThatDay)
		})
	return entered, err
}

func (s *Store) SaveCashBalance(ctx context.Context, input CashBalanceInput) (CashBalance, error) {
	if input.Amount == nil || *input.Amount > maxCashBalance || *input.Amount < -maxCashBalance {
		return CashBalance{}, fmt.Errorf("%w: cash balance is required and must be a reasonable amount", ErrInvalid)
	}
	onConflict := `DO UPDATE SET amount = EXCLUDED.amount, entered_on = EXCLUDED.entered_on, from_phone = EXCLUDED.from_phone,
		 counted_that_day = EXCLUDED.counted_that_day, updated_at = EXCLUDED.updated_at`
	if input.FromPhone {
		onConflict = `DO NOTHING`
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		today := s.today()
		moves, err := cashMovesBetween(ctx, tx, today, today)
		if err != nil {
			return err
		}
		costs, err := loadStudioCosts(ctx, tx, `TRUE`)
		if err != nil {
			return err
		}
		paid, err := costs.movesBetween(today, today)
		if err != nil {
			return err
		}
		moves = append(moves, paid...)
		counted := make([]string, len(moves))
		for i, move := range moves {
			counted[i] = move.key()
		}
		encoded, err := json.Marshal(counted)
		if err != nil {
			return fmt.Errorf("encode counted moves: %w", err)
		}
		_, err = tx.ExecContext(ctx,
			`INSERT INTO cash_balance (id, amount, entered_on, from_phone, counted_that_day, updated_at) VALUES (1, ?, ?, ?, ?, ?) ON CONFLICT (id) `+onConflict,
			*input.Amount, today, input.FromPhone, string(encoded), s.timestamp())
		if err != nil {
			return fmt.Errorf("save cash balance: %w", err)
		}
		return nil
	})
	if err != nil {
		return CashBalance{}, err
	}
	balance, err := s.cashBalance(ctx)
	if err != nil {
		return CashBalance{}, err
	}
	return *balance, nil
}

const paidDayInTaipei = `to_char(CAST(p.paid_at AS TIMESTAMPTZ) AT TIME ZONE 'Asia/Taipei', 'YYYY-MM-DD')`

func cashMovesBetween(ctx context.Context, q queryer, from, to string) ([]CashMove, error) {
	moves := []CashMove{}
	args := []any{
		CashMovePayment, CashIn, CashMovePayment, from, to,
		CashMoveExpense, CashOut, from, to,
		CashMoveDepositPaid, CashOut, from, to,
		CashMoveDepositRefund, CashIn, from, to,
		CashMoveClientRefund, CashOut, CashMoveClientRefund, from, to,
	}
	err := eachRow(ctx, q, "cash moves",
		`SELECT CAST(? AS TEXT) AS kind, p.id, `+paidDayInTaipei+` AS moved_on, CAST(? AS TEXT) AS direction, c.id, c.name, `+installmentLabel+`, p.amount, m.id,
		   COALESCE((SELECT CAST(json_agg(CAST(? AS TEXT) || ':' || d.payment_id) AS TEXT) FROM deleted_milestone_payments d WHERE d.milestone_id = m.id AND d.paid_at = p.paid_at), '[]')
		 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id JOIN `+realCases+` c ON c.id = m.case_id
		 WHERE `+paidDayInTaipei+` BETWEEN ? AND ?
		 UNION ALL
		 SELECT ?, e.id, e.paid_on, ?, c.id, c.name, CASE WHEN TRIM(e.trade) = '' THEN e.payee ELSE e.payee || '・' || e.trade END, e.amount, 0, '[]'
		 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id
		 WHERE e.paid = 1 AND e.paid_on BETWEEN ? AND ? AND NOT EXISTS (SELECT 1 FROM case_deposits d WHERE d.expense_id = e.id)
		 UNION ALL
		 SELECT ?, d.id, d.paid_on, ?, c.id, c.name, '押金・' || d.payee, d.amount, 0, '[]'
		 FROM case_deposits d JOIN `+realCases+` c ON c.id = d.case_id WHERE d.paid_on BETWEEN ? AND ?
		 UNION ALL
		 SELECT ?, d.id, d.refunded_on, ?, c.id, c.name, '押金退還・' || d.payee, d.refunded_amount, 0, '[]'
		 FROM case_deposits d JOIN `+realCases+` c ON c.id = d.case_id WHERE d.refunded_amount > 0 AND d.refunded_on BETWEEN ? AND ?
		 UNION ALL
		 SELECT ?, r.id, r.refunded_on, ?, c.id, c.name, '退款給業主', r.amount, 0,
		   COALESCE((SELECT CAST(json_agg(CAST(? AS TEXT) || ':' || d.refund_id) AS TEXT) FROM deleted_client_refunds d WHERE d.case_id = r.case_id AND d.refunded_on = r.refunded_on), '[]')
		 FROM client_refunds r JOIN `+realCases+` c ON c.id = r.case_id WHERE r.refunded_on BETWEEN ? AND ?
		 ORDER BY moved_on DESC, direction, 8 DESC, kind, 2`, args,
		func(row rowScanner) error {
			var move CashMove
			var replaces string
			if err := row.Scan(&move.Kind, &move.ID, &move.On, &move.Direction, &move.CaseID, &move.CaseName, &move.Label, &move.Amount, &move.MilestoneID, &replaces); err != nil {
				return err
			}
			moves = append(moves, move)
			return json.Unmarshal([]byte(replaces), &moves[len(moves)-1].replaces)
		})
	return moves, err
}
