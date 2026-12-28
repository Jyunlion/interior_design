package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxKeysPerCase    = 30
	maxKeyQuantity    = 99
	maxKeyNoteRunes   = 40
	maxKeyHolderRunes = 50
)

type CaseKeyDetails struct {
	Kind     domain.KeyKind `json:"kind"`
	Quantity int            `json:"quantity"`
	Note     string         `json:"note"`
}

type CaseKeyInput struct {
	CaseKeyDetails
	Holder domain.KeyHolder `json:"holder"`
}

type KeyMoveInput struct {
	Quantity int              `json:"quantity"`
	From     domain.KeyHolder `json:"from"`
	To       domain.KeyHolder `json:"to"`
}

type CaseKeyHolding struct {
	domain.KeyHolding
	Collect bool `json:"collect"`
}

type CaseKeyMove struct {
	ID       int64            `json:"id"`
	Quantity int              `json:"quantity"`
	From     domain.KeyHolder `json:"from"`
	To       domain.KeyHolder `json:"to"`
	MovedAt  string           `json:"movedAt"`
}

type CaseKey struct {
	ID int64 `json:"id"`
	CaseKeyDetails
	Holdings  []CaseKeyHolding `json:"holdings"`
	Moves     []CaseKeyMove    `json:"moves"`
	Handovers []KeyHandover    `json:"handovers,omitempty"`
}

type KeysToCollect struct {
	Holder   domain.KeyHolder `json:"holder"`
	Names    []string         `json:"names"`
	Quantity int              `json:"quantity"`
}

type keyLedger struct {
	Accepted bool          `json:"accepted"`
	Keys     []ledgerKey   `json:"keys"`
	Visits   []ledgerVisit `json:"visits"`
}

type ledgerKey struct {
	ID        int64            `json:"id"`
	Kind      domain.KeyKind   `json:"kind"`
	Note      string           `json:"note"`
	Moves     []ledgerMove     `json:"moves"`
	Handovers []ledgerHandover `json:"handovers"`
}

type ledgerMove struct {
	ID       int64  `json:"id"`
	Quantity int    `json:"quantity"`
	FromKind string `json:"fromKind"`
	FromName string `json:"fromName"`
	ToKind   string `json:"toKind"`
	ToName   string `json:"toName"`
	ToPerson string `json:"toPerson"`
	MovedAt  string `json:"movedAt"`
}

type ledgerVisit struct {
	ID       int64        `json:"id"`
	Trade    string       `json:"trade"`
	CrewName string       `json:"crewName"`
	Person   string       `json:"person"`
	StartsOn crewEntryDay `json:"startsOn"`
	Done     bool         `json:"done"`
}

var keyLedgerColumn = `
	CASE WHEN archived_at IS NULL AND EXISTS (SELECT 1 FROM case_keys kk WHERE kk.case_id = cases.id) THEN ` + keyLedgerJSON + ` END`

var keyLedgerJSON = `json_build_object('accepted', cases.accepted_at IS NOT NULL,
	'keys', (SELECT json_agg(json_build_object('id', kk.id, 'kind', kk.kind, 'note', kk.note,
			'moves', (SELECT json_agg(json_build_object('id', m.id, 'quantity', m.quantity, 'fromKind', m.from_kind, 'fromName', m.from_name, 'toKind', m.to_kind, 'toName', m.to_name,
				'toPerson', ` + personNamed("m.to_name") + `, 'movedAt', m.moved_at) ORDER BY m.id)
				FROM case_key_moves m WHERE m.key_id = kk.id),
			'handovers', (SELECT json_agg(json_build_object('id', h.id, 'quantity', h.quantity, 'fromKind', h.from_kind, 'fromName', h.from_name, 'toKind', h.to_kind, 'toName', h.to_name,
				'toPerson', ` + personNamed("h.to_name") + `, 'preparedAt', h.prepared_at) ORDER BY h.id)
				FROM case_key_handovers h WHERE h.key_id = kk.id AND h.move_id IS NULL)) ORDER BY kk.id)
		FROM case_keys kk WHERE kk.case_id = cases.id),
	'visits', (SELECT json_agg(json_build_object('id', a.id, 'trade', a.trade, 'crewName', a.crew_name, 'startsOn', ` + crewEntryDayIn("cases", "a") + `,
			'done', a.done_at IS NOT NULL AND NOT (a.rework_requested_at IS NOT NULL AND a.rework_done_at IS NULL AND a.done_confirmed_at IS NULL),
			'person', (SELECT MIN(k.id)::text FROM crew_contacts k WHERE a.crew_name <> '' AND ` + crewContactMatch + `)) ORDER BY a.starts_on, a.id)
		FROM ` + siteVisits + ` a WHERE a.case_id = cases.id))`

