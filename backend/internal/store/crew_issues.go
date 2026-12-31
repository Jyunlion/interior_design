package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewIssueStatus string

const (
	CrewIssueOpen      CrewIssueStatus = "open"
	CrewIssueHandled   CrewIssueStatus = "handled"
	CrewIssueDismissed CrewIssueStatus = "dismissed"
	CrewIssueWithdrawn CrewIssueStatus = "withdrawn"
)

const (
	MaxCrewIssuePhotos         = 5
	maxPendingCrewIssueUploads = 2 * MaxCrewIssuePhotos
	maxCrewIssueUploads        = 40
	maxOpenCrewIssues          = 20
	maxCrewIssuesPerVisit      = 60
	maxCrewIssueRunes          = 500
	maxCrewIssueReplyRunes     = 300
	crewIssueTitleRunes        = 20
	crewIssueTodoTitle         = "現場問題（%s）：%s"
	crewIssueChangeOrderNote   = "現場施工發現問題（%s，%s）"
	crewIssueUntitledOrder     = "%s現場問題"
)

type CrewIssueInput struct {
	Name        string  `json:"name"`
	Description string  `json:"description"`
	Waiting     bool    `json:"waiting"`
	PhotoIDs    []int64 `json:"photoIds"`
	ExtraAmount int64   `json:"extraAmount"`
}

type CrewIssueReplyInput struct {
	Reply string `json:"reply"`
}

type CrewIssue struct {
	ID                int64              `json:"id"`
	CaseID            int64              `json:"caseId"`
	CrewAssignmentID  int64              `json:"crewAssignmentId"`
	Trade             string             `json:"trade"`
	CrewName          string             `json:"crewName"`
	Description       string             `json:"description"`
	Waiting           bool               `json:"waiting"`
	Reporter          string             `json:"reporter"`
	Status            CrewIssueStatus    `json:"status"`
	Reply             string             `json:"reply"`
	TodoID            *int64             `json:"todoId"`
	TodoDone          bool               `json:"todoDone"`
	ChangeOrderID     *int64             `json:"changeOrderId"`
	ChangeOrderNumber int64              `json:"changeOrderNumber"`
	ChangeOrderStatus ChangeOrderStatus  `json:"changeOrderStatus"`
	ChangeOrderParked bool               `json:"changeOrderParked,omitempty"`
	ResultUntold      bool               `json:"resultUntold,omitempty"`
	PayOffer          *CrewIssuePayOffer `json:"payOffer,omitempty"`
	CreatedAt         time.Time          `json:"createdAt"`
	HandledAt         *time.Time         `json:"handledAt"`
	LineSentAt        *time.Time         `json:"lineSentAt"`
	PhotoIDs          []int64            `json:"photoIds"`
	TakenOverFrom     string             `json:"takenOverFrom,omitempty"`
	Fix               *CrewIssueFix      `json:"fix,omitempty"`
	Fixers            []CrewFixer        `json:"fixers,omitempty"`

	AsksExtra     bool  `json:"asksExtra,omitempty"`
	ExtraTotal    int64 `json:"extraTotal,omitempty"`
	ExtraDeclined bool  `json:"extraDeclined,omitempty"`
	ExtraAmount   int64 `json:"-"`

	changeOrderDecidedAt *time.Time
	pay                  crewIssuePayScan
}

var crewIssueColumns = `i.id, i.case_id, i.crew_assignment_id, a.trade, a.crew_name, i.description, i.waiting, i.reporter, i.status, i.reply,
	i.todo_id, t.done_at IS NOT NULL, i.change_order_id, COALESCE(o.number, 0), COALESCE(o.status, ''), o.parked_at IS NOT NULL, COALESCE(` + crewResultUntold + `, false), o.decided_at, i.created_at, i.handled_at, i.line_sent_at, COALESCE(k.after_trade, ''), ` + crewIssuePayColumns + `, i.extra_declined_at IS NOT NULL, i.extra_amount, ` + crewIssueFixColumns

const crewIssueFrom = ` FROM crew_issues i JOIN crew_assignments a ON a.id = i.crew_assignment_id
	LEFT JOIN case_todos t ON t.id = i.todo_id LEFT JOIN change_orders o ON o.id = i.change_order_id LEFT JOIN crew_take_overs k ON k.crew_issue_id = i.id`

