#!/bin/sh
set -eu
umask 077
set -C
printf 'REGISTRATION_KEY=%s\nDB_PASSWORD=%s\nMCP_TOKEN=%s\nPG_PASSWORD=%s\nKV_PASSWORD=%s\nMCP_BACKEND_SECRET=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env
