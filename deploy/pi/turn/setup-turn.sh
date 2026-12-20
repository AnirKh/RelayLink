#!/bin/sh
# Sets up the relay (coturn) for Өртөө on the Pi — see README.md beside this.
# Run once, as root, from this folder:  sudo sh setup-turn.sh
# Safe to run again: the secret is kept, everything else is put back as here.
#
# Never prints the secret.
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
ENV=/etc/direct-connection.env
CONF=/etc/turnserver.conf
TURN_URL="turns:raspberrypi.vulture-manta.ts.net:10000?transport=tcp"

[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
[ -f "$ENV" ] || { echo "$ENV is missing — is Өртөө's server set up here?"; exit 1; }
ip -4 addr show tailscale0 | grep -q "inet 100.88.128.9/" || { echo "Tailscale address is not 100.88.128.9 — fix turnserver.conf and coturn-guard.nft first."; exit 1; }

echo "1/5 Installing coturn"
DEBIAN_FRONTEND=noninteractive apt-get install -y -q coturn >/dev/null
systemctl stop coturn 2>/dev/null || true

echo "2/5 The shared secret"
SECRET=$(sed -n 's/^TURN_SECRET=//p' "$ENV" | tail -n 1)
if [ "${#SECRET}" -lt 32 ]; then
  SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
  sed -i '/^TURN_SECRET=/d; /^TURN_URLS=/d' "$ENV"
  printf '\n# The relay (deploy/pi/turn): its shared secret and address.\nTURN_SECRET=%s\nTURN_URLS=%s\n' "$SECRET" "$TURN_URL" >> "$ENV"
fi
grep -q '^TURN_URLS=' "$ENV" || printf 'TURN_URLS=%s\n' "$TURN_URL" >> "$ENV"

echo "3/5 Relay settings and firewall"
umask 027
sed "s/__TURN_SECRET__/$SECRET/" "$HERE/turnserver.conf" > "$CONF.new"
chown root:turnserver "$CONF.new"; chmod 640 "$CONF.new"; mv "$CONF.new" "$CONF"
umask 022
install -m 0644 "$HERE/coturn-guard.nft" /etc/coturn-guard.nft
install -m 0644 "$HERE/coturn-guard.service" /etc/systemd/system/coturn-guard.service
mkdir -p /etc/systemd/system/coturn.service.d
cat > /etc/systemd/system/coturn.service.d/override.conf <<'EOF'
# deploy/pi/turn: start after Tailscale (the relay uses its address), and
# only talk to Funnel (127.0.0.1) and the relay's own address.
[Unit]
After=tailscaled.service coturn-guard.service
Requires=coturn-guard.service
[Service]
IPAddressDeny=any
IPAddressAllow=127.0.0.1 100.88.128.9
Restart=on-failure
RestartSec=5
EOF
systemctl daemon-reload
systemctl enable coturn-guard.service >/dev/null 2>&1
systemctl restart coturn-guard.service
systemctl enable coturn >/dev/null 2>&1
systemctl restart coturn

echo "4/5 Funnel: tcp :10000 → relay"
tailscale funnel --bg --tls-terminated-tcp=10000 tcp://127.0.0.1:3479 >/dev/null

echo "5/5 Restarting Өртөө's server (reads the secret)"
systemctl restart direct-connection

sleep 2
if systemctl is-active --quiet coturn && systemctl is-active --quiet direct-connection; then
  echo "Done: relay running, Өртөө's server restarted."
else
  echo "Something is not running:"; systemctl --no-pager status coturn direct-connection | head -30; exit 1
fi
