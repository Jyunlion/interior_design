package store

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"strings"
	"time"
)

type SignatureKind string

const (
	SignQuote       SignatureKind = "quote"
	SignChangeOrder SignatureKind = "change_order"
	SignAcceptance  SignatureKind = "acceptance"
	SignSettlement  SignatureKind = "settlement"
	SignDrawing     SignatureKind = "drawing"
	SignHandover    SignatureKind = "handover"

	SignDesignAgreement SignatureKind = "design_agreement"

	SignConstructionContract SignatureKind = "construction_contract"
)

const (
	signaturePrefix   = "data:image/png;base64,"
	maxSignatureBytes = 200 * 1024
)

var pngMagic = []byte("\x89PNG\r\n\x1a\n")

type Signature struct {
	Kind     SignatureKind `json:"kind"`
	TargetID int64         `json:"targetId"`
	Image    string        `json:"image"`
	SignedAt time.Time     `json:"signedAt"`
}

func validateSignature(image string) error {
	if image == "" {
		return nil
	}
	encoded, ok := strings.CutPrefix(image, signaturePrefix)
	if !ok {
		return fmt.Errorf("%w: signature must be a PNG data URL", ErrInvalid)
	}
	if base64.StdEncoding.DecodedLen(len(encoded)) > maxSignatureBytes {
		return fmt.Errorf("%w: signature is too large", ErrInvalid)
	}
	decoded, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil || !bytes.HasPrefix(decoded, pngMagic) {
		return fmt.Errorf("%w: signature must be a PNG data URL", ErrInvalid)
	}
	return nil
}

func saveSignature(ctx context.Context, tx *Tx, kind SignatureKind, targetID, caseID int64, image, now string) error {
	if image == "" {
		return nil
	}
	_, err := tx.ExecContext(ctx,
		`INSERT INTO signatures (kind, target_id, case_id, image, signed_at) VALUES (?, ?, ?, ?, ?)`,
		kind, targetID, caseID, image, now)
	if err != nil {
		return fmt.Errorf("save signature: %w", err)
	}
	return nil
}

func signedExpr(kind SignatureKind, table string) string {
	return fmt.Sprintf(`EXISTS (SELECT 1 FROM signatures WHERE signatures.kind = '%s' AND signatures.target_id = %s.id)`, kind, table)
}

func (s *Store) GetSignature(ctx context.Context, kind SignatureKind, targetID int64) (Signature, error) {
	signature := Signature{Kind: kind, TargetID: targetID}
	var signedAt string
	err := s.db.QueryRowContext(ctx, `SELECT image, signed_at FROM signatures WHERE kind = ? AND target_id = ?`, kind, targetID).
		Scan(&signature.Image, &signedAt)
	if err != nil {
		return Signature{}, notFoundIfNoRows(err)
	}
	signature.SignedAt = mustParseTime(signedAt)
	return signature, nil
}

func (s *Store) ListCaseSignatures(ctx context.Context, caseID int64) ([]Signature, error) {
	signatures, err := s.listCaseSignatures(ctx, oneCase(caseID))
	return signatures.of(caseID), err
}

func (s *Store) listCaseSignatures(ctx context.Context, scope caseScope) (byCase[Signature], error) {
	where, args := scope.filter("case_id")
	rows, err := s.db.QueryContext(ctx,
		`SELECT case_id, kind, target_id, image, signed_at FROM signatures WHERE `+where+` ORDER BY signed_at, kind, target_id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list signatures: %w", err)
	}
	defer func() { _ = rows.Close() }()
	signatures := byCase[Signature]{}
	for rows.Next() {
		var caseID int64
		var signature Signature
		var signedAt string
		if err := rows.Scan(&caseID, &signature.Kind, &signature.TargetID, &signature.Image, &signedAt); err != nil {
			return nil, fmt.Errorf("scan signature: %w", err)
		}
		signature.SignedAt = mustParseTime(signedAt)
		signatures.add(caseID, signature)
	}
	return signatures, rows.Err()
}

func (s Signature) PNG() []byte {
	decoded, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(s.Image, signaturePrefix))
	if err != nil {
		return nil
	}
	return decoded
}