func (input CrewIssueInput) normalized() (CrewIssueInput, error) {
	input.Description = strings.TrimSpace(input.Description)
	var err error
	if input.Name, err = signerName(input.Name); err != nil {
		return input, err
	}
	if input.Description == "" {
		return input, fmt.Errorf("%w: crew issue description is required", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Description) > maxCrewIssueRunes {
		return input, fmt.Errorf("%w: crew issue description is too long", ErrInvalid)
	}
	if len(input.PhotoIDs) > MaxCrewIssuePhotos {
		return input, fmt.Errorf("%w: too many photos on a crew issue", ErrInvalid)
	}
	if input.ExtraAmount < 0 || input.ExtraAmount > MaxCrewClaimAmount {
		return input, fmt.Errorf("%w: crew issue extra amount is out of range", ErrInvalid)
	}
	return input, nil
}

func scanCrewIssue(row rowScanner) (CrewIssue, error) {
	var issue CrewIssue
	var todoID, changeOrderID sql.NullInt64
	var createdAt, fix, visits string
	var decidedAt, handledAt, lineSentAt sql.NullString
	targets := []any{&issue.ID, &issue.CaseID, &issue.CrewAssignmentID, &issue.Trade, &issue.CrewName, &issue.Description, &issue.Waiting, &issue.Reporter,
		&issue.Status, &issue.Reply, &todoID, &issue.TodoDone, &changeOrderID, &issue.ChangeOrderNumber, &issue.ChangeOrderStatus, &issue.ChangeOrderParked, &issue.ResultUntold, &decidedAt, &createdAt, &handledAt, &lineSentAt, &issue.TakenOverFrom}
	targets = append(targets, issue.pay.targets()...)
	if err := row.Scan(append(targets, &issue.ExtraDeclined, &issue.ExtraAmount, &fix, &visits)...); err != nil {
		return CrewIssue{}, err
	}
	ask, asks := domain.ExtraPayAskOf(issue.Description, issue.ExtraAmount)
	issue.AsksExtra, issue.ExtraTotal = asks, ask.Total
	if todoID.Valid {
		issue.TodoID = &todoID.Int64
	}
	if changeOrderID.Valid {
		issue.ChangeOrderID = &changeOrderID.Int64
	}
	if issue.ResultUntold {
		issue.PayOffer = issue.pay.offer(issue.ChangeOrderStatus)
	}
	issue.CreatedAt = mustParseTime(createdAt)
	issue.changeOrderDecidedAt = parseTime(decidedAt)
	issue.HandledAt = parseTime(handledAt)
	issue.LineSentAt = parseTime(lineSentAt)
	return issue, issue.setFix(fix, visits)
}

func (s *Store) ListCrewIssues(ctx context.Context, caseID int64) ([]CrewIssue, error) {
	return listOfCase(ctx, s, caseID, s.listCrewIssues)
}

func (s *Store) ListAssignmentCrewIssues(ctx context.Context, assignment CrewAssignment) ([]CrewIssue, error) {
	issues, err := s.ListCrewIssues(ctx, assignment.CaseID)
	if err != nil {
		return nil, err
	}
	own := []CrewIssue{}
	for _, issue := range issues {
		if issue.CrewAssignmentID == assignment.ID && issue.Status != CrewIssueWithdrawn {
			own = append(own, issue)
		}
	}
	return own, nil
}

func (s *Store) listCrewIssues(ctx context.Context, scope caseScope) (byCase[CrewIssue], error) {
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerCrewIssue, scope)
	if err != nil {
		return nil, err
	}
	where, args := scope.filter("i.case_id")
	issues := byCase[CrewIssue]{}
	err = eachRow(ctx, s.db, "crew issues",
		`SELECT `+crewIssueColumns+crewIssueFrom+` WHERE `+where+` ORDER BY i.status = ? DESC, i.status = ? AND i.waiting DESC, i.id DESC`,
		append(args, CrewIssueOpen, CrewIssueOpen),
		func(row rowScanner) error {
			issue, err := scanCrewIssue(row)
			if err != nil {
				return err
			}
			issue.PhotoIDs = nonNilIDs(photos[issue.ID])
			issues.add(issue.CaseID, issue)
			return nil
		})
	return issues, err
}

