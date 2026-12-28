package store

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const maxCrewWorkPhotos = 30

type CrewBookVisit struct {
	ID        int64  `json:"id"`
	CaseID    int64  `json:"caseId"`
	CaseName  string `json:"caseName"`
	Trade     string `json:"trade"`
	StartsOn  string `json:"startsOn"`
	EndsOn    string `json:"endsOn"`
	Confirmed bool   `json:"confirmed"`

	calendar *domain.WorkCalendar
}

type CrewBookEntry struct {
	ContactID int64           `json:"contactId"`
	Visits    []CrewBookVisit `json:"visits"`
	Unpaid    int64           `json:"unpaid"`
	LastCase  string          `json:"lastCase"`
}

type CrewWorkPhoto struct {
	PhotoID  int64  `json:"photoId"`
	CaseName string `json:"caseName"`
	Trade    string `json:"trade"`
	TakenOn  string `json:"takenOn"`
}

func (s *Store) CrewBook(ctx context.Context) ([]CrewBookEntry, error) {
	var visits map[int64][]CrewBookVisit
	var unpaid map[int64]int64
	var lastCases map[int64]string
	err := s.Together(ctx,
		func(ctx context.Context) (err error) {
			visits, err = s.crewBookVisits(ctx)
			return err
		},
		func(ctx context.Context) (err error) {
			unpaid, err = s.crewBookUnpaid(ctx)
			return err
		},
		func(ctx context.Context) (err error) {
			lastCases, err = s.crewBookLastCases(ctx)
			return err
		},
	)
	if err != nil {
		return nil, err
	}
	known := map[int64]bool{}
	for contactID := range visits {
		known[contactID] = true
	}
	for contactID := range unpaid {
		known[contactID] = true
	}
	for contactID := range lastCases {
		known[contactID] = true
	}
	entries := []CrewBookEntry{}
	for contactID := range known {
		entries = append(entries, CrewBookEntry{ContactID: contactID, Visits: append([]CrewBookVisit{}, visits[contactID]...), Unpaid: unpaid[contactID], LastCase: lastCases[contactID]})
	}
	slices.SortFunc(entries, func(a, b CrewBookEntry) int { return cmp.Compare(a.ContactID, b.ContactID) })
	return entries, nil
}

func (s *Store) crewBookVisits(ctx context.Context) (map[int64][]CrewBookVisit, error) {
	visits := map[int64][]CrewBookVisit{}
	err := eachRow(ctx, s.db, "crew book visits",
		`SELECT m.contact_id, a.id, a.case_id, c.name, a.trade, CAST(`+crewEntryDayOf("a")+` AS TEXT), a.ends_on, a.confirmed_at IS NOT NULL
		 FROM `+crewAssignmentMatches+` m JOIN `+siteVisits+` a ON a.id = m.assignment_id JOIN `+realCases+` c ON c.id = a.case_id
		 WHERE a.done_at IS NULL AND c.archived_at IS NULL AND a.ends_on >= ?
		 ORDER BY a.starts_on, a.ends_on, a.id`, []any{s.taipeiToday()},
		func(row rowScanner) error {
			var contactID int64
			var visit CrewBookVisit
			var entry string
			if err := row.Scan(&contactID, &visit.ID, &visit.CaseID, &visit.CaseName, &visit.Trade, &entry, &visit.EndsOn, &visit.Confirmed); err != nil {
				return err
			}
			scan, err := decodeCrewEntry([]byte(entry))
			if err != nil {
				return err
			}
			calendar := scan.calendar().ForCrew(scan.SundayWork)
			visit.calendar = &calendar
			visit.StartsOn = visit.calendar.CrewEntersOn(scan.StartsOn, scan.EndsOn, false)
			visits[contactID] = append(visits[contactID], visit)
			return nil
		})
	for _, upcoming := range visits {
		slices.SortStableFunc(upcoming, func(a, b CrewBookVisit) int { return cmp.Compare(a.StartsOn, b.StartsOn) })
	}
	return visits, err
}

func (s *Store) crewBookUnpaid(ctx context.Context) (map[int64]int64, error) {
	unpaid := map[int64]int64{}
	err := eachRow(ctx, s.db, "crew book unpaid",
		`SELECT n.contact_id, SUM(e.amount)
		 FROM `+crewNameKeys+` n JOIN case_expenses e ON e.payee = n.crew_name
		 WHERE e.paid = 0 AND `+notOfSample("e.case_id")+`
		 GROUP BY n.contact_id`, nil,
		func(row rowScanner) error {
			var contactID, amount int64
			if err := row.Scan(&contactID, &amount); err != nil {
				return err
			}
			unpaid[contactID] = amount
			return nil
		})
	return unpaid, err
}

func (s *Store) crewBookLastCases(ctx context.Context) (map[int64]string, error) {
	lastCases := map[int64]string{}
	err := eachRow(ctx, s.db, "crew book last cases",
		`SELECT DISTINCT ON (m.contact_id) m.contact_id, c.name
		 FROM `+crewAssignmentMatches+` m JOIN `+siteVisits+` a ON a.id = m.assignment_id JOIN `+realCases+` c ON c.id = a.case_id
		 WHERE a.done_at IS NOT NULL OR a.ends_on < ?
		 ORDER BY m.contact_id, a.ends_on DESC, a.id DESC`, []any{s.taipeiToday()},
		func(row rowScanner) error {
			var contactID int64
			var caseName string
			if err := row.Scan(&contactID, &caseName); err != nil {
				return err
			}
			lastCases[contactID] = caseName
			return nil
		})
	return lastCases, err
}

func (s *Store) crewContactPhotos(ctx context.Context, contactID int64) ([]CrewWorkPhoto, error) {
	photos := []CrewWorkPhoto{}
	err := eachRow(ctx, s.db, "crew work photos",
		`SELECT p.id, c.name, a.trade, p.created_at
		 FROM crew_contacts k JOIN crew_assignments a ON `+crewContactMatch+` JOIN `+realCases+` c ON c.id = a.case_id
		 JOIN photos p ON p.case_id = a.case_id AND (p.crew_assignment_id = a.id OR p.crew_rework_assignment_id = a.id
		   OR p.crew_photo_item_id IN (SELECT i.id FROM crew_photo_items i WHERE i.crew_assignment_id = a.id))
		 WHERE k.id = ?
		 ORDER BY p.created_at DESC, p.id DESC
		 LIMIT ?`, []any{contactID, maxCrewWorkPhotos},
		func(row rowScanner) error {
			var photo CrewWorkPhoto
			var createdAt string
			if err := row.Scan(&photo.PhotoID, &photo.CaseName, &photo.Trade, &createdAt); err != nil {
				return err
			}
			takenAt, err := time.Parse(time.RFC3339, createdAt)
			if err != nil {
				return fmt.Errorf("parse crew photo time: %w", err)
			}
			photo.TakenOn = takenAt.In(domain.Taipei).Format(time.DateOnly)
			photos = append(photos, photo)
			return nil
		})
	return photos, err
}
