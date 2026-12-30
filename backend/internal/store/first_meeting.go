package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

const (
	maxFirstMeetingPicks         = 30
	maxFirstMeetingValueRunes    = 40
	maxFirstMeetingNoteRunes     = 300
	maxFirstMeetingQuestionRunes = 100
	maxFirstMeetingQuestions     = 50
	ownQuestionPrefix            = "own:"
)

var FirstMeetingQuestions = []string{
	"household", "elderCare", "childCare", "pets", "budget", "area", "handover", "moveIn", "house", "problems", "spaces", "keep",
	"cooking", "storage", "workHome", "stylesLiked", "stylesDisliked", "building", "decider",
}

var alwaysAsked = strconv.Itoa(len(FirstMeetingQuestions) - 2)

var firstMeetingAskedColumn = alwaysAsked + ` + CASE WHEN asked.elders THEN 1 ELSE 0 END + CASE WHEN asked.children THEN 1 ELSE 0 END
	+ (SELECT COUNT(*) FROM first_meeting_questions q WHERE q.retired_at IS NULL OR EXISTS (SELECT 1 FROM first_meeting_answers a WHERE a.case_id = c.id AND a.question_key = '` + ownQuestionPrefix + `' || q.id))`

const firstMeetingAnswerCounts = `SELECT COUNT(*) AS settled, COUNT(*) FILTER (WHERE NOT a.skipped) AS answered,
	COALESCE(bool_or(a.question_key = 'elderCare' OR (a.question_key = 'household' AND NOT a.skipped AND a.picked LIKE '%"elders:%')), false) AS elders,
	COALESCE(bool_or(a.question_key = 'childCare' OR (a.question_key = 'household' AND NOT a.skipped AND a.picked LIKE '%"children:%')), false) AS children
	FROM first_meeting_answers a WHERE a.case_id = c.id`

var firstMeetingPick = regexp.MustCompile(`^[A-Za-z]{1,30}(:\d{1,2})?$`)

type FirstMeetingAnswer struct {
	Key     string   `json:"key"`
	Picked  []string `json:"picked"`
	Value   string   `json:"value"`
	Note    string   `json:"note"`
	Skipped bool     `json:"skipped"`
}

type FirstMeetingRecord struct {
	FirstMeetingAnswer
	Question string `json:"question,omitempty"`
}

type FirstMeetingQuestion struct {
	ID      int64  `json:"id"`
	Text    string `json:"text"`
	Retired bool   `json:"retired"`
}

type FirstMeetingQuestionInput struct {
	Text string `json:"text"`
}

type FirstMeetingRetireInput struct {
	Retired bool `json:"retired"`
}

type FirstMeetingApplyInput struct {
	Needs    []NeedInput `json:"needs"`
	Budget   int64       `json:"budget"`
	AreaPing float64     `json:"areaPing"`
	StartOn  string      `json:"startOn"`
	FinishOn string      `json:"finishOn"`
}

type FirstMeetingCase struct {
	Name      string  `json:"name"`
	Budget    int64   `json:"budget"`
	AreaPing  float64 `json:"areaPing"`
	StartOn   string  `json:"startOn"`
	FinishOn  string  `json:"finishOn"`
	SiteRules string  `json:"siteRules"`
}

type FirstMeetingIntake struct {
	Budget     int64           `json:"budget"`
	BudgetText string          `json:"budgetText"`
	AreaText   string          `json:"areaText,omitempty"`
	HouseType  IntakeHouseType `json:"houseType"`
	FinishBy   string          `json:"finishBy"`
	NeedIntake
}

type FirstMeeting struct {
	Case         FirstMeetingCase       `json:"case"`
	Answers      []FirstMeetingAnswer   `json:"answers"`
	OwnQuestions []FirstMeetingQuestion `json:"ownQuestions"`
	Needs        []Need                 `json:"needs"`
	Rooms        []string               `json:"rooms"`
	Intake       *FirstMeetingIntake    `json:"intake"`
	Photos       []FirstMeetingPhoto    `json:"photos"`
	Done         bool                   `json:"done"`

	StylesFromPhotos bool `json:"stylesFromPhotos,omitempty"`
}