func (s *Store) GetCrewIssue(ctx context.Context, id int64) (CrewIssue, error) {
	issue, err := scanCrewIssue(s.db.QueryRowContext(ctx, `SELECT `+crewIssueColumns+crewIssueFrom+` WHERE i.id = ?`, id))
	if err != nil {
		return CrewIssue{}, notFoundIfNoRows(err)
	}
	issue.PhotoIDs, err = photoIDsFor(ctx, s.db, photoOwnerCrewIssue, id)
	if err != nil {
		return CrewIssue{}, err
	}
	return issue, nil
}

func (s *Store) SaveCrewIssuePhoto(ctx context.Context, assignment CrewAssignment, contentType string, data io.Reader) (Photo, error) {
	since := formatTime(s.Now().Add(-pendingClientWindow))
	var total, pending int
	err := s.db.QueryRowContext(ctx,
		`SELECT COUNT(*), COUNT(*) FILTER (WHERE crew_issue_id IS NULL AND created_at > ?) FROM photos WHERE crew_issue_assignment_id = ?`,
		since, assignment.ID).Scan(&total, &pending)
	if err != nil {
		return Photo{}, fmt.Errorf("count crew issue photos: %w", err)
	}
	if total >= maxCrewIssueUploads || pending >= maxPendingCrewIssueUploads {
		return Photo{}, fmt.Errorf("%w: too many crew issue photos", ErrWrongState)
	}
	photo, err := s.savePhoto(ctx, assignment.CaseID, contentType, data, photoOrigin{link: true})
	if err != nil {
		return Photo{}, err
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE photos SET crew_issue_assignment_id = ? WHERE id = ?`, assignment.ID, photo.ID); err != nil {
		return Photo{}, fmt.Errorf("tag crew issue photo: %w", err)
	}
	photo.CrewIssueAssignmentID = &assignment.ID
	return photo, nil
}

func (s *Store) CreateCrewIssue(ctx context.Context, assignment CrewAssignment, input CrewIssueInput, key string) (CrewIssue, error) {
	form := sentForm{kind: formCrewIssue, caseID: assignment.CaseID, targetID: assignment.ID, key: key, content: input}
	input, err := input.normalized()
	if err != nil {
		return CrewIssue{}, err
	}
	id, err := s.createOnce(ctx, form, func(tx *Tx) (int64, error) {
		var id int64
		now := s.timestamp()
		if id, err = insertCrewIssue(ctx, tx, assignment, input, now); err != nil {
			return 0, err
		}
		return id, touchCase(ctx, tx, assignment.CaseID, now)
	})
	if err != nil {
		return CrewIssue{}, err
	}
	return s.GetCrewIssue(ctx, id)
}

func insertCrewIssue(ctx context.Context, tx *Tx, assignment CrewAssignment, input CrewIssueInput, now string) (int64, error) {
	var total, open int
	if err := tx.QueryRowContext(ctx,
		`SELECT COUNT(*), COUNT(*) FILTER (WHERE status = ?) FROM crew_issues WHERE crew_assignment_id = ?`, CrewIssueOpen, assignment.ID).Scan(&total, &open); err != nil {
		return 0, fmt.Errorf("count crew issues: %w", err)
	}
	if total >= maxCrewIssuesPerVisit {
		return 0, fmt.Errorf("%w: too many crew issues on this link", ErrWrongState)
	}
	if open >= maxOpenCrewIssues {
		return 0, fmt.Errorf("%w: too many open crew issues", ErrWrongState)
	}
	var id int64
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO crew_issues (case_id, crew_assignment_id, description, waiting, reporter, status, created_at, extra_amount)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		assignment.CaseID, assignment.ID, input.Description, input.Waiting, input.Name, CrewIssueOpen, now, input.ExtraAmount).Scan(&id); err != nil {
		return 0, fmt.Errorf("insert crew issue: %w", err)
	}
	return id, claimCrewIssuePhotos(ctx, tx, assignment.ID, input.PhotoIDs, id)
}

func claimCrewIssuePhotos(ctx context.Context, tx *Tx, assignmentID int64, photoIDs []int64, issueID int64) error {
	for _, photoID := range photoIDs {
		result, err := tx.ExecContext(ctx,
			`UPDATE photos SET crew_issue_id = ? WHERE id = ? AND crew_issue_assignment_id = ? AND crew_issue_id IS NULL`,
			issueID, photoID, assignmentID)
		if err != nil {
			return fmt.Errorf("attach crew issue photo: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: photo %d does not belong to this link", ErrInvalid, photoID)
		}
	}
	return nil
}

func (s *Store) WithdrawCrewIssue(ctx context.Context, assignment CrewAssignment, id int64) error {
	_, err := s.updateCrewIssue(ctx, id, func(tx *Tx, issue CrewIssue, now string) error {
		if issue.CrewAssignmentID != assignment.ID {
			return ErrNotFound
		}
		if issue.Status != CrewIssueOpen {
			return fmt.Errorf("%w: crew issue is already handled", ErrWrongState)
		}
		return setCrewIssueStatus(ctx, tx, issue.ID, CrewIssueWithdrawn, now)
	})
	return err
}

func (s *Store) DismissCrewIssue(ctx context.Context, id int64) (CrewIssue, error) {
	return s.updateCrewIssue(ctx, id, func(tx *Tx, issue CrewIssue, now string) error {
		switch issue.Status {
		case CrewIssueDismissed:
			return nil
		case CrewIssueHandled:
			return fmt.Errorf("%w: crew issue is already handled", ErrWrongState)
		}
		return setCrewIssueStatus(ctx, tx, issue.ID, CrewIssueDismissed, now)
	})
}

func (s *Store) ReplyCrewIssue(ctx context.Context, id int64, input CrewIssueReplyInput) (CrewIssue, error) {
	reply := strings.TrimSpace(input.Reply)
	if reply == "" {
		return CrewIssue{}, fmt.Errorf("%w: crew issue reply is required", ErrInvalid)
	}
	if utf8.RuneCountInString(reply) > maxCrewIssueReplyRunes {
		return CrewIssue{}, fmt.Errorf("%w: crew issue reply is too long", ErrInvalid)
	}
	return s.updateCrewIssue(ctx, id, func(tx *Tx, issue CrewIssue, now string) error {
		if issue.Reply == reply {
			return nil
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET reply = ?, line_sent_at = NULL WHERE id = ?`, reply, id); err != nil {
			return fmt.Errorf("reply to crew issue: %w", err)
		}
		return setCrewIssueStatus(ctx, tx, id, CrewIssueHandled, now)
	})
}

