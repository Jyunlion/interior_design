package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
)

type DrawingViewState string

const (
	DrawingWaiting  DrawingViewState = "waiting"
	DrawingUnopened DrawingViewState = "unopened"
	DrawingNoLink   DrawingViewState = "unlinked"
	DrawingSeen     DrawingViewState = "seen"
)

type DrawingChange struct {
	Version   int64     `json:"version"`
	UpdatedAt time.Time `json:"updatedAt"`
	Note      string    `json:"note"`
}

type DrawingVersionRef struct {
	DocumentID  int64     `json:"documentId"`
	Version     int64     `json:"version"`
	UpdatedAt   time.Time `json:"updatedAt"`
	ContentType string    `json:"contentType"`
	Preview     string    `json:"preview,omitempty"`
}

type CrewDrawingStatus struct {
	DrawingVersionRef
	GroupID      int64            `json:"groupId"`
	Title        string           `json:"title"`
	AssignmentID int64            `json:"assignmentId"`
	Trade        string           `json:"trade"`
	CrewName     string           `json:"crewName"`
	StartsOn     string           `json:"startsOn"`
	State        DrawingViewState `json:"state"`
	Changes      []DrawingChange  `json:"changes"`
	SeenVersion  int64            `json:"seenVersion,omitempty"`
	SeenBy       string           `json:"seenBy,omitempty"`
	SeenAt       *time.Time       `json:"seenAt,omitempty"`

	Previous *DrawingVersionRef `json:"-"`
	endsOn   string
	rework   bool
}

type UnseenDrawing struct {
	GroupID      int64  `json:"groupId"`
	Title        string `json:"title"`
	Version      int64  `json:"version"`
	AssignmentID int64  `json:"assignmentId"`
	Trade        string `json:"trade"`
	CrewName     string `json:"crewName,omitempty"`
	StartsOn     string `json:"startsOn"`
}

type CrewDrawingView struct {
	DocumentID   int64     `json:"documentId"`
	GroupID      int64     `json:"groupId"`
	Title        string    `json:"title"`
	Version      int64     `json:"version"`
	AssignmentID int64     `json:"assignmentId,omitempty"`
	Trade        string    `json:"trade"`
	CrewName     string    `json:"crewName"`
	At           time.Time `json:"at"`
	By           string    `json:"by"`
}

type DrawingViewInput struct {
	Name       string `json:"name"`
	DocumentID int64  `json:"documentId"`
}

type drawingUpdates struct {
	Versions []revisedDrawing    `json:"versions"`
	Crews    []drawingCrew       `json:"crews"`
	Views    []drawingCrewViewed `json:"views"`
}

type revisedDrawing struct {
	ID          int64     `json:"id"`
	GroupID     int64     `json:"groupId"`
	Title       string    `json:"title"`
	Version     int64     `json:"version"`
	Note        string    `json:"note"`
	ContentType string    `json:"contentType"`
	CreatedAt   time.Time `json:"createdAt"`
	NeedsCheck  bool      `json:"needsCheck"`
	Trades      string    `json:"trades"`
	PlanFile    string    `json:"planFile"`
}

type drawingCrew struct {
	ID       int64        `json:"id"`
	Trade    string       `json:"trade"`
	CrewName string       `json:"crewName"`
	StartsOn crewEntryDay `json:"startsOn"`
	EndsOn   string       `json:"endsOn"`
	Rework   bool         `json:"rework"`
	Linked   bool         `json:"linked"`
	OpenedAt *time.Time   `json:"openedAt"`
}

type drawingCrewViewed struct {
	DocumentID   int64     `json:"documentId"`
	AssignmentID int64     `json:"assignmentId"`
	At           time.Time `json:"at"`
	By           string    `json:"by"`
}

var drawingUpdatesColumn = `
	CASE WHEN archived_at IS NULL AND accepted_at IS NULL AND EXISTS (SELECT 1 FROM case_documents d WHERE d.case_id = cases.id AND d.needs_crew_check) THEN json_build_object(
		'versions', (SELECT json_agg(json_build_object('id', d.id, 'groupId', d.group_id, 'title', d.title, 'version', d.version, 'note', d.note,
				'contentType', d.content_type, 'createdAt', d.created_at, 'needsCheck', d.needs_crew_check, 'trades', d.revision_trades, 'planFile', d.plan_file) ORDER BY d.group_id, d.version)
			FROM case_documents d WHERE d.case_id = cases.id
				AND d.group_id IN (SELECT changed.group_id FROM case_documents changed WHERE changed.case_id = cases.id AND changed.needs_crew_check)),
		'crews', (SELECT json_agg(json_build_object('id', ka.id, 'trade', ka.trade, 'crewName', ka.crew_name, 'startsOn', ` + crewEntryDayIn("cases", "ka") + `, 'endsOn', ka.ends_on, 'rework', ka.done_at IS NOT NULL,
				'linked', EXISTS (SELECT 1 FROM share_links l WHERE l.kind = '` + string(ShareCrew) + `' AND l.target_id = ka.id AND l.revoked_at IS NULL),
				'openedAt', (SELECT MIN(l.first_opened_at) FROM share_links l WHERE l.kind = '` + string(ShareCrew) + `' AND l.target_id = ka.id)) ORDER BY ka.starts_on, ka.id)
			FROM ` + siteVisits + ` ka WHERE ka.case_id = cases.id
				AND (ka.done_at IS NULL OR (ka.rework_requested_at IS NOT NULL AND ka.rework_done_at IS NULL AND ka.done_confirmed_at IS NULL))),
		'views', (SELECT json_agg(json_build_object('documentId', v.document_id, 'assignmentId', v.crew_assignment_id, 'at', v.viewed_at, 'by', v.viewed_by))
			FROM crew_drawing_views v WHERE v.case_id = cases.id AND v.crew_assignment_id IS NOT NULL))
	END`