func (answer FirstMeetingAnswer) normalized() (FirstMeetingAnswer, error) {
	answer.Value, answer.Note = strings.TrimSpace(answer.Value), strings.TrimSpace(answer.Note)
	if answer.Picked == nil {
		answer.Picked = []string{}
	}
	if tooLong(answer.Value, maxFirstMeetingValueRunes) || tooLong(answer.Note, maxFirstMeetingNoteRunes) {
		return answer, fmt.Errorf("%w: first meeting answer is too long", ErrInvalid)
	}
	if len(answer.Picked) > maxFirstMeetingPicks {
		return answer, fmt.Errorf("%w: first meeting answer has too many choices", ErrInvalid)
	}
	for i, pick := range answer.Picked {
		if !firstMeetingPick.MatchString(pick) || slices.Contains(answer.Picked[:i], pick) {
			return answer, fmt.Errorf("%w: first meeting choice is unknown", ErrInvalid)
		}
	}
	return answer, nil
}

func (answer FirstMeetingAnswer) blank() bool {
	return len(answer.Picked) == 0 && answer.Value == "" && answer.Note == "" && !answer.Skipped
}

func (s *Store) knownFirstMeetingQuestion(ctx context.Context, key string) error {
	if slices.Contains(FirstMeetingQuestions, key) {
		return nil
	}
	own, isOwn := strings.CutPrefix(key, ownQuestionPrefix)
	id, err := strconv.ParseInt(own, 10, 64)
	if !isOwn || err != nil || own != strconv.FormatInt(id, 10) {
		return fmt.Errorf("%w: unknown first meeting question", ErrInvalid)
	}
	var found int64
	err = s.db.QueryRowContext(ctx, `SELECT id FROM first_meeting_questions WHERE id = ?`, id).Scan(&found)
	if errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("%w: unknown first meeting question", ErrInvalid)
	}
	return err
}