func personNamed(column string) string {
	return `(SELECT MIN(n.contact_id)::text FROM ` + crewNameKeys + ` n WHERE ` + column + ` <> '' AND n.crew_name = ` + column + `)`
}

func parseKeyLedger(raw sql.NullString) (*keyLedger, error) {
	if !raw.Valid || raw.String == "" {
		return nil, nil
	}
	ledger := &keyLedger{}
	if err := json.Unmarshal([]byte(raw.String), ledger); err != nil {
		return nil, fmt.Errorf("decode case keys: %w", err)
	}
	return ledger, nil
}

func (visit ledgerVisit) calledName() string {
	if visit.CrewName == "" {
		return visit.Trade + "師傅"
	}
	return visit.CrewName
}

func (key ledgerKey) holdings() []domain.KeyHolding {
	moves := make([]domain.KeyMove, 0, len(key.Moves))
	for _, move := range key.Moves {
		moves = append(moves, domain.KeyMove{Quantity: move.Quantity, From: move.from(), To: move.to(), MovedAt: move.MovedAt})
	}
	return domain.KeyHoldings(moves)
}

func (move ledgerMove) from() domain.KeyHolder {
	return domain.KeyHolder{Kind: domain.KeyHolderKind(move.FromKind), Name: move.FromName}
}

func (move ledgerMove) to() domain.KeyHolder {
	return domain.KeyHolder{Kind: domain.KeyHolderKind(move.ToKind), Name: move.ToName}
}

func (ledger *keyLedger) personOf(holder domain.KeyHolder) string {
	for _, key := range ledger.Keys {
		for _, move := range key.Moves {
			if move.to() == holder && move.ToPerson != "" {
				return move.ToPerson
			}
		}
		for _, handover := range key.Handovers {
			if handover.to() == holder && handover.ToPerson != "" {
				return handover.ToPerson
			}
		}
	}
	return ""
}

func (ledger *keyLedger) isHolder(holder domain.KeyHolder, visit ledgerVisit) bool {
	if holder.Kind != domain.KeyWithCrew {
		return false
	}
	return holder.Name == visit.calledName() || (visit.Person != "" && ledger.personOf(holder) == visit.Person)
}

func (ledger *keyLedger) entryGaps(visitID int64, today string) []ReadinessGap {
	if ledger == nil {
		return nil
	}
	at := slices.IndexFunc(ledger.Visits, func(visit ledgerVisit) bool { return visit.ID == visitID })
	if at < 0 || !ledger.Visits[at].entersSoon(today) {
		return nil
	}
	gaps := []ReadinessGap{}
	for _, need := range []domain.EntryNeed{domain.EntryDoor, domain.EntryAccess} {
		gap, missing := ledger.missingFor(ledger.Visits[at], need)
		if !missing {
			continue
		}
		same := slices.IndexFunc(gaps, func(other ReadinessGap) bool { return other.Holder == gap.Holder && other.Arranged == gap.Arranged })
		if same < 0 {
			gaps = append(gaps, gap)
		} else {
			gaps[same].Names = append(gaps[same].Names, gap.Names...)
		}
	}
	return gaps
}

func (visit ledgerVisit) entersSoon(today string) bool {
	startsOn := string(visit.StartsOn)
	return !visit.Done && startsOn >= today && startsOn <= keysNeededUntil(today)
}

