package store

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxCrewPriceRequests      = 30
	maxCrewPriceLines         = 60
	maxCrewsPerPriceRequest   = 10
	maxCrewPriceTradeRunes    = 40
	maxCrewPriceLocationRunes = 40
	maxCrewPriceNoteRunes     = 300
	maxCrewPriceNameRunes     = 200
	maxCrewPriceUnitRunes     = 20
	maxCrewPriceSpecRunes     = 500
	maxCrewPriceRemarkRunes   = 300
	maxCrewPriceAmount        = 100_000_000
	maxCrewPriceQuantityMilli = 1_000_000_000
)

type CrewPriceLineInput struct {
	Name          string `json:"name"`
	Spec          string `json:"spec"`
	Space         string `json:"space"`
	Unit          string `json:"unit"`
	QuantityMilli int64  `json:"quantityMilli"`
	SelectionID   int64  `json:"selectionId"`
}

type CrewPriceAskInput struct {
	Trade          string               `json:"trade"`
	Location       string               `json:"location"`
	Note           string               `json:"note"`
	Lines          []CrewPriceLineInput `json:"lines"`
	CrewContactIDs []int64              `json:"crewContactIds"`
}

type CrewPriceCrewsInput struct {
	CrewContactIDs []int64 `json:"crewContactIds"`
}

type CrewPriceQuantity struct {
	ID            int    `json:"id"`
	Unit          string `json:"unit"`
	QuantityMilli int64  `json:"quantityMilli"`
	SelectionID   *int64 `json:"selectionId"`
}

type CrewPriceQuantitiesInput struct {
	Lines []CrewPriceQuantity `json:"lines"`
}

type CrewPriceSeen struct {
	ID       int64 `json:"id"`
	Revision int   `json:"revision"`
}

type CrewPriceSeenInput struct {
	Quotes []CrewPriceSeen `json:"quotes"`
}

type CrewPriceUseInput struct {
	Revision int  `json:"revision"`
	Used     bool `json:"used"`
}

type CrewLinePriceInput struct {
	LineID    int   `json:"lineId"`
	UnitPrice int64 `json:"unitPrice"`
	Declined  bool  `json:"declined"`
}

type CrewPriceReplyInput struct {
	Mode          domain.CrewPriceMode `json:"mode"`
	Lines         []CrewLinePriceInput `json:"lines"`
	LumpSum       int64                `json:"lumpSum"`
	WithMaterials *bool                `json:"withMaterials"`
	ValidUntil    string               `json:"validUntil"`
	Remark        string               `json:"remark"`
	Submit        bool                 `json:"submit"`
	Seen          []string             `json:"seen"`
}

type CrewPriceQuote struct {
	ID               int64                   `json:"id"`
	CrewContactID    int64                   `json:"crewContactId"`
	CrewName         string                  `json:"crewName"`
	ShareToken       string                  `json:"shareToken"`
	SentAt           *time.Time              `json:"sentAt"`
	OpenedAt         *time.Time              `json:"openedAt"`
	SubmittedAt      *time.Time              `json:"submittedAt"`
	Revision         int                     `json:"revision"`
	Unseen           bool                    `json:"unseen"`
	Used             bool                    `json:"used"`
	ChangedAfterUse  bool                    `json:"changedAfterUse"`
	UsedTotal        int64                   `json:"usedTotal"`
	Answer           *domain.CrewPriceAnswer `json:"answer"`
	Result           *domain.CrewPriceResult `json:"result"`
	Pasted           bool                    `json:"pasted,omitempty"`
	SourceText       string                  `json:"sourceText,omitempty"`
	answer           string
	requestID        int64
	seenRev, usedRev int
}

type CrewPriceRequest struct {
	ID        int64                  `json:"id"`
	Trade     string                 `json:"trade"`
	Location  string                 `json:"location"`
	Note      string                 `json:"note"`
	Lines     []domain.CrewPriceLine `json:"lines"`
	Quotes    []CrewPriceQuote       `json:"quotes"`
	CreatedAt time.Time              `json:"createdAt"`
}

