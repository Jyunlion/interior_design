package store

import (
	"context"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxSchemePhotosPerSpace = 1
	maxSamplesPerSpace      = 6
)

type QuoteSampleState string

const (
	SampleScheme   QuoteSampleState = "scheme"
	SampleAgreed   QuoteSampleState = "agreed"
	SampleProposed QuoteSampleState = "proposed"
)

type QuoteSample struct {
	Space   string           `json:"space"`
	PhotoID int64            `json:"photoId"`
	State   QuoteSampleState `json:"state"`
	Name    string           `json:"name"`
	Spec    string           `json:"spec,omitempty"`
}

type QuoteBook struct {
	Photo   *ClientPhoto  `json:"photo,omitempty"`
	Samples []QuoteSample `json:"samples,omitempty"`
}

const schemeScenes = `SELECT ps.name, p.id, o.name
	FROM design_proposals dp
	JOIN design_proposal_options o ON o.proposal_id = dp.id
	JOIN design_proposal_sections ps ON ps.option_id = o.id
	JOIN design_proposal_items pi ON pi.section_id = ps.id
	JOIN photos p ON p.id = pi.photo_id
	WHERE dp.case_id = ? AND ps.name <> '' AND pi.spec = '' AND pi.reaction <> '` + ProposalDisliked + `' AND ` + viewablePhoto + ` AND ` + decidedOption + ` AND NOT ` + decidedAgain + `
	ORDER BY dp.group_id, ps.position, pi.position`

func (s *Store) QuoteBook(ctx context.Context, caseID, quoteID int64) (QuoteBook, error) {
	var book QuoteBook
	var spaces []string
	var scenes []QuoteSample
	var materials []QuoteSample
	err := s.togetherUnlessBesideOthers(ctx,
		func(ctx context.Context) (err error) {
			book.Photo, err = s.ShownClientPhoto(ctx, caseID)
			return err
		},
		func(ctx context.Context) error {
			return eachRow(ctx, s.db, "spaces of the quote", `SELECT space FROM line_items WHERE owner_kind = ? AND owner_id = ? GROUP BY space ORDER BY MIN(position)`, []any{ownerQuote, quoteID},
				func(row rowScanner) error {
					var space string
					err := row.Scan(&space)
					spaces = append(spaces, space)
					return err
				})
		},
		func(ctx context.Context) error {
			return eachRow(ctx, s.db, "scenes of the chosen scheme", schemeScenes, []any{caseID}, func(row rowScanner) error {
				scene := QuoteSample{State: SampleScheme}
				err := row.Scan(&scene.Space, &scene.PhotoID, &scene.Name)
				scenes = append(scenes, scene)
				return err
			})
		},
		func(ctx context.Context) (err error) {
			materials, err = s.materialSamples(ctx, caseID)
			return err
		})
	if err != nil {
		return QuoteBook{}, fmt.Errorf("pictures beside the quote: %w", err)
	}
	if len(spaces) == 1 && spaces[0] == "" {
		return book, nil
	}
	for _, space := range spaces {
		book.Samples = append(book.Samples, samplesIn(space, scenes, maxSchemePhotosPerSpace)...)
		book.Samples = append(book.Samples, samplesIn(space, materials, maxSamplesPerSpace)...)
	}
	return book, nil
}

func samplesIn(space string, samples []QuoteSample, limit int) []QuoteSample {
	var found []QuoteSample
	key := foldedText(domain.ItemSpace(space))
	for _, sample := range samples {
		if len(found) < limit && foldedText(domain.ItemSpace(sample.Space)) == key {
			sample.Space = space
			found = append(found, sample)
		}
	}
	return found
}

func (s *Store) materialSamples(ctx context.Context, caseID int64) ([]QuoteSample, error) {
	selections, err := s.ListSelections(ctx, caseID)
	if err != nil {
		return nil, err
	}
	share, err := s.SelectionsShare(ctx, caseID)
	if err != nil {
		return nil, err
	}
	sent := share.Token != "" && share.SharedAt != nil
	places := selectionProgressByPlace(selections)
	var agreed, proposed []QuoteSample
	var photoIDs []int64
	for _, selection := range selections {
		progress := places[selection.place()]
		changing := progress.changing()
		waiting := progress.hasDraft && !changing && sent
		sample := QuoteSample{Space: selection.Location, Name: selection.Item, Spec: selection.Spec}
		photoIDs = append(photoIDs, selection.PhotoIDs...)
		switch {
		case len(selection.PhotoIDs) == 0:
		case selection.Status == SelectionDraft && changing:
		case selection.Status == SelectionDraft && sent:
			sample.State, sample.PhotoID = SampleProposed, selection.PhotoIDs[0]
			proposed = append(proposed, sample)
		case !waiting && progress.confirmed != nil && progress.confirmed.ID == selection.ID:
			sample.State, sample.PhotoID = SampleAgreed, selection.PhotoIDs[0]
			agreed = append(agreed, sample)
		}
	}
	viewable, err := s.viewablePhotos(ctx, photoIDs)
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(append(agreed, proposed...), func(sample QuoteSample) bool { return !viewable[sample.PhotoID] }), nil
}

func (s *Store) viewablePhotos(ctx context.Context, ids []int64) (map[int64]bool, error) {
	viewable := map[int64]bool{}
	if len(ids) == 0 {
		return viewable, nil
	}
	err := eachRow(ctx, s.db, "photos a browser can show", `SELECT p.id FROM photos p WHERE p.id = ANY(?) AND p.expense_id IS NULL AND `+viewablePhoto, []any{ids}, func(row rowScanner) error {
		var id int64
		err := row.Scan(&id)
		viewable[id] = true
		return err
	})
	return viewable, err
}

func (book QuoteBook) shows(photoID int64) bool {
	return (book.Photo != nil && book.Photo.ID == photoID) || slices.ContainsFunc(book.Samples, func(sample QuoteSample) bool { return sample.PhotoID == photoID })
}

func (s *Store) QuotePhotoVisible(ctx context.Context, caseID, quoteID, photoID int64) bool {
	book, err := s.QuoteBook(ctx, caseID, quoteID)
	return err == nil && book.shows(photoID)
}