func keysNeededUntil(today string) string {
	tomorrow := shiftDate(today, 1)
	if day, err := time.Parse(time.DateOnly, tomorrow); err == nil && day.Weekday() == time.Sunday {
		return shiftDate(tomorrow, 1)
	}
	return tomorrow
}

func (ledger *keyLedger) missingFor(visit ledgerVisit, need domain.EntryNeed) (ReadinessGap, bool) {
	found := ReadinessGap{Kind: GapKeys}
	askCrewFirst := []domain.KeyHolderKind{domain.KeyWithCrew, domain.KeyWithMe, domain.KeyWithClient}
	for _, key := range ledger.Keys {
		if key.Kind.Opens() != need {
			continue
		}
		for _, handover := range key.Handovers {
			if !found.Arranged && ledger.isHolder(handover.to(), visit) {
				found = ReadinessGap{Kind: GapKeys, ID: key.ID, Names: []string{key.Kind.Name()}, Holder: handover.from(), Arranged: true}
			}
		}
		for _, holding := range key.holdings() {
			holder := holding.Holder
			if holder.AnyoneCanTake() || ledger.isHolder(holder, visit) {
				return ReadinessGap{}, false
			}
			if found.ID == 0 || !found.Arranged && slices.Index(askCrewFirst, holder.Kind) < slices.Index(askCrewFirst, found.Holder.Kind) {
				found.ID, found.Names, found.Holder = key.ID, []string{key.Kind.Name()}, holder
			}
		}
	}
	return found, found.ID != 0
}

func (ledger *keyLedger) askedToPassOn(holder domain.KeyHolder, today string) bool {
	return slices.ContainsFunc(ledger.Visits, func(visit ledgerVisit) bool {
		return slices.ContainsFunc(ledger.entryGaps(visit.ID, today), func(gap ReadinessGap) bool { return gap.Holder == holder })
	})
}

func (ledger *keyLedger) finishedHere(holder domain.KeyHolder) bool {
	if holder.Kind != domain.KeyWithCrew {
		return false
	}
	if ledger.Accepted {
		return true
	}
	came := false
	for _, visit := range ledger.Visits {
		if ledger.isHolder(holder, visit) {
			if !visit.Done {
				return false
			}
			came = true
		}
	}
	return came
}

func (ledger *keyLedger) toCollect(today string) []KeysToCollect {
	if ledger == nil {
		return nil
	}
	var collect []KeysToCollect
	for _, key := range ledger.Keys {
		for _, holding := range key.holdings() {
			quantity := holding.Quantity - ledger.stillToPassOn(key, holding.Holder)
			if quantity <= 0 || !ledger.finishedHere(holding.Holder) || ledger.askedToPassOn(holding.Holder, today) {
				continue
			}
			at := slices.IndexFunc(collect, func(other KeysToCollect) bool { return other.Holder == holding.Holder })
			if at < 0 {
				collect = append(collect, KeysToCollect{Holder: holding.Holder})
				at = len(collect) - 1
			}
			if !slices.Contains(collect[at].Names, key.Kind.Name()) {
				collect[at].Names = append(collect[at].Names, key.Kind.Name())
			}
			collect[at].Quantity += quantity
		}
	}
	return collect
}

func (ledger *keyLedger) listed() []CaseKey {
	keys := []CaseKey{}
	if ledger == nil {
		return keys
	}
	for _, key := range ledger.Keys {
		listed := CaseKey{ID: key.ID, CaseKeyDetails: CaseKeyDetails{Kind: key.Kind, Note: key.Note}, Holdings: []CaseKeyHolding{}, Moves: []CaseKeyMove{}}
		for _, holding := range key.holdings() {
			listed.Quantity += holding.Quantity
			listed.Holdings = append(listed.Holdings, CaseKeyHolding{KeyHolding: holding, Collect: ledger.finishedHere(holding.Holder) && ledger.stillToPassOn(key, holding.Holder) < holding.Quantity})
		}
		for _, handover := range key.Handovers {
			listed.Handovers = append(listed.Handovers, KeyHandover{ID: handover.ID, Quantity: handover.Quantity, From: handover.from(), To: handover.to(), PreparedAt: handover.PreparedAt})
		}
		for _, move := range slices.Backward(key.Moves) {
			listed.Moves = append(listed.Moves, CaseKeyMove{ID: move.ID, Quantity: move.Quantity, From: move.from(), To: move.to(), MovedAt: move.MovedAt})
		}
		keys = append(keys, listed)
	}
	return keys
}

