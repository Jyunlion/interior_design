package store

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxDraftVisits   = 40
	maxCrewsPerTrade = 8
)

type UsualCrew struct {
	Name  string `json:"name"`
	Phone string `json:"phone"`
	Cases int    `json:"cases"`
}

type DraftTrade struct {
	Trade     string      `json:"trade"`
	Days      int         `json:"days"`
	PastWorks int         `json:"pastWorks"`
	Crews     []UsualCrew `json:"crews"`
}

type ScheduleDraft struct {
	Trades []DraftTrade `json:"trades"`
}

type ScheduleDraftInput struct {
	Visits []CrewAssignmentInput `json:"visits"`
}

type ScheduleDraftResult struct {
	Key    string `json:"key"`
	Visits int    `json:"visits"`
}

const crewKnowsVisit = `(b.confirmed_at IS NOT NULL OR b.dates_seen_at IS NOT NULL OR b.done_at IS NOT NULL OR b.reschedule_requested_at IS NOT NULL
	OR EXISTS (SELECT 1 FROM share_links bl WHERE bl.kind = '` + string(ShareCrew) + `' AND bl.target_id = b.id AND bl.revoked_at IS NULL)
	OR EXISTS (SELECT 1 FROM crew_labor_days bd WHERE bd.crew_assignment_id = b.id)
	OR EXISTS (SELECT 1 FROM crew_claims bk WHERE bk.crew_assignment_id = b.id)
	OR EXISTS (SELECT 1 FROM crew_work_orders bw WHERE bw.crew_assignment_id = b.id)
	OR EXISTS (SELECT 1 FROM crew_photo_items bi JOIN photos bp ON bp.crew_photo_item_id = bi.id WHERE bi.crew_assignment_id = b.id))`

const crewDraftKeyColumn = `CASE WHEN a.draft_key = '' OR EXISTS (SELECT 1 FROM crew_assignments b WHERE b.case_id = a.case_id AND b.draft_key = a.draft_key AND ` + crewKnowsVisit + `) THEN '' ELSE a.draft_key END`

func (s *Store) ScheduleDraft(ctx context.Context, caseID int64) (ScheduleDraft, error) {
	draft := ScheduleDraft{Trades: []DraftTrade{}}
	work, err := readConstructionWork(ctx, s.db, caseID)
	if err != nil {
		return draft, err
	}
	history, err := s.crewHistory(ctx, caseID)
	if err != nil {
		return draft, err
	}
	draft.Trades = history.usualOrder(work)
	return draft, nil
}

func (h crewHistory) usualOrder(work constructionWork) []DraftTrade {
	trades := []DraftTrade{}
	for _, trade := range work.toSchedule() {
		key := domain.TradeKey(trade.Trade)
		amount := work.amountOf(key)
		days, works := domain.LearntTradeDays(h.works[key], amount)
		if works == 0 {
			days = domain.UsualTradeDays(trade.Trade, amount)
		}
		trades = append(trades, DraftTrade{Trade: trade.Trade, Days: days, PastWorks: works, Crews: h.crewsFor(key)})
	}
	slices.SortStableFunc(trades, func(a, b DraftTrade) int { return domain.InSiteOrder(a.Trade, b.Trade) })
	return trades
}

func readConstructionWork(ctx context.Context, q scopeQueryer, caseID int64) (constructionWork, error) {
	var raw string
	var work constructionWork
	if err := q.QueryRowContext(ctx, `SELECT CAST(`+constructionWorkOf("c")+` AS TEXT) FROM cases c WHERE c.id = ?`, caseID).Scan(&raw); err != nil {
		return work, notFoundIfNoRows(err)
	}
	if err := json.Unmarshal([]byte(raw), &work); err != nil {
		return work, fmt.Errorf("decode construction work: %w", err)
	}
	return work, nil
}

func (work constructionWork) amountOf(key string) int64 {
	var net int64
	for _, line := range work.Agreed {
		net += shareOfTrade(line.Trade, key, line.Net)
	}
	return net / 1000
}

func shareOfTrade(trades, key string, net int64) int64 {
	parts := domain.SplitTrades(trades)
	if !slices.ContainsFunc(parts, func(part string) bool { return domain.TradeKey(part) == key }) {
		return 0
	}
	return net / int64(len(parts))
}

type caseTradeKey struct {
	caseID int64
	trade  string
}

type crewRecord struct {
	UsualCrew
	cases    map[int64]bool
	lastSeen string
}

type crewHistory struct {
	works map[string][]domain.PastTradeWork
	crews map[string][]*crewRecord
}

