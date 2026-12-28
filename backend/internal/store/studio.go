package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"unicode/utf8"
)

type Studio struct {
	Name        string `json:"name"`
	Phone       string `json:"phone"`
	LineID      string `json:"lineId"`
	TaxID       string `json:"taxId"`
	Address     string `json:"address"`
	BankName    string `json:"bankName"`
	BankAccount string `json:"bankAccount"`
	AccountName string `json:"accountName"`

	TargetMarginPercent int  `json:"targetMarginPercent"`
	IssuesInvoices      bool `json:"issuesInvoices"`
	QuoteValidDays      int  `json:"quoteValidDays"`

	Color string `json:"color"`

	MessageStyle MessageStyle `json:"messageStyle,omitzero"`
}

const (
	DefaultTargetMarginPercent = 20
	maxTargetMarginPercent     = 80
	DefaultQuoteValidDays      = 30
	minQuoteValidDays          = 7
	maxQuoteValidDays          = 90
)

func (s Studio) IsEmpty() bool {
	s = s.ForClients()
	return s == Studio{}
}

func (s Studio) ForClients() Studio {
	s.TargetMarginPercent = 0
	s.IssuesInvoices = false
	s.QuoteValidDays = 0
	s.Color = ""
	s.MessageStyle = MessageStyle{}
	return s
}

var studioLimits = []struct {
	label string
	max   int
	value func(*Studio) *string
}{
	{"name", 60, func(s *Studio) *string { return &s.Name }},
	{"phone", 30, func(s *Studio) *string { return &s.Phone }},
	{"line id", 40, func(s *Studio) *string { return &s.LineID }},
	{"tax id", 8, func(s *Studio) *string { return &s.TaxID }},
	{"address", 120, func(s *Studio) *string { return &s.Address }},
	{"bank name", 40, func(s *Studio) *string { return &s.BankName }},
	{"bank account", 30, func(s *Studio) *string { return &s.BankAccount }},
	{"account name", 40, func(s *Studio) *string { return &s.AccountName }},
}

func normalizeStudio(input Studio) (Studio, error) {
	for _, limit := range studioLimits {
		field := limit.value(&input)
		*field = strings.TrimSpace(*field)
		if utf8.RuneCountInString(*field) > limit.max {
			return Studio{}, fmt.Errorf("%w: %s is longer than %d characters", ErrInvalid, limit.label, limit.max)
		}
	}
	if input.TargetMarginPercent < 0 || input.TargetMarginPercent > maxTargetMarginPercent {
		return Studio{}, fmt.Errorf("%w: target margin must be between 0 and 80 percent", ErrInvalid)
	}
	if input.QuoteValidDays == 0 {
		input.QuoteValidDays = DefaultQuoteValidDays
	}
	if input.QuoteValidDays < minQuoteValidDays || input.QuoteValidDays > maxQuoteValidDays {
		return Studio{}, fmt.Errorf("%w: quote valid days must be between 7 and 90", ErrInvalid)
	}
	if input.TaxID != "" && !isTaxID(input.TaxID) {
		return Studio{}, fmt.Errorf("%w: tax id must be 8 digits", ErrInvalid)
	}
	input.Color = strings.ToLower(strings.TrimSpace(input.Color))
	if input.Color != "" && !studioColorPattern.MatchString(input.Color) {
		return Studio{}, fmt.Errorf("%w: studio color must be a six digit hex", ErrInvalid)
	}
	var err error
	input.MessageStyle, err = normalizeMessageStyle(input.MessageStyle)
	return input, err
}

var studioColorPattern = regexp.MustCompile(`^#[0-9a-f]{6}$`)

