package store

import "context"

func (s *Store) PeerShareToken(ctx context.Context, caseID int64) string {
	return activeShareToken(ctx, s.db, SharePeer, caseID)
}

func (s *Store) RenewPeerShareLink(ctx context.Context, caseID int64) (string, error) {
	return s.renewCaseLink(ctx, SharePeer, caseID)
}

func (s *Store) RevokePeerShareLink(ctx context.Context, caseID int64) error {
	return s.revokeCaseLink(ctx, SharePeer, caseID)
}

func (s *Store) renewCaseLink(ctx context.Context, kind ShareKind, caseID int64) (string, error) {
	var token string
	err := s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		if err := revokeShareLinks(ctx, tx, kind, caseID, now); err != nil {
			return err
		}
		var err error
		token, err = ensureShareLink(ctx, tx, caseID, kind, caseID, now)
		return err
	})
	return token, err
}

func (s *Store) revokeCaseLink(ctx context.Context, kind ShareKind, caseID int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		return revokeShareLinks(ctx, tx, kind, caseID, s.timestamp())
	})
}
