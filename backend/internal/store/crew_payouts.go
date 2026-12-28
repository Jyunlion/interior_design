package store

import (
	"cmp"
	"context"
	"database/sql"
	"fmt"
	"maps"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const payoutKept = 48 * time.Hour

type PayoutPayee struct {
	Key         string           `json:"key"`
	Name        string           `json:"name"`
	ContactID   int64            `json:"contactId,omitempty"`
	BankAccount *CrewBankAccount `json:"bankAccount"`
	Items       []Payable        `json:"items"`
	PayeeDoubts
}

type PayeeDoubts struct {
	NameOnly  bool `json:"nameOnly,omitempty"`
	Namesakes bool `json:"namesakes,omitempty"`
}

func payeeDoubts(book domain.PayeeBook, payee string, items []Payable) PayeeDoubts {
	return PayeeDoubts{NameOnly: book.SameByNameOnly(payee, placesOf(items)), Namesakes: book.HasNamesakes(payee)}
}

type Payout struct {
	ID          int64            `json:"id"`
	Name        string           `json:"name"`
	ContactID   int64            `json:"contactId,omitempty"`
	BankAccount *CrewBankAccount `json:"bankAccount"`
	Items       []Payable        `json:"items"`
	Total       int64            `json:"total"`
	Changed     bool             `json:"changed,omitempty"`
	ByCash      bool             `json:"byCash,omitempty"`
	PaidOn      string           `json:"paidOn"`
	PaidAt      *time.Time       `json:"paidAt"`
	ToldAt      *time.Time       `json:"toldAt"`
	PayeeDoubts

	payee string
}

type PendingCrewClaim struct {
	ID               int64  `json:"id"`
	CaseID           int64  `json:"caseId"`
	CaseName         string `json:"caseName"`
	CrewAssignmentID int64  `json:"crewAssignmentId"`
	Trade            string `json:"trade"`
	Payee            string `json:"payee"`
	Amount           int64  `json:"amount"`

	CaseArchived bool   `json:"caseArchived,omitempty"`
	Person       string `json:"person"`
	PersonName   string `json:"personName"`

	phone string
}

type PayoutBoard struct {
	Today         string             `json:"today"`
	WeekEnd       string             `json:"weekEnd"`
	Payees        []PayoutPayee      `json:"payees"`
	Payouts       []Payout           `json:"payouts"`
	PendingClaims []PendingCrewClaim `json:"pendingClaims"`
	CashNow       *int64             `json:"cashNow"`
}

type PayoutExpense struct {
	ID     int64 `json:"id"`
	Amount int64 `json:"amount"`
}

type PayoutsInput struct {
	Expenses []PayoutExpense `json:"expenses"`
}

type PayoutPaidInput struct {
	PaidOn string `json:"paidOn"`
	ByCash bool   `json:"byCash"`
}

type PayoutsFinishInput struct {
	IDs      []int64 `json:"ids"`
	NoNotice bool    `json:"noNotice"`
}

func (s *Store) PayoutBoard(ctx context.Context) (PayoutBoard, error) {
	day := taipeiDayStart(s.Now(), 0)
	board := PayoutBoard{Today: day.Format(time.DateOnly), WeekEnd: domain.WeekStart(day).AddDate(0, 0, 6).Format(time.DateOnly), Payees: []PayoutPayee{}}
	var payables []Payable
	var book domain.PayeeBook
	var accounts map[int64]*CrewBankAccount
	var balance *CashBalance
	var uninvoiced []domain.UninvoicedPayment
	err := s.Together(ctx,
		readInto(&balance, s.cashBalance),
		readInto(&payables, s.listPayables),
		readInto(&uninvoiced, s.uninvoicedPayments),
		readInto(&book, s.crewPayeeBook),
		readInto(&accounts, s.crewBankAccounts),
		readInto(&board.Payouts, s.listPayouts),
		readInto(&board.PendingClaims, s.pendingCrewClaims),
	)
	if err != nil {
		return PayoutBoard{}, err
	}
	if balance != nil {
		board.CashNow = &balance.Now
	}
	sameDay := reachedSameDay(uninvoiced, book, s.today())
	markSameDay(payables, sameDay)
	for _, payout := range board.Payouts {
		markSameDay(payout.Items, sameDay)
	}
	board.nameClaimants(book)
	board.addPayees(payables, book, accounts)
	board.settlePayouts(book, accounts, s.Now())
	return board, nil
}

func (board *PayoutBoard) nameClaimants(book domain.PayeeBook) {
	for i := range board.PendingClaims {
		claim := &board.PendingClaims[i]
		name, contactID := personOf(book, claim.Payee)
		claim.PersonName, claim.Person = name, book.PersonKeyAt(claim.Payee, domain.WorkPlace{CaseID: claim.CaseID, Trade: claim.Trade})
		if contactID == 0 && claim.phone != "" {
			claim.Person += "@" + claim.phone
		}
	}
}

func (board *PayoutBoard) addPayees(payables []Payable, book domain.PayeeBook, accounts map[int64]*CrewBankAccount) {
	places := map[string]int{}
	for _, item := range payables {
		key := item.personKey(book)
		at, known := places[key]
		if !known {
			at = len(board.Payees)
			places[key] = at
			name, contactID := personOf(book, item.Payee)
			board.Payees = append(board.Payees, PayoutPayee{Key: key, Name: name, ContactID: contactID, BankAccount: accounts[contactID]})
		}
		board.Payees[at].Items = append(board.Payees[at].Items, item)
	}
	for i, payee := range board.Payees {
		board.Payees[i].PayeeDoubts = payeeDoubts(book, payee.Items[0].Payee, payee.Items)
	}
}

func personOf(book domain.PayeeBook, payee string) (string, int64) {
	identity := book.Identify(payee)
	if identity.CrewID == 0 {
		return payee, 0
	}
	return identity.CrewName, identity.CrewID
}

func (board *PayoutBoard) settlePayouts(book domain.PayeeBook, accounts map[int64]*CrewBankAccount, now time.Time) {
	shown := []Payout{}
	waiting := false
	for _, payout := range board.Payouts {
		payout.Name, payout.ContactID = personOf(book, payout.payee)
		payout.BankAccount = accounts[payout.ContactID]
		if payout.PaidAt == nil {
			payout.dropUnpayable(book)
		}
		if len(payout.Items) == 0 {
			continue
		}
		payout.PayeeDoubts = payeeDoubts(book, payout.payee, payout.Items)
		waiting = waiting || payout.PaidAt == nil
		shown = append(shown, payout)
	}
	if !waiting {
		shown = slices.DeleteFunc(shown, func(payout Payout) bool { return payout.PaidAt.Before(now.Add(-payoutKept)) })
	}
	board.Payouts = shown
}

func (payout *Payout) dropUnpayable(book domain.PayeeBook) {
	oldestFirst := slices.SortedFunc(slices.Values(payout.Items), func(a, b Payable) int { return cmp.Compare(a.ExpenseID, b.ExpenseID) })
	person := payeeOfPayout(book, payout.payee, placesOf(oldestFirst))
	items := slices.DeleteFunc(slices.Clone(payout.Items), func(item Payable) bool {
		return item.PaidOn != "" || item.personKey(book) != person
	})
	payout.Changed = payout.Changed || len(items) != len(payout.Items)
	payout.Items = items
}

func payeeOfPayout(book domain.PayeeBook, payee string, places []domain.WorkPlace) string {
	if len(places) == 0 {
		return book.PersonKey(payee)
	}
	return book.PersonKeyAt(payee, places[0])
}

func (s *Store) listPayouts(ctx context.Context) ([]Payout, error) {
	payouts := []Payout{}
	listed := map[int64]int64{}
	err := eachRow(ctx, s.db, "crew payouts",
		`SELECT p.id, p.payee, p.total, p.by_cash, COALESCE(p.paid_on, ''), p.paid_at, p.told_at,
		        x.amount, e.id, c.id, c.name, c.archived_at IS NOT NULL, e.payee, e.trade, e.amount, e.spent_on, CASE WHEN e.paid = 1 THEN COALESCE(e.paid_on, e.spent_on) ELSE '' END, e.note, e.invoice_no, `+laborReceiptColumns("e.id")+`
		 FROM crew_payouts p JOIN crew_payout_expenses x ON x.payout_id = p.id JOIN case_expenses e ON e.id = x.expense_id JOIN `+realCases+` c ON c.id = e.case_id
		 ORDER BY p.id, e.spent_on, e.id`, nil,
		func(row rowScanner) error {
			var payout Payout
			var item Payable
			var paidAt, toldAt sql.NullString
			var amount int64
			var invoiceNo string
			var receipt LaborReceiptMark
			if err := row.Scan(&payout.ID, &payout.payee, &payout.Total, &payout.ByCash, &payout.PaidOn, &paidAt, &toldAt,
				&amount, &item.ExpenseID, &item.CaseID, &item.CaseName, &item.CaseArchived, &item.Payee, &item.Trade, &item.Amount, &item.SpentOn, &item.PaidOn, &item.Note, &invoiceNo, &receipt.ID, &receipt.Returned); err != nil {
				return err
			}
			item.LaborReceipt = receipt.of(item.Payee, invoiceNo, item.PaidOn != "")
			item.MayWithhold = item.PaidOn == "" && paidWithoutInvoice(item.Payee, invoiceNo)
			if last := len(payouts) - 1; last < 0 || payouts[last].ID != payout.ID {
				payout.PaidAt, payout.ToldAt = parseTime(paidAt), parseTime(toldAt)
				payouts = append(payouts, payout)
			}
			current := &payouts[len(payouts)-1]
			current.Items = append(current.Items, item)
			current.Changed = current.Changed || item.Amount != amount || item.PaidOn != current.PaidOn
			listed[current.ID] += amount
			return nil
		})
	for i := range payouts {
		payouts[i].Changed = payouts[i].Changed || listed[payouts[i].ID] != payouts[i].Total
	}
	return payouts, err
}

func (s *Store) pendingCrewClaims(ctx context.Context) ([]PendingCrewClaim, error) {
	claims := []PendingCrewClaim{}
	err := eachRow(ctx, s.db, "pending crew claims",
		`SELECT cl.id, c.id, c.name, c.archived_at IS NOT NULL, a.id, a.trade, `+crewClaimPayee+`, regexp_replace(a.crew_phone, '[^0-9]', '', 'g'), cl.amount
		 FROM crew_claims cl JOIN crew_assignments a ON a.id = cl.crew_assignment_id JOIN `+realCases+` c ON c.id = cl.case_id
		 WHERE cl.status = ? ORDER BY cl.created_at, cl.id`, []any{CrewClaimPending},
		func(row rowScanner) error {
			var claim PendingCrewClaim
			err := row.Scan(&claim.ID, &claim.CaseID, &claim.CaseName, &claim.CaseArchived, &claim.CrewAssignmentID, &claim.Trade, &claim.Payee, &claim.phone, &claim.Amount)
			claims = append(claims, claim)
			return err
		})
	return claims, err
}

const payoutsLeftToPay = `SELECT COUNT(DISTINCT p.id) FROM crew_payouts p JOIN crew_payout_expenses x ON x.payout_id = p.id JOIN case_expenses e ON e.id = x.expense_id AND e.paid = 0
	WHERE p.paid_at IS NULL`

func (s *Store) countPayoutsLeft(ctx context.Context) (int, error) {
	var left int
	if err := s.db.QueryRowContext(ctx, payoutsLeftToPay).Scan(&left); err != nil {
		return 0, fmt.Errorf("count payouts left: %w", err)
	}
	return left, nil
}

func (s *Store) changePayouts(ctx context.Context, change func(tx *Tx) error) error {
	return s.changeAlone(ctx, "crew_payouts", change)
}

type payoutGroup struct {
	payee    string
	total    int64
	expenses map[int64]int64
}

func (group *payoutGroup) add(expenseID, amount int64) {
	group.expenses[expenseID] = amount
	group.total += amount
}

func (s *Store) StartPayouts(ctx context.Context, input PayoutsInput) error {
	if len(input.Expenses) == 0 || len(input.Expenses) > maxBulkExpenses {
		return fmt.Errorf("%w: choose between 1 and 500 expenses", ErrInvalid)
	}
	book, err := s.crewPayeeBook(ctx)
	if err != nil {
		return err
	}
	return s.changePayouts(ctx, func(tx *Tx) error {
		groups, err := chosenPayouts(ctx, tx, book, input.Expenses)
		if err != nil {
			return err
		}
		waiting, err := waitingPayouts(ctx, tx)
		if err != nil {
			return err
		}
		if len(waiting) == 0 {
			if err := s.forgetFinishedPayouts(ctx, tx); err != nil {
				return err
			}
		}
		for id, group := range waiting {
			if at := slices.IndexFunc(groups, func(chosen payoutGroup) bool {
				return chosen.total == group.total && maps.Equal(chosen.expenses, group.expenses)
			}); at >= 0 {
				groups = slices.Delete(groups, at, at+1)
				continue
			}
			if _, err := tx.ExecContext(ctx, `DELETE FROM crew_payouts WHERE id = ?`, id); err != nil {
				return fmt.Errorf("replace crew payout: %w", err)
			}
		}
		for _, group := range groups {
			if err := s.insertPayout(ctx, tx, group); err != nil {
				return err
			}
		}
		return nil
	})
}

func chosenPayouts(ctx context.Context, tx *Tx, book domain.PayeeBook, chosen []PayoutExpense) ([]payoutGroup, error) {
	wanted := map[int64]int64{}
	for _, expense := range chosen {
		wanted[expense.ID] = expense.Amount
	}
	owed := map[int64]Payable{}
	err := eachRow(ctx, tx, "chosen expenses", `SELECT e.id, e.case_id, e.payee, e.trade, e.amount FROM case_expenses e WHERE e.id = ANY(?) AND e.paid = 0 AND `+notOfSample("e.case_id")+` ORDER BY e.id FOR UPDATE`, []any{slices.Sorted(maps.Keys(wanted))},
		func(row rowScanner) error {
			var item Payable
			if err := row.Scan(&item.ExpenseID, &item.CaseID, &item.Payee, &item.Trade, &item.Amount); err != nil {
				return err
			}
			if wanted[item.ExpenseID] == item.Amount {
				owed[item.ExpenseID] = item
			}
			return nil
		})
	if err != nil {
		return nil, err
	}
	if len(owed) != len(wanted) {
		return nil, fmt.Errorf("%w: a chosen expense was changed, paid or deleted", ErrWrongState)
	}
	return groupInChosenOrder(book, chosen, owed), nil
}

func groupInChosenOrder(book domain.PayeeBook, chosen []PayoutExpense, owed map[int64]Payable) []payoutGroup {
	groups := []payoutGroup{}
	places := map[string]int{}
	for _, expense := range chosen {
		item, waiting := owed[expense.ID]
		if !waiting {
			continue
		}
		delete(owed, expense.ID)
		key := item.personKey(book)
		at, known := places[key]
		if !known {
			at = len(groups)
			places[key] = at
			groups = append(groups, payoutGroup{payee: item.Payee, expenses: map[int64]int64{}})
		}
		groups[at].add(item.ExpenseID, item.Amount)
	}
	return groups
}

func waitingPayouts(ctx context.Context, tx *Tx) (map[int64]payoutGroup, error) {
	waiting := map[int64]payoutGroup{}
	err := eachRow(ctx, tx, "waiting crew payouts",
		`SELECT p.id, p.payee, p.total, x.expense_id, x.amount FROM crew_payouts p LEFT JOIN crew_payout_expenses x ON x.payout_id = p.id WHERE p.paid_at IS NULL ORDER BY p.id`, nil,
		func(row rowScanner) error {
			var id int64
			group := payoutGroup{expenses: map[int64]int64{}}
			var expenseID, amount sql.NullInt64
			if err := row.Scan(&id, &group.payee, &group.total, &expenseID, &amount); err != nil {
				return err
			}
			if _, known := waiting[id]; !known {
				waiting[id] = group
			}
			if expenseID.Valid {
				waiting[id].expenses[expenseID.Int64] = amount.Int64
			}
			return nil
		})
	return waiting, err
}

func (s *Store) forgetFinishedPayouts(ctx context.Context, tx *Tx) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM crew_payouts WHERE paid_at IS NOT NULL AND (told_at IS NOT NULL OR paid_at < ?)`, formatTime(s.Now().Add(-payoutKept))); err != nil {
		return fmt.Errorf("forget finished crew payouts: %w", err)
	}
	return nil
}

func (s *Store) insertPayout(ctx context.Context, tx *Tx, group payoutGroup) error {
	ids := slices.Sorted(maps.Keys(group.expenses))
	if _, err := tx.ExecContext(ctx, `DELETE FROM crew_payout_expenses WHERE expense_id = ANY(?)`, ids); err != nil {
		return fmt.Errorf("move payout expenses: %w", err)
	}
	var id int64
	if err := tx.QueryRowContext(ctx, `INSERT INTO crew_payouts (payee, total, created_at) VALUES (?, ?, ?) RETURNING id`, group.payee, group.total, s.timestamp()).Scan(&id); err != nil {
		return fmt.Errorf("insert crew payout: %w", err)
	}
	return insertPayoutExpenses(ctx, tx, id, group.expenses)
}

func insertPayoutExpenses(ctx context.Context, tx *Tx, id int64, expenses map[int64]int64) error {
	for _, expenseID := range slices.Sorted(maps.Keys(expenses)) {
		if _, err := tx.ExecContext(ctx, `INSERT INTO crew_payout_expenses (expense_id, payout_id, amount) VALUES (?, ?, ?)`, expenseID, id, expenses[expenseID]); err != nil {
			return fmt.Errorf("insert payout expense: %w", err)
		}
	}
	return nil
}

type payoutLine struct {
	expenseID     int64
	caseID        int64
	trade         string
	payee         string
	agreed        int64
	amount        int64
	paid          bool
	paidOn        string
	expectedPayOn string
	keptPayOn     string
}

type lockedPayout struct {
	payee  string
	total  int64
	paidOn string
	paid   bool
	lines  []payoutLine
}

func lockPayout(ctx context.Context, tx *Tx, id int64) (lockedPayout, error) {
	var payout lockedPayout
	if err := tx.QueryRowContext(ctx, `SELECT payee, total, COALESCE(paid_on, ''), paid_at IS NOT NULL FROM crew_payouts WHERE id = ?`, id).
		Scan(&payout.payee, &payout.total, &payout.paidOn, &payout.paid); err != nil {
		return payout, notFoundIfNoRows(err)
	}
	err := eachRow(ctx, tx, "payout expenses",
		`SELECT e.id, e.case_id, e.trade, e.payee, x.amount, e.amount, e.paid = 1, COALESCE(e.paid_on, ''), COALESCE(e.expected_pay_on, ''), x.expected_pay_on
		 FROM crew_payout_expenses x JOIN case_expenses e ON e.id = x.expense_id WHERE x.payout_id = ? ORDER BY e.id FOR UPDATE OF e`, []any{id},
		func(row rowScanner) error {
			var line payoutLine
			err := row.Scan(&line.expenseID, &line.caseID, &line.trade, &line.payee, &line.agreed, &line.amount, &line.paid, &line.paidOn, &line.expectedPayOn, &line.keptPayOn)
			payout.lines = append(payout.lines, line)
			return err
		})
	return payout, err
}

func (line payoutLine) personKey(book domain.PayeeBook) string {
	return book.PersonKeyAt(line.payee, line.place())
}

func (line payoutLine) place() domain.WorkPlace {
	return domain.WorkPlace{CaseID: line.caseID, Trade: line.trade}
}

func (payout lockedPayout) person(book domain.PayeeBook) string {
	places := make([]domain.WorkPlace, len(payout.lines))
	for i, line := range payout.lines {
		places[i] = line.place()
	}
	return payeeOfPayout(book, payout.payee, places)
}

func (payout lockedPayout) isWhole() bool {
	var total int64
	for _, line := range payout.lines {
		total += line.agreed
	}
	return total == payout.total
}

func (payout lockedPayout) checkPayable(book domain.PayeeBook) error {
	person := payout.person(book)
	for _, line := range payout.lines {
		if line.paid {
			return fmt.Errorf("%w: an expense of this payout is already paid", ErrWrongState)
		}
		if line.amount != line.agreed || line.personKey(book) != person {
			return fmt.Errorf("%w: an expense of this payout was changed", ErrWrongState)
		}
	}
	if !payout.isWhole() {
		return fmt.Errorf("%w: an expense of this payout was deleted", ErrWrongState)
	}
	return nil
}

func (s *Store) PayPayout(ctx context.Context, id int64, input PayoutPaidInput) error {
	paidOn, err := MarkExpensesPaidInput{PaidOn: input.PaidOn}.paidOn(s.today())
	if err != nil {
		return err
	}
	book, err := s.crewPayeeBook(ctx)
	if err != nil {
		return err
	}
	return s.changePayouts(ctx, func(tx *Tx) error {
		payout, err := lockPayout(ctx, tx, id)
		if err != nil || payout.paid {
			return err
		}
		if err := payout.checkPayable(book); err != nil {
			return err
		}
		now := s.timestamp()
		if err := payTogether(ctx, tx, payout.lines, paidOn, now); err != nil {
			return err
		}
		paid := []int64{}
		for _, line := range payout.lines {
			paid = append(paid, line.expenseID)
			if _, err := tx.ExecContext(ctx, `UPDATE crew_payout_expenses SET expected_pay_on = ? WHERE expense_id = ?`, line.expectedPayOn, line.expenseID); err != nil {
				return fmt.Errorf("keep expected pay date: %w", err)
			}
		}
		expectPayNotices(tx, paid, input.ByCash)
		if _, err := tx.ExecContext(ctx, `UPDATE crew_payouts SET paid_on = ?, paid_at = ?, by_cash = ? WHERE id = ?`, paidOn, now, input.ByCash, id); err != nil {
			return fmt.Errorf("mark crew payout paid: %w", err)
		}
		return nil
	})
}

func (s *Store) UndoPayout(ctx context.Context, id int64) error {
	return s.changePayouts(ctx, func(tx *Tx) error {
		payout, err := lockPayout(ctx, tx, id)
		if err != nil || !payout.paid {
			return err
		}
		if err := payout.unpay(ctx, tx, s.timestamp()); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_payouts SET paid_on = NULL, paid_at = NULL, told_at = NULL, by_cash = FALSE WHERE id = ?`, id); err != nil {
			return fmt.Errorf("undo crew payout: %w", err)
		}
		return nil
	})
}

