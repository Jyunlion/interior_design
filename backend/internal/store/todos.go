package store

import (
	"context"
	"database/sql"
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxTodoTitleRunes       = 200
	maxClientTodoReplyRunes = 200
	maxClientTodoNameRunes  = 40
	maxTodoAckNoteRunes     = 100
	maxTodoBulkTitles       = 30
	MaxClientTodoPhotos     = 3
	clientTaskShownDays     = 3
)

type TodoInput struct {
	Title     string `json:"title"`
	DueOn     string `json:"dueOn"`
	ForClient bool   `json:"forClient"`
}

type TodoBulkInput struct {
	Titles    []string `json:"titles"`
	DueOn     string   `json:"dueOn"`
	DueDates  []string `json:"dueDates"`
	ForClient bool     `json:"forClient"`
}

type TodoBulkResult struct {
	Added   []Todo `json:"added"`
	Skipped int    `json:"skipped"`
}

type ClientTodoDoneInput struct {
	Name     string  `json:"name"`
	Reply    string  `json:"reply"`
	PhotoIDs []int64 `json:"photoIds"`
}

type TodoAckInput struct {
	Note string `json:"note"`
}

type Todo struct {
	ID        int64      `json:"id"`
	CaseID    int64      `json:"caseId"`
	CaseName  string     `json:"caseName"`
	Title     string     `json:"title"`
	DueOn     string     `json:"dueOn"`
	DoneAt    *time.Time `json:"doneAt"`
	CreatedAt time.Time  `json:"createdAt"`

	ForClient    bool   `json:"forClient"`
	ClientDoneBy string `json:"clientDoneBy"`
	ClientReply  string `json:"clientReply"`

	ClientPhotoIDs []int64 `json:"clientPhotoIds"`

	DesignerAckAt   *time.Time `json:"designerAckAt"`
	DesignerAckNote string     `json:"designerAckNote"`
}

func (input TodoInput) normalized() (TodoInput, error) {
	input.Title = strings.TrimSpace(input.Title)
	input.DueOn = strings.TrimSpace(input.DueOn)
	if input.Title == "" {
		return input, fmt.Errorf("%w: todo title is required", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Title) > maxTodoTitleRunes {
		return input, fmt.Errorf("%w: todo title is too long", ErrInvalid)
	}
	if err := checkTodoDueOn(input.DueOn); err != nil {
		return input, err
	}
	return input, nil
}

func checkTodoDueOn(dueOn string) error {
	if dueOn == "" {
		return nil
	}
	if _, err := time.Parse(time.DateOnly, dueOn); err != nil {
		return fmt.Errorf("%w: todo due date must be YYYY-MM-DD", ErrInvalid)
	}
	return nil
}

const todoColumns = `t.id, t.case_id, c.name, t.title, t.due_on, t.done_at, t.created_at, t.for_client, t.client_done_by, t.client_reply,
	COALESCE((SELECT string_agg(CAST(p.id AS TEXT), ',' ORDER BY p.id) FROM photos p WHERE p.client_todo_id = t.id), ''),
	t.designer_ack_at, t.designer_ack_note`

const todoOrder = ` ORDER BY CASE WHEN t.done_at IS NULL THEN 0 ELSE 1 END, CASE WHEN t.due_on = '' THEN 1 ELSE 0 END, t.due_on, t.done_at DESC, t.id`

func scanTodo(row interface{ Scan(...any) error }) (Todo, error) {
	var todo Todo
	var doneAt, ackAt sql.NullString
	var createdAt, photoIDs string
	if err := row.Scan(&todo.ID, &todo.CaseID, &todo.CaseName, &todo.Title, &todo.DueOn, &doneAt, &createdAt, &todo.ForClient, &todo.ClientDoneBy, &todo.ClientReply, &photoIDs,
		&ackAt, &todo.DesignerAckNote); err != nil {
		return Todo{}, err
	}
	todo.DoneAt = parseTime(doneAt)
	todo.DesignerAckAt = parseTime(ackAt)
	todo.CreatedAt = mustParseTime(createdAt)
	todo.ClientPhotoIDs = parseIDList(photoIDs)
	return todo, nil
}

func parseIDList(joined string) []int64 {
	ids := []int64{}
	for _, part := range strings.Split(joined, ",") {
		if id, err := strconv.ParseInt(part, 10, 64); err == nil {
			ids = append(ids, id)
		}
	}
	return ids
}

func (s *Store) queryTodos(ctx context.Context, where string, args ...any) ([]Todo, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+todoColumns+` FROM case_todos t JOIN cases c ON c.id = t.case_id WHERE `+where+todoOrder, args...)
	if err != nil {
		return nil, fmt.Errorf("list todos: %w", err)
	}
	defer func() { _ = rows.Close() }()
	todos := []Todo{}
	for rows.Next() {
		todo, err := scanTodo(rows)
		if err != nil {
			return nil, fmt.Errorf("scan todo: %w", err)
		}
		todos = append(todos, todo)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate todos: %w", err)
	}
	return todos, nil
}

