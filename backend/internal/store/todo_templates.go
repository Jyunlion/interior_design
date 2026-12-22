package store

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxTodoTemplates         = 20
	maxTodoTemplateNameRunes = 20
	maxTodoTemplateItems     = 20
)

type TodoTemplateItem struct {
	Title string `json:"title"`
	domain.TodoDueOffset
}

type TodoTemplateInput struct {
	Name      string             `json:"name"`
	ForClient bool               `json:"forClient"`
	Items     []TodoTemplateItem `json:"items"`
}

type TodoTemplate = TodoTemplateInput

func (item *TodoTemplateItem) UnmarshalJSON(raw []byte) error {
	var title string
	if json.Unmarshal(raw, &title) == nil {
		*item = TodoTemplateItem{Title: title}
		return nil
	}
	type plainItem TodoTemplateItem
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	var value plainItem
	if err := decoder.Decode(&value); err != nil {
		return fmt.Errorf("decode todo template item: %w", err)
	}
	*item = TodoTemplateItem(value)
	return nil
}

func beforeStart(title string, days int) TodoTemplateItem {
	return TodoTemplateItem{Title: title, TodoDueOffset: domain.TodoDueOffset{Anchor: domain.TodoAnchorStart, DaysBefore: days}}
}

func beforeFinish(title string, days int) TodoTemplateItem {
	return TodoTemplateItem{Title: title, TodoDueOffset: domain.TodoDueOffset{Anchor: domain.TodoAnchorFinish, DaysBefore: days}}
}

func undated(title string) TodoTemplateItem {
	return TodoTemplateItem{Title: title}
}

var DefaultTodoTemplates = []TodoTemplate{
	{Name: "開工前準備", ForClient: true, Items: []TodoTemplateItem{
		beforeStart("向管委會申請裝修並繳保證金", 7),
		beforeStart("清空施工區域物品", 1),
		beforeStart("貴重物品收好", 1),
		beforeStart("交付鑰匙或門禁卡", 0),
		beforeStart("告知水電總開關位置", 0),
	}},
	{Name: "交屋前", ForClient: true, Items: []TodoTemplateItem{
		beforeFinish("安排搬家日期", 14),
		beforeFinish("確認網路與第四台申裝", 7),
		beforeFinish("準備窗簾量尺", 14),
	}},
	{Name: "開工前施工準備", Items: []TodoTemplateItem{
		beforeStart("向管委會申請裝修、繳保證金", 10),
		beforeStart("張貼施工公告、告知左右鄰居", 3),
		beforeStart("公共區域保護工程（電梯、走道、地坪）", 1),
		beforeStart("確認社區施工時段與噪音規定", 7),
		beforeStart("確認廢棄物清運方式", 3),
	}},
	{Name: "完工收尾", Items: []TodoTemplateItem{
		beforeFinish("安排細部清潔", 3),
		beforeFinish("約業主驗收", 0),
		beforeFinish("準備保固書與設備使用說明", 0),
		undated("整理完工照片給業主"),
		undated("申請退還管委會裝修保證金"),
	}},
}

func (input TodoTemplateInput) normalized() (TodoTemplate, error) {
	template := TodoTemplate{Name: strings.TrimSpace(input.Name), ForClient: input.ForClient, Items: []TodoTemplateItem{}}
	if template.Name == "" {
		return template, fmt.Errorf("%w: todo template name is required", ErrInvalid)
	}
	if utf8.RuneCountInString(template.Name) > maxTodoTemplateNameRunes {
		return template, fmt.Errorf("%w: todo template name must be at most 20 characters", ErrInvalid)
	}
	seen := map[string]bool{}
	for _, item := range input.Items {
		item.Title = strings.TrimSpace(item.Title)
		if item.Title == "" || seen[item.Title] {
			continue
		}
		seen[item.Title] = true
		if utf8.RuneCountInString(item.Title) > maxTodoTitleRunes {
			return template, fmt.Errorf("%w: todo title is too long", ErrInvalid)
		}
		if !item.Valid() {
			return template, fmt.Errorf("%w: todo due offset is invalid", ErrInvalid)
		}
		template.Items = append(template.Items, item)
	}
	if len(template.Items) == 0 {
		return template, fmt.Errorf("%w: todo template needs at least one item", ErrInvalid)
	}
	if len(template.Items) > maxTodoTemplateItems {
		return template, fmt.Errorf("%w: todo template has at most 20 items", ErrInvalid)
	}
	return template, nil
}

func normalizeTodoTemplates(inputs []TodoTemplateInput) ([]TodoTemplate, error) {
	if len(inputs) > maxTodoTemplates {
		return nil, fmt.Errorf("%w: at most 20 todo templates", ErrInvalid)
	}
	seen := map[string]bool{}
	templates := make([]TodoTemplate, 0, len(inputs))
	for _, input := range inputs {
		template, err := input.normalized()
		if err != nil {
			return nil, err
		}
		if seen[template.Name] {
			return nil, fmt.Errorf("%w: todo template name is duplicated", ErrInvalid)
		}
		seen[template.Name] = true
		templates = append(templates, template)
	}
	return templates, nil
}

func (s *Store) ListTodoTemplates(ctx context.Context) ([]TodoTemplate, error) {
	var raw string
	err := s.db.QueryRowContext(ctx, `SELECT templates FROM studio_todo_templates WHERE id = 1`).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return DefaultTodoTemplates, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get todo templates: %w", err)
	}
	templates := []TodoTemplate{}
	if err := json.Unmarshal([]byte(raw), &templates); err != nil {
		return nil, fmt.Errorf("decode todo templates: %w", err)
	}
	return templates, nil
}

func (s *Store) ReplaceTodoTemplates(ctx context.Context, inputs []TodoTemplateInput) ([]TodoTemplate, error) {
	templates, err := normalizeTodoTemplates(inputs)
	if err != nil {
		return nil, err
	}
	raw, err := json.Marshal(templates)
	if err != nil {
		return nil, fmt.Errorf("encode todo templates: %w", err)
	}
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO studio_todo_templates (id, templates, updated_at) VALUES (1, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET templates = EXCLUDED.templates, updated_at = EXCLUDED.updated_at`,
		string(raw), s.timestamp())
	if err != nil {
		return nil, fmt.Errorf("save todo templates: %w", err)
	}
	return templates, nil
}

func (s *Store) ResetTodoTemplates(ctx context.Context) ([]TodoTemplate, error) {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM studio_todo_templates WHERE id = 1`); err != nil {
		return nil, fmt.Errorf("reset todo templates: %w", err)
	}
	return DefaultTodoTemplates, nil
}
