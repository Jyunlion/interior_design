package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
)

type PhoneAgreementKind string

const (
	AgreedDate   PhoneAgreementKind = "date"
	AgreedPrice  PhoneAgreementKind = "price"
	AgreedMethod PhoneAgreementKind = "method"
	AgreedOther  PhoneAgreementKind = "other"
)

const (
	maxPhoneAgreementRunes = 200
	maxPhoneAgreementPlace = 12
	phoneAgreementLookback = 60
)

var phoneAgreementNames = map[PhoneAgreementKind]string{AgreedDate: "日期", AgreedPrice: "價錢", AgreedMethod: "做法", AgreedOther: "其他"}

type PhoneAgreement struct {
	ID       int64              `json:"id"`
	Kind     PhoneAgreementKind `json:"kind"`
	Text     string             `json:"text"`
	CrewName string             `json:"crewName"`
	AgreedAt time.Time          `json:"agreedAt"`
	ToldAt   *time.Time         `json:"toldAt"`
}

type PhoneAgreementVisit struct {
	ID       int64  `json:"id"`
	CaseID   int64  `json:"caseId"`
	CaseName string `json:"caseName"`
	Trade    string `json:"trade"`
	CrewDates
	Unconfirmed bool `json:"unconfirmed,omitempty"`
}

type PlacedPhoneAgreement struct {
	PhoneAgreement
	CaseID   int64                `json:"caseId"`
	CaseName string               `json:"caseName"`
	Visit    *PhoneAgreementVisit `json:"visit"`
}

type PhoneAgreementPlace struct {
	VisitID   int64 `json:"visitId"`
	ContactID int64 `json:"contactId"`
}

type PhoneAgreementDraft struct {
	PhoneAgreementPlace
	CrewName string                `json:"crewName"`
	Visits   []PhoneAgreementVisit `json:"visits"`
}

type PhoneAgreementInput struct {
	PhoneAgreementPlace
	Kind PhoneAgreementKind `json:"kind"`
	Text string             `json:"text"`
}

const visitPhoneAgreements = `COALESCE((SELECT CAST(json_agg(json_build_object('id', said.id, 'kind', said.kind, 'text', said.said, 'crewName', said.crew_name, 'agreedAt', said.agreed_at, 'toldAt', said.told_at)
	ORDER BY said.agreed_at DESC, said.id DESC) AS TEXT) FROM crew_phone_agreements said WHERE said.crew_assignment_id = a.id), '')`

func decodePhoneAgreements(raw string) ([]PhoneAgreement, error) {
	if raw == "" {
		return nil, nil
	}
	var agreements []PhoneAgreement
	if err := json.Unmarshal([]byte(raw), &agreements); err != nil {
		return nil, fmt.Errorf("decode phone agreements: %w", err)
	}
	return agreements, nil
}

var placedPhoneAgreementColumns = `said.id, said.kind, said.said, said.crew_name, said.agreed_at, said.told_at, COALESCE(c.id, 0), COALESCE(c.name, ''),
	a.id, COALESCE(a.trade, ''), CASE WHEN a.id IS NOT NULL THEN CAST(` + crewEntryDayOf("a") + ` AS TEXT) END, COALESCE(a.ends_on, '')
	FROM crew_phone_agreements said LEFT JOIN cases c ON c.id = said.case_id LEFT JOIN crew_assignments a ON a.id = said.crew_assignment_id`

func scanPlacedPhoneAgreement(row rowScanner, leading ...any) (PlacedPhoneAgreement, error) {
	var agreement PlacedPhoneAgreement
	var agreedAt string
	var toldAt sql.NullString
	var visitID sql.NullInt64
	visit := PhoneAgreementVisit{}
	if err := row.Scan(append(leading, &agreement.ID, &agreement.Kind, &agreement.Text, &agreement.CrewName, &agreedAt, &toldAt, &agreement.CaseID, &agreement.CaseName, &visitID, &visit.Trade, scanEntryDay(&visit.StartsOn), &visit.EndsOn)...); err != nil {
		return agreement, err
	}
	agreement.AgreedAt, agreement.ToldAt = mustParseTime(agreedAt), parseTime(toldAt)
	if visitID.Valid {
		visit.ID, visit.CaseID, visit.CaseName = visitID.Int64, agreement.CaseID, agreement.CaseName
		agreement.Visit = &visit
	}
	return agreement, nil
}

