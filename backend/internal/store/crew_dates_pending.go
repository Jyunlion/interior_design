package store

type CrewRescheduleAsk struct {
	AssignmentID int64  `json:"assignmentId"`
	Trade        string `json:"trade"`
	CrewName     string `json:"crewName,omitempty"`
	CrewDates
	WantsStartsOn string `json:"wantsStartsOn"`
}

type UntoldCrewDates struct {
	AssignmentID int64  `json:"assignmentId"`
	Trade        string `json:"trade"`
	CrewName     string `json:"crewName,omitempty"`
	CrewDates
	KnownStartsOn string `json:"knownStartsOn"`
}

type crewDatesScan struct {
	EntersOn crewEntryDay `json:"entersOn"`
	EndsOn   string       `json:"endsOn"`
}

func (scan crewDatesScan) dates() CrewDates {
	return CrewDates{StartsOn: string(scan.EntersOn), EndsOn: scan.EndsOn}
}

type crewRescheduleScan struct {
	AssignmentID int64  `json:"assignmentId"`
	Trade        string `json:"trade"`
	CrewName     string `json:"crewName"`
	crewDatesScan
	WantsOn crewEntryDay `json:"wantsOn"`
}

type crewDatesMovedScan struct {
	AssignmentID int64  `json:"assignmentId"`
	Trade        string `json:"trade"`
	CrewName     string `json:"crewName"`
	crewDatesScan
	Known          *crewDatesScan `json:"known"`
	KnownConfirmed bool           `json:"knownConfirmed"`
	Told           *CrewDates     `json:"told"`
}

const crewAsksReschedule = `ka.done_at IS NULL AND ka.reschedule_requested_at IS NOT NULL`

var crewReschedulesColumn = `(SELECT json_agg(json_build_object('assignmentId', ka.id, 'trade', ka.trade, 'crewName', ka.crew_name,
			'entersOn', ` + crewEntryDayIn("cases", "ka") + `, 'endsOn', ka.ends_on, 'wantsOn', ` + crewEntryDayInBetween("cases", "ka", "reschedule_starts_on", "reschedule_ends_on") + `) ORDER BY ka.starts_on, ka.id)
			FROM ` + siteVisits + ` ka WHERE ka.case_id = cases.id AND ` + crewAsksReschedule + `)`

var crewDatesMovedColumn = `(SELECT json_agg(json_build_object('assignmentId', ka.id, 'trade', ka.trade, 'crewName', ka.crew_name,
			'entersOn', ` + crewEntryDayIn("cases", "ka") + `, 'endsOn', ka.ends_on, 'knownConfirmed', ka.known_confirmed,
			'known', CASE WHEN ka.dates_changed_at IS NOT NULL AND ka.known_starts_on <> '' THEN json_build_object('entersOn', ` + crewEntryDayInBetween("cases", "ka", "known_starts_on", "known_ends_on") + `, 'endsOn', ka.known_ends_on) END,
			'told', CASE WHEN told.starts_on IS NOT NULL THEN json_build_object('startsOn', told.starts_on, 'endsOn', told.ends_on) END) ORDER BY ka.starts_on, ka.id)
			FROM ` + siteVisits + ` ka LEFT JOIN LATERAL (SELECT d.starts_on, d.ends_on FROM crew_date_sends d WHERE d.crew_assignment_id = ka.id ORDER BY d.sent_at DESC LIMIT 1) told ON TRUE
			WHERE ka.case_id = cases.id AND ka.done_at IS NULL AND ka.reschedule_requested_at IS NULL AND ka.confirmed_at IS NULL AND ka.dates_seen_at IS NULL
				AND (ka.dates_changed_at IS NOT NULL OR told.starts_on IS NOT NULL))`

func crewReschedulesOf(scans []crewRescheduleScan) []CrewRescheduleAsk {
	asks := make([]CrewRescheduleAsk, 0, len(scans))
	for _, scan := range scans {
		asks = append(asks, CrewRescheduleAsk{AssignmentID: scan.AssignmentID, Trade: scan.Trade, CrewName: scan.CrewName, CrewDates: scan.dates(), WantsStartsOn: string(scan.WantsOn)})
	}
	return asks
}

func crewDatesUntold(scans []crewDatesMovedScan, today string) []UntoldCrewDates {
	untold := []UntoldCrewDates{}
	for _, scan := range scans {
		current, before := scan.dates(), scan.lastHeard()
		if before == nil || current.StartsOn < today {
			continue
		}
		untold = append(untold, UntoldCrewDates{AssignmentID: scan.AssignmentID, Trade: scan.Trade, CrewName: scan.CrewName, CrewDates: current, KnownStartsOn: before.StartsOn})
	}
	return untold
}

func (scan crewDatesMovedScan) lastHeard() *CrewDates {
	current := scan.dates()
	if scan.Told != nil && *scan.Told == current {
		return nil
	}
	if scan.Known != nil {
		if known := scan.Known.dates(); known != current || scan.KnownConfirmed {
			return &known
		}
	}
	return scan.Told
}