func (s *Store) SaveFirstMeetingAnswer(ctx context.Context, caseID int64, input FirstMeetingAnswer) (FirstMeetingAnswer, error) {
	answer, err := input.normalized()
	if err != nil {
		return answer, err
	}
	if err := s.knownFirstMeetingQuestion(ctx, answer.Key); err != nil {
		return answer, err
	}
	picked, err := json.Marshal(answer.Picked)
	if err != nil {
		return answer, fmt.Errorf("encode first meeting choices: %w", err)
	}
	return answer, s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		query, args := `DELETE FROM first_meeting_answers WHERE case_id = ? AND question_key = ?`, []any{caseID, answer.Key}
		if !answer.blank() {
			query = `INSERT INTO first_meeting_answers (case_id, question_key, picked, value, note, skipped, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
				ON CONFLICT (case_id, question_key) DO UPDATE SET picked = EXCLUDED.picked, value = EXCLUDED.value, note = EXCLUDED.note, skipped = EXCLUDED.skipped, updated_at = EXCLUDED.updated_at`
			args = append(args, string(picked), answer.Value, answer.Note, answer.Skipped, s.timestamp())
		}
		if _, err := tx.ExecContext(ctx, query, args...); err != nil {
			return fmt.Errorf("save first meeting answer: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (s *Store) listFirstMeetingAnswers(ctx context.Context, scope caseScope) (byCase[FirstMeetingRecord], error) {
	where, args := scope.filter("case_id")
	answers := byCase[FirstMeetingRecord]{}
	err := eachRow(ctx, s.db, "first meeting answers",
		`SELECT a.case_id, a.question_key, a.picked, a.value, a.note, a.skipped, COALESCE(q.text, '') FROM first_meeting_answers a
		 LEFT JOIN first_meeting_questions q ON a.question_key = '`+ownQuestionPrefix+`' || q.id WHERE `+where+` ORDER BY a.id`, args,
		func(row rowScanner) error {
			var answer FirstMeetingRecord
			var caseID int64
			var picked string
			if err := row.Scan(&caseID, &answer.Key, &picked, &answer.Value, &answer.Note, &answer.Skipped, &answer.Question); err != nil {
				return err
			}
			if err := json.Unmarshal([]byte(picked), &answer.Picked); err != nil {
				return fmt.Errorf("decode first meeting choices: %w", err)
			}
			answers.add(caseID, answer)
			return nil
		})
	return answers, err
}

func (s *Store) ListFirstMeetingQuestions(ctx context.Context) ([]FirstMeetingQuestion, error) {
	questions := []FirstMeetingQuestion{}
	err := eachRow(ctx, s.db, "first meeting questions", `SELECT id, text, retired_at IS NOT NULL FROM first_meeting_questions ORDER BY id`, nil, func(row rowScanner) error {
		var question FirstMeetingQuestion
		err := row.Scan(&question.ID, &question.Text, &question.Retired)
		questions = append(questions, question)
		return err
	})
	return questions, err
}

func (s *Store) CaseFirstMeeting(ctx context.Context, caseID int64) (FirstMeeting, error) {
	var meeting FirstMeeting
	err := s.Together(ctx,
		func(ctx context.Context) error { return s.readFirstMeetingCase(ctx, caseID, &meeting) },
		func(ctx context.Context) error {
			records, err := s.listFirstMeetingAnswers(ctx, oneCase(caseID))
			meeting.Answers = []FirstMeetingAnswer{}
			for _, record := range records.of(caseID) {
				meeting.Answers = append(meeting.Answers, record.FirstMeetingAnswer)
			}
			return err
		},
		func(ctx context.Context) (err error) {
			meeting.OwnQuestions, err = s.ListFirstMeetingQuestions(ctx)
			return err
		},
		func(ctx context.Context) error {
			needs, err := s.listNeeds(ctx, oneCase(caseID))
			meeting.Needs = needs.of(caseID)
			return err
		},
		func(ctx context.Context) (err error) {
			meeting.Rooms, err = s.roomsNamedInCase(ctx, caseID)
			return err
		},
		func(ctx context.Context) (err error) {
			meeting.Photos, err = s.listFirstMeetingPhotos(ctx, caseID)
			return err
		},
		func(ctx context.Context) (err error) {
			meeting.StylesFromPhotos, err = s.stylesComeFromPhotos(ctx, caseID)
			return err
		})
	if err != nil {
		return FirstMeeting{}, err
	}
	meeting.OwnQuestions = slices.DeleteFunc(meeting.OwnQuestions, func(question FirstMeetingQuestion) bool {
		return question.Retired && !slices.ContainsFunc(meeting.Answers, func(answer FirstMeetingAnswer) bool { return answer.Key == question.key() })
	})
	return meeting, nil
}

func (question FirstMeetingQuestion) key() string {
	return ownQuestionPrefix + strconv.FormatInt(question.ID, 10)
}

func (s *Store) readFirstMeetingCase(ctx context.Context, caseID int64, meeting *FirstMeeting) error {
	var intake []byte
	facts := &meeting.Case
	err := s.db.QueryRowContext(ctx,
		`SELECT c.name, c.budget, c.area_ping, c.start_on, c.finish_on, c.site_rules, c.first_meeting_done_at IS NOT NULL,
		   COALESCE((SELECT jsonb_build_object('budget', i.budget, 'budgetText', i.budget_text, 'areaText', i.area_text, 'houseType', i.house_type, 'spaces', i.spaces, 'finishBy', i.finish_by, 'lifestyle', i.lifestyle)
		     FROM client_intakes i WHERE i.case_id = c.id AND i.submitted_at IS NOT NULL ORDER BY i.id DESC LIMIT 1), 'null')
		 FROM cases c WHERE c.id = ?`, caseID).
		Scan(&facts.Name, &facts.Budget, &facts.AreaPing, &facts.StartOn, &facts.FinishOn, &facts.SiteRules, &meeting.Done, &intake)
	if err != nil {
		return notFoundIfNoRows(err)
	}
	if err := json.Unmarshal(intake, &meeting.Intake); err != nil {
		return fmt.Errorf("decode intake answers: %w", err)
	}
	if meeting.Intake != nil {
		meeting.Intake.Lifestyle = meeting.Intake.Lifestyle.withoutNilLists()
	}
	return nil
}

func (s *Store) AddFirstMeetingQuestion(ctx context.Context, input FirstMeetingQuestionInput) (FirstMeetingQuestion, error) {
	question := FirstMeetingQuestion{Text: strings.Join(strings.Fields(input.Text), " ")}
	if question.Text == "" || tooLong(question.Text, maxFirstMeetingQuestionRunes) {
		return question, fmt.Errorf("%w: a question needs a text of reasonable length", ErrInvalid)
	}
	questions, err := s.ListFirstMeetingQuestions(ctx)
	if err != nil {
		return question, err
	}
	kept := 0
	for _, known := range questions {
		if foldedText(known.Text) == foldedText(question.Text) {
			return s.RetireFirstMeetingQuestion(ctx, known.ID, FirstMeetingRetireInput{})
		}
		if !known.Retired {
			kept++
		}
	}
	if kept >= maxFirstMeetingQuestions {
		return question, fmt.Errorf("%w: too many own questions", ErrInvalid)
	}
	if err := s.db.QueryRowContext(ctx, `INSERT INTO first_meeting_questions (text, created_at) VALUES (?, ?) RETURNING id`, question.Text, s.timestamp()).Scan(&question.ID); err != nil {
		return question, fmt.Errorf("add first meeting question: %w", err)
	}
	return question, nil
}

func (s *Store) RetireFirstMeetingQuestion(ctx context.Context, id int64, input FirstMeetingRetireInput) (FirstMeetingQuestion, error) {
	question := FirstMeetingQuestion{ID: id}
	err := s.db.QueryRowContext(ctx, `UPDATE first_meeting_questions SET retired_at = CASE WHEN ? THEN CAST(? AS TEXT) END WHERE id = ? RETURNING text, retired_at IS NOT NULL`,
		input.Retired, s.timestamp(), id).Scan(&question.Text, &question.Retired)
	return question, notFoundIfNoRows(err)
}

func (s *Store) ApplyFirstMeeting(ctx context.Context, caseID int64, input FirstMeetingApplyInput) (FirstMeeting, error) {
	err := needList.change(ctx, s, caseID, func(tx *Tx, state *clientListState[Need, NeedLine], now string) error {
		if err := insertNeeds(ctx, tx, caseID, state.items, input.Needs, now); err != nil {
			return err
		}
		known, err := s.readingIn(tx).GetCase(ctx, caseID)
		if err != nil {
			return err
		}
		filled, err := input.fillingBlanks(known.CaseInput).normalized()
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE cases SET budget = ?, area_ping = ?, start_on = ?, finish_on = ?, first_meeting_done_at = COALESCE(first_meeting_done_at, ?) WHERE id = ?`,
			filled.Budget, filled.AreaPing, filled.StartOn, filled.FinishOn, now, caseID); err != nil {
			return fmt.Errorf("fill case from first meeting: %w", err)
		}
		return nil
	})
	if err != nil {
		return FirstMeeting{}, err
	}
	return s.CaseFirstMeeting(ctx, caseID)
}

func (input FirstMeetingApplyInput) fillingBlanks(known CaseInput) CaseInput {
	if known.Budget == 0 {
		known.Budget = input.Budget
	}
	if known.AreaPing == 0 {
		known.AreaPing = input.AreaPing
	}
	if known.StartOn == "" {
		known.StartOn = input.StartOn
	}
	if known.FinishOn == "" {
		known.FinishOn = input.FinishOn
	}
	return known
}
