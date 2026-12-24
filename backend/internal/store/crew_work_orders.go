package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxWorkOrderLines       = 100
	maxWorkOrderNoteRunes   = 500
	maxWorkOrderPayRunes    = 100
	maxWorkOrderReasonRunes = 300
	maxWorkOrderSeries      = 30
	maxWorkOrderSkipped     = 200
)

type CrewWorkOrder struct {
	ID          int64      `json:"id"`
	Series      int        `json:"series"`
	Version     int        `json:"version"`
	Total       int64      `json:"total"`
	CreatedAt   time.Time  `json:"createdAt"`
	ConfirmedAt *time.Time `json:"confirmedAt"`
	ConfirmedBy string     `json:"confirmedBy"`
	Objection   string     `json:"objection"`
	ObjectedBy  string     `json:"objectedBy"`
	ObjectedAt  *time.Time `json:"objectedAt"`
	domain.WorkOrderTerms

	Asked *CrewWorkOrderAsk `json:"asked,omitempty"`
}

type CrewWorkOrderAsk struct {
	Objection  string                `json:"objection"`
	ObjectedBy string                `json:"objectedBy"`
	ObjectedAt time.Time             `json:"objectedAt"`
	Before     domain.WorkOrderTerms `json:"before"`
}

type CrewWorkOrderInput struct {
	Extra   bool  `json:"extra"`
	BasedOn int64 `json:"basedOn"`
	domain.WorkOrderTerms
}

type CrewWorkOrderSkipInput struct {
	SourceKeys []string `json:"sourceKeys"`
}

type CrewWorkOrderObjectionInput struct {
	Name   string `json:"name"`
	Reason string `json:"reason"`
}

type CrewWorkOrderDraft struct {
	domain.WorkOrderTerms
	MaterialsKnown bool   `json:"materialsKnown"`
	QuotedAt       string `json:"quotedAt"`
	QuoteRemark    string `json:"quoteRemark"`
}

func inCurrentWorkOrder(caseID, sourceKey string) string {
	return `EXISTS (SELECT 1 FROM crew_work_orders w WHERE w.case_id = ` + caseID + ` AND strpos(w.terms, '"' || ` + sourceKey + ` || '"') > 0
		AND NOT EXISTS (SELECT 1 FROM crew_work_orders newer WHERE newer.crew_assignment_id = w.crew_assignment_id AND newer.series = w.series AND newer.version > w.version))`
}

var crewWorkOrderColumns = `
	(SELECT json_agg(json_build_object('id', w.id, 'series', w.series, 'version', w.version, 'total', w.total, 'createdAt', w.created_at, 'confirmedAt', w.confirmed_at,
			'confirmedBy', w.confirmed_by, 'objection', w.objection, 'objectedBy', w.objected_by, 'objectedAt', w.objected_at, 'asked', NULLIF(w.asked, '')::json, 'terms', w.terms) ORDER BY w.series, w.version)
		FROM crew_work_orders w WHERE w.crew_assignment_id = a.id),
	CASE WHEN EXISTS (SELECT 1 FROM crew_work_orders w WHERE w.crew_assignment_id = a.id) THEN
		(SELECT json_agg(json_build_object('trade', extra.trade, 'name', extra.name, 'space', extra.space, 'unit', extra.unit, 'quantityMilli', extra.quantity_milli,
				'sourceKey', extra.source_key, 'changeOrderNumber', extra.number) ORDER BY extra.number, extra.position)
			FROM (SELECT li.trade, li.name, li.space, li.unit, li.quantity_milli, li.position, o.number, '` + string(ownerChangeOrder) + `:' || o.id || ':' || li.position AS source_key
				FROM change_orders o JOIN line_items li ON li.owner_kind = '` + string(ownerChangeOrder) + `' AND li.owner_id = o.id
				WHERE o.case_id = a.case_id AND o.status = '` + string(ChangeOrderApproved) + `' AND li.trade <> '') extra
			WHERE strpos(a.work_order_skipped, '"' || extra.source_key || '"') = 0
				AND NOT ` + inCurrentWorkOrder("a.case_id", "extra.source_key") + `) END,
	a.work_order_skipped`

