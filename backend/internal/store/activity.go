package store

import (
	"context"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"
)

type ActivityKind string

const (
	ActivityQuoteConfirmed      ActivityKind = "quote_confirmed"
	ActivityChangeOrderApproved ActivityKind = "change_order_approved"
	ActivityChangeOrderRejected ActivityKind = "change_order_rejected"
	ActivityCaseAccepted        ActivityKind = "case_accepted"
	ActivitySelectionsConfirmed ActivityKind = "selections_confirmed"
	ActivitySelectionsRejected  ActivityKind = "selections_rejected"
	ActivitySelectionsKept      ActivityKind = "selections_kept"
	ActivityRepairReported      ActivityKind = "repair_reported"
	ActivityDefectReported      ActivityKind = "defect_reported"
	ActivityMeetingConfirmed    ActivityKind = "meeting_confirmed"
	ActivityCrewDone            ActivityKind = "crew_done"
	ActivityCrewReschedule      ActivityKind = "crew_reschedule"
	ActivityCrewLeftoverDone    ActivityKind = "crew_leftover_done"
	ActivityClientRequest       ActivityKind = "client_request"
	ActivityTransferReported    ActivityKind = "transfer_reported"
	ActivityCrewStatementReply  ActivityKind = "crew_statement_reply"
	ActivityPunchFixReported    ActivityKind = "punch_fix_reported"
	ActivityCrewRequest         ActivityKind = "crew_request"
	ActivityCrewIssue           ActivityKind = "crew_issue"
	ActivityAppointmentOK       ActivityKind = "appointment_ok"
	ActivityAppointmentChange   ActivityKind = "appointment_reschedule"
	ActivityCrewClaim           ActivityKind = "crew_claim"
	ActivityIntakeSubmitted     ActivityKind = "intake_submitted"
	ActivityClientTodoDone      ActivityKind = "client_todo_done"
	ActivityCrewPayAck          ActivityKind = "crew_pay_ack"
	ActivityCrewLaborDay        ActivityKind = "crew_labor_day"
	ActivityHandoverSigned      ActivityKind = "handover_signed"
	ActivitySettlementSigned    ActivityKind = "settlement_signed"
	ActivityCrewInsurance       ActivityKind = "crew_insurance"
	ActivityCrewReworkDone      ActivityKind = "crew_rework_done"
	ActivityProposalReplied     ActivityKind = "proposal_replied"

	ActivityDesignAgreementSigned ActivityKind = "design_agreement_signed"
	ActivityContractSigned        ActivityKind = "construction_contract_signed"
	ActivitySelectionTakenBack    ActivityKind = "selection_taken_back"
	ActivityNeedsConfirmed        ActivityKind = "needs_confirmed"
	ActivityOutletsConfirmed      ActivityKind = "outlets_confirmed"
	ActivityCabinetsConfirmed     ActivityKind = "cabinets_confirmed"
	ActivityLightsConfirmed       ActivityKind = "lights_confirmed"
	ActivityDoorsConfirmed        ActivityKind = "doors_confirmed"
	ActivityAirconsConfirmed      ActivityKind = "aircons_confirmed"
	ActivityNeedsChangeAsked      ActivityKind = "needs_change_asked"
	ActivityOutletsChangeAsked    ActivityKind = "outlets_change_asked"
	ActivityCabinetsChangeAsked   ActivityKind = "cabinets_change_asked"
	ActivityLightsChangeAsked     ActivityKind = "lights_change_asked"
	ActivityDoorsChangeAsked      ActivityKind = "doors_change_asked"
	ActivityAirconsChangeAsked    ActivityKind = "aircons_change_asked"
	ActivityProposalChangeAsked   ActivityKind = "proposal_change_asked"
	ActivityItemSizesFilled       ActivityKind = "item_sizes_filled"
	ActivityCrewClaimWithdrawn    ActivityKind = "crew_claim_withdrawn"
	ActivityVisitAnswered         ActivityKind = "visit_answered"
	ActivitySelectionOpinions     ActivityKind = "selection_opinions"
	ActivityProposalOpinions      ActivityKind = "proposal_opinions"
)

