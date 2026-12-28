package store

import (
	"cmp"
	"context"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type AwayFollowUpKind string

const (
	AwayFollowTodo     AwayFollowUpKind = "todo"
	AwayFollowDesign   AwayFollowUpKind = "design"
	AwayFollowPayment  AwayFollowUpKind = "payment"
	AwayFollowDeposit  AwayFollowUpKind = "deposit"
	AwayFollowWarranty AwayFollowUpKind = "warranty"
)

type AwayCrew struct {
	AssignmentID int64  `json:"assignmentId"`
	CaseID       int64  `json:"caseId"`
	CaseName     string `json:"caseName"`
	Trade        string `json:"trade"`
	CrewName     string `json:"crewName"`
	From         string `json:"from"`
	To           string `json:"to"`
}

type AwayAppointment struct {
	ID         int64  `json:"id"`
	CaseID     int64  `json:"caseId"`
	IntakeID   int64  `json:"intakeId,omitempty"`
	CaseName   string `json:"caseName"`
	ClientName string `json:"clientName"`
	StartsOn   string `json:"startsOn"`
	StartsAt   string `json:"startsAt"`
	Title      string `json:"title"`
	Moving     bool   `json:"moving,omitempty"`
}

type AwayInstallment struct {
	MilestoneID int64  `json:"milestoneId"`
	CaseID      int64  `json:"caseId"`
	CaseName    string `json:"caseName"`
	ClientName  string `json:"clientName"`
	Name        string `json:"name"`
	Amount      int64  `json:"amount"`
	On          string `json:"on"`
	Ready       bool   `json:"ready"`
}

type AwayDelivery struct {
	OrderID  int64  `json:"orderId"`
	CaseID   int64  `json:"caseId"`
	CaseName string `json:"caseName"`
	Item     string `json:"item"`
	Vendor   string `json:"vendor"`
	On       string `json:"on"`
}

type AwayFollowUp struct {
	Kind     AwayFollowUpKind `json:"kind"`
	ID       int64            `json:"id"`
	CaseID   int64            `json:"caseId"`
	CaseName string           `json:"caseName"`
	Title    string           `json:"title"`
	On       string           `json:"on"`
}

type AwayClient struct {
	CaseID     int64  `json:"caseId"`
	CaseName   string `json:"caseName"`
	ClientName string `json:"clientName"`
}

type AwayPlan struct {
	AwayPeriod
	Crews        []AwayCrew        `json:"crews"`
	Appointments []AwayAppointment `json:"appointments"`
	Installments []AwayInstallment `json:"installments"`
	Deliveries   []AwayDelivery    `json:"deliveries"`
	FollowUps    []AwayFollowUp    `json:"followUps"`
	OtherClients []AwayClient      `json:"otherClients"`
	Sent         []AwaySent        `json:"sent"`
}

func (s *Store) AwayPlan(ctx context.Context, id int64) (AwayPlan, error) {
	period, err := s.getAwayPeriod(ctx, id)
	if err != nil {
		return AwayPlan{}, err
	}
	plan := AwayPlan{AwayPeriod: period, Crews: []AwayCrew{}, Appointments: []AwayAppointment{}, Installments: []AwayInstallment{}, Deliveries: []AwayDelivery{}, FollowUps: []AwayFollowUp{}, OtherClients: []AwayClient{}}
	var assignments []CrewAssignment
	var visits []Appointment
	var orders []OpenMaterialOrder
	var billing []AwayInstallment
	var retention []RetentionReceivable
	var cases []Case
	var building []AwayClient
	followUps := awayFollowUpSources{}
	err = s.concurrently(ctx,
		func(ctx context.Context) (err error) {
			assignments, err = s.queryCrewAssignments(ctx, `NOT c.is_sample AND c.archived_at IS NULL AND a.done_at IS NULL AND a.starts_on <= ? AND a.ends_on >= ?`, period.EndsOn, period.StartsOn)
			return err
		},
		func(ctx context.Context) (err error) {
			visits, err = s.ListVisitsBetween(ctx, period.StartsOn, period.EndsOn)
			return err
		},
		func(ctx context.Context) (err error) { orders, err = s.OpenMaterialOrders(ctx); return err },
		func(ctx context.Context) (err error) { billing, err = s.billableIn(ctx, period); return err },
		func(ctx context.Context) (err error) {
			retention, err = s.listPendingRetention(ctx, everyRealCase)
			return err
		},
		func(ctx context.Context) (err error) { cases, err = s.activeCases(ctx); return err },
		func(ctx context.Context) (err error) {
			building, err = s.clientsBuildingBy(ctx, period.EndsOn)
			return err
		},
		func(ctx context.Context) (err error) { plan.Sent, err = s.awaySends(ctx, id); return err },
		func(ctx context.Context) (err error) {
			followUps.todos, err = s.queryTodos(ctx, `NOT c.is_sample AND c.archived_at IS NULL AND t.done_at IS NULL AND t.due_on >= ? AND t.due_on <= ?`, period.StartsOn, period.EndsOn)
			return err
		},
		func(ctx context.Context) (err error) {
			followUps.steps, err = s.designStepsBetween(ctx, period.StartsOn, period.EndsOn)
			return err
		},
		func(ctx context.Context) (err error) {
			followUps.receivables, err = s.listReceivables(ctx, everyRealCase, s.Now())
			return err
		},
		func(ctx context.Context) (err error) {
			followUps.deposits, err = s.listDepositsDue(ctx, true)
			return err
		})
	if err != nil {
		return AwayPlan{}, err
	}
	clients := make(map[int64]string, len(cases))
	for _, c := range cases {
		clients[c.ID] = c.ClientName
	}
	for _, a := range assignments {
		from, to := domain.WorkingDaysWithin(max(a.StartsOn, period.StartsOn), min(a.EndsOn, period.EndsOn), a.OffDays)
		if from != "" && a.CalledOffAt == nil {
			plan.Crews = append(plan.Crews, AwayCrew{AssignmentID: a.ID, CaseID: a.CaseID, CaseName: a.CaseName, Trade: a.Trade, CrewName: a.CrewName, From: from, To: to})
		}
	}
	for _, visit := range visits {
		client := clients[visit.CaseID]
		if visit.IntakeID != 0 {
			client = visit.CaseName
		}
		plan.Appointments = append(plan.Appointments, AwayAppointment{ID: visit.ID, CaseID: visit.CaseID, IntakeID: visit.IntakeID, CaseName: visit.CaseName, ClientName: client, StartsOn: visit.StartsOn, StartsAt: visit.StartsAt, Title: visit.Title, Moving: visit.Moving})
	}
	for _, r := range retention {
		if period.covers(r.DueOn) {
			billing = append(billing, AwayInstallment{MilestoneID: r.MilestoneID, CaseID: r.CaseID, CaseName: r.CaseName, Name: r.Name, Amount: r.Amount, On: r.DueOn, Ready: r.DueOn <= s.today()})
		}
	}
	for _, installment := range billing {
		installment.ClientName = clients[installment.CaseID]
		plan.Installments = append(plan.Installments, installment)
	}
	slices.SortStableFunc(plan.Installments, func(a, b AwayInstallment) int { return cmp.Compare(a.On, b.On) })
	for _, order := range orders {
		if period.covers(order.ExpectedOn) {
			plan.Deliveries = append(plan.Deliveries, AwayDelivery{OrderID: order.ID, CaseID: order.CaseID, CaseName: order.CaseName, Item: order.Item, Vendor: order.Vendor, On: order.ExpectedOn})
		}
	}
	slices.SortStableFunc(plan.Deliveries, func(a, b AwayDelivery) int { return cmp.Compare(a.On, b.On) })
	plan.FollowUps = followUps.within(period, cases)
	plan.OtherClients = append(plan.OtherClients, slices.DeleteFunc(building, func(client AwayClient) bool {
		return slices.ContainsFunc(plan.Appointments, func(visit AwayAppointment) bool { return visit.CaseID == client.CaseID }) ||
			slices.ContainsFunc(plan.Installments, func(installment AwayInstallment) bool { return installment.CaseID == client.CaseID })
	})...)
	return plan, nil
}

func (s *Store) clientsBuildingBy(ctx context.Context, day string) ([]AwayClient, error) {
	clients := []AwayClient{}
	err := eachRow(ctx, s.db, "clients whose site is being built",
		`SELECT c.id, c.name, c.client_name FROM `+realCases+` c WHERE c.archived_at IS NULL AND c.accepted_at IS NULL
		   AND (`+constructionStarted("c")+` OR EXISTS (SELECT 1 FROM `+siteVisits+` a WHERE a.case_id = c.id AND a.starts_on <= ?)) ORDER BY c.id`, []any{day, day},
		func(row rowScanner) error {
			var client AwayClient
			err := row.Scan(&client.CaseID, &client.CaseName, &client.ClientName)
			clients = append(clients, client)
			return err
		})
	return clients, err
}

func (s *Store) billableIn(ctx context.Context, period AwayPeriod) ([]AwayInstallment, error) {
	now := s.Now().In(domain.Taipei)
	today := calendarDate(now)
	receipts, err := s.cashFlowMilestoneEstimates(ctx, now, cashFlowWindow{today: today, until: today}, &CashFlow{})
	installments := []AwayInstallment{}
	for _, receipt := range receipts {
		if period.covers(receipt.OriginalOn) {
			installments = append(installments, AwayInstallment{
				MilestoneID: receipt.MilestoneID, CaseID: receipt.CaseID, CaseName: receipt.CaseName, Name: receipt.Label, Amount: receipt.Amount, On: receipt.OriginalOn, Ready: receipt.Kind == CashFlowReady,
			})
		}
	}
	return installments, err
}

type awayFollowUpSources struct {
	todos       []Todo
	steps       []DatedDesignStep
	receivables []Receivable
	deposits    []DepositDue
}

func (sources awayFollowUpSources) within(period AwayPeriod, cases []Case) []AwayFollowUp {
	followUps := []AwayFollowUp{}
	add := func(kind AwayFollowUpKind, id, caseID int64, caseName, title, on string) {
		if period.covers(on) {
			followUps = append(followUps, AwayFollowUp{Kind: kind, ID: id, CaseID: caseID, CaseName: caseName, Title: title, On: on})
		}
	}
	for _, todo := range sources.todos {
		add(AwayFollowTodo, todo.ID, todo.CaseID, todo.CaseName, todo.Title, todo.DueOn)
	}
	for _, step := range sources.steps {
		add(AwayFollowDesign, step.ID, step.CaseID, step.CaseName, step.Name, step.DueOn)
	}
	for _, r := range sources.receivables {
		add(AwayFollowPayment, r.MilestoneID, r.CaseID, r.CaseName, r.Name, r.DueOn)
	}
	for _, d := range sources.deposits {
		add(AwayFollowDeposit, d.DepositID, d.CaseID, d.CaseName, d.Payee, d.ExpectedRefundOn)
	}
	for _, c := range cases {
		if c.Warranty == nil {
			continue
		}
		if endsOn, err := time.Parse(time.DateOnly, c.Warranty.EndsOn); err == nil {
			add(AwayFollowWarranty, c.ID, c.ID, c.Name, "", dateString(endsOn.AddDate(0, 0, -domain.WarrantyReminderDays)))
		}
	}
	slices.SortStableFunc(followUps, func(a, b AwayFollowUp) int { return cmp.Compare(a.On, b.On) })
	return followUps
}
