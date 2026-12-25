package store

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
)

func scanRule(row pgx.Row) (Rule, error) {
	var (
		r  Rule
		cb *int64
	)
	err := row.Scan(&r.ID, &r.DeviceID, &r.DeviceKey, &r.DeviceName, &r.Metric,
		&r.Condition, &r.Threshold, &r.Enabled, &cb, &r.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return r, ErrNotFound
	}
	if err != nil {
		return r, err
	}
	r.CreatedBy = cb
	return r, nil
}

// ListRules returns all rules belonging to devices owned by ownerID.
func (s *Store) ListRules(ctx context.Context, ownerID int64) ([]Rule, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT r.id, r.device_id, d.device_key, d.name, r.metric, r.condition,
		       r.threshold, r.enabled, r.created_by, r.created_at
		FROM alert_rules r
		JOIN devices d ON d.id = r.device_id
		WHERE d.owner_id = $1
		ORDER BY r.id`, ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	rules := make([]Rule, 0)
	for rows.Next() {
		var (
			r  Rule
			cb *int64
		)
		if err := rows.Scan(&r.ID, &r.DeviceID, &r.DeviceKey, &r.DeviceName, &r.Metric,
			&r.Condition, &r.Threshold, &r.Enabled, &cb, &r.CreatedAt); err != nil {
			return nil, err
		}
		r.CreatedBy = cb
		rules = append(rules, r)
	}
	return rules, rows.Err()
}

// CreateRule inserts a rule for a device owned by ownerID.
func (s *Store) CreateRule(ctx context.Context, ownerID, deviceID int64, metric, condition string, threshold float64, createdBy int64) (Rule, error) {
	return scanRule(s.Pool.QueryRow(ctx, `
		WITH ins AS (
		    INSERT INTO alert_rules (device_id, metric, condition, threshold, created_by)
		    SELECT $2, $3, $4, $5, $6
		    WHERE EXISTS (SELECT 1 FROM devices WHERE id = $2 AND owner_id = $1)
		    RETURNING id, device_id, metric, condition, threshold, enabled, created_by, created_at
		)
		SELECT ins.id, ins.device_id, d.device_key, d.name, ins.metric, ins.condition,
		       ins.threshold, ins.enabled, ins.created_by, ins.created_at
		FROM ins JOIN devices d ON d.id = ins.device_id`,
		ownerID, deviceID, metric, condition, threshold, createdBy))
}

// SetRuleEnabled toggles the enabled flag, scoped to the owner.
func (s *Store) SetRuleEnabled(ctx context.Context, ownerID, ruleID int64, enabled bool) (bool, error) {
	ct, err := s.Pool.Exec(ctx, `
		UPDATE alert_rules r
		SET enabled = $3, created_at = r.created_at
		FROM devices d
		WHERE r.id = $2 AND r.device_id = d.id AND d.owner_id = $1`,
		ownerID, ruleID, enabled)
	if err != nil {
		return false, err
	}
	return ct.RowsAffected() > 0, nil
}

// DeleteRule removes a rule owned by ownerID.
func (s *Store) DeleteRule(ctx context.Context, ownerID, ruleID int64) (bool, error) {
	ct, err := s.Pool.Exec(ctx, `
		DELETE FROM alert_rules r
		USING devices d
		WHERE r.id = $2 AND r.device_id = d.id AND d.owner_id = $1`, ownerID, ruleID)
	if err != nil {
		return false, err
	}
	return ct.RowsAffected() > 0, nil
}