type Activity struct {
	Kind     ActivityKind `json:"kind"`
	CaseID   int64        `json:"caseId"`
	CaseName string       `json:"caseName"`
	Title    string       `json:"title"`
	By       string       `json:"by"`
	At       time.Time    `json:"at"`
	Detail   string       `json:"detail"`
	Handled  bool         `json:"handled,omitempty"`
	Archived bool         `json:"archived,omitempty"`
	SourceID int64        `json:"-"`

	CrewContactID int64        `json:"crewContactId,omitempty"`
	IntakeID      int64        `json:"intakeId,omitempty"`
	AssignmentID  int64        `json:"assignmentId,omitempty"`
	Appointment   *Appointment `json:"appointment,omitempty"`
	PhotoCount    int          `json:"photoCount,omitempty"`
	ClientName    string       `json:"clientName,omitempty"`
}

var clientActivityKinds = map[ActivityKind]bool{
	ActivityQuoteConfirmed: true, ActivityChangeOrderApproved: true, ActivityChangeOrderRejected: true,
	ActivityCaseAccepted: true, ActivitySelectionsConfirmed: true, ActivitySelectionsRejected: true, ActivitySelectionsKept: true, ActivityRepairReported: true, ActivityDefectReported: true,
	ActivityMeetingConfirmed: true, ActivityClientRequest: true, ActivityTransferReported: true,
	ActivityAppointmentOK: true, ActivityAppointmentChange: true, ActivityClientTodoDone: true, ActivityHandoverSigned: true, ActivitySettlementSigned: true,
	ActivityProposalReplied: true, ActivityDesignAgreementSigned: true, ActivityContractSigned: true, ActivitySelectionTakenBack: true, ActivityNeedsConfirmed: true, ActivityOutletsConfirmed: true, ActivityItemSizesFilled: true,
	ActivityCabinetsConfirmed: true, ActivityLightsConfirmed: true, ActivityDoorsConfirmed: true, ActivityAirconsConfirmed: true, ActivityProposalChangeAsked: true, ActivitySelectionOpinions: true, ActivityProposalOpinions: true,
}

var archivedCaseActivityKinds = []string{
	string(ActivityQuoteConfirmed), string(ActivityChangeOrderApproved), string(ActivityChangeOrderRejected),
	string(ActivityDesignAgreementSigned), string(ActivityContractSigned), string(ActivityCaseAccepted), string(ActivityHandoverSigned), string(ActivitySettlementSigned),
	string(ActivityTransferReported), string(ActivityRepairReported), string(ActivityDefectReported), string(ActivityClientRequest), string(ActivityAppointmentChange),
	string(ActivitySelectionsRejected), string(ActivitySelectionTakenBack), string(ActivityProposalChangeAsked),
	string(ActivityNeedsChangeAsked), string(ActivityOutletsChangeAsked), string(ActivityCabinetsChangeAsked), string(ActivityLightsChangeAsked), string(ActivityDoorsChangeAsked), string(ActivityAirconsChangeAsked),
}

const (
	activityWindow = 14 * 24 * time.Hour
	maxActivities  = 60

	selectionComments = `COALESCE(string_agg(DISTINCT CASE WHEN s.client_comment <> '' THEN btrim(s.location || ' ' || s.item) || '：' || s.client_comment END, '；'), '')`
)