func (details CaseKeyDetails) normalized() (CaseKeyDetails, error) {
	details.Note = strings.Join(strings.Fields(details.Note), " ")
	switch {
	case details.Kind.Name() == "":
		return details, fmt.Errorf("%w: unknown kind of key", ErrInvalid)
	case details.Quantity < 1 || details.Quantity > maxKeyQuantity:
		return details, fmt.Errorf("%w: key quantity must be 1 to 99", ErrInvalid)
	case tooLong(details.Note, maxKeyNoteRunes):
		return details, fmt.Errorf("%w: key note is too long", ErrInvalid)
	case domain.TellsEntrySecret(details.Note):
		return details, fmt.Errorf("%w: a door code does not belong in the key note", ErrInvalid)
	}
	return details, nil
}

func normalizedHolder(holder domain.KeyHolder) (domain.KeyHolder, error) {
	holder.Name = strings.TrimSpace(holder.Name)
	if !holder.Valid() || tooLong(holder.Name, maxKeyHolderRunes) {
		return holder, fmt.Errorf("%w: choose who has the key", ErrInvalid)
	}
	return holder, nil
}

func (s *Store) CaseKeys(ctx context.Context, caseID int64) ([]CaseKey, error) {
	return readCaseKeys(ctx, s.db, caseID)
}

func readCaseKeys(ctx context.Context, q queryer, caseID int64) ([]CaseKey, error) {
	ledger, err := readKeyLedger(ctx, q, caseID)
	if err != nil {
		return nil, err
	}
	return ledger.listed(), nil
}

func readKeyLedger(ctx context.Context, q queryer, caseID int64) (*keyLedger, error) {
	var raw sql.NullString
	found := false
	err := eachRow(ctx, q, "case keys", `SELECT `+keyLedgerJSON+` FROM cases WHERE id = ?`, []any{caseID}, func(row rowScanner) error {
		found = true
		return row.Scan(&raw)
	})
	if err == nil && !found {
		err = ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return parseKeyLedger(raw)
}

func (s *Store) insertKeyMove(tx *Tx, keyID int64, move KeyMoveInput) {
	tx.later(`INSERT INTO case_key_moves (key_id, quantity, from_kind, from_name, to_kind, to_name, moved_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		keyID, move.Quantity, move.From.Kind, move.From.Name, move.To.Kind, move.To.Name, s.timestamp())
}

func (s *Store) AddCaseKey(ctx context.Context, caseID int64, input CaseKeyInput) (keys []CaseKey, err error) {
	details, err := input.normalized()
	if err != nil {
		return nil, err
	}
	holder, err := normalizedHolder(input.Holder)
	if err != nil {
		return nil, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		var count int
		if err := tx.QueryRowContext(ctx, `SELECT (SELECT COUNT(*) FROM case_keys WHERE case_id = cases.id) FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&count); err != nil {
			return notFoundIfNoRows(err)
		}
		if count >= maxKeysPerCase {
			return fmt.Errorf("%w: too many keys in this case", ErrInvalid)
		}
		var id int64
		if err := tx.QueryRowContext(ctx, `INSERT INTO case_keys (case_id, kind, note, created_at) VALUES (?, ?, ?, ?) RETURNING id`, caseID, details.Kind, details.Note, s.timestamp()).Scan(&id); err != nil {
			return fmt.Errorf("insert case key: %w", err)
		}
		s.insertKeyMove(tx, id, KeyMoveInput{Quantity: details.Quantity, To: holder})
		keys, err = readCaseKeys(ctx, tx, caseID)
		return err
	})
	return keys, err
}

