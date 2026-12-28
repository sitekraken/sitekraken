#!/bin/sh
set -eu
export SITE_PORT=18140
export TEST_TOKEN=$(sed -n 's/^MCP_TOKEN=//p' .env)
docker compose -p skbench exec -T -e SKBENCH=yes -e TEST_TOKEN api python -B - < tests/test_service.py
