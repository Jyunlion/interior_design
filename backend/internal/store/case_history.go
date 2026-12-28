package store

import (
	"cmp"
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"
	"time"
)

type EventKind string

const (
	EventConfirmed     EventKind = "confirmed"
	EventInPerson      EventKind = "in_person"
	EventRefused       EventKind = "refused"
	EventAsked         EventKind = "asked"
	EventTakenBack     EventKind = "taken_back"
	EventCancelled     EventKind = "cancelled"
	EventClientDid     EventKind = "client_did"
	EventSent          EventKind = "sent"
	EventOpened        EventKind = "opened"
	EventLinkClosed    EventKind = "link_closed"
	EventBilled        EventKind = "billed"
	EventBillWithdrawn EventKind = "bill_withdrawn"
	EventTransfer      EventKind = "transfer"
	EventPaid          EventKind = "paid"
	EventPaidDeleted   EventKind = "paid_deleted"
	EventRefunded      EventKind = "refunded"
	EventDateChanged   EventKind = "date_changed"
	EventDateConfirmed EventKind = "date_confirmed"
	EventDateAsked     EventKind = "date_asked"
	EventDateTold      EventKind = "date_told"
	EventCrewDone      EventKind = "crew_done"
	EventPhoneAgreed   EventKind = "phone_agreed"
	EventTakenOver     EventKind = "taken_over"
)

type EventDocument struct {
	Kind string `json:"kind"`
	ID   int64  `json:"id"`
}

type EventSignature struct {
	Kind  SignatureKind `json:"kind,omitempty"`
	ID    int64         `json:"id,omitempty"`
	Image string        `json:"image,omitempty"`
}

type EventLine struct {
	Text   string `json:"text"`
	Amount *int64 `json:"amount,omitempty"`
}

type CaseEvent struct {
	Key         string          `json:"key"`
	Kind        EventKind       `json:"kind"`
	At          time.Time       `json:"at"`
	Who         string          `json:"who"`
	CrewName    string          `json:"crewName,omitempty"`
	What        string          `json:"what"`
	Subject     string          `json:"subject"`
	Detail      string          `json:"detail,omitempty"`
	PrivateNote string          `json:"privateNote,omitempty"`
	Unknown     string          `json:"unknown,omitempty"`
	Later       string          `json:"later,omitempty"`
	Amount      *int64          `json:"amount,omitempty"`
	LastAt      *time.Time      `json:"lastAt,omitempty"`
	Times       int             `json:"times,omitempty"`
	Lines       []EventLine     `json:"lines,omitempty"`
	Document    *EventDocument  `json:"document,omitempty"`
	Signature   *EventSignature `json:"signature,omitempty"`
	series      string
	version     int64
}

type CaseHistory struct {
	CaseName   string      `json:"caseName"`
	ClientName string      `json:"clientName"`
	Address    string      `json:"address"`
	Studio     Studio      `json:"studio"`
	Events     []CaseEvent `json:"events"`
}

const (
	byDesigner = "設計師"
	byOpener   = "拿到連結的人"
)

type historySources struct {
	head     CaseHistory
	events   [][]CaseEvent
	signed   map[EventSignature]bool
	names    map[EventDocument]string
	crews    map[int64]string
	drawings map[int64]int64
	links    []historyLink
	contents map[EventDocument][]EventLine
}

func (s *Store) CaseHistory(ctx context.Context, caseID int64) (CaseHistory, error) {
	found := historySources{signed: map[EventSignature]bool{}, names: map[EventDocument]string{}, crews: map[int64]string{}, drawings: map[int64]int64{}, contents: map[EventDocument][]EventLine{}}
	readers := []func(context.Context, int64, *historySources) ([]CaseEvent, error){
		s.readCaseMilestones, s.readSignedKinds, s.readDocumentNames, s.readHistoryLinks, s.readHistoryItems,
		s.readPriceDecisions, s.readDocumentDecisions, s.readListConfirmations, s.readSelectionAnswers, s.readClientWords,
		s.readMoneyEvents, s.readDateEvents, s.readCrewDateEvents, s.readPhoneAgreementEvents, s.readTakeOverEvents,
	}
	found.events = make([][]CaseEvent, len(readers))
	steps := make([]func(context.Context) error, len(readers), len(readers)+1)
	for i, read := range readers {
		steps[i] = func(ctx context.Context) (err error) {
			found.events[i], err = read(ctx, caseID, &found)
			return err
		}
	}
	steps = append(steps, readInto(&found.head.Studio, s.GetStudio))
	if err := s.Together(ctx, steps...); err != nil {
		return CaseHistory{}, err
	}
	found.head.Events = found.put()
	return found.head, nil
}