type CaseCrewPrices struct {
	Location  string              `json:"location"`
	Requests  []CrewPriceRequest  `json:"requests"`
	Materials []CrewPriceMaterial `json:"materials"`
}

type CrewPriceSheet struct {
	Trade       string                  `json:"trade"`
	CrewName    string                  `json:"crewName"`
	Location    string                  `json:"location"`
	Note        string                  `json:"note"`
	Lines       []domain.CrewPriceLine  `json:"lines"`
	Answer      *domain.CrewPriceAnswer `json:"answer"`
	Unsent      bool                    `json:"unsent"`
	SubmittedAt *time.Time              `json:"submittedAt"`
	Used        bool                    `json:"used"`

	Fingerprint string `json:"-"`
}

func normalizedPriceLines(inputs []CrewPriceLineInput, materials []CrewPriceMaterial) ([]domain.CrewPriceLine, error) {
	if len(inputs) == 0 || len(inputs) > maxCrewPriceLines {
		return nil, fmt.Errorf("%w: ask a price for 1 to 60 lines", ErrInvalid)
	}
	lines := make([]domain.CrewPriceLine, 0, len(inputs))
	for index, input := range inputs {
		line := domain.CrewPriceLine{ID: index + 1, Name: strings.TrimSpace(input.Name), Spec: strings.TrimSpace(input.Spec), Space: domain.ItemSpace(input.Space),
			Unit: strings.TrimSpace(input.Unit), QuantityMilli: input.QuantityMilli}
		if line.Name == "" || tooLong(line.Name, maxCrewPriceNameRunes) || tooLong(line.Spec, maxCrewPriceSpecRunes) || tooLong(line.Space, maxListSpaceRunes) {
			return nil, fmt.Errorf("%w: a price line needs a name of reasonable length", ErrInvalid)
		}
		if err := checkPriceQuantity(line.Unit, line.QuantityMilli); err != nil {
			return nil, err
		}
		if err := setPriceMaterial(&line, input.SelectionID, materials); err != nil {
			return nil, err
		}
		line.AskedUnit, line.AskedQuantityMilli, line.AskedMaterial = line.Unit, line.QuantityMilli, line.Material
		lines = append(lines, line)
	}
	return lines, nil
}

func setPriceMaterial(line *domain.CrewPriceLine, selectionID int64, materials []CrewPriceMaterial) error {
	text, chosen := priceMaterialText(materials, selectionID)
	if !chosen {
		return fmt.Errorf("%w: the client has not chosen this material", ErrInvalid)
	}
	line.SelectionID, line.Material = selectionID, text
	return nil
}

func checkPriceQuantity(unit string, quantityMilli int64) error {
	if unit == "" || tooLong(unit, maxCrewPriceUnitRunes) || quantityMilli <= 0 || quantityMilli > maxCrewPriceQuantityMilli {
		return fmt.Errorf("%w: a price line needs a unit and a quantity", ErrInvalid)
	}
	return nil
}

func (input CrewPriceAskInput) normalized(c Case, materials []CrewPriceMaterial) (CrewPriceAskInput, []domain.CrewPriceLine, error) {
	input.Trade, input.Location, input.Note = strings.TrimSpace(input.Trade), strings.TrimSpace(input.Location), strings.TrimSpace(input.Note)
	if input.Trade == "" || tooLong(input.Trade, maxCrewPriceTradeRunes) {
		return input, nil, fmt.Errorf("%w: a price request needs a trade", ErrInvalid)
	}
	if tooLong(input.Location, maxCrewPriceLocationRunes) || tooLong(input.Note, maxCrewPriceNoteRunes) {
		return input, nil, fmt.Errorf("%w: price request text is too long", ErrInvalid)
	}
	lines, err := normalizedPriceLines(input.Lines, materials)
	if err != nil {
		return input, nil, err
	}
	shown := []string{input.Trade, input.Location, input.Note}
	for _, line := range lines {
		shown = append(shown, line.Name, line.Spec, line.Space)
	}
	if slices.ContainsFunc(shown, func(text string) bool {
		return domain.RevealsHome(text, c.Address, c.ClientName, c.ClientPhone)
	}) {
		return input, nil, fmt.Errorf("%w: a price request must not reveal the client", ErrInvalid)
	}
	return input, lines, nil
}

