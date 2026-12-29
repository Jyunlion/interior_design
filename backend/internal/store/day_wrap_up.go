package store

import (
	"context"
	"slices"
)

type WrapUpSite struct {
	CaseID   int64    `json:"caseId"`
	CaseName string   `json:"caseName"`
	Log      *SiteLog `json:"log"`
	PhotoIDs []int64  `json:"photoIds"`
}

type WrapUpAgreement struct {
	PlacedPhoneAgreement
	DatesSettled bool `json:"datesSettled"`
}

type WrapUpDelivery struct {
	MaterialOrder
	CaseName string `json:"caseName"`
}

type DayWrapUp struct {
	Day        string            `json:"day"`
	Sites      []WrapUpSite      `json:"sites"`
	Agreements []WrapUpAgreement `json:"agreements"`
	Deliveries []WrapUpDelivery  `json:"deliveries"`

	MissingDrawings []WrapUpMissingDrawings `json:"missingDrawings"`
	UnseenChanges   []WrapUpUnseenChange    `json:"unseenChanges"`

	PayNotices []PayNotice `json:"payNotices"`

	Leaves []WrapUpLeave `json:"leaves"`

	CrewFixes []WrapUpCrewFix `json:"crewFixes"`
}

func (s *Store) DayWrapUp(ctx context.Context) (DayWrapUp, error) {
	today := s.today()
	wrapUp := DayWrapUp{Day: today}
	var logs []WrapUpSite
	var logPhotos map[int64][]int64
	var loose []WrapUpSite
	var arriving crewsArriving
	var leaves []WrapUpLeave
	var leaveChecks []WorkStandardList
	err := s.concurrently(ctx,
		readOn(&logs, today, s.lastLogsOfDay),
		readOn(&logPhotos, today, s.photosInLogsOfDay),
		readOn(&loose, today, s.photosOutsideLogs),
		readOn(&wrapUp.Agreements, today, s.phoneAgreementsSince),
		readOn(&wrapUp.Deliveries, today, s.deliveriesWithoutExpense),
		readOn(&wrapUp.PayNotices, today, s.crewsNotToldOfPayment),
		readOn(&leaves, today, s.leavesOfDay),
		readInto(&leaveChecks, s.ListLeaveChecks),
		readInto(&wrapUp.CrewFixes, s.crewFixesToWrapUp),
		readOn(&arriving, shiftDate(today, 1), s.crewsArrivingOn))
	if err != nil {
		return DayWrapUp{}, err
	}
	for i := range logs {
		logs[i].Log.PhotoIDs = nonNilIDs(logPhotos[logs[i].Log.ID])
	}
	wrapUp.MissingDrawings, wrapUp.UnseenChanges = arriving.missing, arriving.unseen
	wrapUp.Leaves = s.leavesToWrapUp(leaves, leaveChecks)
	wrapUp.Sites = withLoosePhotos(logs, loose)
	return wrapUp, nil
}

func readOn[T any](target *T, day string, read func(context.Context, string) (T, error)) func(context.Context) error {
	return readInto(target, func(ctx context.Context) (T, error) { return read(ctx, day) })
}

func withLoosePhotos(logs, loose []WrapUpSite) []WrapUpSite {
	sites := append([]WrapUpSite{}, logs...)
	for _, site := range loose {
		if at := slices.IndexFunc(sites, func(other WrapUpSite) bool { return other.CaseID == site.CaseID }); at >= 0 {
			sites[at].PhotoIDs = append(sites[at].PhotoIDs, site.PhotoIDs...)
		} else {
			sites = append(sites, site)
		}
	}
	return sites
}

func (s *Store) lastLogsOfDay(ctx context.Context, day string) ([]WrapUpSite, error) {
	sites := []WrapUpSite{}
	err := eachRow(ctx, s.db, "logs of the day",
		`SELECT `+siteLogColumns+`, (SELECT c.name FROM cases c WHERE c.id = case_id) FROM site_logs
		 WHERE id IN (SELECT DISTINCT ON (l.case_id) l.id FROM site_logs l JOIN `+realCases+` c ON c.id = l.case_id WHERE c.archived_at IS NULL AND l.log_date = ? AND NOT l.from_intake ORDER BY l.case_id, l.only_me, l.id DESC)
		 ORDER BY case_id`, []any{day},
		func(row rowScanner) error {
			site := WrapUpSite{PhotoIDs: []int64{}}
			log, err := scanSiteLog(row, &site.CaseName)
			site.CaseID, site.Log = log.CaseID, &log
			sites = append(sites, site)
			return err
		})
	return sites, err
}

