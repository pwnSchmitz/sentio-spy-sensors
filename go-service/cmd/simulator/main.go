// Command simulator генерирует правдоподобную телеметрию для всех включённых
// датчиков и отправляет её в C++-сервис через POST /ingest — так данные попадают
// в PostgreSQL батчами и рассылаются по WebSocket, поэтому графики на сайте
// обновляются в реальном времени.
//
// Раз в SIMULATOR_REFRESH (по умолчанию 10 с) список датчиков перечитывается:
// выключенные (devices.enabled = false) перестают отправлять данные, новые —
// начинают. Перезапуск симулятора для применения изменений не нужен.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"math/rand"
	"net/http"
	"os"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
)

type device struct {
	ID      int64
	Key     string
	Enabled bool
	Metrics []string
	current map[string]float64
}

type registry struct {
	mu      sync.RWMutex
	enabled map[string]bool
	started map[string]bool
}

func newRegistry() *registry {
	return &registry{enabled: map[string]bool{}, started: map[string]bool{}}
}

func (r *registry) setEnabled(m map[string]bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.enabled = m
}

func (r *registry) isEnabled(key string) bool {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.enabled[key]
}

func (r *registry) markStarted(key string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.started[key] {
		return false
	}
	r.started[key] = true
	return true
}

func main() {
	pgConn := env("PG_CONN", "postgres://postgres:postgres@postgres:5432/iot?sslmode=disable")
	ingestURL := env("CPP_INGEST_URL", "http://cpp-service:8081")
	interval := envDuration("SIMULATOR_INTERVAL", 1500*time.Millisecond)
	refresh := envDuration("SIMULATOR_REFRESH", 10*time.Second)
	if env("SIMULATOR_ENABLED", "true") != "true" {
		log.Println("simulator: SIMULATOR_ENABLED != true, выходим")
		return
	}

	ctx := context.Background()
	conn, err := pgx.Connect(ctx, pgConn)
	if err != nil {
		log.Fatalf("simulator: postgres: %v", err)
	}
	defer conn.Close(ctx)

	// Миграции в postgres могут применяться не мгновенно, поэтому ждём
	// появления устройств до 60 секунд, а не падаем сразу.
	var devices []device
	deadline := time.Now().Add(60 * time.Second)
	for {
		devices = loadDevices(ctx, conn)
		if len(devices) > 0 || time.Now().After(deadline) {
			break
		}
		log.Println("simulator: датчиков пока нет, повтор через 2 с…")
		time.Sleep(2 * time.Second)
	}
	if len(devices) == 0 {
		log.Fatal("simulator: нет датчиков в базе")
	}
	log.Printf("simulator: запущен, устройств: %d, интервал: %s", len(devices), interval)

	reg := newRegistry()
	applyEnabled(reg, devices)
	startDeviceWorkers(ctx, devices, reg, ingestURL, interval)

	// Периодически перечитываем устройства: применяем вкл/выкл и подхватываем
	// новые датчики без перезапуска симулятора.
	go func() {
		ticker := time.NewTicker(refresh)
		defer ticker.Stop()
		for range ticker.C {
			list := loadDevices(ctx, conn)
			applyEnabled(reg, list)
			startDeviceWorkers(ctx, list, reg, ingestURL, interval)
		}
	}()

	select {}
}

func applyEnabled(reg *registry, devices []device) {
	m := make(map[string]bool, len(devices))
	for _, d := range devices {
		m[d.Key] = d.Enabled
	}
	reg.setEnabled(m)
}

func startDeviceWorkers(ctx context.Context, devices []device, reg *registry, ingestURL string, interval time.Duration) {
	client := &http.Client{Timeout: 3 * time.Second}
	r := rand.New(rand.NewSource(time.Now().UnixNano()))
	for i, d := range devices {
		if !reg.markStarted(d.Key) {
			continue
		}
		d := d
		go func(phase time.Duration) {
			time.Sleep(phase)
			ticker := time.NewTicker(interval)
			defer ticker.Stop()
			for range ticker.C {
				if !reg.isEnabled(d.Key) {
					continue
				}
				for _, metric := range d.Metrics {
					value := nextValue(r, metric, d.current[metric], baseValue(d.ID, metric))
					d.current[metric] = value
					if err := push(ctx, client, ingestURL, d.Key, metric, value); err != nil {
						log.Printf("simulator: %s/%s: %v", d.Key, metric, err)
					}
				}
			}
		}(time.Duration(i) * 250 * time.Millisecond)
	}
}

func loadDevices(ctx context.Context, conn *pgx.Conn) []device {
	rows, err := conn.Query(ctx, "SELECT id, device_key, enabled, metadata FROM devices ORDER BY id")
	if err != nil {
		log.Printf("simulator: запрос устройств: %v", err)
		return nil
	}
	defer rows.Close()

	var devices []device
	for rows.Next() {
		var (
			d    device
			meta []byte
		)
		if err := rows.Scan(&d.ID, &d.Key, &d.Enabled, &meta); err != nil {
			log.Printf("simulator: scan: %v", err)
			return nil
		}
		d.Metrics = metricsFromMetadata(meta)
		d.current = map[string]float64{}
		for _, m := range d.Metrics {
			d.current[m] = baseValue(d.ID, m)
		}
		devices = append(devices, d)
	}
	return devices
}

func metricsFromMetadata(meta []byte) []string {
	var wrapper struct {
		Metrics []string `json:"metrics"`
	}
	if len(meta) > 0 && json.Unmarshal(meta, &wrapper) == nil && len(wrapper.Metrics) > 0 {
		return wrapper.Metrics
	}
	return []string{"temperature", "humidity", "pressure"}
}

func baseValue(id int64, metric string) float64 {
	switch metric {
	case "temperature":
		return math.Round((19+float64(id%6)*1.6)*100) / 100
	case "humidity":
		return math.Round((38+float64(id%17))*100) / 100
	case "pressure":
		return math.Round((1006+float64(id%12))*100) / 100
	default:
		return 50
	}
}

func nextValue(r *rand.Rand, metric string, current, base float64) float64 {
	var step, min, max float64
	switch metric {
	case "temperature":
		step, min, max = 0.7, -15, 45
	case "humidity":
		step, min, max = 1.4, 5, 98
	case "pressure":
		step, min, max = 0.9, 970, 1045
	default:
		step, min, max = 1, 0, 100
	}

	value := current + (r.Float64()-0.5)*step + (base-current)*0.06

	// Редкие аномалии, чтобы правила оповещений срабатывали на живых данных.
	switch metric {
	case "temperature":
		if r.Float64() < 0.05 {
			value += 11 + r.Float64()*5
		}
	case "humidity":
		if r.Float64() < 0.04 {
			value -= 8 + r.Float64()*6
		}
	case "pressure":
		if r.Float64() < 0.03 {
			value += 18 + r.Float64()*8
		}
	}

	value = math.Max(min, math.Min(max, value))
	return math.Round(value*100) / 100
}

func push(ctx context.Context, client *http.Client, base, deviceKey, metric string, value float64) error {
	body, err := json.Marshal(map[string]any{
		"device_key": deviceKey,
		"metric":     metric,
		"value":      value,
	})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/ingest", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusAccepted {
		return fmt.Errorf("неожиданный статус %d", resp.StatusCode)
	}
	return nil
}

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func envDuration(key string, fallback time.Duration) time.Duration {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		log.Printf("simulator: невалидный %s=%q, используем %s", key, v, fallback)
		return fallback
	}
	return d
}