func (s *Store) ListTodos(ctx context.Context, caseID int64) ([]Todo, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	todos, err := s.listTodos(ctx, oneCase(caseID))
	return todos.of(caseID), err
}

func (s *Store) listTodos(ctx context.Context, scope caseScope) (byCase[Todo], error) {
	where, args := scope.filter("t.case_id")
	todos, err := s.queryTodos(ctx, where, args...)
	return groupByCase(todos, func(todo Todo) int64 { return todo.CaseID }), err
}

func (s *Store) ListDueTodos(ctx context.Context) ([]Todo, error) {
	today := s.Now().In(domain.Taipei).Format(time.DateOnly)
	return s.queryTodos(ctx, `c.archived_at IS NULL AND t.done_at IS NULL AND t.due_on <> '' AND t.due_on <= ?`, today)
}

func (s *Store) getTodo(ctx context.Context, id int64) (Todo, error) {
	todo, err := scanTodo(s.db.QueryRowContext(ctx,
		`SELECT `+todoColumns+` FROM case_todos t JOIN cases c ON c.id = t.case_id WHERE t.id = ?`, id))
	if err != nil {
		return Todo{}, notFoundIfNoRows(err)
	}
	return todo, nil
}

func (s *Store) CreateTodo(ctx context.Context, caseID int64, input TodoInput) (Todo, error) {
	input, err := input.normalized()
	if err != nil {
		return Todo{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO case_todos (case_id, title, due_on, for_client, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id`,
			caseID, input.Title, input.DueOn, input.ForClient, s.timestamp()).Scan(&id); err != nil {
			return fmt.Errorf("insert todo: %w", err)
		}
		return nil
	})
	if err != nil {
		return Todo{}, err
	}
	return s.getTodo(ctx, id)
}

func (input TodoBulkInput) normalized() (TodoBulkInput, error) {
	if len(input.Titles) == 0 {
		return input, fmt.Errorf("%w: choose at least one todo", ErrInvalid)
	}
	if len(input.Titles) > maxTodoBulkTitles {
		return input, fmt.Errorf("%w: at most 30 todos at once", ErrInvalid)
	}
	if len(input.DueDates) > 0 && len(input.DueDates) != len(input.Titles) {
		return input, fmt.Errorf("%w: todo due dates must match titles", ErrInvalid)
	}
	input.DueOn = strings.TrimSpace(input.DueOn)
	if err := checkTodoDueOn(input.DueOn); err != nil {
		return input, err
	}
	titles := make([]string, 0, len(input.Titles))
	dueDates := make([]string, 0, len(input.Titles))
	for i, title := range input.Titles {
		dueOn := input.DueOn
		if dueOn == "" && len(input.DueDates) > 0 {
			dueOn = input.DueDates[i]
		}
		single, err := TodoInput{Title: title, DueOn: dueOn}.normalized()
		if err != nil {
			return input, err
		}
		titles = append(titles, single.Title)
		dueDates = append(dueDates, single.DueOn)
	}
	input.Titles = titles
	input.DueDates = dueDates
	return input, nil
}

func (s *Store) CreateTodos(ctx context.Context, caseID int64, input TodoBulkInput) (TodoBulkResult, error) {
	input, err := input.normalized()
	if err != nil {
		return TodoBulkResult{}, err
	}
	result := TodoBulkResult{Added: []Todo{}}
	var ids []int64
	err = s.inTx(ctx, func(tx *Tx) error {
		var locked int64
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&locked); err != nil {
			return notFoundIfNoRows(err)
		}
		present, err := openTodoTitles(ctx, tx, caseID)
		if err != nil {
			return err
		}
		now := s.timestamp()
		for i, title := range input.Titles {
			if present[title] {
				result.Skipped++
				continue
			}
			present[title] = true
			var id int64
			if err := tx.QueryRowContext(ctx,
				`INSERT INTO case_todos (case_id, title, due_on, for_client, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id`,
				caseID, title, input.DueDates[i], input.ForClient, now).Scan(&id); err != nil {
				return fmt.Errorf("insert todo: %w", err)
			}
			ids = append(ids, id)
		}
		return nil
	})
	if err != nil {
		return TodoBulkResult{}, err
	}
	if len(ids) == 0 {
		return result, nil
	}
	args := make([]any, len(ids))
	for i, id := range ids {
		args[i] = id
	}
	result.Added, err = s.queryTodos(ctx, `t.id IN (`+strings.TrimSuffix(strings.Repeat("?, ", len(ids)), ", ")+`)`, args...)
	return result, err
}

func openTodoTitles(ctx context.Context, tx *Tx, caseID int64) (map[string]bool, error) {
	rows, err := tx.QueryContext(ctx, `SELECT title FROM case_todos WHERE case_id = ? AND done_at IS NULL`, caseID)
	if err != nil {
		return nil, fmt.Errorf("list open todo titles: %w", err)
	}
	defer func() { _ = rows.Close() }()
	titles := map[string]bool{}
	for rows.Next() {
		var title string
		if err := rows.Scan(&title); err != nil {
			return nil, fmt.Errorf("scan open todo title: %w", err)
		}
		titles[strings.TrimSpace(title)] = true
	}
	return titles, rows.Err()
}

func (s *Store) UpdateTodo(ctx context.Context, id int64, input TodoInput) (Todo, error) {
	input, err := input.normalized()
	if err != nil {
		return Todo{}, err
	}
	return s.changeTodo(ctx, id, `UPDATE case_todos SET title = ?, due_on = ?, for_client = ? WHERE id = ?`, input.Title, input.DueOn, input.ForClient, id)
}

func (s *Store) SetTodoDone(ctx context.Context, id int64, done bool) (Todo, error) {
	if !done {
		return s.reopenTodo(ctx, id)
	}
	return s.changeTodo(ctx, id, `UPDATE case_todos SET done_at = COALESCE(done_at, ?) WHERE id = ?`, s.timestamp(), id)
}

func (s *Store) changeTodo(ctx context.Context, id int64, query string, args ...any) (Todo, error) {
	result, err := s.db.ExecContext(ctx, query, args...)
	if err != nil {
		return Todo{}, fmt.Errorf("update todo: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return Todo{}, ErrNotFound
	}
	return s.getTodo(ctx, id)
}

func (s *Store) reopenTodo(ctx context.Context, id int64) (Todo, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		return execTodoAndDetachPhotos(ctx, tx, id, `UPDATE case_todos SET done_at = NULL, client_done_by = '', client_reply = '', designer_ack_at = NULL, designer_ack_note = '' WHERE id = ?`)
	})
	if err != nil {
		return Todo{}, err
	}
	return s.getTodo(ctx, id)
}

func execTodoAndDetachPhotos(ctx context.Context, tx *Tx, id int64, query string) error {
	if _, err := tx.ExecContext(ctx, `UPDATE photos SET client_todo_id = NULL WHERE client_todo_id = ?`, id); err != nil {
		return fmt.Errorf("detach client todo photos: %w", err)
	}
	result, err := tx.ExecContext(ctx, query, id)
	if err != nil {
		return fmt.Errorf("change todo: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) DeleteTodo(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		return execTodoAndDetachPhotos(ctx, tx, id, `DELETE FROM case_todos WHERE id = ?`)
	})
}

func (s *Store) ListOpenClientTodos(ctx context.Context, caseID int64) ([]Todo, error) {
	return s.queryTodos(ctx, `t.case_id = ? AND t.for_client AND t.done_at IS NULL`, caseID)
}

func (s *Store) ListShareClientTodos(ctx context.Context, caseID int64) (open, recentlyDone []Todo, err error) {
	now := s.Now().In(domain.Taipei)
	shownFrom := time.Date(now.Year(), now.Month(), now.Day()-(clientTaskShownDays-1), 0, 0, 0, 0, domain.Taipei)
	todos, err := s.queryTodos(ctx, `t.case_id = ? AND t.for_client AND (t.done_at IS NULL OR (t.client_done_by <> '' AND t.done_at >= ?))`,
		caseID, formatTime(shownFrom))
	open, recentlyDone = []Todo{}, []Todo{}
	for _, todo := range todos {
		if todo.DoneAt == nil {
			open = append(open, todo)
		} else {
			recentlyDone = append(recentlyDone, todo)
		}
	}
	return open, recentlyDone, err
}

func (input ClientTodoDoneInput) normalized() (ClientTodoDoneInput, error) {
	input.Name = truncateRunes(strings.TrimSpace(input.Name), maxClientTodoNameRunes)
	input.Reply = strings.TrimSpace(input.Reply)
	if input.Name == "" {
		return input, fmt.Errorf("%w: name is required", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Reply) > maxClientTodoReplyRunes {
		return input, fmt.Errorf("%w: reply is too long", ErrInvalid)
	}
	if len(input.PhotoIDs) > MaxClientTodoPhotos {
		return input, fmt.Errorf("%w: too many client todo photos", ErrInvalid)
	}
	return input, nil
}

func (s *Store) CompleteClientTodo(ctx context.Context, caseID, id int64, input ClientTodoDoneInput) (Todo, error) {
	input, err := input.normalized()
	if err != nil {
		return Todo{}, err
	}
	current, err := s.getTodo(ctx, id)
	if err != nil {
		return Todo{}, err
	}
	if current.CaseID != caseID || !current.ForClient {
		return Todo{}, ErrNotFound
	}
	if current.DoneAt != nil {
		return Todo{}, fmt.Errorf("%w: todo is already done", ErrWrongState)
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		result, err := tx.ExecContext(ctx,
			`UPDATE case_todos SET done_at = ?, client_done_by = ?, client_reply = ? WHERE id = ? AND done_at IS NULL`,
			now, input.Name, input.Reply, id)
		if err != nil {
			return fmt.Errorf("complete client todo: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: todo is already done", ErrWrongState)
		}
		if err := attachUnclaimedClientPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerClientTodo, id); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return Todo{}, err
	}
	return s.getTodo(ctx, id)
}

func (s *Store) AcknowledgeClientTodo(ctx context.Context, id int64, input TodoAckInput) (Todo, error) {
	note := strings.TrimSpace(input.Note)
	if utf8.RuneCountInString(note) > maxTodoAckNoteRunes {
		return Todo{}, fmt.Errorf("%w: acknowledgement note is too long", ErrInvalid)
	}
	current, err := s.getTodo(ctx, id)
	if err != nil {
		return Todo{}, err
	}
	if current.DoneAt == nil || current.ClientDoneBy == "" {
		return Todo{}, fmt.Errorf("%w: only a todo the client finished can be acknowledged", ErrWrongState)
	}
	return s.changeTodo(ctx, id, `UPDATE case_todos SET designer_ack_at = COALESCE(designer_ack_at, ?), designer_ack_note = ? WHERE id = ? AND done_at IS NOT NULL AND client_done_by <> ''`,
		s.timestamp(), note, id)
}
