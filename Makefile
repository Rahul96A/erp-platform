.PHONY: up down dev build logs clean seed

# Production
up:
	docker-compose up -d

down:
	docker-compose down

build:
	docker-compose build --no-cache

logs:
	docker-compose logs -f

clean:
	docker-compose down -v --remove-orphans

# Development (infra only)
dev:
	docker-compose -f docker-compose.dev.yml up -d
	@echo "Postgres: localhost:5432"
	@echo "Redis: localhost:6379"
	@echo ""
	@echo "Start backend:  cd backend && npm run start:dev"
	@echo "Start frontend: cd frontend && npm run dev"

dev-down:
	docker-compose -f docker-compose.dev.yml down

seed:
	cd backend && npx ts-node prisma/seed.ts

migrate:
	cd backend && npx prisma migrate dev

generate:
	cd backend && npx prisma generate

studio:
	cd backend && npx prisma studio