func (s *Store) contactPhoneAgreements(ctx context.Context, contactID int64) ([]PlacedPhoneAgreement, error) {
	agreements := []PlacedPhoneAgreement{}
	err := eachRow(ctx, s.db, "phone agreements of a crew",
		`SELECT `+placedPhoneAgreementColumns+` JOIN crew_contacts k ON k.id = ?
		 WHERE (said.crew_contact_id = k.id OR (said.crew_contact_id IS NULL AND (said.crew_name = k.name OR said.crew_name = ANY(`+crewAliasesOf+`)))) AND c.is_sample IS NOT TRUE
		 ORDER BY said.agreed_at DESC, said.id DESC LIMIT ?`, []any{contactID, maxCrewContactHistory},
		func(row rowScanner) error {
			agreement, err := scanPlacedPhoneAgreement(row)
			agreements = append(agreements, agreement)
			return err
		})
	return agreements, err
}

type phoneAgreementOwner struct {
	caseID    int64
	contactID int64
	crewName  string
	sample    bool
}

func (s *Store) phoneAgreementOwner(ctx context.Context, place PhoneAgreementPlace) (phoneAgreementOwner, error) {
	var owner phoneAgreementOwner
	if place.VisitID == 0 {
		owner.contactID = place.ContactID
		err := s.db.QueryRowContext(ctx, `SELECT name FROM crew_contacts WHERE id = ?`, place.ContactID).Scan(&owner.crewName)
		return owner, notFoundIfNoRows(err)
	}
	err := s.db.QueryRowContext(ctx,
		`SELECT a.case_id, a.crew_name, c.is_sample, CASE WHEN c.is_sample THEN 0 ELSE COALESCE((SELECT k.id FROM crew_contacts k WHERE `+crewContactMatch+` ORDER BY a.crew_name = k.name DESC, k.id LIMIT 1), 0) END
		 FROM crew_assignments a JOIN cases c ON c.id = a.case_id WHERE a.id = ?`, place.VisitID).Scan(&owner.caseID, &owner.crewName, &owner.sample, &owner.contactID)
	return owner, notFoundIfNoRows(err)
}

func (s *Store) PhoneAgreementDraft(ctx context.Context, place PhoneAgreementPlace) (PhoneAgreementDraft, error) {
	owner, err := s.phoneAgreementOwner(ctx, place)
	if err != nil {
		return PhoneAgreementDraft{}, err
	}
	draft := PhoneAgreementDraft{PhoneAgreementPlace: PhoneAgreementPlace{VisitID: place.VisitID, ContactID: owner.contactID}, CrewName: owner.crewName}
	if draft.Visits, err = s.phoneAgreementVisits(ctx, place.VisitID, owner); err != nil {
		return PhoneAgreementDraft{}, err
	}
	if place.VisitID == 0 {
		draft.VisitID = likeliestVisit(draft.Visits, s.today())
	}
	return draft, nil
}

func (s *Store) phoneAgreementVisits(ctx context.Context, visitID int64, owner phoneAgreementOwner) ([]PhoneAgreementVisit, error) {
	visits := []PhoneAgreementVisit{}
	since := s.Now().AddDate(0, 0, -phoneAgreementLookback).Format(time.DateOnly)
	err := eachRow(ctx, s.db, "visits a phone agreement can be about",
		`SELECT a.id, a.case_id, c.name, a.trade, CAST(`+crewEntryDayOf("a")+` AS TEXT), a.ends_on,
		   a.confirmed_at IS NULL AND a.done_at IS NULL AND a.called_off_at IS NULL AND a.reschedule_requested_at IS NULL AND a.crew_name <> '' AND a.ends_on >= ?
		 FROM crew_assignments a JOIN cases c ON c.id = a.case_id
		 WHERE a.id = ? OR (NOT ? AND NOT c.is_sample AND c.archived_at IS NULL AND a.called_off_at IS NULL AND a.ends_on >= ?
		   AND ((? <> '' AND a.crew_name = ?) OR a.id IN (SELECT m.assignment_id FROM `+crewAssignmentMatches+` m WHERE m.contact_id = ?)))
		 ORDER BY a.id = ? DESC, a.ends_on >= ? DESC, CASE WHEN a.ends_on >= ? THEN a.starts_on END, a.ends_on DESC, a.id LIMIT ?`,
		[]any{s.today(), visitID, owner.sample, since, owner.crewName, owner.crewName, owner.contactID, visitID, s.today(), s.today(), maxPhoneAgreementPlace},
		func(row rowScanner) error {
			var visit PhoneAgreementVisit
			err := row.Scan(&visit.ID, &visit.CaseID, &visit.CaseName, &visit.Trade, scanEntryDay(&visit.StartsOn), &visit.EndsOn, &visit.Unconfirmed)
			visits = append(visits, visit)
			return err
		})
	return visits, err
}

