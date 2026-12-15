package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxTodoTitleRunes       = 200
	maxClientTodoReplyRunes = 200
	maxClientTodoNameRunes  = 40
)

type TodoInput struct {
	Title     string `json:"title"`
	DueOn     string `json:"dueOn"`
	ForClient bool   `json:"forClient"`
}

type ClientTodoDoneInput struct {
	Name  string `json:"name"`
	Reply string `json:"reply"`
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
	if input.DueOn != "" {
		if _, err := time.Parse(time.DateOnly, input.DueOn); err != nil {
			return input, fmt.Errorf("%w: todo due date must be YYYY-MM-DD", ErrInvalid)
		}
	}
	return input, nil
}

const todoColumns = `t.id, t.case_id, c.name, t.title, t.due_on, t.done_at, t.created_at, t.for_client, t.client_done_by, t.client_reply`

const todoOrder = ` ORDER BY CASE WHEN t.done_at IS NULL THEN 0 ELSE 1 END, CASE WHEN t.due_on = '' THEN 1 ELSE 0 END, t.due_on, t.done_at DESC, t.id`

func scanTodo(row interface{ Scan(...any) error }) (Todo, error) {
	var todo Todo
	var doneAt sql.NullString
	var createdAt string
	if err := row.Scan(&todo.ID, &todo.CaseID, &todo.CaseName, &todo.Title, &todo.DueOn, &doneAt, &createdAt, &todo.ForClient, &todo.ClientDoneBy, &todo.ClientReply); err != nil {
		return Todo{}, err
	}
	todo.DoneAt = parseTime(doneAt)
	todo.CreatedAt = mustParseTime(createdAt)
	return todo, nil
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

func (s *Store) UpdateTodo(ctx context.Context, id int64, input TodoInput) (Todo, error) {
	input, err := input.normalized()
	if err != nil {
		return Todo{}, err
	}
	return s.changeTodo(ctx, id, `UPDATE case_todos SET title = ?, due_on = ?, for_client = ? WHERE id = ?`, input.Title, input.DueOn, input.ForClient, id)
}

func (s *Store) SetTodoDone(ctx context.Context, id int64, done bool) (Todo, error) {
	if !done {
		return s.changeTodo(ctx, id, `UPDATE case_todos SET done_at = NULL, client_done_by = '', client_reply = '' WHERE id = ?`, id)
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

func (s *Store) DeleteTodo(ctx context.Context, id int64) error {
	result, err := s.db.ExecContext(ctx, `DELETE FROM case_todos WHERE id = ?`, id)
	if err != nil {
		return fmt.Errorf("delete todo: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) ListOpenClientTodos(ctx context.Context, caseID int64) ([]Todo, error) {
	return s.queryTodos(ctx, `t.case_id = ? AND t.for_client AND t.done_at IS NULL`, caseID)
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
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return Todo{}, err
	}
	return s.getTodo(ctx, id)
}