type crewWorkOrderScan struct {
	orders, extras sql.NullString
	skipped        string
}

func (scan *crewWorkOrderScan) targets() []any {
	return []any{&scan.orders, &scan.extras, &scan.skipped}
}

type storedWorkOrder struct {
	CrewWorkOrder
	Terms string `json:"terms"`
}

type tradedWorkOrderLine struct {
	Trade string `json:"trade"`
	domain.WorkOrderLine
}

func (a *CrewAssignment) setWorkOrders(scan crewWorkOrderScan) error {
	if !scan.orders.Valid {
		return nil
	}
	var stored []storedWorkOrder
	if err := json.Unmarshal([]byte(scan.orders.String), &stored); err != nil {
		return fmt.Errorf("decode crew work orders: %w", err)
	}
	for _, order := range stored {
		if err := json.Unmarshal([]byte(order.Terms), &order.WorkOrderTerms); err != nil {
			return fmt.Errorf("decode crew work order terms: %w", err)
		}
		a.WorkOrders = append(a.WorkOrders, order.CrewWorkOrder)
	}
	if err := json.Unmarshal([]byte(scan.skipped), &a.workOrderSkipped); err != nil {
		return fmt.Errorf("decode skipped work order lines: %w", err)
	}
	if !scan.extras.Valid {
		return nil
	}
	var extras []tradedWorkOrderLine
	if err := json.Unmarshal([]byte(scan.extras.String), &extras); err != nil {
		return fmt.Errorf("decode work order extras: %w", err)
	}
	for _, extra := range extras {
		if domain.SameTrade(extra.Trade, a.Trade) {
			a.WorkOrderExtras = append(a.WorkOrderExtras, extra.WorkOrderLine)
		}
	}
	return nil
}

func (a CrewAssignment) CurrentWorkOrders() []CrewWorkOrder {
	current := []CrewWorkOrder{}
	for _, order := range a.WorkOrders {
		if last := len(current) - 1; last >= 0 && current[last].Series == order.Series {
			current[last] = order
			continue
		}
		current = append(current, order)
	}
	return current
}

func (a CrewAssignment) AgreedWorkOrderBefore(order CrewWorkOrder) *CrewWorkOrder {
	var before *CrewWorkOrder
	for _, candidate := range a.WorkOrders {
		if candidate.Series == order.Series && candidate.Version < order.Version && candidate.ConfirmedAt != nil {
			before = &candidate
		}
	}
	return before
}

func (a CrewAssignment) MarkExtraPay(work []CrewWorkItem) []CrewWorkItem {
	if len(a.WorkOrders) == 0 {
		return work
	}
	ordered := map[string]bool{}
	for _, order := range a.CurrentWorkOrders() {
		for _, line := range order.Lines {
			ordered[line.SourceKey] = true
		}
	}
	marked := slices.Clone(work)
	for i, item := range marked {
		if item.ChangeOrderNumber == 0 || ordered[item.Key] {
			continue
		}
		marked[i].ExtraPay = CrewWorkPayNone
		if slices.ContainsFunc(a.WorkOrderExtras, func(line domain.WorkOrderLine) bool { return line.SourceKey == item.Key }) {
			marked[i].ExtraPay = CrewWorkPayOpen
		}
	}
	return marked
}

func encodeAsk(replaced *CrewWorkOrder) (string, error) {
	if replaced == nil || replaced.ConfirmedAt != nil {
		return "", nil
	}
	ask := replaced.Asked
	if replaced.ObjectedAt != nil {
		ask = &CrewWorkOrderAsk{Objection: replaced.Objection, ObjectedBy: replaced.ObjectedBy, ObjectedAt: *replaced.ObjectedAt, Before: replaced.WorkOrderTerms}
	}
	if ask == nil {
		return "", nil
	}
	encoded, err := json.Marshal(ask)
	if err != nil {
		return "", fmt.Errorf("encode answered objection: %w", err)
	}
	return string(encoded), nil
}

