package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os/signal"
	"syscall"
	"time"

	"iot-platform/go-service/internal/alerts"
	"iot-platform/go-service/internal/api"
	"iot-platform/go-service/internal/config"
	"iot-platform/go-service/internal/store"
)

func main() {
	cfg := config.Load()

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	st, err := store.New(ctx, cfg.PGConn)
	if err != nil {
		log.Fatalf("postgres connect: %v", err)
	}
	defer st.Close()
	log.Printf("connected to postgres")

	// Миграции применяем и при старте сервиса: каталог
	// /docker-entrypoint-initdb.d срабатывает только для пустого объёма,
	// а на уже существующей базе новые файлы должны появляться сами.
	if err := st.Migrate(ctx, cfg.Migrations); err != nil {
		log.Fatalf("migrations: %v", err)
	}

	go alerts.Run(ctx, st.Pool)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           api.NewRouter(cfg, st),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			log.Printf("http shutdown: %v", err)
		}
	}()

	log.Printf("go-service listening on :%s", cfg.Port)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("http server: %v", err)
	}
}
