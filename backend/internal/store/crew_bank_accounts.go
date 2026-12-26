package store

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxBankNameRunes      = 30
	maxAccountHolderRunes = 40
)

type CrewBankAccount struct {
	BankCode  string `json:"bankCode"`
	BankName  string `json:"bankName"`
	AccountNo string `json:"accountNo"`
	Holder    string `json:"holder"`
}

func (account CrewBankAccount) normalized() (CrewBankAccount, error) {
	account.BankName = strings.TrimSpace(account.BankName)
	account.Holder = strings.TrimSpace(account.Holder)
	if utf8.RuneCountInString(account.BankName) > maxBankNameRunes || utf8.RuneCountInString(account.Holder) > maxAccountHolderRunes {
		return account, fmt.Errorf("%w: bank name or account holder is too long", ErrInvalid)
	}
	var ok bool
	if account.BankCode, ok = domain.BankCode(account.BankCode); !ok {
		return account, fmt.Errorf("%w: a bank code has 3 digits", ErrInvalid)
	}
	if account.AccountNo, ok = domain.BankAccountDigits(account.AccountNo); !ok {
		return account, fmt.Errorf("%w: a bank account has 6 to 16 digits", ErrInvalid)
	}
	return account, nil
}

func (s *Store) SetCrewBankAccount(ctx context.Context, contactID int64, account CrewBankAccount) (CrewBankAccount, error) {
	account, err := account.normalized()
	if err != nil {
		return account, err
	}
	result, err := s.db.ExecContext(ctx,
		`INSERT INTO crew_bank_accounts (crew_contact_id, bank_code, bank_name, account_no, account_holder, updated_at)
		 SELECT id, ?, ?, ?, ?, ? FROM crew_contacts WHERE id = ?
		 ON CONFLICT (crew_contact_id) DO UPDATE SET bank_code = EXCLUDED.bank_code, bank_name = EXCLUDED.bank_name,
		   account_no = EXCLUDED.account_no, account_holder = EXCLUDED.account_holder, updated_at = EXCLUDED.updated_at`,
		account.BankCode, account.BankName, account.AccountNo, account.Holder, s.timestamp(), contactID)
	if err != nil {
		return account, fmt.Errorf("set crew bank account: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return account, ErrNotFound
	}
	return account, nil
}

func (s *Store) DeleteCrewBankAccount(ctx context.Context, contactID int64) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM crew_bank_accounts WHERE crew_contact_id = ?`, contactID); err != nil {
		return fmt.Errorf("delete crew bank account: %w", err)
	}
	return nil
}

func (s *Store) crewBankAccount(ctx context.Context, contactID int64) (*CrewBankAccount, error) {
	accounts, err := s.crewBankAccountsWhere(ctx, `crew_contact_id = ?`, contactID)
	return accounts[contactID], err
}

func (s *Store) crewBankAccounts(ctx context.Context) (map[int64]*CrewBankAccount, error) {
	return s.crewBankAccountsWhere(ctx, `TRUE`)
}

func (s *Store) crewBankAccountsWhere(ctx context.Context, where string, args ...any) (map[int64]*CrewBankAccount, error) {
	accounts := map[int64]*CrewBankAccount{}
	err := eachRow(ctx, s.db, "crew bank accounts", `SELECT crew_contact_id, bank_code, bank_name, account_no, account_holder FROM crew_bank_accounts WHERE `+where, args,
		func(row rowScanner) error {
			var contactID int64
			var account CrewBankAccount
			if err := row.Scan(&contactID, &account.BankCode, &account.BankName, &account.AccountNo, &account.Holder); err != nil {
				return err
			}
			accounts[contactID] = &account
			return nil
		})
	return accounts, err
}
