FROM node:22-alpine AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM golang:1.24-alpine AS backend
ENV GOTOOLCHAIN=local CGO_ENABLED=0
WORKDIR /src/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN go build -tags timetzdata -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

FROM gcr.io/distroless/static-debian12
COPY --from=backend /out/server /app/server
COPY --from=frontend /src/frontend/dist /app/static
ENV ADDR=:8080 \
    DATA_DIR=/data \
    STATIC_DIR=/app/static \
    COOKIE_SECURE=true \
    TZ=Asia/Taipei
EXPOSE 8080
VOLUME ["/data"]
CMD ["/app/server"]