func encodeCrewPrice(value any) (string, error) {
	encoded, err := json.Marshal(value)
	if err != nil {
		return "", fmt.Errorf("encode crew price: %w", err)
	}
	return string(encoded), nil
}

func (s *Store) AskCrewPrices(ctx context.Context, caseID int64, input CrewPriceAskInput) error {
	c, err := s.GetCase(ctx, caseID)
	if err != nil {
		return err
	}
	materials, err := s.crewPriceMaterials(ctx, c)
	if err != nil {
		return err
	}
	input, lines, err := input.normalized(c, materials)
	if err != nil {
		return err
	}
	encoded, err := encodeCrewPrice(lines)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		requestID, err := s.insertPriceRequest(ctx, tx, caseID, input, encoded)
		if err != nil {
			return err
		}
		return s.addPriceCrews(ctx, tx, caseID, requestID, input.CrewContactIDs)
	})
}

func (s *Store) insertPriceRequest(ctx context.Context, tx *Tx, caseID int64, input CrewPriceAskInput, lines string) (int64, error) {
	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM crew_price_requests WHERE case_id = ?`, caseID).Scan(&count); err != nil {
		return 0, fmt.Errorf("count price requests: %w", err)
	}
	if count >= maxCrewPriceRequests {
		return 0, fmt.Errorf("%w: too many price requests", ErrInvalid)
	}
	var requestID int64
	if err := tx.QueryRowContext(ctx, `INSERT INTO crew_price_requests (case_id, trade, location, note, lines, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
		caseID, input.Trade, input.Location, input.Note, lines, s.timestamp()).Scan(&requestID); err != nil {
		return 0, fmt.Errorf("insert price request: %w", err)
	}
	return requestID, nil
}

func (s *Store) addPriceCrews(ctx context.Context, tx *Tx, caseID, requestID int64, contactIDs []int64) error {
	contactIDs = slices.Compact(slices.Sorted(slices.Values(contactIDs)))
	var asked int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM crew_price_quotes WHERE request_id = ?`, requestID).Scan(&asked); err != nil {
		return fmt.Errorf("count asked crews: %w", err)
	}
	if len(contactIDs) == 0 || asked+len(contactIDs) > maxCrewsPerPriceRequest {
		return fmt.Errorf("%w: ask 1 to 10 crews", ErrInvalid)
	}
	now := s.timestamp()
	for _, contactID := range contactIDs {
		var name string
		if err := tx.QueryRowContext(ctx, `SELECT name FROM crew_contacts WHERE id = ?`, contactID).Scan(&name); err != nil {
			return notFoundIfNoRows(err)
		}
		var quoteID int64
		err := tx.QueryRowContext(ctx, `INSERT INTO crew_price_quotes (case_id, request_id, crew_contact_id, crew_name, created_at) VALUES (?, ?, ?, ?, ?)
			ON CONFLICT (request_id, crew_contact_id) DO UPDATE SET crew_name = excluded.crew_name RETURNING id`, caseID, requestID, contactID, name, now).Scan(&quoteID)
		if err != nil {
			return fmt.Errorf("insert crew price quote: %w", err)
		}
		if _, err := ensureShareLink(ctx, tx, caseID, ShareCrewPrice, quoteID, now); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) inPriceRequest(ctx context.Context, id int64, change func(tx *Tx, caseID int64, lines []domain.CrewPriceLine) error) (int64, error) {
	var caseID int64
	err := s.inTx(ctx, func(tx *Tx) error {
		var encoded string
		if err := tx.QueryRowContext(ctx, `SELECT case_id, lines FROM crew_price_requests WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &encoded); err != nil {
			return notFoundIfNoRows(err)
		}
		lines, err := decodePriceLines(encoded)
		if err != nil {
			return err
		}
		return change(tx, caseID, lines)
	})
	return caseID, err
}

