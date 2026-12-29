#!/bin/sh
set -eu
export SITE_PORT=18140
project=${TEST_PROJECT:-skbench}
test "$(docker compose -p "$project" port gateway 8080)" = "127.0.0.1:18140"
docker compose -p "$project" exec -T -e TEST_OWNER_PASSWORD -e SKBENCH=yes api python -B - < tests/test_service.py
