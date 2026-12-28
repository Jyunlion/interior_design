package store

import "database/sql"

func clientReplyFields(caseID string) string {
	return `'toRedo', (SELECT COUNT(*) FROM material_selections s WHERE s.case_id = ` + caseID + ` AND s.status = '` + string(SelectionRejected) + `' AND NOT ` + selectionReplacedAfter + `),
		'needsReview', (SELECT COUNT(*) FROM client_needs n WHERE n.case_id = ` + caseID + ` AND n.needs_review),
		'outletsReview', (SELECT COUNT(*) FROM case_outlets o WHERE o.case_id = ` + caseID + ` AND o.needs_review),
		'cabinetsReview', (SELECT COUNT(*) FROM case_cabinets k WHERE k.case_id = ` + caseID + ` AND k.needs_review),
		'lightsReview', (SELECT COUNT(*) FROM case_lights l WHERE l.case_id = ` + caseID + ` AND l.needs_review),
		'doorsReview', (SELECT COUNT(*) FROM case_doors d WHERE d.case_id = ` + caseID + ` AND d.needs_review),
		'airconsReview', (SELECT COUNT(*) FROM case_aircons d WHERE d.case_id = ` + caseID + ` AND d.needs_review),
		'listsAsked', (SELECT json_agg(r.list ORDER BY array_position(ARRAY['` + string(ShareNeeds) + `', '` + string(ShareOutlets) + `', '` + string(ShareCabinets) + `', '` + string(ShareLights) + `', '` + string(ShareDoors) + `', '` + string(ShareAircons) + `'], r.list)) FROM client_list_asks r
			WHERE r.case_id = ` + caseID + ` AND r.settled_at IS NULL AND r.answered_at IS NULL),
		'proposalsAsked', (SELECT json_agg(` + latestProposalID + ` ORDER BY p.asked_at, p.id) FROM design_proposals p
			WHERE p.case_id = ` + caseID + ` AND p.status = '` + string(ProposalAsked) + `' AND NOT ` + newerSentProposal + `),
		'sizesReview', (SELECT COUNT(*) FROM client_supplied_items i WHERE i.case_id = ` + caseID + ` AND i.size_changed)`
}

var leadReplies = `json_build_object(` + clientReplyFields("c.id") + `)`

const leadAppointmentRequests = `(SELECT COUNT(*) FROM case_appointments ap WHERE ap.case_id = c.id AND ap.reply_status = '` + string(AppointmentReplyReschedule) + `')`

func repliesOf(raw sql.NullString, openRequests, appointmentRequests int) (CaseSummary, error) {
	replies := CaseSummary{OpenClientRequests: openRequests, AppointmentRequests: appointmentRequests}
	err := replies.addPendingFollowUps(raw, "")
	return replies, err
}
