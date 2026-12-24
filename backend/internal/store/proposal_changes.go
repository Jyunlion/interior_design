package store

import (
	"context"
	"time"
)

type ProposalSince struct {
	Version  int        `json:"version"`
	Answered *time.Time `json:"answeredAt,omitempty"`
	Option   string     `json:"option,omitempty"`
	Single   bool       `json:"single,omitempty"`
	Comment  string     `json:"comment,omitempty"`
	Disliked int        `json:"disliked,omitempty"`

	AddedPhotos    int             `json:"addedPhotos,omitempty"`
	RemovedPhotos  int             `json:"removedPhotos,omitempty"`
	AddedColors    []ProposalColor `json:"addedColors,omitempty"`
	RemovedColors  []ProposalColor `json:"removedColors,omitempty"`
	AddedOptions   []string        `json:"addedOptions,omitempty"`
	RemovedOptions []string        `json:"removedOptions,omitempty"`
}

type proposalContent struct {
	photos   []int64
	colors   []ProposalColor
	options  []string
	disliked int
}

func (s *Store) ProposalSinceLastAnswer(ctx context.Context, proposal Proposal) (*ProposalSince, error) {
	if proposal.Version <= 1 {
		return nil, nil
	}
	found, err := queryProposals(ctx, s.db, `p.id = (SELECT earlier.id FROM design_proposals earlier
		WHERE earlier.group_id = ? AND earlier.version < ? AND earlier.sent_at IS NOT NULL
		ORDER BY COALESCE(earlier.confirmed_at, earlier.asked_at) IS NULL, earlier.version DESC LIMIT 1)`, proposal.GroupID, proposal.Version)
	if err != nil || len(found) == 0 {
		return nil, err
	}
	return proposal.since(found[0]), nil
}

func (p Proposal) since(earlier Proposal) *ProposalSince {
	before, after := earlier.content(), p.content()
	since := &ProposalSince{
		Version: earlier.Version, Answered: earlier.ConfirmedAt, Option: earlier.chosenOptionName(), Single: len(earlier.Options) == 1, Comment: earlier.Comment, Disliked: before.disliked,
		AddedPhotos: len(missingFrom(before.photos, after.photos)), RemovedPhotos: len(missingFrom(after.photos, before.photos)),
		AddedColors: missingFrom(before.colors, after.colors), RemovedColors: missingFrom(after.colors, before.colors),
	}
	if since.Answered == nil {
		since.Answered = earlier.AskedAt
	}
	added, removed := missingFrom(before.options, after.options), missingFrom(after.options, before.options)
	if len(added) == len(after.options)-len(before.options) {
		since.AddedOptions = added
	}
	if len(removed) == len(before.options)-len(after.options) {
		since.RemovedOptions = removed
	}
	return since
}

func (p Proposal) chosenOptionName() string {
	for _, option := range p.Options {
		if option.Chosen {
			return option.Name
		}
	}
	return ""
}

func (p Proposal) content() proposalContent {
	content := proposalContent{}
	for _, option := range p.Options {
		content.options = append(content.options, option.Name)
		for _, section := range option.Sections {
			content.colors = append(content.colors, section.Colors...)
			for _, item := range section.Items {
				content.photos = append(content.photos, item.PhotoID)
				if item.Reaction == ProposalDisliked && !item.ReactionInPerson {
					content.disliked++
				}
			}
		}
	}
	return content
}

func missingFrom[T comparable](known, listed []T) []T {
	seen := map[T]bool{}
	for _, value := range known {
		seen[value] = true
	}
	var missing []T
	for _, value := range listed {
		if !seen[value] {
			seen[value] = true
			missing = append(missing, value)
		}
	}
	return missing
}
