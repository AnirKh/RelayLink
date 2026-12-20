# The relay (TURN) on the Pi

Two devices always try to reach each other **directly** first. Some networks
block that, or slow it to a few KB/s. Then the relay on the Pi carries the
traffic instead.

```
phone A ──TLS, tcp 10000──► Funnel ──► coturn on the Pi ◄── Funnel ◄──TLS, tcp 10000── phone B
```

- To the network it looks like an ordinary TLS connection on TCP, not UDP.
- The contents stay end-to-end encrypted. The relay sees only sealed bytes,
  but it can see who talks to whom, and when. The app shows **Relayed**.
- The speed is capped by the Pi's upload and Funnel.

## Install (once)

```sh
cd /opt/direct-connection/deploy/pi/turn    # or this folder in any copy
sudo sh setup-turn.sh
```

It installs coturn, makes a shared secret (kept in `/etc/direct-connection.env`
and `/etc/turnserver.conf`, never printed), opens Funnel `tcp :10000`, and
restarts Өртөө's server. Run it again any time: the secret is kept.

## How it is locked down

- coturn listens on `127.0.0.1` only; Funnel is the only way in. No router port.
- Passwords last one day (`turn.js`, coturn `use-auth-secret`).
- It relays only between its own relay ports (`allowed-peer-ip`). A firewall
  rule (`coturn-guard.nft`) and systemd's `IPAddressAllow` back that up, so
  it cannot be used to reach the internet, the home network, or the Pi's other
  services.

## Remove

```sh
sudo tailscale funnel --tls-terminated-tcp=10000 off
sudo systemctl disable --now coturn coturn-guard
sudo sed -i '/^TURN_SECRET=/d; /^TURN_URLS=/d' /etc/direct-connection.env
sudo systemctl restart direct-connection     # back to direct-only
```