func (a CrewAssignment) workOrderCovers(changeOrderID int64) (covered, skipped bool) {
	prefix := string(ownerChangeOrder) + ":" + strconv.FormatInt(changeOrderID, 10) + ":"
	from := func(key string) bool { return strings.HasPrefix(key, prefix) }
	for _, order := range a.WorkOrders {
		if order.ConfirmedAt != nil && slices.ContainsFunc(order.Lines, func(line domain.WorkOrderLine) bool { return from(line.SourceKey) }) {
			return true, false
		}
	}
	return false, slices.ContainsFunc(a.workOrderSkipped, from)
}

func normalizedWorkOrder(input domain.WorkOrderTerms, extra bool) (domain.WorkOrderTerms, error) {
	input.PaymentNote, input.Note = strings.TrimSpace(input.PaymentNote), strings.TrimSpace(input.Note)
	if len(input.Lines) == 0 || len(input.Lines) > maxWorkOrderLines {
		return input, fmt.Errorf("%w: a work order needs 1 to 100 lines", ErrInvalid)
	}
	lump := input.Mode == domain.CrewPriceLumpSum
	if !lump && input.Mode != domain.CrewPricePerUnit {
		return input, fmt.Errorf("%w: unknown work order mode", ErrInvalid)
	}
	lines := make([]domain.WorkOrderLine, 0, len(input.Lines))
	for _, line := range input.Lines {
		line.Name, line.Unit, line.Space, line.SourceKey = strings.TrimSpace(line.Name), strings.TrimSpace(line.Unit), domain.ItemSpace(line.Space), strings.TrimSpace(line.SourceKey)
		if line.Name == "" || tooLong(line.Name, maxCrewPriceNameRunes) || tooLong(line.Space, maxListSpaceRunes) || tooLong(line.SourceKey, maxCrewPriceUnitRunes*2) {
			return input, fmt.Errorf("%w: a work order line needs a name of reasonable length", ErrInvalid)
		}
		if line.Unit == "" || tooLong(line.Unit, maxCrewPriceUnitRunes) || line.QuantityMilli == 0 || max(line.QuantityMilli, -line.QuantityMilli) > maxCrewPriceQuantityMilli {
			return input, fmt.Errorf("%w: a work order line needs a unit and a quantity", ErrInvalid)
		}
		if line.UnitPrice < 0 || line.UnitPrice > MaxCrewClaimAmount {
			return input, fmt.Errorf("%w: a work order price is out of range", ErrInvalid)
		}
		if lump {
			line.UnitPrice = 0
		} else if line.UnitPrice == 0 {
			return input, fmt.Errorf("%w: every work order line needs a unit price", ErrInvalid)
		}
		lines = append(lines, line)
	}
	input.Lines = lines
	if !lump {
		input.LumpSum = 0
	}
	total := input.Total()
	if total > MaxCrewClaimAmount || total < -MaxCrewClaimAmount || total == 0 || (total < 0 && !extra) {
		return input, fmt.Errorf("%w: a work order total is out of range", ErrInvalid)
	}
	switch input.Payment {
	case domain.WorkOrderPaymentUnset, domain.WorkOrderPaymentOnFinish:
		input.PaymentNote, input.PayStages = "", nil
	case domain.WorkOrderPaymentInstallments:
		if len(input.PayStages) > 0 && !domain.ValidWorkOrderStages(input.PayStages) {
			return input, fmt.Errorf("%w: the pay stages must add up to 100 percent", ErrInvalid)
		}
		if len(input.PayStages) == 0 && input.PaymentNote == "" {
			return input, fmt.Errorf("%w: write how the installments are split", ErrInvalid)
		}
	default:
		return input, fmt.Errorf("%w: unknown work order payment", ErrInvalid)
	}
	if tooLong(input.PaymentNote, maxWorkOrderPayRunes) || tooLong(input.Note, maxWorkOrderNoteRunes) {
		return input, fmt.Errorf("%w: work order text is too long", ErrInvalid)
	}
	return input, checkWorkOrderDates(input.StartsOn, input.EndsOn)
}

