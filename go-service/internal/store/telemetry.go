package store

import (
	"context"
	"time"
)

// MaxTelemetryPoints caps a single history request.
const MaxTelemetryPoints = 5000

// Telemetry returns samples for a device/metric in [from, to], ascending.
func (s *Store) Telemetry(ctx context.Context, deviceID int64, metric string, from, to time.Time) ([]TelemetryPoint, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT ts, value
		FROM telemetry
		WHERE device_id = $1 AND metric = $2 AND ts >= $3 AND ts <= $4
		ORDER BY ts ASC
		LIMIT $5`, deviceID, metric, from, to, MaxTelemetryPoints)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	points := make([]TelemetryPoint, 0)
	for rows.Next() {
		var p TelemetryPoint
		if err := rows.Scan(&p.TS, &p.Value); err != nil {
			return nil, err
		}
		points = append(points, p)
	}
	return points, rows.Err()
}