func (s *Store) RefreshPayout(ctx context.Context, id int64) error {
	book, err := s.crewPayeeBook(ctx)
	if err != nil {
		return err
	}
	return s.changePayouts(ctx, func(tx *Tx) error {
		payout, err := lockPayout(ctx, tx, id)
		if err != nil || payout.paid {
			return err
		}
		person := payout.person(book)
		current := payoutGroup{payee: payout.payee, expenses: map[int64]int64{}}
		for _, line := range payout.lines {
			if !line.paid && line.personKey(book) == person {
				current.add(line.expenseID, line.amount)
			}
		}
		if len(current.expenses) == 0 {
			return dropWaitingPayout(ctx, tx, id)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM crew_payout_expenses WHERE payout_id = ?`, id); err != nil {
			return fmt.Errorf("clear payout expenses: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_payouts SET total = ? WHERE id = ?`, current.total, id); err != nil {
			return fmt.Errorf("refresh crew payout: %w", err)
		}
		return insertPayoutExpenses(ctx, tx, id, current.expenses)
	})
}

func dropWaitingPayout(ctx context.Context, tx *Tx, id int64) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM crew_payouts WHERE id = ? AND paid_at IS NULL`, id); err != nil {
		return fmt.Errorf("drop crew payout: %w", err)
	}
	return nil
}

func (s *Store) DropPayout(ctx context.Context, id int64) error {
	return s.changePayouts(ctx, func(tx *Tx) error { return dropWaitingPayout(ctx, tx, id) })
}

func (s *Store) TellPayout(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		tx.later(`UPDATE crew_payouts SET told_at = COALESCE(told_at, ?) WHERE id = ? AND paid_at IS NOT NULL`, now, id)
		settlePayNoticesOfPayouts(tx, []int64{id}, now)
		return nil
	})
}

func (s *Store) FinishPayouts(ctx context.Context, input PayoutsFinishInput) error {
	ids := nonNilIDs(input.IDs)
	return s.inTx(ctx, func(tx *Tx) error {
		if input.NoNotice {
			settlePayNoticesOfPayouts(tx, ids, s.timestamp())
		}
		tx.later(`DELETE FROM crew_payouts WHERE paid_at IS NOT NULL AND id = ANY(?)`, ids)
		return nil
	})
}