func (s *Store) AskMoreCrews(ctx context.Context, requestID int64, input CrewPriceCrewsInput) (int64, error) {
	return s.inPriceRequest(ctx, requestID, func(tx *Tx, caseID int64, _ []domain.CrewPriceLine) error {
		return s.addPriceCrews(ctx, tx, caseID, requestID, input.CrewContactIDs)
	})
}

func (s *Store) UpdatePriceQuantities(ctx context.Context, requestID int64, input CrewPriceQuantitiesInput) (int64, error) {
	materials, err := s.materialsOfPriceRequest(ctx, requestID)
	if err != nil {
		return 0, err
	}
	return s.inPriceRequest(ctx, requestID, func(tx *Tx, _ int64, lines []domain.CrewPriceLine) error {
		for _, changed := range input.Lines {
			index := slices.IndexFunc(lines, func(line domain.CrewPriceLine) bool { return line.ID == changed.ID })
			if index < 0 {
				return fmt.Errorf("%w: unknown price line", ErrInvalid)
			}
			unit := strings.TrimSpace(changed.Unit)
			if err := checkPriceQuantity(unit, changed.QuantityMilli); err != nil {
				return err
			}
			lines[index].Unit, lines[index].QuantityMilli = unit, changed.QuantityMilli
			if changed.SelectionID != nil {
				if err := setPriceMaterial(&lines[index], *changed.SelectionID, materials); err != nil {
					return err
				}
			}
		}
		encoded, err := encodeCrewPrice(lines)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_price_requests SET lines = ? WHERE id = ?`, encoded, requestID); err != nil {
			return fmt.Errorf("update price quantities: %w", err)
		}
		return nil
	})
}

func (s *Store) materialsOfPriceRequest(ctx context.Context, requestID int64) ([]CrewPriceMaterial, error) {
	var caseID int64
	if err := s.db.QueryRowContext(ctx, `SELECT case_id FROM crew_price_requests WHERE id = ?`, requestID).Scan(&caseID); err != nil {
		return nil, notFoundIfNoRows(err)
	}
	c, err := s.GetCase(ctx, caseID)
	if err != nil {
		return nil, err
	}
	return s.crewPriceMaterials(ctx, c)
}

func (s *Store) DeletePriceRequest(ctx context.Context, requestID int64) (int64, error) {
	return s.inPriceRequest(ctx, requestID, func(tx *Tx, _ int64, _ []domain.CrewPriceLine) error {
		if _, err := tx.ExecContext(ctx, `UPDATE share_links SET revoked_at = ? WHERE kind = ? AND revoked_at IS NULL
			AND target_id IN (SELECT id FROM crew_price_quotes WHERE request_id = ?)`, s.timestamp(), ShareCrewPrice, requestID); err != nil {
			return fmt.Errorf("revoke crew price links: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM crew_price_requests WHERE id = ?`, requestID); err != nil {
			return fmt.Errorf("delete price request: %w", err)
		}
		return nil
	})
}

