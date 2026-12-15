#!/bin/sh
# Install or update the status service on the VPS, then verify it actually comes up.
#
#   sudo ./install.sh <version>          # e.g. sudo ./install.sh 0.1.6
#
# Idempotent: the first run does the one-time setup (service user, systemd unit, config file) and
# every later run just swaps the binary. Assets come from the client's `v<version>` release (the
# status binary ships alongside the desktop and TV builds) and are checked against the published
# SHA256, so no token is needed.
#
# The binary is a fully static musl build: no Rust toolchain and no glibc match are required. It does
# need a system CA bundle (Linux reqwest verifies TLS through the OS trust store) and systemd.
# Reverse proxy, TLS and the public origin stay the VPS's own concern; this script ships none.
set -eu

repository=bijinfeng/hongguo-tv
version=${1:?usage: install.sh <version>}
base="https://github.com/${repository}/releases/download/v${version}"
archive="hongguo-status-${version}-linux-x86_64.tar.gz"
health_url=${HEALTH_URL:-http://127.0.0.1:8787/readyz}
install_bin=/usr/local/bin/hongguo-status
previous_bin=/usr/local/bin/hongguo-status.previous
unit_path=/etc/systemd/system/hongguo-status.service
config_dir=/etc/hongguo-status
config_file=${config_dir}/status.env

[ "$(id -u)" -eq 0 ] || { echo "run as root: sudo $0 <version>" >&2; exit 1; }
for tool in curl sha256sum tar systemctl; do
  command -v "$tool" >/dev/null 2>&1 || { echo "${tool} is required" >&2; exit 1; }
done
if [ ! -e /etc/ssl/certs/ca-certificates.crt ] && [ ! -e /etc/pki/tls/certs/ca-bundle.crt ]; then
  echo "A system CA bundle is required: reqwest verifies TLS through the OS trust store." >&2
  echo "Install it (e.g. apt-get install -y ca-certificates) and re-run." >&2
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

echo "Downloading ${archive} ..."
curl -fsSL "${base}/${archive}" -o "${work}/${archive}"
curl -fsSL "${base}/${archive}.sha256" -o "${work}/${archive}.sha256"
( cd "$work" && sha256sum -c "${archive}.sha256" )
tar -xzf "${work}/${archive}" -C "$work"

# One-time setup: a dedicated system user, the unit, and a config file that is never overwritten.
if ! getent group hongguo-status >/dev/null 2>&1; then
  groupadd --system hongguo-status
fi
if ! id -u hongguo-status >/dev/null 2>&1; then
  useradd --system --gid hongguo-status --no-create-home --home-dir /var/lib/hongguo-status hongguo-status
fi
install -m644 "${work}/hongguo-status.service" "$unit_path"
install -d -m750 "$config_dir"
if [ ! -f "$config_file" ]; then
  # DATA_DIR belongs to the unit (StateDirectory owns /var/lib/hongguo-status), so the file omits it.
  # Edit the operator origin, credentials and MCP settings before exposing them through a proxy.
  cat > "$config_file" <<'ENV'
HOST=127.0.0.1
PORT=8787
VANTAGE_ID=vps
VANTAGE_LABEL=VPS
INTERVAL_SECONDS=60
RUST_LOG=info
# Optional CORS allowlist for additional browser consumers; the embedded page is same-origin.
# SITE_ORIGIN=https://example.github.io
# Public operator page used in alert messages.
# STATUS_PAGE_URL=https://status.example.com/
# Protect the operator page and JSON APIs with the session login form.
# Static CSS/JS are public but contain no status data.
# OPERATOR_USER=operator
# OPERATOR_PASSWORD=
# The session cookie is Secure automatically when STATUS_PAGE_URL is HTTPS.
# MCP is disabled until MCP_TOKEN is set (32..256 visible ASCII characters).
# MCP_TOKEN=
# MCP_HOSTS=status.example.com,localhost,127.0.0.1
# MCP_ORIGINS=https://agent.example.com
ENV
  chmod 600 "$config_file"
fi

# Keep the running binary as the rollback target before replacing it.
if [ -f "$install_bin" ]; then
  cp -f "$install_bin" "$previous_bin"
fi
install -m755 "${work}/hongguo-status" "$install_bin"
install -d -m700 -o hongguo-status -g hongguo-status /var/backups/hongguo-status
install -d -m755 /usr/local/libexec
install -m755 "${work}/hongguo-status-backup" /usr/local/libexec/hongguo-status-backup
install -m644 "${work}/hongguo-status-backup.service" /etc/systemd/system/hongguo-status-backup.service
install -m644 "${work}/hongguo-status-backup.timer" /etc/systemd/system/hongguo-status-backup.timer

systemctl daemon-reload
systemctl enable hongguo-status
systemctl enable --now hongguo-status-backup.timer
systemctl restart hongguo-status

# /readyz turns healthy only when SQLite is writable and the scheduler heartbeat is fresh.
attempts=15
i=0
while [ "$i" -lt "$attempts" ]; do
  if curl -fsS "$health_url" >/dev/null 2>&1; then
    echo "Ready: status ${version}"
  echo "Config: ${config_file} - configure OPERATOR_* and MCP_*, then: systemctl restart hongguo-status"
    exit 0
  fi
  i=$((i + 1))
  sleep 2
done

echo "Readiness did not recover after the restart" >&2
if [ -f "$previous_bin" ]; then
  echo "Rolling back to the previous binary" >&2
  install -m755 "$previous_bin" "$install_bin"
  systemctl restart hongguo-status
else
  echo "Inspect: journalctl -u hongguo-status -n 50" >&2
fi
exit 1
