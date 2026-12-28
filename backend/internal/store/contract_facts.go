package store

import (
	"context"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type ContractParty struct {
	Name    string `json:"name"`
	TaxID   string `json:"taxId,omitempty"`
	Phone   string `json:"phone"`
	Address string `json:"address,omitempty"`
}

type ContractInstallment struct {
	Name            string                    `json:"name"`
	Amount          int64                     `json:"amount"`
	After           domain.BillingTriggerKind `json:"after"`
	Trade           string                    `json:"trade"`
	RetentionMonths int                       `json:"retentionMonths"`
	ExpectedOn      string                    `json:"expectedOn,omitempty"`
}

type ContractAttachment struct {
	Kind    FinalKind  `json:"kind"`
	Title   string     `json:"title"`
	Version int64      `json:"version,omitempty"`
	Count   int        `json:"count,omitempty"`
	At      *time.Time `json:"at"`
}

type ContractFacts struct {
	Studio           ContractParty         `json:"studio"`
	Client           ContractParty         `json:"client"`
	SiteAddress      string                `json:"siteAddress"`
	QuoteVersion     int64                 `json:"quoteVersion"`
	QuoteConfirmedAt *time.Time            `json:"quoteConfirmedAt"`
	QuoteTotal       int64                 `json:"quoteTotal"`
	TaxRate          int                   `json:"taxRate"`
	SignedChanges    int64                 `json:"signedChanges"`
	Total            int64                 `json:"total"`
	Installments     []ContractInstallment `json:"installments"`
	StartOn          string                `json:"startOn"`
	FinishOn         string                `json:"finishOn"`
	OffWeekdays      []int                 `json:"offWeekdays"`
	WorkOnHolidays   bool                  `json:"workOnHolidays"`
	WorkHours        string                `json:"workHours"`
	WarrantyMonths   int                   `json:"warrantyMonths"`
	Attachments      []ContractAttachment  `json:"attachments"`
	NeedsLeft        []NeedLeft            `json:"needsLeft,omitempty"`
}

func (facts ContractFacts) forClient() ContractFacts {
	installments := make([]ContractInstallment, len(facts.Installments))
	for i, installment := range facts.Installments {
		installment.ExpectedOn = ""
		installments[i] = installment
	}
	facts.Installments, facts.NeedsLeft = installments, nil
	return facts
}

func (facts ContractFacts) readyToSend() error {
	switch {
	case facts.QuoteVersion == 0:
		return fmt.Errorf("%w: a construction contract needs a confirmed quote", ErrWrongState)
	case facts.Studio.Name == "":
		return fmt.Errorf("%w: contract needs the studio name", ErrInvalid)
	case facts.Client.Name == "":
		return fmt.Errorf("%w: contract needs the client name", ErrInvalid)
	case len(facts.Installments) == 0:
		return fmt.Errorf("%w: contract needs installments", ErrInvalid)
	}
	gap := facts.Total
	for _, installment := range facts.Installments {
		gap -= installment.Amount
	}
	if max(gap, -gap) > int64(len(facts.Installments)) {
		return fmt.Errorf("%w: contract installments must add up to the total", ErrInvalid)
	}
	return nil
}

func (s *Store) contractFacts(ctx context.Context, caseID int64) (ContractFacts, error) {
	c, err := s.GetCase(ctx, caseID)
	if err != nil {
		return ContractFacts{}, err
	}
	var studio Studio
	var installments []domain.QuoteInstallment
	var triggers MilestoneTriggers
	found, err := s.readFinalSources(ctx, c,
		func(ctx context.Context) (err error) { studio, err = s.GetStudio(ctx); return err },
		func(ctx context.Context) (err error) {
			installments, err = currentInstallments(ctx, s.db, caseID)
			return err
		},
		func(ctx context.Context) (err error) {
			triggers, err = s.CaseMilestoneTriggers(ctx, caseID)
			return err
		})
	if err != nil {
		return ContractFacts{}, err
	}
	facts := ContractFacts{
		Studio:      ContractParty{Name: studio.Name, TaxID: studio.TaxID, Phone: studio.Phone, Address: studio.Address},
		Client:      ContractParty{Name: c.ClientName, Phone: c.ClientPhone},
		SiteAddress: c.Address, StartOn: c.StartOn, FinishOn: c.FinishOn,
		OffWeekdays: c.OffWeekdays, WorkOnHolidays: c.WorkOnHolidays, WorkHours: c.WorkHours, WarrantyMonths: c.WarrantyMonths,
		Installments: contractInstallments(installments, triggers, c), Attachments: found.contractAttachments(), NeedsLeft: found.landing.Left,
	}
	if quote := found.confirmedQuote(); quote != nil {
		facts.QuoteVersion, facts.QuoteConfirmedAt, facts.QuoteTotal, facts.TaxRate = quote.Version, quote.ConfirmedAt, quote.Total, quote.TaxRate
		for _, order := range found.ChangeOrders {
			if order.Status == ChangeOrderApproved {
				facts.SignedChanges += order.Total
			}
		}
		facts.Total = facts.QuoteTotal + facts.SignedChanges
	}
	return facts, nil
}

func contractInstallments(installments []domain.QuoteInstallment, triggers MilestoneTriggers, c Case) []ContractInstallment {
	milestones := make([]PaymentMilestone, len(installments))
	for i, installment := range installments {
		current := triggers[installment.ID]
		milestones[i] = PaymentMilestone{Name: installment.Name, RetentionMonths: installment.RetentionMonths, planned: current.planned(),
			Trigger: &MilestoneTrigger{Kind: installment.After, ExpectedOn: current.Trigger.ExpectedOn}}
	}
	shown := make([]ContractInstallment, len(installments))
	for i, estimate := range billingEstimates(milestones, c.StartOn, c.FinishOn) {
		installment := installments[i]
		shown[i] = ContractInstallment{Name: installment.Name, Amount: installment.Amount, After: installment.After, Trade: installment.Trade, RetentionMonths: installment.RetentionMonths}
		if !estimate.Guessed {
			shown[i].ExpectedOn = estimate.On
		}
	}
	return shown
}

var contractListTitles = map[FinalKind]string{FinalNeeds: "需求清單", FinalOutlets: "開關插座表", FinalCabinets: "櫃體表", FinalLights: "燈具表", FinalDoors: "室內門表", FinalAircons: "冷氣配置表"}

func (found finalSources) contractAttachments() []ContractAttachment {
	attachments := []ContractAttachment{}
	if quote := found.confirmedQuote(); quote != nil {
		attachments = append(attachments, ContractAttachment{Kind: FinalQuote, Title: "報價單", Version: quote.Version, At: quote.ConfirmedAt})
	}
	settled := found.settledRecords()
	for _, kind := range []FinalKind{FinalChangeOrders, FinalProposal, FinalDrawings, FinalNeeds, FinalOutlets, FinalLights, FinalCabinets, FinalDoors, FinalAircons} {
		for _, record := range settled[kind] {
			if record.InPerson {
				continue
			}
			title := record.Title
			if listTitle, isList := contractListTitles[kind]; isList {
				title = listTitle
			}
			attachments = append(attachments, ContractAttachment{Kind: kind, Title: title, Version: record.Version, At: record.At})
		}
	}
	if selections := settled[FinalSelections]; len(selections) > 0 {
		latest := selections[0].At
		for _, record := range selections {
			if record.At != nil && (latest == nil || record.At.After(*latest)) {
				latest = record.At
			}
		}
		attachments = append(attachments, ContractAttachment{Kind: FinalSelections, Title: "已確認的建材", Count: len(selections), At: latest})
	}
	return attachments
}
