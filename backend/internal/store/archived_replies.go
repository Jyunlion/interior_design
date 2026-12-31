package store

import (
	"context"
	"database/sql"
	"time"
)

type ArchivedReply struct {
	CaseID      int64     `json:"caseId"`
	CaseName    string    `json:"caseName"`
	Transfers   int       `json:"transfers,omitempty"`
	MilestoneID int64     `json:"milestoneId,omitempty"`
	Repairs     int       `json:"repairs,omitempty"`
	Defects     int       `json:"defects,omitempty"`
	Requests    int       `json:"requests,omitempty"`
	RequestKind string    `json:"requestKind,omitempty"`
	Since       time.Time `json:"since"`
}

func (s *Store) ListArchivedReplies(ctx context.Context) ([]ArchivedReply, error) {
	replies := []ArchivedReply{}
	err := eachRow(ctx, s.db, "archived replies",
		`SELECT c.id, c.name, transfers.count, transfers.milestone_id, repairs.count, defects.count, requests.count, requests.kind,
		   LEAST(transfers.since, repairs.since, defects.since, requests.since) AS since
		 FROM `+realCases+` c
		 CROSS JOIN LATERAL (SELECT COUNT(DISTINCT COALESCE(r.batch_id, -r.id)) AS count, COALESCE(MIN(m.id), 0) AS milestone_id, MIN(r.reported_at) AS since
		   FROM payment_transfer_reports r JOIN payment_milestones m ON m.id = r.milestone_id
		   WHERE m.case_id = c.id AND r.resolution = '' AND `+awaitingClientPayment+` AND r.reported_at >= c.archived_at) transfers
		 CROSS JOIN LATERAL (SELECT COUNT(*) AS count, MIN(r.created_at) AS since
		   FROM repair_requests r WHERE r.case_id = c.id AND r.status = ? AND r.created_at >= c.archived_at) repairs
		 CROSS JOIN LATERAL (SELECT COUNT(*) AS count, MIN(d.created_at) AS since
		   FROM defect_reports d WHERE d.case_id = c.id AND d.status = ? AND d.created_at >= c.archived_at) defects
		 CROSS JOIN LATERAL (SELECT COUNT(*) AS count, COALESCE((array_agg(r.source_kind ORDER BY r.id))[1], '') AS kind, MIN(r.created_at) AS since
		   FROM client_requests r WHERE r.case_id = c.id AND r.status = ? AND r.created_at >= c.archived_at) requests
		 WHERE c.archived_at IS NOT NULL AND transfers.count + repairs.count + defects.count + requests.count > 0
		 ORDER BY since, c.id`, []any{RepairOpen, DefectReportOpen, ClientRequestReceived},
		func(row rowScanner) error {
			var reply ArchivedReply
			var since sql.NullString
			if err := row.Scan(&reply.CaseID, &reply.CaseName, &reply.Transfers, &reply.MilestoneID, &reply.Repairs, &reply.Defects, &reply.Requests, &reply.RequestKind, &since); err != nil {
				return err
			}
			if at := parseTime(since); at != nil {
				reply.Since = *at
			}
			replies = append(replies, reply)
			return nil
		})
	return replies, err
}