func (h crewHistory) crewsFor(key string) []UsualCrew {
	records := slices.Clone(h.crews[key])
	slices.SortStableFunc(records, func(a, b *crewRecord) int {
		return cmp.Or(cmp.Compare(len(b.cases), len(a.cases)), cmp.Compare(b.lastSeen, a.lastSeen), cmp.Compare(a.Name, b.Name))
	})
	crews := []UsualCrew{}
	for _, record := range records[:min(len(records), maxCrewsPerTrade)] {
		crews = append(crews, UsualCrew{Name: record.Name, Phone: record.Phone, Cases: len(record.cases)})
	}
	return crews
}

func (h crewHistory) crew(key, name string) *crewRecord {
	index := slices.IndexFunc(h.crews[key], func(record *crewRecord) bool { return record.Name == name })
	if index >= 0 {
		return h.crews[key][index]
	}
	record := &crewRecord{UsualCrew: UsualCrew{Name: name}, cases: map[int64]bool{}}
	h.crews[key] = append(h.crews[key], record)
	return record
}

type knownContact struct {
	name, phone string
	names       []string
	trades      []string
}

func (s *Store) crewHistory(ctx context.Context, exceptCaseID int64) (crewHistory, error) {
	history := crewHistory{works: map[string][]domain.PastTradeWork{}, crews: map[string][]*crewRecord{}}
	contacts := []knownContact{}
	err := eachRow(ctx, s.db, "crews by trade", `SELECT name, phone, aliases, trades FROM crew_contacts ORDER BY name`, nil, func(row rowScanner) error {
		var contact knownContact
		var aliases, trades string
		if err := row.Scan(&contact.name, &contact.phone, &aliases, &trades); err != nil {
			return err
		}
		contact.names, contact.trades = append(splitLines(aliases), contact.name), splitLines(trades)
		contacts = append(contacts, contact)
		return nil
	})
	if err != nil {
		return history, err
	}
	amounts, err := s.pastTradeAmounts(ctx, exceptCaseID)
	if err != nil {
		return history, err
	}
	works := map[caseTradeKey]*domain.PastTradeWork{}
	order := []caseTradeKey{}
	err = eachRow(ctx, s.db, "past crew visits",
		`SELECT a.case_id, a.trade, a.crew_name, a.crew_phone, a.starts_on, a.ends_on, a.sunday_work, COALESCE(a.done_at, ''),
		   c.accepted_at IS NOT NULL OR c.construction_finished_at IS NOT NULL, c.off_weekdays, c.work_on_holidays, c.extra_off_dates, `+crewStopNoticeOffColumn+`
		 FROM `+siteVisits+` a JOIN `+realCases+` c ON c.id = a.case_id WHERE a.case_id <> ? ORDER BY a.starts_on, a.id`, []any{exceptCaseID},
		func(row rowScanner) error {
			var caseID int64
			var trade, crewName, crewPhone, startsOn, endsOn, doneAt string
			var sundayWork, finished bool
			var calendar crewCalendarScan
			if err := row.Scan(&caseID, &trade, &crewName, &crewPhone, &startsOn, &endsOn, &sundayWork, &doneAt, &finished,
				&calendar.offWeekdays, &calendar.workOnHolidays, &calendar.extraOff, &calendar.noticeOff); err != nil {
				return err
			}
			for _, part := range domain.SplitTrades(trade) {
				key := domain.TradeKey(part)
				if crewName != "" {
					history.addCrew(key, caseID, knownAs(contacts, crewName, crewPhone), startsOn)
				}
				if !finished || doneAt == "" {
					continue
				}
				doneOn := mustParseTime(doneAt).In(domain.Taipei).Format(time.DateOnly)
				place := caseTradeKey{caseID, key}
				if works[place] == nil {
					works[place] = &domain.PastTradeWork{Amount: amounts[place]}
					order = append(order, place)
				}
				lastDay := endsOn
				if doneOn >= startsOn {
					lastDay = min(endsOn, doneOn)
				}
				works[place].Days += max(1, calendar.workCalendar().ForCrew(sundayWork).WorkingDaysBetween(startsOn, lastDay))
				works[place].FinishedOn = max(works[place].FinishedOn, doneOn)
			}
			return nil
		})
	if err != nil {
		return history, err
	}
	for _, place := range order {
		history.works[place.trade] = append(history.works[place.trade], *works[place])
	}
	for _, contact := range contacts {
		for _, trade := range contact.trades {
			history.crew(domain.TradeKey(trade), contact.name).Phone = contact.phone
		}
	}
	return history, nil
}

func (h crewHistory) addCrew(key string, caseID int64, crew UsualCrew, seenOn string) {
	record := h.crew(key, crew.Name)
	record.cases[caseID] = true
	record.lastSeen = seenOn
	record.Phone = cmp.Or(crew.Phone, record.Phone)
}

