package store

import (
	"context"
)

// ListAlerts returns the newest alerts for devices owned by ownerID.
func (s *Store) ListAlerts(ctx context.Context, ownerID int64) ([]Alert, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT a.id, a.rule_id, a.device_id, d.device_key, d.name, a.metric, a.value,
		       a.triggered_at, a.acknowledged
		FROM alerts a
		JOIN devices d ON d.id = a.device_id
		WHERE d.owner_id = $1
		ORDER BY a.triggered_at DESC
		LIMIT 200`, ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	alerts := make([]Alert, 0)
	for rows.Next() {
		var a Alert
		if err := rows.Scan(&a.ID, &a.RuleID, &a.DeviceID, &a.DeviceKey, &a.DeviceName,
			&a.Metric, &a.Value, &a.TriggeredAt, &a.Acknowledged); err != nil {
			return nil, err
		}
		alerts = append(alerts, a)
	}
	return alerts, rows.Err()
}

// AcknowledgeAlert marks an alert as acknowledged, scoped to the owner.
func (s *Store) AcknowledgeAlert(ctx context.Context, ownerID, alertID int64) (bool, error) {
	ct, err := s.Pool.Exec(ctx, `
		UPDATE alerts a
		SET acknowledged = true
		FROM devices d
		WHERE a.id = $2 AND a.device_id = d.id AND d.owner_id = $1`,
		ownerID, alertID)
	if err != nil {
		return false, err
	}
	return ct.RowsAffected() > 0, nil
}
