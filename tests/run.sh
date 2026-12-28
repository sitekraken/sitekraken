#!/bin/sh
set -eu
export SITE_PORT=18140
project=${TEST_PROJECT:-skbench}
test "$(docker compose -p "$project" port gateway 8080)" = "127.0.0.1:18140"
export TEST_TOKEN=$(sed -n 's/^MCP_TOKEN=//p' .env)
docker compose -p "$project" exec -T -e TEST_OWNER_PASSWORD -e SKBENCH=yes -e TEST_TOKEN api python -B - < tests/test_service.py