func (s *Store) changeCaseKey(ctx context.Context, keyID int64, change func(tx *Tx, key CaseKey) error) (keys []CaseKey, err error) {
	err = s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		if err := tx.QueryRowContext(ctx, `SELECT case_id FROM case_keys WHERE id = ? FOR UPDATE`, keyID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		before, err := readCaseKeys(ctx, tx, caseID)
		if err != nil {
			return err
		}
		at := slices.IndexFunc(before, func(key CaseKey) bool { return key.ID == keyID })
		if at < 0 {
			return ErrNotFound
		}
		if err := change(tx, before[at]); err != nil {
			return err
		}
		keys, err = keysAfterMove(ctx, tx, caseID, keyID)
		return err
	})
	return keys, err
}

func (key CaseKey) heldBy(holder domain.KeyHolder) int {
	for _, holding := range key.Holdings {
		if holding.Holder == holder {
			return holding.Quantity
		}
	}
	return 0
}

func (key CaseKey) recount(quantity int) (KeyMoveInput, error) {
	me := domain.KeyHolder{Kind: domain.KeyWithMe}
	holder := me
	if len(key.Holdings) == 1 {
		holder = key.Holdings[0].Holder
	}
	if quantity > key.Quantity {
		return KeyMoveInput{Quantity: quantity - key.Quantity, To: holder}, nil
	}
	fewer := key.Quantity - quantity
	if key.heldBy(holder) < fewer {
		return KeyMoveInput{}, fmt.Errorf("%w: take the keys back before counting fewer", ErrWrongState)
	}
	return KeyMoveInput{Quantity: fewer, From: holder}, nil
}

func (s *Store) UpdateCaseKey(ctx context.Context, keyID int64, input CaseKeyDetails) ([]CaseKey, error) {
	details, err := input.normalized()
	if err != nil {
		return nil, err
	}
	return s.changeCaseKey(ctx, keyID, func(tx *Tx, key CaseKey) error {
		if details.Quantity != key.Quantity {
			move, err := key.recount(details.Quantity)
			if err != nil {
				return err
			}
			s.insertKeyMove(tx, keyID, move)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE case_keys SET kind = ?, note = ? WHERE id = ?`, details.Kind, details.Note, keyID); err != nil {
			return fmt.Errorf("update case key: %w", err)
		}
		return nil
	})
}

func (s *Store) DeleteCaseKey(ctx context.Context, keyID int64) ([]CaseKey, error) {
	return s.changeCaseKey(ctx, keyID, func(tx *Tx, _ CaseKey) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM case_keys WHERE id = ?`, keyID); err != nil {
			return fmt.Errorf("delete case key: %w", err)
		}
		return nil
	})
}

func (s *Store) MoveCaseKey(ctx context.Context, keyID int64, input KeyMoveInput) ([]CaseKey, error) {
	to, err := normalizedHolder(input.To)
	if err != nil {
		return nil, err
	}
	input.To = to
	return s.changeCaseKey(ctx, keyID, func(tx *Tx, key CaseKey) error {
		switch {
		case input.Quantity < 1 || input.From == input.To:
			return fmt.Errorf("%w: choose who has the key", ErrInvalid)
		case key.heldBy(input.From) < input.Quantity:
			return fmt.Errorf("%w: the key is no longer with this holder", ErrWrongState)
		}
		s.insertKeyMove(tx, keyID, input)
		return nil
	})
}

func (s *Store) UndoKeyMove(ctx context.Context, moveID int64) ([]CaseKey, error) {
	var keyID int64
	if err := s.db.QueryRowContext(ctx, `SELECT key_id FROM case_key_moves WHERE id = ?`, moveID).Scan(&keyID); err != nil {
		return nil, notFoundIfNoRows(err)
	}
	return s.changeCaseKey(ctx, keyID, func(tx *Tx, key CaseKey) error {
		if len(key.Moves) < 2 || key.Moves[0].ID != moveID {
			return fmt.Errorf("%w: only the latest key move can be undone", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM case_key_moves WHERE id = ?`, moveID); err != nil {
			return fmt.Errorf("undo key move: %w", err)
		}
		return nil
	})
}