func parseDrawingUpdates(raw sql.NullString) (drawingUpdates, error) {
	var updates drawingUpdates
	if !raw.Valid || raw.String == "" {
		return updates, nil
	}
	if err := json.Unmarshal([]byte(raw.String), &updates); err != nil {
		return updates, fmt.Errorf("decode drawing updates: %w", err)
	}
	return updates, nil
}

func (s *Store) CrewDrawingStatuses(ctx context.Context, caseID int64) ([]CrewDrawingStatus, error) {
	var raw sql.NullString
	if err := s.db.QueryRowContext(ctx, `SELECT`+drawingUpdatesColumn+` FROM cases WHERE id = ?`, caseID).Scan(&raw); err != nil {
		return nil, notFoundIfNoRows(err)
	}
	updates, err := parseDrawingUpdates(raw)
	return updates.statuses(), err
}

func (u drawingUpdates) statuses() []CrewDrawingStatus {
	statuses := []CrewDrawingStatus{}
	for start := 0; start < len(u.Versions); {
		end := start + 1
		for end < len(u.Versions) && u.Versions[end].GroupID == u.Versions[start].GroupID {
			end++
		}
		for _, crew := range u.Crews {
			if status, affected := u.statusOf(crew, u.Versions[start:end]); affected {
				statuses = append(statuses, status)
			}
		}
		start = end
	}
	return statuses
}

func (u drawingUpdates) statusOf(crew drawingCrew, versions []revisedDrawing) (CrewDrawingStatus, bool) {
	latest := versions[len(versions)-1]
	status := CrewDrawingStatus{DrawingVersionRef: latest.ref(), GroupID: latest.GroupID, Title: latest.Title, AssignmentID: crew.ID, Trade: crew.Trade, CrewName: crew.CrewName,
		StartsOn: string(crew.StartsOn), State: DrawingSeen, Changes: []DrawingChange{}, endsOn: crew.EndsOn, rework: crew.Rework}
	affected := false
	for _, version := range versions {
		viewed, confirmed := u.viewOf(version.ID, crew.ID)
		if confirmed {
			status.SeenVersion, status.SeenBy, status.SeenAt = version.Version, viewed.By, &viewed.At
		}
		if confirmed || (crew.OpenedAt != nil && version.CreatedAt.Before(*crew.OpenedAt)) {
			previous := version.ref()
			status.Previous, status.Changes = &previous, []DrawingChange{}
		}
		if !version.affects(crew.Trade) {
			continue
		}
		affected = true
		if status.Previous == nil || status.Previous.Version < version.Version {
			status.Changes = slices.Insert(status.Changes, 0, DrawingChange{Version: version.Version, UpdatedAt: version.CreatedAt, Note: version.Note})
		}
	}
	switch {
	case len(status.Changes) == 0:
	case crew.OpenedAt != nil:
		status.State = DrawingWaiting
	case crew.Linked:
		status.State = DrawingUnopened
	default:
		status.State = DrawingNoLink
	}
	return status, affected
}

func (u drawingUpdates) viewOf(documentID, assignmentID int64) (drawingCrewViewed, bool) {
	index := slices.IndexFunc(u.Views, func(view drawingCrewViewed) bool {
		return view.DocumentID == documentID && view.AssignmentID == assignmentID
	})
	if index < 0 {
		return drawingCrewViewed{}, false
	}
	return u.Views[index], true
}

func (d revisedDrawing) ref() DrawingVersionRef {
	return DrawingVersionRef{DocumentID: d.ID, Version: d.Version, UpdatedAt: d.CreatedAt, ContentType: d.ContentType,
		Preview: CaseDocument{ContentType: d.ContentType, planFile: d.PlanFile}.planImage()}
}

func (d revisedDrawing) affects(trade string) bool {
	return d.NeedsCheck && (d.Trades == "" || taggedForTrade(splitLines(d.Trades), trade))
}

