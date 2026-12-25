package store

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// Migrate применяет SQL-файлы из dir в лексикографическом порядке.
//
// Зачем это нужно помимо docker-entrypoint-initdb.d: каталог /docker-entrypoint-initdb.d
// выполняется только при первом создании пустого объёма PostgreSQL. Если объём уже
// существует (например, проект запускался раньше), новые миграции сами не появятся —
// поэтому Go-сервис применяет их при старте. Каждая миграция идемпотентна, а факт
// применения фиксируется в таблице schema_migrations, поэтому повторный запуск ничего
// не ломает и не дублирует данные.
func (s *Store) Migrate(ctx context.Context, dir string) error {
	if dir == "" {
		dir = "db/migrations"
	}
	if _, err := os.Stat(dir); err != nil {
		// Миграции не заданы (например, у симулятора) — просто выходим.
		return nil
	}

	entries, err := os.ReadDir(dir)
	if err != nil {
		return fmt.Errorf("миграции: чтение %s: %w", dir, err)
	}
	names := make([]string, 0, len(entries))
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".sql") {
			continue
		}
		names = append(names, e.Name())
	}
	sort.Strings(names)
	if len(names) == 0 {
		return nil
	}

	// Берём отдельное соединение: advisory lock живёт в рамках сессии.
	conn, err := s.Pool.Acquire(ctx)
	if err != nil {
		return fmt.Errorf("миграции: соединение: %w", err)
	}
	defer conn.Release()

	const lockKey = 0x53454e54494f // "SENTIO"
	if _, err := conn.Exec(ctx, "SELECT pg_advisory_lock($1)", lockKey); err != nil {
		return fmt.Errorf("миграции: advisory lock: %w", err)
	}
	defer func() {
		// Отпускаем блокировку на том же соединении; ошибку игнорируем —
		// сессия всё равно закроется.
		_, _ = conn.Exec(context.Background(), "SELECT pg_advisory_unlock($1)", lockKey)
	}()

	if _, err := conn.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS schema_migrations
		(
			filename  TEXT PRIMARY KEY,
			applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
		)`); err != nil {
		return fmt.Errorf("миграции: schema_migrations: %w", err)
	}

	applied := 0
	for _, name := range names {
		var exists bool
		if err := conn.QueryRow(ctx,
			`SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE filename = $1)`, name).Scan(&exists); err != nil {
			return fmt.Errorf("миграции: проверка %s: %w", name, err)
		}
		if exists {
			continue
		}
		sqlBytes, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			return fmt.Errorf("миграции: чтение %s: %w", name, err)
		}
		tx, err := conn.Begin(ctx)
		if err != nil {
			return fmt.Errorf("миграции: транзакция %s: %w", name, err)
		}
		if _, err := tx.Exec(ctx, string(sqlBytes)); err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("миграции: %s: %w", name, err)
		}
		if _, err := tx.Exec(ctx,
			`INSERT INTO schema_migrations (filename) VALUES ($1)`, name); err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("миграции: фиксация %s: %w", name, err)
		}
		if err := tx.Commit(ctx); err != nil {
			return fmt.Errorf("миграции: коммит %s: %w", name, err)
		}
		applied++
	}
	if applied > 0 {
		fmt.Printf("migrations: применено %d из %d (%s)\n", applied, len(names), dir)
	} else {
		fmt.Printf("migrations: актуально, файлов %d (%s)\n", len(names), dir)
	}
	return nil
}