func likeliestVisit(visits []PhoneAgreementVisit, today string) int64 {
	if len(visits) == 0 {
		return 0
	}
	closeness := func(visit PhoneAgreementVisit) int {
		switch {
		case visit.EndsOn < today:
			return 2
		case visit.StartsOn > today:
			return 1
		default:
			return 0
		}
	}
	return slices.MinFunc(visits, func(a, b PhoneAgreementVisit) int { return cmp.Compare(closeness(a), closeness(b)) }).ID
}

func (input PhoneAgreementInput) normalized() (PhoneAgreementInput, error) {
	input.Text = strings.Join(strings.Fields(input.Text), " ")
	if input.Text == "" || tooLong(input.Text, maxPhoneAgreementRunes) {
		return input, fmt.Errorf("%w: a phone agreement needs one short sentence", ErrInvalid)
	}
	if phoneAgreementNames[input.Kind] == "" {
		return input, fmt.Errorf("%w: unknown kind of phone agreement", ErrInvalid)
	}
	return input, nil
}

func (s *Store) RecordPhoneAgreement(ctx context.Context, input PhoneAgreementInput) (PlacedPhoneAgreement, error) {
	input, err := input.normalized()
	if err != nil {
		return PlacedPhoneAgreement{}, err
	}
	owner, err := s.phoneAgreementOwner(ctx, input.PhoneAgreementPlace)
	if err != nil {
		return PlacedPhoneAgreement{}, err
	}
	var id int64
	if err := s.db.QueryRowContext(ctx,
		`INSERT INTO crew_phone_agreements (case_id, crew_assignment_id, crew_contact_id, crew_name, kind, said, agreed_at)
		 VALUES (NULLIF(CAST(? AS BIGINT), 0), NULLIF(CAST(? AS BIGINT), 0), NULLIF(CAST(? AS BIGINT), 0), ?, ?, ?, ?) RETURNING id`,
		owner.caseID, input.VisitID, owner.contactID, owner.crewName, input.Kind, input.Text, s.timestamp()).Scan(&id); err != nil {
		return PlacedPhoneAgreement{}, fmt.Errorf("record phone agreement: %w", err)
	}
	return scanPlacedPhoneAgreement(s.db.QueryRowContext(ctx, `SELECT `+placedPhoneAgreementColumns+` WHERE said.id = ?`, id))
}

func (s *Store) MarkPhoneAgreementTold(ctx context.Context, id int64) error {
	return s.changePhoneAgreement(ctx, "mark phone agreement told", `UPDATE crew_phone_agreements SET told_at = ? WHERE id = ?`, s.timestamp(), id)
}

func (s *Store) ForgetPhoneAgreementTold(ctx context.Context, id int64) error {
	return s.changePhoneAgreement(ctx, "forget phone agreement told", `UPDATE crew_phone_agreements SET told_at = NULL WHERE id = ?`, id)
}

func (s *Store) DeletePhoneAgreement(ctx context.Context, id int64) error {
	return s.changePhoneAgreement(ctx, "delete phone agreement", `DELETE FROM crew_phone_agreements WHERE id = ?`, id)
}

func (s *Store) changePhoneAgreement(ctx context.Context, what, query string, args ...any) error {
	result, err := s.db.ExecContext(ctx, query, args...)
	if err != nil {
		return fmt.Errorf("%s: %w", what, err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

const agreedByPhoneOnly = "這是設計師記的，師傅沒有在連結上確認。"

func (s *Store) readPhoneAgreementEvents(ctx context.Context, caseID int64, _ *historySources) ([]CaseEvent, error) {
	events := []CaseEvent{}
	err := eachRow(ctx, s.db, "phone agreement events", `SELECT `+placedPhoneAgreementColumns+` WHERE said.case_id = ?`, []any{caseID}, func(row rowScanner) error {
		agreement, err := scanPlacedPhoneAgreement(row)
		if err != nil {
			return err
		}
		crew := "師傅"
		event := CaseEvent{Key: eventKey("phone_agreed", agreement.ID), Kind: EventPhoneAgreed, At: agreement.AgreedAt, Who: byDesigner, PrivateNote: agreement.Text, Unknown: agreedByPhoneOnly}
		if agreement.Visit != nil {
			crew = crewOf(agreement.Visit.Trade)
			event.Document = &EventDocument{string(ShareCrew), agreement.Visit.ID}
		}
		event.CrewName = agreement.CrewName
		event.What = "記下和" + crew + "電話講好的" + phoneAgreementNames[agreement.Kind]
		event.Subject = event.What
		if agreement.ToldAt != nil {
			event.LastAt = agreement.ToldAt
		}
		events = append(events, event)
		return nil
	})
	return events, err
}