func checkWorkOrderDates(startsOn, endsOn string) error {
	if startsOn == "" && endsOn == "" {
		return nil
	}
	starts, startErr := time.Parse(time.DateOnly, startsOn)
	ends, endErr := time.Parse(time.DateOnly, endsOn)
	if startErr != nil || endErr != nil || ends.Before(starts) {
		return fmt.Errorf("%w: end date must not be before start date", ErrInvalid)
	}
	return nil
}

func (s *Store) inWorkOrders(ctx context.Context, assignmentID int64, change func(tx *Tx, assignment CrewAssignment) error) (CrewAssignment, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM crew_assignments WHERE id = ? FOR UPDATE`, assignmentID).Scan(&assignmentID); err != nil {
			return notFoundIfNoRows(err)
		}
		assignment, err := scanCrewAssignment(tx.QueryRowContext(ctx,
			`SELECT `+crewAssignmentColumns+` FROM crew_assignments a JOIN cases c ON c.id = a.case_id WHERE a.id = ?`, assignmentID))
		if err != nil {
			return fmt.Errorf("read crew assignment: %w", err)
		}
		if err := change(tx, assignment); err != nil {
			return err
		}
		return touchCase(ctx, tx, assignment.CaseID, s.timestamp())
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, assignmentID)
}

func (a CrewAssignment) hasAgreedWorkOrder() bool {
	return slices.ContainsFunc(a.WorkOrders, func(order CrewWorkOrder) bool { return order.Series == 0 && order.ConfirmedAt != nil })
}

func (a CrewAssignment) workOrderStates() []domain.WorkOrderState {
	states := make([]domain.WorkOrderState, len(a.WorkOrders))
	for i, order := range a.WorkOrders {
		states[i] = domain.WorkOrderState{Series: order.Series, Total: order.Total, Confirmed: order.ConfirmedAt != nil, Payment: order.Payment, PayStages: order.PayStages}
	}
	return states
}

func (a CrewAssignment) PaySplit() domain.CrewPaySplit {
	return domain.AgreedPaySplit(a.workOrderStates())
}

func (a CrewAssignment) nextWorkOrder(input CrewWorkOrderInput) (series, version int, replaces *CrewWorkOrder, err error) {
	current := a.CurrentWorkOrders()
	if input.BasedOn != 0 {
		index := slices.IndexFunc(current, func(order CrewWorkOrder) bool { return order.ID == input.BasedOn })
		if index < 0 || (current[index].Series > 0) != input.Extra {
			return 0, 0, nil, fmt.Errorf("%w: the work order changed", ErrContentChanged)
		}
		latest := current[index]
		if latest.ConfirmedAt != nil {
			return latest.Series, latest.Version + 1, &latest, nil
		}
		return latest.Series, latest.Version, &latest, nil
	}
	if !input.Extra {
		if len(current) > 0 {
			return 0, 0, nil, fmt.Errorf("%w: the work order changed", ErrContentChanged)
		}
		return 0, 1, nil, nil
	}
	if !a.hasAgreedWorkOrder() {
		return 0, 0, nil, fmt.Errorf("%w: the crew has not confirmed the work order", ErrWrongState)
	}
	series = current[len(current)-1].Series + 1
	if series > maxWorkOrderSeries {
		return 0, 0, nil, fmt.Errorf("%w: too many work order extras", ErrInvalid)
	}
	return series, 1, nil, nil
}

func (s *Store) SaveCrewWorkOrder(ctx context.Context, assignmentID int64, input CrewWorkOrderInput) (CrewAssignment, error) {
	terms, err := normalizedWorkOrder(input.WorkOrderTerms, input.Extra)
	if err != nil {
		return CrewAssignment{}, err
	}
	encoded, err := json.Marshal(terms)
	if err != nil {
		return CrewAssignment{}, fmt.Errorf("encode work order: %w", err)
	}
	return s.inWorkOrders(ctx, assignmentID, func(tx *Tx, assignment CrewAssignment) error {
		if assignment.DayRate != nil {
			return fmt.Errorf("%w: day-rate schedule has no agreed pay", ErrWrongState)
		}
		series, version, replaces, err := assignment.nextWorkOrder(input)
		if err != nil {
			return err
		}
		if replaces != nil && replaces.Equal(terms) {
			return fmt.Errorf("%w: the work order has no changes", ErrInvalid)
		}
		if replaces != nil && replaces.ConfirmedAt == nil {
			if _, err := tx.ExecContext(ctx, `DELETE FROM crew_work_orders WHERE id = ?`, replaces.ID); err != nil {
				return fmt.Errorf("replace work order: %w", err)
			}
		}
		agreed, _ := domain.AgreedWorkOrderPay(append(assignment.workOrderStates(), domain.WorkOrderState{Series: series, Total: terms.Total(), Confirmed: true}))
		if agreed <= 0 || agreed > MaxCrewClaimAmount {
			return fmt.Errorf("%w: a work order total is out of range", ErrInvalid)
		}
		asked, err := encodeAsk(replaces)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO crew_work_orders (case_id, crew_assignment_id, series, version, terms, total, asked, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			assignment.CaseID, assignmentID, series, version, string(encoded), terms.Total(), asked, s.timestamp()); err != nil {
			return fmt.Errorf("insert work order: %w", err)
		}
		if assignment.payAgreedByCrew() {
			return nil
		}
		return setAgreedPay(ctx, tx, assignmentID, agreed)
	})
}

func (a CrewAssignment) payAgreedByCrew() bool {
	return a.AgreedPay != nil && a.PayAck != nil && !a.PayAck.PerDay && a.PayAck.Amount == *a.AgreedPay
}

func setAgreedPay(ctx context.Context, tx *Tx, assignmentID, amount int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE crew_assignments SET agreed_pay = ? WHERE id = ?`, amount, assignmentID); err != nil {
		return fmt.Errorf("set agreed pay from work order: %w", err)
	}
	return nil
}

