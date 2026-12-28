package samplecase

import (
	"context"
	"embed"
	"encoding/base64"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

//go:embed photos
var files embed.FS

func Create(ctx context.Context, s *store.Store) (int64, error) {
	days := newWorkDays(s.Now())
	return s.CreateSampleCase(ctx, caseInput(days), days.at(-62, 10, 0), func(ctx context.Context, sample *store.SampleCase) error {
		return newStory(sample, days).tell(ctx)
	})
}

type workDays struct {
	calendar domain.WorkCalendar
	today    time.Time
}

var weekend = []int{int(time.Sunday), int(time.Saturday)}

func newWorkDays(now time.Time) workDays {
	return workDays{calendar: domain.NewWorkCalendar(weekend, false, nil), today: now.In(domain.Taipei)}
}

func (d workDays) day(offset int) time.Time {
	day, step := d.today, 1
	if offset < 0 {
		day, step, offset = day.AddDate(0, 0, -1), -1, -offset-1
	}
	for {
		if d.calendar.OffReason(day.Format(time.DateOnly)) == "" {
			if offset == 0 {
				return day
			}
			offset--
		}
		day = day.AddDate(0, 0, step)
	}
}

func (d workDays) on(offset int) string {
	return d.day(offset).Format(time.DateOnly)
}

func (d workDays) at(offset, hour, minute int) time.Time {
	day := d.day(offset)
	return time.Date(day.Year(), day.Month(), day.Day(), hour, minute, 0, 0, domain.Taipei)
}

type story struct {
	*store.SampleCase
	days      workDays
	client    store.Requester
	signature string
	pictures  map[string]int64
	chosen    map[string]int64
	crews     map[string]int64
	placed    map[planItem]int64
	drawings  map[string]store.CaseDocument
	needIDs   map[string]int64
	payments  []store.PaymentMilestone
}

func newStory(sample *store.SampleCase, days workDays) *story {
	return &story{SampleCase: sample, days: days, client: store.Requester{Name: clientName}, pictures: map[string]int64{},
		chosen: map[string]int64{}, crews: map[string]int64{}, placed: map[planItem]int64{}, drawings: map[string]store.CaseDocument{}, needIDs: map[string]int64{}}
}

func (s *story) tell(ctx context.Context) error {
	signature, err := files.ReadFile("photos/signature.png")
	if err != nil {
		return fmt.Errorf("read signature: %w", err)
	}
	s.signature = "data:image/png;base64," + base64.StdEncoding.EncodeToString(signature)
	chapters := []struct {
		name string
		tell func(context.Context) error
	}{
		{"pictures", s.takePictures}, {"needs", s.listNeeds}, {"measurements", s.measure}, {"proposal", s.propose}, {"arranged needs", s.arrangeNeeds},
		{"item sizes", s.askItemSizes}, {"drawings", s.drawPlans}, {"quote", s.quote},
		{"outlets", s.listOutlets}, {"cabinets", s.listCabinets}, {"lights", s.listLights}, {"materials", s.chooseMaterials}, {"surfaces", s.finishSurfaces}, {"design steps", s.planDesign}, {"crews", s.schedule},
		{"billing", s.billByProgress}, {"meeting", s.meet}, {"change order", s.changeOrder}, {"new layout", s.redrawLayout}, {"second installment", s.requestSecondInstallment},
		{"site logs", s.logSite}, {"defect", s.findDefect}, {"weekly report", s.reportWeek},
		{"counters", s.offerCounters}, {"plan marks", s.markPlans}, {"handover", s.promiseHandover}, {"keys", s.handOutKeys},
	}
	for _, chapter := range chapters {
		if err := chapter.tell(ctx); err != nil {
			return fmt.Errorf("sample %s: %w", chapter.name, err)
		}
	}
	return nil
}

func (s *story) on(offset, hour, minute int) {
	s.At(s.days.at(offset, hour, minute))
}

func (s *story) signed() store.Requester {
	by := s.client
	by.Signature = s.signature
	return by
}

func (s *story) takePictures(ctx context.Context) error {
	photos := make([]store.SamplePhoto, len(pictureDays))
	for i, picture := range pictureDays {
		data, err := files.ReadFile("photos/" + picture.name + ".jpg")
		if err != nil {
			return fmt.Errorf("read picture: %w", err)
		}
		photos[i] = store.SamplePhoto{TakenAt: s.days.at(picture.day, 15, 30), ContentType: "image/jpeg", Data: data}
	}
	ids, err := s.AddPhotos(ctx, photos)
	if err != nil {
		return err
	}
	for i, id := range ids {
		s.pictures[pictureDays[i].name] = id
	}
	return nil
}

func (s *story) sendAndOpen(ctx context.Context, kind store.ShareKind, targetID int64) error {
	token, err := s.EnsureShareLink(ctx, s.CaseID, kind, targetID)
	if err != nil {
		return err
	}
	return s.open(ctx, token)
}

func (s *story) open(ctx context.Context, token string) error {
	_, err := s.RecordShareOpen(ctx, token)
	return err
}