func (s *Store) RenewCrewPriceLink(ctx context.Context, quoteID int64) (int64, error) {
	var caseID int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT case_id FROM crew_price_quotes WHERE id = ?`, quoteID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		_, err := ensureShareLink(ctx, tx, caseID, ShareCrewPrice, quoteID, s.timestamp())
		return err
	})
	return caseID, err
}

func (s *Store) MarkCrewPricesSeen(ctx context.Context, caseID int64, input CrewPriceSeenInput) error {
	for _, seen := range input.Quotes {
		if _, err := s.db.ExecContext(ctx, `UPDATE crew_price_quotes SET seen_revision = ? WHERE id = ? AND case_id = ? AND seen_revision < ? AND revision >= ?`,
			seen.Revision, seen.ID, caseID, seen.Revision, seen.Revision); err != nil {
			return fmt.Errorf("mark crew price seen: %w", err)
		}
	}
	return nil
}

func (s *Store) UseCrewPrice(ctx context.Context, quoteID int64, input CrewPriceUseInput) (int64, error) {
	var requestID int64
	if err := s.db.QueryRowContext(ctx, `SELECT request_id FROM crew_price_quotes WHERE id = ?`, quoteID).Scan(&requestID); err != nil {
		return 0, notFoundIfNoRows(err)
	}
	return s.inPriceRequest(ctx, requestID, func(tx *Tx, _ int64, lines []domain.CrewPriceLine) error {
		var revision int
		var encoded string
		if err := tx.QueryRowContext(ctx, `SELECT revision, answer FROM crew_price_quotes WHERE id = ? FOR UPDATE`, quoteID).Scan(&revision, &encoded); err != nil {
			return notFoundIfNoRows(err)
		}
		if !input.Used {
			_, err := tx.ExecContext(ctx, `UPDATE crew_price_quotes SET used_revision = 0, used_total = 0 WHERE id = ?`, quoteID)
			return err
		}
		if revision == 0 {
			return fmt.Errorf("%w: the crew has not answered yet", ErrWrongState)
		}
		if revision != input.Revision {
			return fmt.Errorf("%w: the crew price changed", ErrContentChanged)
		}
		answer, err := decodePriceAnswer(encoded)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_price_quotes SET used_revision = 0, used_total = 0 WHERE request_id = ? AND id <> ?`, requestID, quoteID); err != nil {
			return fmt.Errorf("clear used crew price: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_price_quotes SET used_revision = revision, seen_revision = revision, used_total = ? WHERE id = ?`,
			answer.PriceLines(lines).Total, quoteID); err != nil {
			return fmt.Errorf("use crew price: %w", err)
		}
		return nil
	})
}

func (s *Store) normalizedPriceReply(input CrewPriceReplyInput, lines []domain.CrewPriceLine) (domain.CrewPriceAnswer, error) {
	answer := domain.CrewPriceAnswer{Mode: input.Mode, LumpSum: input.LumpSum, WithMaterials: input.WithMaterials, ValidUntil: strings.TrimSpace(input.ValidUntil), Remark: strings.TrimSpace(input.Remark), Lines: []domain.CrewLinePrice{}}
	if answer.Mode != domain.CrewPricePerUnit && answer.Mode != domain.CrewPriceLumpSum {
		return answer, fmt.Errorf("%w: unknown crew price mode", ErrInvalid)
	}
	if tooLong(answer.Remark, maxCrewPriceRemarkRunes) {
		return answer, fmt.Errorf("%w: crew price remark is too long", ErrInvalid)
	}
	if answer.ValidUntil != "" {
		if _, err := time.Parse(time.DateOnly, answer.ValidUntil); err != nil {
			return answer, fmt.Errorf("%w: crew price valid-until must be YYYY-MM-DD", ErrInvalid)
		}
		if input.Submit && answer.ValidUntil < s.today() {
			return answer, fmt.Errorf("%w: crew price valid-until is in the past", ErrInvalid)
		}
	}
	if answer.LumpSum < 0 || answer.LumpSum > maxCrewPriceAmount {
		return answer, fmt.Errorf("%w: crew price is out of range", ErrInvalid)
	}
	replies := map[int]CrewLinePriceInput{}
	for _, reply := range input.Lines {
		if reply.UnitPrice < 0 || reply.UnitPrice > maxCrewPriceAmount {
			return answer, fmt.Errorf("%w: crew price is out of range", ErrInvalid)
		}
		if !slices.ContainsFunc(lines, func(line domain.CrewPriceLine) bool { return line.ID == reply.LineID }) {
			return answer, fmt.Errorf("%w: unknown price line", ErrInvalid)
		}
		replies[reply.LineID] = reply
	}
	covered := false
	for _, line := range lines {
		reply := replies[line.ID]
		if reply.Declined || answer.Mode == domain.CrewPriceLumpSum {
			reply.UnitPrice = 0
		}
		covered = covered || (!reply.Declined && (reply.UnitPrice > 0 || answer.Mode == domain.CrewPriceLumpSum))
		answer.Lines = append(answer.Lines, domain.CrewLinePrice{LineID: line.ID, UnitPrice: reply.UnitPrice, Declined: reply.Declined, PricedUnit: line.Unit, PricedQuantityMilli: line.QuantityMilli, PricedMaterial: line.Material})
	}
	if answer.Mode == domain.CrewPricePerUnit {
		answer.LumpSum = 0
	}
	if !input.Submit {
		return answer, nil
	}
	if answer.WithMaterials == nil {
		return answer, fmt.Errorf("%w: choose whether materials are included", ErrInvalid)
	}
	declinesAll := !slices.ContainsFunc(answer.Lines, func(line domain.CrewLinePrice) bool { return !line.Declined })
	if !declinesAll && (!covered || (answer.Mode == domain.CrewPriceLumpSum && answer.LumpSum == 0)) {
		return answer, fmt.Errorf("%w: fill in at least one crew price", ErrInvalid)
	}
	return answer, nil
}