func (s *Store) ListRecentActivity(ctx context.Context) ([]Activity, error) {
	since := formatTime(s.Now().Add(-activityWindow))
	rows, err := s.db.QueryContext(ctx,
		`SELECT kind, case_id, case_name, title, actor, happened_at, detail, source_id,
		        kind = ? AND NOT EXISTS (SELECT 1 FROM client_requests open WHERE open.id = activity.source_id AND open.status = ?) AS handled,
		        owner.archived_at IS NOT NULL FROM (
		   SELECT CAST(? AS TEXT) AS kind, c.id AS case_id, c.name AS case_name, '第 ' || q.version || ' 版報價' AS title,
		          q.confirmed_by AS actor, q.confirmed_at AS happened_at, '' AS detail, CAST(0 AS BIGINT) AS source_id
		   FROM quotes q JOIN cases c ON c.id = q.case_id
		   WHERE q.confirmed_at > ?
		   UNION ALL
		   SELECT CASE WHEN o.status = ? THEN CAST(? AS TEXT) ELSE CAST(? AS TEXT) END, c.id, c.name, '#' || o.number || ' ' || o.title,
		          o.decided_by, o.decided_at, o.reject_reason, 0
		   FROM change_orders o JOIN cases c ON c.id = o.case_id
		   WHERE o.decided_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '驗收', c.accepted_by, c.accepted_at, '', 0
		   FROM cases c
		   WHERE c.accepted_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '選材 ' || COUNT(*) || ' 項', s.confirmed_by, s.confirmed_at, `+selectionComments+`, 0
		   FROM material_selections s JOIN cases c ON c.id = s.case_id
		   WHERE s.confirmed_at > ? AND s.in_person_at IS NULL
		   GROUP BY c.id, c.name, s.confirmed_by, s.confirmed_at
		   UNION ALL
		   SELECT CASE WHEN s.status = ? THEN CAST(? AS TEXT) ELSE CAST(? AS TEXT) END, c.id, c.name, string_agg(DISTINCT btrim(s.location || ' ' || s.item), '、'), s.rejected_by, s.rejected_at, `+selectionComments+`, 0
		   FROM material_selections s JOIN cases c ON c.id = s.case_id
		   WHERE s.rejected_at > ?
		   GROUP BY c.id, c.name, s.status, s.rejected_by, s.rejected_at
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, CASE WHEN r.location = '' THEN '報修' ELSE '報修：' || r.location END,
		          r.reporter, r.created_at, r.description, 0
		   FROM repair_requests r JOIN cases c ON c.id = r.case_id
		   WHERE r.created_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '要修的地方 ' || COUNT(*) || ' 處', d.reporter, MAX(d.created_at), string_agg(btrim(d.location || ' ' || d.description), '；' ORDER BY d.id), 0
		   FROM defect_reports d JOIN cases c ON c.id = d.case_id
		   WHERE d.created_at > ?
		   GROUP BY c.id, c.name, d.reporter
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '會議紀錄：' || m.title, m.confirmed_by, m.confirmed_at, '', 0
		   FROM meeting_notes m JOIN cases c ON c.id = m.case_id
		   WHERE m.confirmed_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, a.trade || '完工' ||
		          CASE WHEN a.done_unfinished = '[]' THEN '' ELSE '（' || jsonb_array_length(CAST(a.done_unfinished AS jsonb)) || ' 項未完成）' END, a.done_by, a.done_at, a.done_note, a.id
		   FROM crew_assignments a JOIN cases c ON c.id = a.case_id
		   WHERE a.done_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, a.trade || '補完 ' || jsonb_array_length(CAST(r.items AS jsonb)) || ' 項',
		          r.reported_by, r.reported_at, r.note, a.id
		   FROM crew_leftover_reports r JOIN crew_assignments a ON a.id = r.crew_assignment_id JOIN cases c ON c.id = a.case_id
		   WHERE r.reported_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, a.trade || '補做完成', a.rework_done_by, a.rework_done_at, a.rework_done_note, a.id
		   FROM crew_assignments a JOIN cases c ON c.id = a.case_id
		   WHERE a.rework_done_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, a.trade || '改到 ',
		          a.reschedule_by, a.reschedule_requested_at, a.reschedule_reason, a.id
		   FROM `+siteVisits+` a JOIN cases c ON c.id = a.case_id
		   WHERE a.reschedule_requested_at > ? AND a.done_at IS NULL
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, CASE WHEN cr.source_kind = 'quote' THEN '報價單的問題' WHEN cr.source_kind = 'design_agreement' THEN '設計委託單的問題' WHEN cr.source_kind = 'construction_contract' THEN '工程合約書的問題' WHEN cr.source_kind = 'settlement' THEN '結算單的問題' WHEN cr.source_kind = 'selections' THEN '選材的問題：' || cr.location WHEN cr.source_kind = 'drawing_approval' THEN '圖面的問題：' || cr.location WHEN cr.source_kind = 'meeting' THEN '會議紀錄的問題：' || cr.location WHEN `+listNameOf("cr.source_kind")+` IS NOT NULL THEN `+listNameOf("cr.source_kind")+` || '的問題' WHEN cr.location = '' THEN '提問或調整' ELSE '提問或調整：' || cr.location END,
		          cr.requester, cr.created_at, cr.description, cr.id
		   FROM client_requests cr JOIN cases c ON c.id = cr.case_id
		   WHERE cr.created_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, string_agg(`+installmentLabel+`, '、' ORDER BY r.id) || ' NT$ ' || to_char(SUM(r.amount), 'FM999,999,999,990') ||
		          CASE WHEN r.account_last5 = '' THEN '' ELSE '（末五碼 ' || r.account_last5 || '）' END,
		          r.reported_by, r.reported_at, r.note, MIN(m.id)
		   FROM payment_transfer_reports r JOIN payment_milestones m ON m.id = r.milestone_id JOIN cases c ON c.id = m.case_id
		   WHERE r.reported_at > ?
		   GROUP BY c.id, c.name, COALESCE(r.batch_id, -r.id), r.account_last5, r.reported_by, r.reported_at, r.note
		   UNION ALL
		   SELECT CAST(? AS TEXT), CAST(0 AS BIGINT), '師傅對帳單',
		          CASE WHEN sr.status = ? THEN '對帳無誤' ELSE '對帳有疑問：' || sr.note END,
		          sr.replied_by, sr.replied_at, '', sr.crew_contact_id
		   FROM crew_statement_replies sr
		   WHERE sr.replied_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name,
		          btrim(p.trade) || '缺失已改善：' || CASE WHEN p.location = '' THEN p.description ELSE p.location END,
		          p.fix_reported_by, p.fix_reported_at, p.fix_note, p.id
		   FROM punch_items p JOIN cases c ON c.id = p.case_id
		   WHERE p.fix_reported_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, a.trade || '：' || kr.item || CASE WHEN kr.quantity = '' THEN '' ELSE ' ' || kr.quantity END,
		          kr.requester, kr.created_at,
		          CASE WHEN kr.needed_on = '' THEN '' ELSE to_char(CAST(kr.needed_on AS DATE), 'FMMM/FMDD') || ' 前要' END, kr.id
		   FROM crew_requests kr JOIN crew_assignments a ON a.id = kr.crew_assignment_id JOIN cases c ON c.id = kr.case_id
		   WHERE kr.created_at > ? AND kr.status = ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, btrim(a.trade) || '現場問題', ki.reporter, ki.created_at,
		          CASE WHEN ki.waiting THEN '停下來等你回覆：' ELSE '' END || ki.description, ki.id
		   FROM crew_issues ki JOIN crew_assignments a ON a.id = ki.crew_assignment_id JOIN cases c ON c.id = ki.case_id
		   WHERE ki.created_at > ? AND ki.status = ?
		   UNION ALL
		   SELECT CASE WHEN ap.reply_status = ? THEN CAST(? AS TEXT) ELSE CAST(? AS TEXT) END, c.id, c.name,
		          CASE WHEN ap.reply_status = ? THEN ap.title || ' ' || to_char(CAST(ap.starts_on AS DATE), 'FMMM/FMDD')
		               ELSE ap.title || '改到 ' || to_char(CAST(ap.reply_starts_on AS DATE), 'FMMM/FMDD') ||
		                    CASE WHEN ap.reply_starts_at = '' THEN '' ELSE ' ' || ap.reply_starts_at END END,
		          ap.reply_by, ap.reply_at, ap.reply_message, ap.id
		   FROM case_appointments ap JOIN cases c ON c.id = ap.case_id
		   WHERE ap.reply_at > ? AND ap.reply_status <> ''
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, btrim(a.trade) || ' NT$ ' || to_char(kc.amount, 'FM999,999,999,990'),
		          kc.claimant, kc.created_at, kc.description, kc.id
		   FROM crew_claims kc JOIN crew_assignments a ON a.id = kc.crew_assignment_id JOIN cases c ON c.id = kc.case_id
		   WHERE kc.created_at > ? AND kc.status = ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, btrim(a.trade) || ' NT$ ' || to_char(kc.amount, 'FM999,999,999,990'),
		          kc.claimant, kc.resolved_at, kc.description, kc.id
		   FROM crew_claims kc JOIN crew_assignments a ON a.id = kc.crew_assignment_id JOIN cases c ON c.id = kc.case_id
		   WHERE kc.resolved_at > ? AND kc.status = ? AND NOT EXISTS (SELECT 1 FROM crew_claims r WHERE r.resubmitted_from = kc.id)
		   UNION ALL
		   SELECT CAST(? AS TEXT), CAST(0 AS BIGINT), '新客需求調查',
		          CASE WHEN ci.updated_at = ci.submitted_at THEN '填好需求調查' ELSE '修改了需求調查' END,
		          ci.contact_name, ci.updated_at, '', ci.id
		   FROM client_intakes ci
		   WHERE ci.updated_at > ? AND ci.disabled_at IS NULL AND ci.paused_at IS NULL
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, t.title, t.client_done_by, t.done_at, t.client_reply, t.id
		   FROM case_todos t JOIN cases c ON c.id = t.case_id
		   WHERE t.done_at > ? AND t.client_done_by <> ''
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, btrim(a.trade) || CASE WHEN a.pay_acked_per_day THEN '點工每工 NT$ ' ELSE '工錢 NT$ ' END || to_char(a.pay_acked_amount, 'FM999,999,999,990'),
		          a.pay_acked_by, a.pay_acked_at, '', a.id
		   FROM crew_assignments a JOIN cases c ON c.id = a.case_id
		   WHERE a.pay_acked_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, btrim(a.trade) || '出工 ' || to_char(CAST(d.work_on AS DATE), 'FMMM/FMDD') || ' ' || d.workers || ' 人',
		          d.reported_by, d.reported_at, d.note, a.id
		   FROM crew_labor_days d JOIN crew_assignments a ON a.id = d.crew_assignment_id JOIN cases c ON c.id = a.case_id
		   WHERE d.reported_at > ? AND d.reported_by <> '' AND a.day_rate IS NOT NULL
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '交屋清單', c.handover_signed_by, c.handover_signed_at, '', 0
		   FROM cases c
		   WHERE c.handover_signed_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '結算單 第 ' || st.version || ' 版', st.confirmed_by, st.confirmed_at, '', 0
		   FROM settlements st JOIN cases c ON c.id = st.case_id
		   WHERE st.confirmed_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), CAST(0 AS BIGINT), '師傅意外險',
		          CASE WHEN k.insurance_expires_on = '' THEN '意外險（沒填到期日）'
		               ELSE '意外險到 ' || to_char(CAST(k.insurance_expires_on AS DATE), 'YYYY/FMMM/FMDD') END,
		          k.name, k.insurance_updated_at, k.insurance_note, k.id
		   FROM crew_contacts k
		   WHERE k.insurance_updated_at > ? AND k.insurance_updated_by = ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name,
		          dp.title || COALESCE((SELECT '，選' || o.name FROM design_proposal_options o WHERE o.proposal_id = dp.id AND o.chosen), ''),
		          dp.confirmed_by, dp.confirmed_at, dp.client_comment, dp.id
		   FROM design_proposals dp JOIN cases c ON c.id = dp.case_id
		   WHERE dp.confirmed_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, dp.title, dp.asked_by, dp.asked_at, dp.client_comment, dp.id
		   FROM design_proposals dp JOIN cases c ON c.id = dp.case_id
		   WHERE dp.asked_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '設計委託單第 ' || da.version || ' 版 NT$ ' || to_char(da.total, 'FM999,999,999,990'),
		          da.confirmed_by, da.confirmed_at, '', da.id
		   FROM design_agreements da JOIN cases c ON c.id = da.case_id
		   WHERE da.confirmed_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '工程合約書第 ' || co.version || ' 版 NT$ ' || to_char(co.total, 'FM999,999,999,990'),
		          co.confirmed_by, co.confirmed_at, '', co.id
		   FROM construction_contracts co JOIN cases c ON c.id = co.case_id
		   WHERE co.confirmed_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name,
		          btrim(tb.location || ' ' || tb.item) || CASE tb.answer WHEN ? THEN '的「都不喜歡」' WHEN ? THEN '的「維持原本的」' ELSE '的確認（' || tb.spec || '）' END
		            || COALESCE((SELECT '，變更單 #' || o.number || ' 草稿已拿掉這一行' FROM change_orders o WHERE o.id = tb.change_order_id), ''),
		          tb.taken_back_by, tb.taken_back_at, tb.client_comment, tb.id
		   FROM selection_take_backs tb JOIN cases c ON c.id = tb.case_id
		   WHERE tb.taken_back_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '需求清單第 ' || nc.version || ' 版', nc.confirmed_by, nc.confirmed_at, '', nc.id
		   FROM client_need_confirmations nc JOIN cases c ON c.id = nc.case_id
		   WHERE nc.confirmed_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '開關插座表第 ' || oc.version || ' 版', oc.confirmed_by, oc.confirmed_at, '', oc.id
		   FROM case_outlet_confirmations oc JOIN cases c ON c.id = oc.case_id
		   WHERE oc.confirmed_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '櫃體表第 ' || kc.version || ' 版', kc.confirmed_by, kc.confirmed_at, '', kc.id
		   FROM case_cabinet_confirmations kc JOIN cases c ON c.id = kc.case_id
		   WHERE kc.confirmed_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '燈具表第 ' || lc.version || ' 版', lc.confirmed_by, lc.confirmed_at, '', lc.id
		   FROM case_light_confirmations lc JOIN cases c ON c.id = lc.case_id
		   WHERE lc.confirmed_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '室內門表第 ' || rc.version || ' 版', rc.confirmed_by, rc.confirmed_at, '', rc.id
		   FROM case_door_confirmations rc JOIN cases c ON c.id = rc.case_id
		   WHERE rc.confirmed_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, '冷氣配置表第 ' || rc.version || ' 版', rc.confirmed_by, rc.confirmed_at, '', rc.id
		   FROM case_aircon_confirmations rc JOIN cases c ON c.id = rc.case_id
		   WHERE rc.confirmed_at > ?
		   UNION ALL
		   SELECT r.list || '_change_asked', c.id, c.name, '', r.asked_by, r.asked_at, CASE WHEN r.message = '' THEN '備註或補充 ' || json_array_length(r.line_ids::json) || ' 項' ELSE r.message END, r.id
		   FROM client_list_asks r JOIN cases c ON c.id = r.case_id
		   WHERE r.asked_at > ?
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, string_agg(si.name, '、' ORDER BY si.id) || '的尺寸', '業主', MAX(si.size_at),
		          COALESCE('已用在圖上的有改：' || string_agg(si.name, '、' ORDER BY si.id) FILTER (WHERE si.size_changed), ''), 0
		   FROM client_supplied_items si JOIN cases c ON c.id = si.case_id
		   WHERE si.size_at > ? AND si.size_by = ?
		   GROUP BY c.id, c.name
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, btrim(a.trade) || ' ' || to_char(CAST(q.starts_on AS DATE), 'FMMM/FMDD') ||
		          CASE q.answer WHEN ? THEN ' 可以' WHEN ? THEN ' 不行' ELSE ' 可以，但要改到 ' || to_char(CAST(q.answer_starts_on AS DATE), 'FMMM/FMDD') END,
		          q.crew_name, q.answered_at, q.answer_note, a.id
		   FROM crew_visit_asks q JOIN crew_assignments a ON a.id = q.crew_assignment_id JOIN cases c ON c.id = q.case_id
		   WHERE q.answered_at > ? AND NOT q.by_phone
		   UNION ALL
		   SELECT CASE WHEN f.proposal_id IS NULL THEN CAST(? AS TEXT) ELSE CAST(? AS TEXT) END, c.id, c.name,
		          CASE WHEN f.proposal_id IS NULL THEN '選材' ELSE '設計提案' END || '的意見', string_agg(DISTINCT f.member, '、'), MAX(f.created_at), '', COALESCE(f.proposal_id, 0)
		   FROM family_opinions f JOIN cases c ON c.id = f.case_id
		   WHERE f.created_at > ?
		   GROUP BY c.id, c.name, f.proposal_id, CAST(CAST(f.created_at AS TIMESTAMPTZ) AT TIME ZONE 'Asia/Taipei' AS DATE)
		 ) activity LEFT JOIN cases owner ON owner.id = activity.case_id
		 WHERE `+notOfSample("case_id")+` AND (owner.archived_at IS NULL OR (happened_at >= owner.archived_at AND kind = ANY(?)))
		 ORDER BY ROW_NUMBER() OVER (PARTITION BY kind ORDER BY happened_at DESC, source_id DESC), happened_at DESC, source_id DESC, kind
		 LIMIT ?`,
		ActivityClientRequest, ClientRequestReceived,
		ActivityQuoteConfirmed, since,
		ChangeOrderApproved, ActivityChangeOrderApproved, ActivityChangeOrderRejected, since,
		ActivityCaseAccepted, since,
		ActivitySelectionsConfirmed, since,
		SelectionDeclined, ActivitySelectionsKept, ActivitySelectionsRejected, since,
		ActivityRepairReported, since,
		ActivityDefectReported, since,
		ActivityMeetingConfirmed, since,
		ActivityCrewDone, since,
		ActivityCrewLeftoverDone, since,
		ActivityCrewReworkDone, since,
		ActivityCrewReschedule, since,
		ActivityClientRequest, since,
		ActivityTransferReported, since,
		ActivityCrewStatementReply, CrewStatementOK, since,
		ActivityPunchFixReported, since,
		ActivityCrewRequest, since, CrewRequestOpen,
		ActivityCrewIssue, since, CrewIssueOpen,
		AppointmentReplyOK, ActivityAppointmentOK, ActivityAppointmentChange, AppointmentReplyOK, since,
		ActivityCrewClaim, since, CrewClaimPending,
		ActivityCrewClaimWithdrawn, since, CrewClaimWithdrawn,
		ActivityIntakeSubmitted, since,
		ActivityClientTodoDone, since,
		ActivityCrewPayAck, since,
		ActivityCrewLaborDay, since,
		ActivityHandoverSigned, since,
		ActivitySettlementSigned, since,
		ActivityCrewInsurance, since, CrewInsuranceByCrew,
		ActivityProposalReplied, since,
		ActivityProposalChangeAsked, since,
		ActivityDesignAgreementSigned, since,
		ActivityContractSigned, since,
		ActivitySelectionTakenBack, SelectionRejected, SelectionDeclined, since,
		ActivityNeedsConfirmed, since,
		ActivityOutletsConfirmed, since,
		ActivityCabinetsConfirmed, since,
		ActivityLightsConfirmed, since,
		ActivityDoorsConfirmed, since,
		ActivityAirconsConfirmed, since,
		since,
		ActivityItemSizesFilled, since, ClientItemByClient,
		ActivityVisitAnswered, VisitAskYes, VisitAskNo, since,
		ActivitySelectionOpinions, ActivityProposalOpinions, since,
		archivedCaseActivityKinds, maxActivities)
	if err != nil {
		return nil, fmt.Errorf("list activity: %w", err)
	}
	defer func() { _ = rows.Close() }()
	activities := []Activity{}
	for rows.Next() {
		var activity Activity
		var at string
		if err := rows.Scan(&activity.Kind, &activity.CaseID, &activity.CaseName, &activity.Title, &activity.By, &at, &activity.Detail, &activity.SourceID, &activity.Handled, &activity.Archived); err != nil {
			return nil, fmt.Errorf("scan activity: %w", err)
		}
		activity.At = mustParseTime(at)
		switch activity.Kind {
		case ActivityCrewStatementReply, ActivityCrewInsurance:
			activity.CrewContactID = activity.SourceID
		case ActivityIntakeSubmitted:
			activity.IntakeID = activity.SourceID
		case ActivityVisitAnswered, ActivityCrewReschedule:
			activity.AssignmentID = activity.SourceID
		}
		activities = append(activities, activity)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate activity: %w", err)
	}
	_ = rows.Close()
	slices.SortStableFunc(activities, func(a, b Activity) int { return b.At.Compare(a.At) })
	if err := s.withClientTodoPhotoCounts(ctx, activities); err != nil {
		return nil, err
	}
	if err := s.withActivityRescheduleDates(ctx, activities); err != nil {
		return nil, err
	}
	if err := s.withActivityClientNames(ctx, activities); err != nil {
		return nil, err
	}
	return s.withActivityAppointments(ctx, activities)
}