func knownAs(contacts []knownContact, name, phone string) UsualCrew {
	for _, contact := range contacts {
		if slices.Contains(contact.names, strings.TrimSpace(name)) {
			return UsualCrew{Name: contact.name, Phone: contact.phone}
		}
	}
	return UsualCrew{Name: strings.TrimSpace(name), Phone: phone}
}

func (s *Store) pastTradeAmounts(ctx context.Context, exceptCaseID int64) (map[caseTradeKey]int64, error) {
	amounts := map[caseTradeKey]int64{}
	err := eachRow(ctx, s.db, "past trade amounts",
		`SELECT q.case_id, li.trade, CAST(SUM(li.quantity_milli * li.unit_price) AS BIGINT)
		 FROM (SELECT DISTINCT ON (case_id) id, case_id FROM quotes WHERE status = ? AND case_id <> ? ORDER BY case_id, version DESC) q
		 JOIN `+realCases+` c ON c.id = q.case_id AND (c.accepted_at IS NOT NULL OR c.construction_finished_at IS NOT NULL)
		 JOIN line_items li ON li.owner_kind = ? AND li.owner_id = q.id
		 GROUP BY q.case_id, li.trade`, []any{QuoteConfirmed, exceptCaseID, ownerQuote},
		func(row rowScanner) error {
			var caseID, net int64
			var trades string
			if err := row.Scan(&caseID, &trades, &net); err != nil {
				return err
			}
			for _, part := range domain.SplitTrades(trades) {
				key := domain.TradeKey(part)
				amounts[caseTradeKey{caseID, key}] += shareOfTrade(trades, key, net) / 1000
			}
			return nil
		})
	return amounts, err
}

var errDraftOutdated = fmt.Errorf("%w: the schedule changed since the draft was made", ErrWrongState)

func (s *Store) CreateScheduleDraft(ctx context.Context, caseID int64, input ScheduleDraftInput) (ScheduleDraftResult, error) {
	if len(input.Visits) == 0 || len(input.Visits) > maxDraftVisits {
		return ScheduleDraftResult{}, fmt.Errorf("%w: a schedule draft needs 1 to %d visits", ErrInvalid, maxDraftVisits)
	}
	visits := make([]CrewAssignmentInput, len(input.Visits))
	for i, visit := range input.Visits {
		var err error
		if visits[i], err = visit.normalized(); err != nil {
			return ScheduleDraftResult{}, err
		}
	}
	var key string
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(new(int64)); err != nil {
			return notFoundIfNoRows(err)
		}
		work, err := readConstructionWork(ctx, tx, caseID)
		if err != nil {
			return err
		}
		waiting := work.toSchedule()
		for i, visit := range visits {
			sameTrade := func(trade string) bool { return domain.SameTrade(trade, visit.Trade) }
			if !slices.ContainsFunc(waiting, func(trade domain.TradeToSchedule) bool { return sameTrade(trade.Trade) }) ||
				slices.ContainsFunc(visits[:i], func(earlier CrewAssignmentInput) bool { return sameTrade(earlier.Trade) }) {
				return errDraftOutdated
			}
		}
		now := s.timestamp()
		key = textFingerprint(fmt.Sprint(caseID, now))
		if _, err := s.insertCrewAssignments(ctx, tx, caseID, visits, key, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ScheduleDraftResult{}, err
	}
	return ScheduleDraftResult{Key: key, Visits: len(visits)}, nil
}

func (s *Store) DeleteScheduleDraft(ctx context.Context, caseID int64, key string) error {
	if key == "" {
		return ErrNotFound
	}
	return s.inTx(ctx, func(tx *Tx) error {
		ids := []int64{}
		err := eachRow(ctx, tx, "lock drafted visits", `SELECT id FROM crew_assignments WHERE case_id = ? AND draft_key = ? ORDER BY id FOR UPDATE`, []any{caseID, key}, func(row rowScanner) error {
			var id int64
			err := row.Scan(&id)
			ids = append(ids, id)
			return err
		})
		if err != nil {
			return err
		}
		if len(ids) == 0 {
			return ErrNotFound
		}
		var known bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM crew_assignments b WHERE b.id = ANY(?) AND `+crewKnowsVisit+`)`, ids).Scan(&known); err != nil {
			return fmt.Errorf("check drafted visits: %w", err)
		}
		if known {
			return fmt.Errorf("%w: a crew already knows about this schedule", ErrWrongState)
		}
		for _, id := range ids {
			if err := s.deleteCrewAssignment(ctx, tx, id); err != nil && !errors.Is(err, ErrNotFound) {
				return err
			}
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}
