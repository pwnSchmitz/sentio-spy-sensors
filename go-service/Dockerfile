FROM golang:1.22-bookworm AS build

WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -o /server ./cmd/server \
    && CGO_ENABLED=0 go build -o /simulator ./cmd/simulator

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /server /usr/local/bin/server
COPY --from=build /simulator /usr/local/bin/simulator
EXPOSE 8080
CMD ["server"]
