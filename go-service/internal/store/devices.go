package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// OnlineThreshold is how recent the last telemetry must be for a device to be
// considered online.
const OnlineThreshold = 60 * time.Second

// ListDevices returns all devices owned by ownerID with the latest value of
// every metric and an online/offline status.
func (s *Store) ListDevices(ctx context.Context, ownerID int64) ([]Device, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT d.id, d.device_key, d.name, d.location, d.metadata, d.owner_id, d.enabled, d.created_at,
		       t.last_values, t.last_seen,
		       COALESCE(t.last_seen > now() - interval '60 seconds', false) AS online
		FROM devices d
		LEFT JOIN LATERAL (
		    SELECT jsonb_object_agg(x.metric, to_jsonb(x.value)) AS last_values,
		           max(x.ts) AS last_seen
		    FROM (
		        SELECT DISTINCT ON (metric) metric, value, ts
		        FROM telemetry
		        WHERE device_id = d.id
		        ORDER BY metric, ts DESC
		    ) x
		) t ON true
		WHERE d.owner_id = $1
		ORDER BY d.id`, ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	devices := make([]Device, 0)
	for rows.Next() {
		var (
			d        Device
			metadata []byte
			lastVals []byte
			lastSeen *time.Time
			online   bool
		)
		if err := rows.Scan(&d.ID, &d.DeviceKey, &d.Name, &d.Location, &metadata,
			&d.OwnerID, &d.Enabled, &d.CreatedAt, &lastVals, &lastSeen, &online); err != nil {
			return nil, err
		}
		if len(metadata) > 0 {
			_ = json.Unmarshal(metadata, &d.Metadata)
		}
		if d.Metadata == nil {
			d.Metadata = map[string]any{}
		}
		if len(lastVals) > 0 {
			_ = json.Unmarshal(lastVals, &d.LastValues)
		}
		if d.LastValues == nil {
			d.LastValues = map[string]float64{}
		}
		d.LastSeen = lastSeen
		d.Online = online
		devices = append(devices, d)
	}
	return devices, rows.Err()
}

// CreateDevice registers a new device for ownerID.
func (s *Store) CreateDevice(ctx context.Context, deviceKey, name, location string, metadata map[string]any, ownerID int64) (Device, error) {
	if metadata == nil {
		metadata = map[string]any{}
	}
	metaJSON, err := json.Marshal(metadata)
	if err != nil {
		return Device{}, err
	}
	var (
		d        Device
		metaOut  []byte
	)
	err = s.Pool.QueryRow(ctx, `
		INSERT INTO devices (device_key, name, location, owner_id, metadata)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, device_key, name, location, metadata, owner_id, enabled, created_at`,
		deviceKey, name, location, ownerID, metaJSON).
		Scan(&d.ID, &d.DeviceKey, &d.Name, &d.Location, &metaOut, &d.OwnerID, &d.Enabled, &d.CreatedAt)
	if err != nil {
		return Device{}, err
	}
	_ = json.Unmarshal(metaOut, &d.Metadata)
	if d.Metadata == nil {
		d.Metadata = map[string]any{}
	}
	d.LastValues = map[string]float64{}
	return d, nil
}

// SetDeviceEnabled включает/выключает датчик и возвращает обновлённую запись.
func (s *Store) SetDeviceEnabled(ctx context.Context, deviceID, ownerID int64, enabled bool) (Device, error) {
	var (
		d       Device
		metaOut []byte
	)
	err := s.Pool.QueryRow(ctx, `
		UPDATE devices SET enabled = $3
		WHERE id = $1 AND owner_id = $2
		RETURNING id, device_key, name, location, metadata, owner_id, enabled, created_at`,
		deviceID, ownerID, enabled).
		Scan(&d.ID, &d.DeviceKey, &d.Name, &d.Location, &metaOut, &d.OwnerID, &d.Enabled, &d.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Device{}, ErrNotFound
	}
	if err != nil {
		return Device{}, err
	}
	_ = json.Unmarshal(metaOut, &d.Metadata)
	if d.Metadata == nil {
		d.Metadata = map[string]any{}
	}
	d.LastValues = map[string]float64{}
	return d, nil
}

// DeleteDeviceOwned deletes a device only if it belongs to ownerID.
func (s *Store) DeleteDeviceOwned(ctx context.Context, deviceID, ownerID int64) (bool, error) {
	ct, err := s.Pool.Exec(ctx,
		"DELETE FROM devices WHERE id = $1 AND owner_id = $2", deviceID, ownerID)
	if err != nil {
		return false, err
	}
	return ct.RowsAffected() > 0, nil
}

// DeviceOwner returns the owner of a device.
func (s *Store) DeviceOwner(ctx context.Context, deviceID int64) (int64, error) {
	var ownerID int64
	err := s.Pool.QueryRow(ctx,
		"SELECT owner_id FROM devices WHERE id = $1", deviceID).Scan(&ownerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrNotFound
	}
	return ownerID, err
}