func (s *Store) WithdrawCrewWorkOrder(ctx context.Context, assignmentID, orderID int64) (CrewAssignment, error) {
	return s.inWorkOrders(ctx, assignmentID, func(tx *Tx, assignment CrewAssignment) error {
		if _, err := assignment.openWorkOrder(orderID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM crew_work_orders WHERE id = ?`, orderID); err != nil {
			return fmt.Errorf("withdraw work order: %w", err)
		}
		return nil
	})
}

func (a CrewAssignment) openWorkOrder(orderID int64) (CrewWorkOrder, error) {
	index := slices.IndexFunc(a.WorkOrders, func(order CrewWorkOrder) bool { return order.ID == orderID })
	if index < 0 {
		return CrewWorkOrder{}, fmt.Errorf("%w: the work order changed", ErrContentChanged)
	}
	if a.WorkOrders[index].ConfirmedAt != nil {
		return CrewWorkOrder{}, fmt.Errorf("%w: the crew already confirmed this work order", ErrContentChanged)
	}
	return a.WorkOrders[index], nil
}

func (s *Store) SkipWorkOrderExtras(ctx context.Context, assignmentID int64, input CrewWorkOrderSkipInput) (CrewAssignment, error) {
	return s.inWorkOrders(ctx, assignmentID, func(tx *Tx, assignment CrewAssignment) error {
		skipped := slices.Clone(assignment.workOrderSkipped)
		for _, key := range input.SourceKeys {
			offered := slices.ContainsFunc(assignment.WorkOrderExtras, func(line domain.WorkOrderLine) bool { return line.SourceKey == key })
			if offered && !slices.Contains(skipped, key) {
				skipped = append(skipped, key)
			}
		}
		if len(skipped) > maxWorkOrderSkipped {
			skipped = skipped[len(skipped)-maxWorkOrderSkipped:]
		}
		encoded, err := json.Marshal(nonNilStrings(skipped))
		if err != nil {
			return fmt.Errorf("encode skipped work order lines: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_assignments SET work_order_skipped = ? WHERE id = ?`, string(encoded), assignmentID); err != nil {
			return fmt.Errorf("skip work order lines: %w", err)
		}
		return nil
	})
}