func (status CrewDrawingStatus) needsReminder(today string) bool {
	if !crewNeedsReminder(status.StartsOn, status.endsOn, status.rework, today) {
		return false
	}
	return status.State == DrawingWaiting || (status.State == DrawingUnopened && status.StartsOn <= today)
}

func unseenDrawings(statuses []CrewDrawingStatus, today string) []UnseenDrawing {
	unseen := []UnseenDrawing{}
	for _, status := range statuses {
		if status.needsReminder(today) {
			unseen = append(unseen, UnseenDrawing{GroupID: status.GroupID, Title: status.Title, Version: status.Version, AssignmentID: status.AssignmentID,
				Trade: status.Trade, CrewName: status.CrewName, StartsOn: status.StartsOn})
		}
	}
	slices.SortStableFunc(unseen, func(a, b UnseenDrawing) int { return strings.Compare(a.StartsOn, b.StartsOn) })
	return unseen
}

func drawingUpdateGaps(assignmentID int64, statuses []CrewDrawingStatus) []ReadinessGap {
	gaps := []ReadinessGap{}
	for _, status := range statuses {
		if status.AssignmentID == assignmentID && status.State == DrawingWaiting {
			gaps = append(gaps, ReadinessGap{Kind: GapDrawingUpdate, ID: status.DocumentID, Names: []string{fmt.Sprintf("%s 第 %d 版", status.Title, status.Version)}})
		}
	}
	return gaps
}

func (s *Store) CrewDrawingStatusesFor(ctx context.Context, assignment CrewAssignment) ([]CrewDrawingStatus, error) {
	statuses, err := s.CrewDrawingStatuses(ctx, assignment.CaseID)
	return slices.DeleteFunc(statuses, func(status CrewDrawingStatus) bool { return status.AssignmentID != assignment.ID }), err
}

func (s *Store) CrewMayCompareDrawing(ctx context.Context, assignment CrewAssignment, documentID int64) (bool, error) {
	statuses, err := s.CrewDrawingStatusesFor(ctx, assignment)
	return slices.ContainsFunc(statuses, func(status CrewDrawingStatus) bool {
		return status.State == DrawingWaiting && status.Previous != nil && status.Previous.DocumentID == documentID
	}), err
}

func (s *Store) ConfirmDrawingView(ctx context.Context, assignment CrewAssignment, documentID int64, by Requester) error {
	name, err := signerName(by.Name)
	if err != nil {
		return err
	}
	document, err := s.GetDocument(ctx, documentID)
	if err != nil {
		return err
	}
	if document.CaseID != assignment.CaseID || document.Category != DocumentDrawing {
		return ErrNotFound
	}
	if !document.Latest {
		return fmt.Errorf("%w: a newer drawing has been uploaded", ErrWrongState)
	}
	statuses, err := s.CrewDrawingStatusesFor(ctx, assignment)
	if err != nil {
		return err
	}
	index := slices.IndexFunc(statuses, func(status CrewDrawingStatus) bool { return status.DocumentID == documentID })
	if index < 0 {
		return fmt.Errorf("%w: this drawing needs no confirmation", ErrWrongState)
	}
	if statuses[index].State == DrawingSeen {
		return nil
	}
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO crew_drawing_views (case_id, document_id, crew_assignment_id, trade, crew_name, viewed_at, viewed_by, viewed_ip, viewed_user_agent)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (document_id, crew_assignment_id) DO NOTHING`,
		assignment.CaseID, documentID, assignment.ID, assignment.Trade, assignment.CrewName, s.timestamp(), name, by.IP, by.UserAgent)
	if err != nil {
		return fmt.Errorf("record drawing view: %w", err)
	}
	return nil
}

func (s *Store) ListCrewDrawingViews(ctx context.Context, caseID int64) ([]CrewDrawingView, error) {
	views, err := s.listCrewDrawingViews(ctx, oneCase(caseID))
	return views.of(caseID), err
}

func (s *Store) listCrewDrawingViews(ctx context.Context, scope caseScope) (byCase[CrewDrawingView], error) {
	where, args := scope.filter("v.case_id")
	views := byCase[CrewDrawingView]{}
	err := eachRow(ctx, s.db, "crew drawing views",
		`SELECT v.case_id, v.document_id, d.group_id, d.title, d.version, COALESCE(v.crew_assignment_id, 0), v.trade, v.crew_name, v.viewed_at, v.viewed_by
		 FROM crew_drawing_views v JOIN case_documents d ON d.id = v.document_id WHERE `+where+` ORDER BY v.viewed_at DESC, v.id DESC`, args,
		func(row rowScanner) error {
			var caseID int64
			var at string
			var view CrewDrawingView
			if err := row.Scan(&caseID, &view.DocumentID, &view.GroupID, &view.Title, &view.Version, &view.AssignmentID, &view.Trade, &view.CrewName, &at, &view.By); err != nil {
				return fmt.Errorf("scan crew drawing view: %w", err)
			}
			view.At = mustParseTime(at)
			views.add(caseID, view)
			return nil
		})
	return views, err
}