func (s *Store) withClientTodoPhotoCounts(ctx context.Context, activities []Activity) error {
	todoIDs := []int64{}
	for _, activity := range activities {
		if activity.Kind == ActivityClientTodoDone {
			todoIDs = append(todoIDs, activity.SourceID)
		}
	}
	if len(todoIDs) == 0 {
		return nil
	}
	rows, err := s.db.QueryContext(ctx, `SELECT client_todo_id, COUNT(*) FROM photos WHERE client_todo_id = ANY(?) GROUP BY client_todo_id`, todoIDs)
	if err != nil {
		return fmt.Errorf("count client todo photos: %w", err)
	}
	defer func() { _ = rows.Close() }()
	counts := map[int64]int{}
	for rows.Next() {
		var todoID int64
		var count int
		if err := rows.Scan(&todoID, &count); err != nil {
			return fmt.Errorf("scan client todo photo count: %w", err)
		}
		counts[todoID] = count
	}
	for i, activity := range activities {
		if activity.Kind == ActivityClientTodoDone {
			activities[i].PhotoCount = counts[activity.SourceID]
		}
	}
	return rows.Err()
}

func (s *Store) withActivityRescheduleDates(ctx context.Context, activities []Activity) error {
	asked := map[int64]int{}
	for i, activity := range activities {
		if activity.Kind == ActivityCrewReschedule {
			asked[activity.SourceID] = i
		}
	}
	if len(asked) == 0 {
		return nil
	}
	return eachRow(ctx, s.db, "crew reschedule dates",
		`SELECT a.id, CAST(`+crewEntryDayBetween("a", "reschedule_starts_on", "reschedule_ends_on")+` AS TEXT), a.reschedule_ends_on FROM crew_assignments a WHERE a.id = ANY(?)`,
		[]any{slices.Collect(maps.Keys(asked))}, func(row rowScanner) error {
			var id int64
			var dates CrewDates
			if err := row.Scan(&id, scanEntryDay(&dates.StartsOn), &dates.EndsOn); err != nil {
				return err
			}
			activities[asked[id]].Title += dates.shortText()
			return nil
		})
}