func (s *Store) ReplyCrewPrice(ctx context.Context, link ShareLink, input CrewPriceReplyInput) error {
	return s.inTx(ctx, func(tx *Tx) error {
		var encoded string
		if err := tx.QueryRowContext(ctx, `SELECT r.lines FROM crew_price_requests r JOIN crew_price_quotes q ON q.request_id = r.id WHERE q.id = ? FOR UPDATE`, link.TargetID).Scan(&encoded); err != nil {
			return notFoundIfNoRows(err)
		}
		lines, err := decodePriceLines(encoded)
		if err != nil {
			return err
		}
		answer, err := s.normalizedPriceReply(input, lines)
		if err != nil {
			return err
		}
		stored, err := encodeCrewPrice(answer)
		if err != nil {
			return err
		}
		if !input.Submit {
			if _, err := tx.ExecContext(ctx, `UPDATE crew_price_quotes SET draft = ? WHERE id = ?`, stored, link.TargetID); err != nil {
				return fmt.Errorf("save crew price draft: %w", err)
			}
			return nil
		}
		if err := ensureSeen(input.Seen, priceFingerprint(lines), ""); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_price_quotes SET answer = ?, draft = '', submitted_at = ?, revision = revision + CASE WHEN answer = ? THEN 0 ELSE 1 END WHERE id = ?`,
			stored, s.timestamp(), stored, link.TargetID); err != nil {
			return fmt.Errorf("submit crew price: %w", err)
		}
		return nil
	})
}

func priceFingerprint(lines []domain.CrewPriceLine) string {
	hash := sha256.New()
	for _, line := range lines {
		_, _ = fmt.Fprintf(hash, "%d\x00%s\x00%d\x00", line.ID, line.Unit, line.QuantityMilli)
		if line.Material != "" {
			_, _ = fmt.Fprintf(hash, "%s\x00", line.Material)
		}
	}
	return hex.EncodeToString(hash.Sum(nil))
}

func decodePriceLines(encoded string) ([]domain.CrewPriceLine, error) {
	lines := []domain.CrewPriceLine{}
	if err := json.Unmarshal([]byte(encoded), &lines); err != nil {
		return nil, fmt.Errorf("decode price lines: %w", err)
	}
	return lines, nil
}

func decodePriceAnswer(encoded string) (*domain.CrewPriceAnswer, error) {
	if encoded == "" {
		return nil, nil
	}
	var answer domain.CrewPriceAnswer
	if err := json.Unmarshal([]byte(encoded), &answer); err != nil {
		return nil, fmt.Errorf("decode crew price answer: %w", err)
	}
	return &answer, nil
}

func (s *Store) CrewPriceSheet(ctx context.Context, quoteID int64) (CrewPriceSheet, error) {
	var sheet CrewPriceSheet
	var encodedLines, encodedAnswer, encodedDraft string
	var submittedAt sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT r.trade, r.location, r.note, r.lines, q.crew_name, q.answer, q.draft, q.submitted_at, q.used_revision > 0
		FROM crew_price_quotes q JOIN crew_price_requests r ON r.id = q.request_id WHERE q.id = ?`, quoteID).
		Scan(&sheet.Trade, &sheet.Location, &sheet.Note, &encodedLines, &sheet.CrewName, &encodedAnswer, &encodedDraft, &submittedAt, &sheet.Used)
	if err != nil {
		return CrewPriceSheet{}, notFoundIfNoRows(err)
	}
	sheet.SubmittedAt = parseTime(submittedAt)
	if sheet.Lines, err = decodePriceLines(encodedLines); err != nil {
		return CrewPriceSheet{}, err
	}
	sheet.Fingerprint = priceFingerprint(sheet.Lines)
	answered, err := decodePriceAnswer(encodedAnswer)
	if err != nil {
		return CrewPriceSheet{}, err
	}
	if answered != nil {
		showQuantitiesOf(sheet.Lines, answered)
	}
	for index := range sheet.Lines {
		sheet.Lines[index].SelectionID = 0
	}
	sheet.Answer = answered
	if encodedDraft != "" {
		sheet.Unsent = true
		sheet.Answer, err = decodePriceAnswer(encodedDraft)
	}
	return sheet, err
}

func showQuantitiesOf(lines []domain.CrewPriceLine, answer *domain.CrewPriceAnswer) {
	for index, line := range lines {
		for _, priced := range answer.Lines {
			if priced.LineID == line.ID {
				lines[index].AskedUnit, lines[index].AskedQuantityMilli = priced.PricedUnit, priced.PricedQuantityMilli
				lines[index].AskedMaterial = priced.PricedMaterial
			}
		}
	}
}

func (s *Store) CaseCrewPrices(ctx context.Context, caseID int64) (CaseCrewPrices, error) {
	var c Case
	var selections byCase[Selection]
	var requests byCase[CrewPriceRequest]
	err := s.Together(ctx,
		readOf(&c, caseID, s.GetCase),
		readInto(&selections, func(ctx context.Context) (byCase[Selection], error) {
			return s.listSelections(ctx, oneCase(caseID))
		}),
		readInto(&requests, func(ctx context.Context) (byCase[CrewPriceRequest], error) {
			return s.listCrewPrices(ctx, oneCase(caseID))
		}))
	if err != nil {
		return CaseCrewPrices{}, err
	}
	return CaseCrewPrices{Location: domain.PricingLocation(c.Address), Requests: requests.of(caseID), Materials: crewPriceMaterialsOf(selections.of(caseID), c)}, nil
}

func (s *Store) listCrewPrices(ctx context.Context, scope caseScope) (byCase[CrewPriceRequest], error) {
	where, args := scope.filter("q.case_id")
	quotes := map[int64][]CrewPriceQuote{}
	err := eachRow(ctx, s.db, "crew price quotes",
		`SELECT q.id, q.request_id, COALESCE(q.crew_contact_id, 0), q.crew_name, q.answer, q.submitted_at, q.revision, q.seen_revision, q.used_revision, q.used_total, q.source_text, q.pasted_revision,
			COALESCE(l.token, ''), l.sent_at, l.last_opened_at
		 FROM crew_price_quotes q LEFT JOIN share_links l ON l.kind = '`+string(ShareCrewPrice)+`' AND l.target_id = q.id AND l.case_id = q.case_id AND l.revoked_at IS NULL
		 WHERE `+where+` ORDER BY q.id`, args,
		func(row rowScanner) error {
			var quote CrewPriceQuote
			var submittedAt, sentAt, openedAt sql.NullString
			var pastedRevision int
			if err := row.Scan(&quote.ID, &quote.requestID, &quote.CrewContactID, &quote.CrewName, &quote.answer, &submittedAt, &quote.Revision, &quote.seenRev, &quote.usedRev, &quote.UsedTotal, &quote.SourceText, &pastedRevision,
				&quote.ShareToken, &sentAt, &openedAt); err != nil {
				return err
			}
			quote.SubmittedAt, quote.SentAt, quote.OpenedAt = parseTime(submittedAt), parseTime(sentAt), parseTime(openedAt)
			quote.Unseen = quote.Revision > quote.seenRev
			quote.Pasted = pastedRevision > 0 && pastedRevision == quote.Revision
			quote.Used = quote.usedRev > 0
			quote.ChangedAfterUse = quote.Used && quote.Revision > quote.usedRev
			quotes[quote.requestID] = append(quotes[quote.requestID], quote)
			return nil
		})
	if err != nil {
		return nil, err
	}
	where, args = scope.filter("case_id")
	requests := byCase[CrewPriceRequest]{}
	err = eachRow(ctx, s.db, "crew price requests",
		`SELECT id, case_id, trade, location, note, lines, created_at FROM crew_price_requests WHERE `+where+` ORDER BY id DESC`, args,
		func(row rowScanner) error {
			var request CrewPriceRequest
			var caseID int64
			var encoded, createdAt string
			if err := row.Scan(&request.ID, &caseID, &request.Trade, &request.Location, &request.Note, &encoded, &createdAt); err != nil {
				return err
			}
			var err error
			if request.Lines, err = decodePriceLines(encoded); err != nil {
				return err
			}
			request.CreatedAt = mustParseTime(createdAt)
			request.Quotes = quotes[request.ID]
			for index := range request.Quotes {
				if err := request.Quotes[index].price(request.Lines); err != nil {
					return err
				}
			}
			requests.add(caseID, request)
			return nil
		})
	return requests, err
}

func (quote *CrewPriceQuote) price(lines []domain.CrewPriceLine) error {
	answer, err := decodePriceAnswer(quote.answer)
	if err != nil || answer == nil {
		return err
	}
	result := answer.PriceLines(lines)
	quote.Answer, quote.Result = answer, &result
	return nil
}

func (s *Store) usedCrewPrice(ctx context.Context, caseID int64, crewName, trade string) (*CrewLastPay, error) {
	var used *CrewLastPay
	err := eachRow(ctx, s.db, "used crew price",
		`SELECT q.used_total, r.trade, q.case_id, c.name, q.submitted_at
		 FROM crew_price_quotes q JOIN crew_price_requests r ON r.id = q.request_id JOIN cases c ON c.id = q.case_id LEFT JOIN crew_contacts k ON k.id = q.crew_contact_id
		 WHERE q.case_id = ? AND q.used_revision > 0 AND q.used_total > 0 AND (q.crew_name = ? OR k.name = ? OR ? = ANY(`+crewAliasesOf+`))
		 ORDER BY q.id DESC`,
		[]any{caseID, crewName, crewName, crewName},
		func(row rowScanner) error {
			pay := CrewLastPay{FromPriceQuote: true}
			var submittedAt string
			if err := row.Scan(&pay.Amount, &pay.Trade, &pay.CaseID, &pay.CaseName, &submittedAt); err != nil {
				return err
			}
			if used == nil && domain.SameTrade(pay.Trade, trade) {
				pay.StartsOn = mustParseTime(submittedAt).In(domain.Taipei).Format(time.DateOnly)
				used = &pay
			}
			return nil
		})
	return used, err
}