func nonNilStrings(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}

func (s *Store) ConfirmCrewWorkOrder(ctx context.Context, assignmentID, orderID int64, name string) (CrewAssignment, error) {
	name, err := signerName(name)
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.inWorkOrders(ctx, assignmentID, func(tx *Tx, assignment CrewAssignment) error {
		order, err := assignment.openWorkOrder(orderID)
		if err != nil {
			return err
		}
		if order.Series > 0 && !assignment.hasAgreedWorkOrder() {
			return fmt.Errorf("%w: the work order changed", ErrContentChanged)
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx, `UPDATE crew_work_orders SET confirmed_at = ?, confirmed_by = ? WHERE id = ?`, now, name, orderID); err != nil {
			return fmt.Errorf("confirm work order: %w", err)
		}
		agreed, _ := domain.AgreedWorkOrderPay(append(assignment.workOrderStates(), domain.WorkOrderState{Series: order.Series, Total: order.Total, Confirmed: true}))
		if _, err := tx.ExecContext(ctx, `UPDATE crew_assignments SET agreed_pay = ?, pay_acked_at = ?, pay_acked_by = ?, pay_acked_amount = ?, pay_acked_per_day = FALSE WHERE id = ?`,
			agreed, now, name, agreed, assignmentID); err != nil {
			return fmt.Errorf("agree work order pay: %w", err)
		}
		return nil
	})
}