func (s *Store) ConvertCrewIssueToTodo(ctx context.Context, id int64) (CrewIssue, error) {
	return s.updateCrewIssue(ctx, id, func(tx *Tx, issue CrewIssue, now string) error {
		if issue.TodoID != nil {
			return nil
		}
		title := truncateRunes(fmt.Sprintf(crewIssueTodoTitle, crewIssueSource(issue), singleLine(issue.Description)), maxTodoTitleRunes-1)
		today := s.Now().In(domain.Taipei).Format(time.DateOnly)
		var todoID int64
		if err := tx.QueryRowContext(ctx, `INSERT INTO case_todos (case_id, title, due_on, created_at) VALUES (?, ?, ?, ?) RETURNING id`,
			issue.CaseID, title, today, now).Scan(&todoID); err != nil {
			return fmt.Errorf("insert todo from crew issue: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET todo_id = ? WHERE id = ?`, todoID, id); err != nil {
			return fmt.Errorf("link todo to crew issue: %w", err)
		}
		return setCrewIssueStatus(ctx, tx, id, CrewIssueHandled, now)
	})
}

func (s *Store) ConvertCrewIssueToChangeOrder(ctx context.Context, id int64) (CrewIssue, error) {
	return s.updateCrewIssue(ctx, id, func(tx *Tx, issue CrewIssue, now string) error {
		if issue.ChangeOrderID != nil {
			return nil
		}
		photoIDs, err := photoIDsFor(ctx, tx, photoOwnerCrewIssue, id)
		if err != nil {
			return err
		}
		input, err := crewIssueChangeOrderInput(issue, photoIDs).normalized()
		if err != nil {
			return err
		}
		orderID, err := insertChangeOrder(ctx, tx, issue.CaseID, input, now)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET change_order_id = ? WHERE id = ?`, orderID, id); err != nil {
			return fmt.Errorf("link change order to crew issue: %w", err)
		}
		return setCrewIssueStatus(ctx, tx, id, CrewIssueHandled, now)
	})
}

func crewIssueSource(issue CrewIssue) string {
	return strings.TrimSpace(strings.TrimSpace(issue.Trade) + " " + issue.Reporter)
}

func singleLine(text string) string {
	return strings.Join(strings.Fields(text), " ")
}

func crewIssueChangeOrderInput(issue CrewIssue, photoIDs []int64) ChangeOrderInput {
	trade := strings.TrimSpace(issue.Trade)
	told := domain.WithoutAmounts(issue.Description)
	title := truncateRunes(singleLine(told), crewIssueTitleRunes)
	reason := fmt.Sprintf(crewIssueChangeOrderNote, trade, issue.CreatedAt.In(domain.Taipei).Format("1/2"))
	if title == "" {
		title = fmt.Sprintf(crewIssueUntitledOrder, trade)
	} else {
		reason += "：\n" + told
	}
	return ChangeOrderInput{Title: title, Reason: reason, Items: []domain.LineItem{}, PhotoIDs: photoIDs}
}

type CrewCost struct {
	Trade         string `json:"trade"`
	Amount        int64  `json:"amount"`
	Unit          string `json:"unit"`
	QuantityMilli int64  `json:"quantityMilli"`
}

func (s *Store) CrewCostOfOrder(ctx context.Context, orderID int64) (*CrewCost, error) {
	var trade, description string
	var amount int64
	err := s.db.QueryRowContext(ctx, `SELECT a.trade, i.description, i.extra_amount FROM crew_issues i JOIN crew_assignments a ON a.id = i.crew_assignment_id
		WHERE i.change_order_id = ? ORDER BY i.id LIMIT 1`, orderID).Scan(&trade, &description, &amount)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load the crew report behind change order: %w", err)
	}
	asked, ok := domain.ExtraCostOf(description, amount)
	if !ok {
		return nil, nil
	}
	return &CrewCost{Trade: strings.TrimSpace(trade), Amount: asked.Amount, Unit: asked.Unit, QuantityMilli: asked.QuantityMilli}, nil
}

func setCrewIssueStatus(ctx context.Context, tx *Tx, id int64, status CrewIssueStatus, now string) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE crew_issues SET handled_at = CASE WHEN status = ? THEN handled_at ELSE ? END, status = ? WHERE id = ?`, status, now, status, id); err != nil {
		return fmt.Errorf("set crew issue status: %w", err)
	}
	return nil
}

func (s *Store) updateCrewIssue(ctx context.Context, id int64, update func(tx *Tx, issue CrewIssue, now string) error) (CrewIssue, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		issue, err := scanCrewIssue(tx.QueryRowContext(ctx, `SELECT `+crewIssueColumns+crewIssueFrom+` WHERE i.id = ? FOR UPDATE OF i`, id))
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if issue.Status == CrewIssueWithdrawn {
			return fmt.Errorf("%w: crew issue was withdrawn", ErrWrongState)
		}
		now := s.timestamp()
		if err := update(tx, issue, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, issue.CaseID, now)
	})
	if err != nil {
		return CrewIssue{}, err
	}
	return s.GetCrewIssue(ctx, id)
}

func (s *Store) RecordCrewIssueLineSent(ctx context.Context, id int64) (CrewIssue, error) {
	result, err := s.db.ExecContext(ctx, `UPDATE crew_issues SET line_sent_at = ? WHERE id = ?`, s.timestamp(), id)
	if err != nil {
		return CrewIssue{}, fmt.Errorf("record crew issue LINE send: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return CrewIssue{}, ErrNotFound
	}
	return s.GetCrewIssue(ctx, id)
}

func (s *Store) DismissCrewIssueResult(ctx context.Context, id int64) (CrewIssue, error) {
	return s.updateCrewIssue(ctx, id, func(tx *Tx, issue CrewIssue, now string) error {
		if issue.ChangeOrderStatus != ChangeOrderApproved && issue.ChangeOrderStatus != ChangeOrderRejected {
			return fmt.Errorf("%w: the change order is not decided yet", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET result_dismissed_at = ? WHERE id = ?`, now, id); err != nil {
			return fmt.Errorf("dismiss crew issue result: %w", err)
		}
		return nil
	})
}