func (s *Store) photosInLogsOfDay(ctx context.Context, day string) (map[int64][]int64, error) {
	photos := map[int64][]int64{}
	err := eachRow(ctx, s.db, "photos in the logs of the day",
		`SELECT p.site_log_id, p.id FROM photos p JOIN site_logs l ON l.id = p.site_log_id WHERE l.log_date = ? ORDER BY p.log_position, p.id`, []any{day},
		func(row rowScanner) error {
			var logID, photoID int64
			err := row.Scan(&logID, &photoID)
			photos[logID] = append(photos[logID], photoID)
			return err
		})
	return photos, err
}

func (s *Store) photosOutsideLogs(ctx context.Context, day string) ([]WrapUpSite, error) {
	sites := []WrapUpSite{}
	err := eachRow(ctx, s.db, "photos of the day outside a log",
		`SELECT c.id, c.name, p.id FROM photos p JOIN `+realCases+` c ON c.id = p.case_id
		 WHERE c.archived_at IS NULL AND p.created_at >= ? AND p.site_log_id IS NULL AND NOT p.client_upload AND NOT p.link_upload
		   AND (p.crew_photo_item_id IS NOT NULL OR (p.photo_spot_id IS NOT NULL AND p.spot_taken_on = ?))
		 ORDER BY c.id, p.id`, []any{startOfDay(day), day},
		func(row rowScanner) error {
			var site WrapUpSite
			var photoID int64
			if err := row.Scan(&site.CaseID, &site.CaseName, &photoID); err != nil {
				return err
			}
			if last := len(sites) - 1; last >= 0 && sites[last].CaseID == site.CaseID {
				sites[last].PhotoIDs = append(sites[last].PhotoIDs, photoID)
				return nil
			}
			site.PhotoIDs = []int64{photoID}
			sites = append(sites, site)
			return nil
		})
	return sites, err
}

func (s *Store) phoneAgreementsSince(ctx context.Context, day string) ([]WrapUpAgreement, error) {
	agreements := []WrapUpAgreement{}
	err := eachRow(ctx, s.db, "phone agreements of the day",
		`SELECT a.id IS NULL OR a.done_at IS NOT NULL OR a.called_off_at IS NOT NULL OR COALESCE(a.confirmed_at >= said.agreed_at, FALSE) OR COALESCE(a.dates_changed_at >= said.agreed_at, FALSE), `+placedPhoneAgreementColumns+`
		 WHERE said.agreed_at >= ? AND c.is_sample IS NOT TRUE AND c.archived_at IS NULL
		 ORDER BY said.agreed_at, said.id`, []any{startOfDay(day)},
		func(row rowScanner) error {
			var agreement WrapUpAgreement
			placed, err := scanPlacedPhoneAgreement(row, &agreement.DatesSettled)
			agreement.PlacedPhoneAgreement = placed
			agreements = append(agreements, agreement)
			return err
		})
	return agreements, err
}

func (s *Store) deliveriesWithoutExpense(ctx context.Context, day string) ([]WrapUpDelivery, error) {
	deliveries := []WrapUpDelivery{}
	err := eachRow(ctx, s.db, "deliveries of the day without an expense",
		`SELECT `+materialOrderColumns+`, c.name FROM material_orders mo JOIN `+realCases+` c ON c.id = mo.case_id
		 WHERE c.archived_at IS NULL AND mo.arrived_on = ? AND mo.expense_id IS NULL ORDER BY mo.id`, []any{day},
		func(row rowScanner) error {
			var delivery WrapUpDelivery
			order, err := scanMaterialOrder(row, day, &delivery.CaseName)
			delivery.MaterialOrder = order
			deliveries = append(deliveries, delivery)
			return err
		})
	return deliveries, err
}
