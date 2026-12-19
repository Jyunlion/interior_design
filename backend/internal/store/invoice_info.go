package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type InvoiceBuyerType string

const (
	InvoiceBuyerNone     InvoiceBuyerType = ""
	InvoiceBuyerPersonal InvoiceBuyerType = "personal"
	InvoiceBuyerCompany  InvoiceBuyerType = "company"
)

type InvoiceInfoSource string

const (
	InvoiceInfoByDesigner InvoiceInfoSource = "designer"
	InvoiceInfoByClient   InvoiceInfoSource = "client"
)

const (
	maxInvoiceBuyerNameRunes    = 60
	maxInvoicePersonNameRunes   = 30
	invoiceInfoColumns          = `invoice_buyer_type, invoice_buyer_name, invoice_tax_id, invoice_carrier, invoice_source, invoice_updated_at`
	qualifiedInvoiceInfoColumns = `c.invoice_buyer_type, c.invoice_buyer_name, c.invoice_tax_id, c.invoice_carrier, c.invoice_source, c.invoice_updated_at`
)

type InvoiceInfoInput struct {
	BuyerType InvoiceBuyerType `json:"buyerType"`
	BuyerName string           `json:"buyerName"`
	TaxID     string           `json:"taxId"`
	Carrier   string           `json:"carrier"`
}

type InvoiceInfo struct {
	InvoiceInfoInput
	Source    InvoiceInfoSource `json:"source"`
	UpdatedAt *time.Time        `json:"updatedAt"`
}

func (info InvoiceInfo) ForClient() InvoiceInfoInput {
	return info.InvoiceInfoInput
}

func (input InvoiceInfoInput) normalized() (InvoiceInfoInput, error) {
	input.BuyerName = strings.TrimSpace(input.BuyerName)
	input.TaxID = strings.TrimSpace(input.TaxID)
	input.Carrier = strings.ToUpper(strings.TrimSpace(input.Carrier))
	switch input.BuyerType {
	case InvoiceBuyerNone:
		return InvoiceInfoInput{}, nil
	case InvoiceBuyerCompany:
		input.Carrier = ""
		if input.BuyerName == "" {
			return input, fmt.Errorf("%w: company invoice needs a buyer name", ErrInvalid)
		}
		if utf8.RuneCountInString(input.BuyerName) > maxInvoiceBuyerNameRunes {
			return input, fmt.Errorf("%w: buyer name must be at most 60 characters", ErrInvalid)
		}
		if !domain.ValidBusinessID(input.TaxID) {
			return input, fmt.Errorf("%w: tax id is not a valid business id", ErrInvalid)
		}
	case InvoiceBuyerPersonal:
		input.TaxID = ""
		if utf8.RuneCountInString(input.BuyerName) > maxInvoicePersonNameRunes {
			return input, fmt.Errorf("%w: buyer name must be at most 30 characters", ErrInvalid)
		}
		if input.Carrier != "" && !domain.ValidMobileBarcode(input.Carrier) {
			return input, fmt.Errorf("%w: carrier must be a mobile barcode like /ABC1234", ErrInvalid)
		}
	default:
		return input, fmt.Errorf("%w: unknown invoice buyer type", ErrInvalid)
	}
	return input, nil
}

type invoiceInfoScan struct {
	info      InvoiceInfo
	updatedAt sql.NullString
}

func (scan *invoiceInfoScan) targets() []any {
	return []any{&scan.info.BuyerType, &scan.info.BuyerName, &scan.info.TaxID, &scan.info.Carrier, &scan.info.Source, &scan.updatedAt}
}

func (scan *invoiceInfoScan) result() *InvoiceInfo {
	if scan.info.BuyerType == InvoiceBuyerNone {
		return nil
	}
	info := scan.info
	info.UpdatedAt = parseTime(scan.updatedAt)
	return &info
}

func (s *Store) SetCaseInvoiceInfo(ctx context.Context, caseID int64, input InvoiceInfoInput, source InvoiceInfoSource) (Case, error) {
	input, err := input.normalized()
	if err != nil {
		return Case{}, err
	}
	var updatedAt any
	if input.BuyerType == InvoiceBuyerNone {
		source = ""
	} else {
		updatedAt = s.timestamp()
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE cases SET invoice_buyer_type = ?, invoice_buyer_name = ?, invoice_tax_id = ?, invoice_carrier = ?, invoice_source = ?, invoice_updated_at = ? WHERE id = ?`,
		input.BuyerType, input.BuyerName, input.TaxID, input.Carrier, source, updatedAt, caseID)
	if err != nil {
		return Case{}, fmt.Errorf("set case invoice info: %w", err)
	}
	if affected, err := result.RowsAffected(); err == nil && affected == 0 {
		return Case{}, ErrNotFound
	}
	return s.GetCase(ctx, caseID)
}
