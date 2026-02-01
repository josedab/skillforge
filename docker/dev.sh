#!/bin/bash
# SkillForge Development Startup Script
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  SkillForge Development Environment   ${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""

# Check for Docker
if ! command -v docker &> /dev/null; then
    echo -e "${RED}Error: Docker is not installed${NC}"
    exit 1
fi

# Check for Docker Compose
if ! docker compose version &> /dev/null; then
    echo -e "${RED}Error: Docker Compose is not available${NC}"
    exit 1
fi

# Function to start infrastructure only
start_infra() {
    echo -e "${YELLOW}Starting infrastructure services...${NC}"
    cd "$SCRIPT_DIR"
    docker compose -f docker-compose.yml up -d postgres redis meilisearch minio minio-init
    
    echo -e "${GREEN}Waiting for services to be healthy...${NC}"
    sleep 5
    
    echo -e "${GREEN}Infrastructure services are running:${NC}"
    echo "  - PostgreSQL: localhost:5432"
    echo "  - Redis: localhost:6379"
    echo "  - Meilisearch: localhost:7700"
    echo "  - MinIO: localhost:9000 (console: localhost:9001)"
}

# Function to start full development environment
start_dev() {
    echo -e "${YELLOW}Starting full development environment...${NC}"
    cd "$SCRIPT_DIR"
    docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d
    
    echo -e "${GREEN}Waiting for services to start...${NC}"
    sleep 10
    
    echo -e "${GREEN}Development environment is running:${NC}"
    echo "  - Web App: http://localhost:3000"
    echo "  - API: http://localhost:4000"
    echo "  - PostgreSQL: localhost:5432"
    echo "  - Redis: localhost:6379"
    echo "  - Meilisearch: localhost:7700"
    echo "  - MinIO Console: http://localhost:9001"
}

# Function to stop all services
stop_all() {
    echo -e "${YELLOW}Stopping all services...${NC}"
    cd "$SCRIPT_DIR"
    docker compose -f docker-compose.yml -f docker-compose.dev.yml down
    echo -e "${GREEN}All services stopped${NC}"
}

# Function to show logs
show_logs() {
    cd "$SCRIPT_DIR"
    docker compose -f docker-compose.yml -f docker-compose.dev.yml logs -f "$@"
}

# Function to run database migrations
run_migrations() {
    echo -e "${YELLOW}Running database migrations...${NC}"
    cd "$PROJECT_ROOT"
    npm run db:push
    echo -e "${GREEN}Migrations complete${NC}"
}

# Function to seed the database
seed_db() {
    echo -e "${YELLOW}Seeding database...${NC}"
    cd "$PROJECT_ROOT"
    npm run db:seed
    echo -e "${GREEN}Database seeded${NC}"
}

# Function to reset the database
reset_db() {
    echo -e "${RED}Warning: This will delete all data!${NC}"
    read -p "Are you sure? (y/N) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        cd "$SCRIPT_DIR"
        docker compose -f docker-compose.yml down -v
        docker compose -f docker-compose.yml up -d postgres
        sleep 5
        run_migrations
        echo -e "${GREEN}Database reset complete${NC}"
    fi
}

# Show usage
usage() {
    echo "Usage: $0 [command]"
    echo ""
    echo "Commands:"
    echo "  infra      Start infrastructure only (Postgres, Redis, Meilisearch, MinIO)"
    echo "  dev        Start full development environment"
    echo "  stop       Stop all services"
    echo "  logs       Show logs (add service name to filter)"
    echo "  migrate    Run database migrations"
    echo "  seed       Seed the database"
    echo "  reset      Reset the database (WARNING: deletes all data)"
    echo "  help       Show this help message"
    echo ""
    echo "Examples:"
    echo "  $0 infra           # Start just the infrastructure"
    echo "  $0 dev             # Start everything including app"
    echo "  $0 logs api-dev    # Show logs for API service"
}

# Parse command
case "${1:-help}" in
    infra)
        start_infra
        ;;
    dev)
        start_dev
        ;;
    stop)
        stop_all
        ;;
    logs)
        shift
        show_logs "$@"
        ;;
    migrate)
        run_migrations
        ;;
    seed)
        seed_db
        ;;
    reset)
        reset_db
        ;;
    help|--help|-h)
        usage
        ;;
    *)
        echo -e "${RED}Unknown command: $1${NC}"
        usage
        exit 1
        ;;
esac