func isTaxID(value string) bool {
	if len(value) != 8 {
		return false
	}
	for _, r := range value {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

type studioRows interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

type studioWrites interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

const selectStudio = `SELECT name, phone, line_id, tax_id, address, bank_name, bank_account, account_name, target_margin_percent, issues_invoices, quote_valid_days, brand_color, message_style
		 FROM studio_profile WHERE id = 1`

func readStudio(ctx context.Context, rows studioRows, query string) (Studio, error) {
	var studio Studio
	err := rows.QueryRowContext(ctx, query).
		Scan(&studio.Name, &studio.Phone, &studio.LineID, &studio.TaxID, &studio.Address,
			&studio.BankName, &studio.BankAccount, &studio.AccountName, &studio.TargetMarginPercent, &studio.IssuesInvoices, &studio.QuoteValidDays, &studio.Color, &studio.MessageStyle)
	if errors.Is(err, sql.ErrNoRows) {
		return Studio{TargetMarginPercent: DefaultTargetMarginPercent, QuoteValidDays: DefaultQuoteValidDays}, nil
	}
	if err != nil {
		return Studio{}, fmt.Errorf("get studio: %w", err)
	}
	return studio, nil
}

func (s *Store) GetStudio(ctx context.Context) (Studio, error) {
	return readStudio(ctx, s.db, selectStudio)
}

func (s *Store) SaveStudio(ctx context.Context, input Studio) (Studio, error) {
	return s.writeStudio(ctx, s.db, input)
}

func (s *Store) writeStudio(ctx context.Context, writes studioWrites, input Studio) (Studio, error) {
	studio, err := normalizeStudio(input)
	if err != nil {
		return Studio{}, err
	}
	_, err = writes.ExecContext(ctx,
		`INSERT INTO studio_profile (id, name, phone, line_id, tax_id, address, bank_name, bank_account, account_name, target_margin_percent, issues_invoices, quote_valid_days, brand_color, message_style, updated_at)
		 VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone, line_id = EXCLUDED.line_id,
		   tax_id = EXCLUDED.tax_id, address = EXCLUDED.address, bank_name = EXCLUDED.bank_name,
		   bank_account = EXCLUDED.bank_account, account_name = EXCLUDED.account_name,
		   target_margin_percent = EXCLUDED.target_margin_percent, issues_invoices = EXCLUDED.issues_invoices,
		   quote_valid_days = EXCLUDED.quote_valid_days, brand_color = EXCLUDED.brand_color, message_style = EXCLUDED.message_style, updated_at = EXCLUDED.updated_at`,
		studio.Name, studio.Phone, studio.LineID, studio.TaxID, studio.Address,
		studio.BankName, studio.BankAccount, studio.AccountName, studio.TargetMarginPercent, studio.IssuesInvoices, studio.QuoteValidDays, studio.Color, studio.MessageStyle, s.timestamp())
	if err != nil {
		return Studio{}, fmt.Errorf("save studio: %w", err)
	}
	return studio, nil
}

type StudioPatch struct {
	Name        *string `json:"name"`
	Phone       *string `json:"phone"`
	LineID      *string `json:"lineId"`
	TaxID       *string `json:"taxId"`
	Address     *string `json:"address"`
	BankName    *string `json:"bankName"`
	BankAccount *string `json:"bankAccount"`
	AccountName *string `json:"accountName"`

	TargetMarginPercent *int  `json:"targetMarginPercent"`
	IssuesInvoices      *bool `json:"issuesInvoices"`
	QuoteValidDays      *int  `json:"quoteValidDays"`

	Color *string `json:"color"`

	MessageStyle *MessageStyle `json:"messageStyle"`
}

func replaceIfGiven[T any](field *T, given *T) {
	if given != nil {
		*field = *given
	}
}

func (p StudioPatch) applyTo(studio Studio) Studio {
	replaceIfGiven(&studio.Name, p.Name)
	replaceIfGiven(&studio.Phone, p.Phone)
	replaceIfGiven(&studio.LineID, p.LineID)
	replaceIfGiven(&studio.TaxID, p.TaxID)
	replaceIfGiven(&studio.Address, p.Address)
	replaceIfGiven(&studio.BankName, p.BankName)
	replaceIfGiven(&studio.BankAccount, p.BankAccount)
	replaceIfGiven(&studio.AccountName, p.AccountName)
	replaceIfGiven(&studio.TargetMarginPercent, p.TargetMarginPercent)
	replaceIfGiven(&studio.IssuesInvoices, p.IssuesInvoices)
	replaceIfGiven(&studio.QuoteValidDays, p.QuoteValidDays)
	replaceIfGiven(&studio.Color, p.Color)
	replaceIfGiven(&studio.MessageStyle, p.MessageStyle)
	return studio
}

func (s *Store) UpdateStudio(ctx context.Context, patch StudioPatch) (Studio, error) {
	var studio Studio
	err := s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, `INSERT INTO studio_profile (id, updated_at) VALUES (1, ?) ON CONFLICT (id) DO NOTHING`, s.timestamp()); err != nil {
			return fmt.Errorf("create studio: %w", err)
		}
		current, err := readStudio(ctx, tx, selectStudio+` FOR UPDATE`)
		if err != nil {
			return err
		}
		studio, err = s.writeStudio(ctx, tx, patch.applyTo(current))
		return err
	})
	if err != nil {
		return Studio{}, err
	}
	return studio, nil
}

func (s *Store) StudioColor(ctx context.Context) (string, error) {
	var color string
	err := s.db.QueryRowContext(ctx, `SELECT brand_color FROM studio_profile WHERE id = 1`).Scan(&color)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("get studio color: %w", err)
	}
	return color, nil
}

func (s Studio) WithoutBankAccount() Studio {
	s.BankName, s.BankAccount, s.AccountName = "", "", ""
	return s
}

func quoteValidDays(ctx context.Context, db studioRows) (int, error) {
	var days int
	err := db.QueryRowContext(ctx, `SELECT quote_valid_days FROM studio_profile WHERE id = 1`).Scan(&days)
	if errors.Is(err, sql.ErrNoRows) {
		return DefaultQuoteValidDays, nil
	}
	if err != nil {
		return 0, fmt.Errorf("read quote valid days: %w", err)
	}
	return days, nil
}
