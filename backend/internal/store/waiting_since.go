package store

const openCrewIssueSince = `(SELECT MIN(i.created_at) FROM crew_issues i WHERE i.case_id = cases.id AND i.status = '` + string(CrewIssueOpen) + `' AND `

const clientReplySince = `LEAST(
	(SELECT MIN(cr.created_at) FROM client_requests cr WHERE cr.case_id = cases.id AND cr.status = '` + string(ClientRequestReceived) + `'),
	(SELECT MIN(ap.reply_at) FROM case_appointments ap WHERE ap.case_id = cases.id AND ap.reply_status = '` + string(AppointmentReplyReschedule) + `'),
	(SELECT MIN(r.asked_at) FROM client_list_asks r WHERE r.case_id = cases.id AND r.settled_at IS NULL AND r.answered_at IS NULL),
	(SELECT MIN(p.asked_at) FROM design_proposals p WHERE p.case_id = cases.id AND p.status = '` + string(ProposalAsked) + `' AND NOT ` + newerSentProposal + `))`

var waitingSinceColumn = `json_strip_nulls(json_build_object(
	'crewIssuesWaiting', ` + openCrewIssueSince + `i.waiting),
	'crewIssues', ` + openCrewIssueSince + `NOT i.waiting),
	'crewChangeDrafts', (SELECT MIN(i.created_at) FROM change_orders o JOIN crew_issues i ON i.change_order_id = o.id JOIN ` + siteVisits + ` ka ON ka.id = i.crew_assignment_id
		WHERE o.case_id = cases.id AND o.status = '` + string(ChangeOrderDraft) + `' AND o.parked_at IS NULL AND i.status = '` + string(CrewIssueHandled) + `' AND i.waiting AND ka.done_at IS NULL),
	'crewResults', (SELECT MIN(o.decided_at) FROM crew_issues i JOIN change_orders o ON o.id = i.change_order_id WHERE i.case_id = cases.id AND ` + crewResultUntold + `),
	'changeShifts', (SELECT MIN(o.decided_at) FROM change_orders o WHERE o.case_id = cases.id AND ` + changeOrderShiftOpen + `),
	'crewFixes', (SELECT MIN(i.fix_asked_at) FROM crew_issues i WHERE i.case_id = cases.id AND ` + crewFixOpen + `),
	'crewReschedules', (SELECT MIN(ka.reschedule_requested_at) FROM ` + siteVisits + ` ka WHERE ka.case_id = cases.id AND ` + crewAsksReschedule + `),
	'standInAnswers', (SELECT MIN(q.answered_at) FROM ` + unseenStandInAnswers + `),
	'clientReplies', ` + clientReplySince + `,
	'transferReports', (SELECT MIN(tr.reported_at) FROM payment_transfer_reports tr JOIN payment_milestones m ON m.id = tr.milestone_id
		WHERE m.case_id = cases.id AND tr.resolution = '' AND ` + awaitingClientPayment + `),
	'workOrders', (SELECT MIN(w.objected_at) FROM crew_work_orders w WHERE w.case_id = cases.id AND w.confirmed_at IS NULL),
	'selectionsToRedo', (SELECT MIN(s.rejected_at) FROM material_selections s WHERE s.case_id = cases.id AND s.status = '` + string(SelectionRejected) + `' AND NOT ` + selectionReplacedAfter + `),
	'crewClaims', (SELECT MIN(kc.created_at) FROM crew_claims kc WHERE kc.case_id = cases.id AND kc.status = '` + string(CrewClaimPending) + `'),
	'crewPayUnset', (SELECT MIN(a.done_confirmed_at) FROM crew_assignments a WHERE a.case_id = cases.id AND ` + crewPayNeverSet + `),
	'defectReports', (SELECT MIN(d.created_at) FROM defect_reports d WHERE d.case_id = cases.id AND d.status = '` + string(DefectReportOpen) + `'),
	'repairs', (SELECT MIN(r.created_at) FROM repair_requests r WHERE r.case_id = cases.id AND r.status = '` + string(RepairOpen) + `')))`
