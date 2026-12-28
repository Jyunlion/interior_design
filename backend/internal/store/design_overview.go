package store

import (
	"context"
	"database/sql"
	"fmt"
)

type DesignVisit struct {
	StartsOn string `json:"startsOn"`
	StartsAt string `json:"startsAt"`
	Title    string `json:"title"`
}

type DesignOverviewAgreement struct {
	Status  DesignAgreementStatus `json:"status"`
	Expired bool                  `json:"expired,omitempty"`
}

type DesignStepsOverview struct {
	Total    int    `json:"total"`
	Finished int    `json:"finished"`
	NextName string `json:"nextName,omitempty"`
	NextOn   string `json:"nextOn,omitempty"`
}

type FirstMeetingOverview struct {
	Asked    int  `json:"asked"`
	Settled  int  `json:"settled"`
	Answered int  `json:"answered"`
	Done     bool `json:"done,omitempty"`
}

type DesignOverview struct {
	FirstMeeting    FirstMeetingOverview     `json:"firstMeeting"`
	Final           FinalDesign              `json:"final"`
	NextVisit       *DesignVisit             `json:"nextVisit"`
	Meetings        int                      `json:"meetings"`
	MeetingsWaiting int                      `json:"meetingsWaiting"`
	Agreement       *DesignOverviewAgreement `json:"agreement"`
	Steps           DesignStepsOverview      `json:"steps"`
	Spaces          int                      `json:"spaces"`
	MeasuredSpaces  int                      `json:"measuredSpaces"`
	SurfaceSpaces   int                      `json:"surfaceSpaces"`

	SurfaceSpacesUnchosen int `json:"surfaceSpacesUnchosen"`

	Furnishings FurnishingCount `json:"furnishings"`
}

func (s *Store) CaseDesignOverview(ctx context.Context, caseID int64) (DesignOverview, error) {
	c, err := s.GetCase(ctx, caseID)
	if err != nil {
		return DesignOverview{}, err
	}
	overview := DesignOverview{}
	places, schedule, furnishings := newSpaceSources(), SurfaceSchedule{}, FurnishingSources{}
	found, err := s.readFinalSources(ctx, c,
		func(ctx context.Context) error { return s.readDesignOverview(ctx, caseID, &overview) },
		func(ctx context.Context) error { return s.readPlaces(ctx, oneCase(caseID), places) },
		func(ctx context.Context) error { return s.readSpacesQuote(ctx, caseID, places) },
		readOf(&schedule.Rooms, caseID, s.ListMeasurements), readOf(&schedule.Finishes, caseID, s.surfaceFinishes),
		readOf(&furnishings.Wishes, caseID, s.furnishingWishes), readOf(&furnishings.Orders, caseID, s.furnishingOrders))
	if err != nil {
		return DesignOverview{}, err
	}
	overview.Final = found.finalDesign()
	overview.Spaces = len(places.spacesOf(c).Spaces)
	furnishings.Rooms, furnishings.Selections, furnishings.Items = schedule.Rooms, found.selections, found.items
	overview.Furnishings = furnishings.count()
	overview.MeasuredSpaces = len(schedule.Rooms)
	overview.SurfaceSpaces, overview.SurfaceSpacesUnchosen = schedule.withChoicesOf(found.selections).spacesBegunAndUnchosen()
	return overview, nil
}

func (s *Store) readDesignOverview(ctx context.Context, caseID int64, overview *DesignOverview) error {
	today := s.today()
	var visitOn, visitAt, visitTitle, agreementStatus, validUntil, stepName, stepOn sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT visit.starts_on, visit.starts_at, visit.title,
			(SELECT COUNT(*) FROM meeting_notes mn WHERE mn.case_id = c.id),
			(SELECT COUNT(*) FROM meeting_notes mn WHERE mn.case_id = c.id AND mn.status = ?),
			agreement.status, agreement.valid_until,
			(SELECT COUNT(*) FROM design_steps ds WHERE ds.case_id = c.id AND ds.skipped_at IS NULL),
			(SELECT COUNT(*) FROM design_steps ds WHERE ds.case_id = c.id AND ds.skipped_at IS NULL AND ds.done_at IS NOT NULL),
			step.name, step.due_on,
			`+firstMeetingAskedColumn+`, asked.settled, asked.answered, c.first_meeting_done_at IS NOT NULL
		 FROM cases c
		 LEFT JOIN LATERAL (SELECT ap.starts_on, ap.starts_at, ap.title FROM case_appointments ap WHERE ap.case_id = c.id AND ap.starts_on >= ? AND `+visitStillOn+`
			ORDER BY ap.starts_on, ap.starts_at, ap.id LIMIT 1) visit ON true
		 LEFT JOIN LATERAL (SELECT da.status, da.valid_until FROM design_agreements da WHERE da.case_id = c.id ORDER BY da.version DESC LIMIT 1) agreement ON true
		 LEFT JOIN LATERAL (SELECT ds.name, ds.due_on FROM design_steps ds WHERE ds.case_id = c.id AND ds.skipped_at IS NULL AND ds.done_at IS NULL
			ORDER BY ds.due_on, ds.id LIMIT 1) step ON true
		 LEFT JOIN LATERAL (`+firstMeetingAnswerCounts+`) asked ON true
		 WHERE c.id = ?`, MeetingSent, today, caseID).Scan(&visitOn, &visitAt, &visitTitle, &overview.Meetings, &overview.MeetingsWaiting, &agreementStatus, &validUntil,
		&overview.Steps.Total, &overview.Steps.Finished, &stepName, &stepOn,
		&overview.FirstMeeting.Asked, &overview.FirstMeeting.Settled, &overview.FirstMeeting.Answered, &overview.FirstMeeting.Done)
	if err != nil {
		return fmt.Errorf("read design overview: %w", err)
	}
	if visitOn.Valid {
		overview.NextVisit = &DesignVisit{StartsOn: visitOn.String, StartsAt: visitAt.String, Title: visitTitle.String}
	}
	if agreementStatus.Valid {
		status := DesignAgreementStatus(agreementStatus.String)
		overview.Agreement = &DesignOverviewAgreement{Status: status, Expired: designAgreementExpired(status, validUntil.String, today)}
	}
	overview.Steps.NextName, overview.Steps.NextOn = stepName.String, stepOn.String
	return nil
}