func (s *Store) withActivityClientNames(ctx context.Context, activities []Activity) error {
	caseIDs := []int64{}
	for _, activity := range activities {
		if clientActivityKinds[activity.Kind] {
			caseIDs = append(caseIDs, activity.CaseID)
		}
	}
	if len(caseIDs) == 0 {
		return nil
	}
	names := map[int64]string{}
	err := eachRow(ctx, s.db, "activity client names", `SELECT id, client_name FROM cases WHERE id = ANY(?)`, []any{caseIDs},
		func(row rowScanner) error {
			var id int64
			var name string
			if err := row.Scan(&id, &name); err != nil {
				return err
			}
			names[id] = strings.TrimSpace(name)
			return nil
		})
	if err != nil {
		return err
	}
	for i, activity := range activities {
		if clientActivityKinds[activity.Kind] {
			activities[i].ClientName = names[activity.CaseID]
		}
	}
	return nil
}

func (s *Store) withActivityAppointments(ctx context.Context, activities []Activity) ([]Activity, error) {
	for i, activity := range activities {
		if activity.Kind != ActivityAppointmentChange {
			continue
		}
		appointment, err := s.getAppointment(ctx, activity.SourceID)
		if err != nil {
			return nil, err
		}
		activities[i].Appointment = &appointment
	}
	return activities, nil
}