func (s *Store) ObjectToCrewWorkOrder(ctx context.Context, assignmentID, orderID int64, input CrewWorkOrderObjectionInput) (CrewAssignment, error) {
	name, err := signerName(input.Name)
	if err != nil {
		return CrewAssignment{}, err
	}
	reason := strings.TrimSpace(input.Reason)
	if reason == "" || tooLong(reason, maxWorkOrderReasonRunes) {
		return CrewAssignment{}, fmt.Errorf("%w: say what is wrong with the work order", ErrInvalid)
	}
	return s.inWorkOrders(ctx, assignmentID, func(tx *Tx, assignment CrewAssignment) error {
		if _, err := assignment.openWorkOrder(orderID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_work_orders SET objection = ?, objected_by = ?, objected_at = ? WHERE id = ?`, reason, name, s.timestamp(), orderID); err != nil {
			return fmt.Errorf("object to work order: %w", err)
		}
		return nil
	})
}

func (a CrewAssignment) workOrderDecides(pay *int64) bool {
	return len(a.WorkOrders) > 0 && (pay == nil || a.AgreedPay == nil || *pay != *a.AgreedPay)
}

func ensurePayLeftToWorkOrder(ctx context.Context, tx *Tx, assignmentID int64, agreedPay, dayRate *int64) error {
	var agreed sql.NullInt64
	err := tx.QueryRowContext(ctx, `SELECT a.agreed_pay FROM crew_assignments a WHERE a.id = ? AND EXISTS (SELECT 1 FROM crew_work_orders w WHERE w.crew_assignment_id = a.id)`, assignmentID).Scan(&agreed)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("check work order pay: %w", err)
	}
	if dayRate != nil || agreedPay == nil || *agreedPay != agreed.Int64 {
		return fmt.Errorf("%w: the work order decides the agreed pay", ErrWrongState)
	}
	return nil
}

func (s *Store) CrewWorkOrderDraft(ctx context.Context, assignmentID int64) (CrewWorkOrderDraft, error) {
	assignment, err := s.GetCrewAssignment(ctx, assignmentID)
	if err != nil {
		return CrewWorkOrderDraft{}, err
	}
	draft := CrewWorkOrderDraft{WorkOrderTerms: domain.WorkOrderTerms{Mode: domain.CrewPriceLumpSum, StartsOn: assignment.StartsOn, EndsOn: assignment.EndsOn, Lines: []domain.WorkOrderLine{}}}
	if assignment.AgreedPay != nil {
		draft.LumpSum = *assignment.AgreedPay
	}
	quoted, err := s.fillFromCrewPrice(ctx, assignment, &draft)
	if err != nil || quoted {
		return draft, err
	}
	work, err := s.CrewWorkForTrade(ctx, assignment.CaseID, assignment.Trade)
	if err != nil {
		return CrewWorkOrderDraft{}, err
	}
	for _, item := range work.Items {
		if item.QuantityMilli > 0 && len(draft.Lines) < maxWorkOrderLines {
			draft.Lines = append(draft.Lines, domain.WorkOrderLine{Name: item.Name, Space: item.Space, Unit: item.Unit, QuantityMilli: item.QuantityMilli, SourceKey: item.Key, ChangeOrderNumber: item.ChangeOrderNumber})
		}
	}
	return draft, nil
}

func (s *Store) fillFromCrewPrice(ctx context.Context, assignment CrewAssignment, draft *CrewWorkOrderDraft) (bool, error) {
	quoteIDs := []int64{}
	err := eachRow(ctx, s.db, "crew price of schedule",
		`SELECT q.id FROM crew_assignments a JOIN crew_price_quotes q ON q.case_id = a.case_id LEFT JOIN crew_contacts k ON k.id = q.crew_contact_id
		 WHERE a.id = ? AND q.revision > 0 AND a.crew_name <> '' AND (q.crew_name = a.crew_name OR k.name = a.crew_name OR a.crew_name = ANY(`+crewAliasesOf+`))
		 ORDER BY q.used_revision > 0 DESC, q.submitted_at DESC, q.id DESC`, []any{assignment.ID},
		func(row rowScanner) error {
			var id int64
			err := row.Scan(&id)
			quoteIDs = append(quoteIDs, id)
			return err
		})
	if err != nil || len(quoteIDs) == 0 {
		return false, err
	}
	prices, err := s.listCrewPrices(ctx, oneCase(assignment.CaseID))
	if err != nil {
		return false, err
	}
	for _, id := range quoteIDs {
		for _, request := range prices.of(assignment.CaseID) {
			index := slices.IndexFunc(request.Quotes, func(quote CrewPriceQuote) bool { return quote.ID == id })
			if index >= 0 && domain.SameTrade(request.Trade, assignment.Trade) && request.Quotes[index].fillWorkOrder(request.Lines, draft) {
				return true, nil
			}
		}
	}
	return false, nil
}

func (quote CrewPriceQuote) fillWorkOrder(asked []domain.CrewPriceLine, draft *CrewWorkOrderDraft) bool {
	if quote.Answer == nil || quote.Result == nil {
		return false
	}
	lines := []domain.WorkOrderLine{}
	for index, line := range asked {
		priced := quote.Result.Lines[index]
		if priced.State == domain.CrewLineDeclined {
			continue
		}
		unitPrice := int64(0)
		if priced.State == domain.CrewLinePriced {
			unitPrice = priced.UnitPrice
		}
		lines = append(lines, domain.WorkOrderLine{Name: line.Name, Space: line.Space, Unit: line.Unit, QuantityMilli: line.QuantityMilli, UnitPrice: unitPrice})
	}
	if len(lines) == 0 {
		return false
	}
	draft.Lines, draft.Mode, draft.LumpSum = lines, quote.Answer.Mode, quote.Answer.LumpSum
	if quote.Answer.WithMaterials != nil {
		draft.WithMaterials, draft.MaterialsKnown = *quote.Answer.WithMaterials, true
	}
	draft.QuotedAt, draft.QuoteRemark = taipeiDate(quote.SubmittedAt), quote.Answer.Remark
	return true
}