func (found *historySources) put() []CaseEvent {
	events := append(found.linkEvents(), slices.Concat(found.events...)...)
	latest := map[string]CaseEvent{}
	for i := range events {
		event := &events[i]
		if event.Signature != nil && event.Signature.Image == "" && !found.signed[*event.Signature] {
			event.Signature = nil
		}
		if event.Kind == EventConfirmed {
			event.What = agreedVerb(event) + event.Subject
			if event.series != "" && event.version > latest[event.series].version {
				latest[event.series] = *event
			}
		}
		if event.Document != nil && event.Lines == nil && (event.Kind == EventConfirmed || event.Kind == EventRefused) {
			event.Lines = found.contents[*event.Document]
		}
	}
	for i := range events {
		if newer := latest[events[i].series]; events[i].Kind == EventConfirmed && newer.version > events[i].version {
			events[i].Later = "後來業主又確認了" + newer.Subject
		}
	}
	slices.SortStableFunc(events, func(a, b CaseEvent) int {
		return cmp.Or(b.At.Compare(a.At), cmp.Compare(eventOrder[b.Kind], eventOrder[a.Kind]), cmp.Compare(b.Key, a.Key))
	})
	return events
}

var eventOrder = map[EventKind]int{EventSent: -2, EventOpened: -1, EventDateChanged: 1, EventBillWithdrawn: 1, EventLinkClosed: 2}

func agreedVerb(event *CaseEvent) string {
	switch {
	case event.Signature != nil && (event.Document.Kind == string(ShareAcceptance) || event.Document.Kind == string(ShareHandover)):
		return "簽收"
	case event.Signature != nil:
		return "簽名同意"
	default:
		return "按了確認："
	}
}

func eventKey(source string, id int64) string {
	return fmt.Sprintf("%s-%d", source, id)
}

func (s *Store) readCaseMilestones(ctx context.Context, caseID int64, found *historySources) ([]CaseEvent, error) {
	var acceptedAt, handoverAt sql.NullString
	var acceptedBy, handoverBy string
	err := s.db.QueryRowContext(ctx, `SELECT name, client_name, address, accepted_at, accepted_by, handover_signed_at, handover_signed_by FROM cases WHERE id = ?`, caseID).
		Scan(&found.head.CaseName, &found.head.ClientName, &found.head.Address, &acceptedAt, &acceptedBy, &handoverAt, &handoverBy)
	if err != nil {
		return nil, notFoundIfNoRows(err)
	}
	events := []CaseEvent{}
	for _, signed := range []struct {
		at      sql.NullString
		by      string
		kind    ShareKind
		sign    SignatureKind
		subject string
	}{{acceptedAt, acceptedBy, ShareAcceptance, SignAcceptance, "完工驗收"}, {handoverAt, handoverBy, ShareHandover, SignHandover, "交屋清單"}} {
		if at := parseTime(signed.at); at != nil {
			events = append(events, CaseEvent{Key: string(signed.kind), Kind: EventConfirmed, At: *at, Who: signed.by, Subject: signed.subject,
				Document: &EventDocument{string(signed.kind), caseID}, Signature: &EventSignature{Kind: signed.sign, ID: caseID}})
		}
	}
	return events, nil
}

func (s *Store) readSignedKinds(ctx context.Context, caseID int64, found *historySources) ([]CaseEvent, error) {
	return nil, eachRow(ctx, s.db, "signed documents", `SELECT kind, target_id FROM signatures WHERE case_id = ?`, []any{caseID}, func(row rowScanner) error {
		var signature EventSignature
		err := row.Scan(&signature.Kind, &signature.ID)
		found.signed[signature] = true
		return err
	})
}

func eventAmount(amount sql.NullInt64) *int64 {
	if !amount.Valid {
		return nil
	}
	return &amount.Int64
}

func crewOf(trade string) string {
	if trade = strings.TrimSpace(trade); trade == "" {
		return "師傅"
	}
	return trade + "師傅"
}

func placed(space, text string) string {
	return strings.TrimSpace(strings.TrimSpace(space) + " " + strings.TrimSpace(text))
}

func textLines(text string) []EventLine {
	lines := []EventLine{}
	for line := range strings.Lines(text) {
		if line = strings.TrimSpace(line); line != "" {
			lines = append(lines, EventLine{Text: line})
		}
	}
	return lines
}
