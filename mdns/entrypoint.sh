#!/bin/sh
# Announces every name in MDNS_HOSTS (space separated, e.g. "meds.local pantry.local") on the LAN.
#
# This Avahi runs NEXT TO the gym app's Avahi on the same host and IP. Two daemons that both publish
# "address records" fight over the reverse-lookup record of the shared IP and rename themselves
# (meds-2, meds-3…). So this daemon publishes no addresses itself (publish-addresses=no) and every
# name is published as a plain A record without a reverse entry (avahi-publish -a -R).
set -e

clean() { printf '%s' "$1" | sed 's/\.local$//' | tr -c 'A-Za-z0-9-' '-' | sed 's/^-*//;s/-*$//'; }

# Keep only .local names — anything else (meds.home, meds.lan…) must be resolved by the router's DNS.
NAMES=""
for h in ${MDNS_HOSTS:-meds.local}; do
  case "$h" in *.local) n="$(clean "$h")"; [ -n "$n" ] && NAMES="$NAMES $n" ;; *) echo "mdns: skipping ${h} (not .local — add a router DNS record for it)" ;; esac
done
set -- $NAMES
[ $# -gt 0 ] || set -- meds
PRIMARY="$1"
# The daemon's own host name (only used as the target of the _https._tcp service record).
sed -i "s/^host-name=.*/host-name=${PRIMARY}/" /etc/avahi/avahi-daemon.conf

# At boot this container can start before the host has its network. Wait (up to 2 min) for a default
# route so we bind to the LAN interface rather than "all interfaces".
IFACE="${MDNS_IFACE:-}"
if [ -z "$IFACE" ]; then
  i=0
  while [ $i -lt 60 ]; do
    IFACE="$(ip route show default 2>/dev/null | awk '/default/ {print $5; exit}')"
    [ -n "$IFACE" ] && break
    [ $i -eq 0 ] && echo "mdns: waiting for the network…"
    i=$((i + 1)); sleep 2
  done
fi
if [ -n "$IFACE" ]; then
  grep -q '^allow-interfaces=' /etc/avahi/avahi-daemon.conf \
    && sed -i "s/^allow-interfaces=.*/allow-interfaces=${IFACE}/" /etc/avahi/avahi-daemon.conf \
    || sed -i "s/^\[server\]/[server]\nallow-interfaces=${IFACE}/" /etc/avahi/avahi-daemon.conf
fi
IP="$(ip -4 addr show "$IFACE" 2>/dev/null | awk '/inet /{print $2; exit}' | cut -d/ -f1)"
if [ -z "$IP" ]; then
  echo "mdns: no IPv4 address on ${IFACE:-any interface} — cannot announce anything"
  exit 1
fi

# Stale PID files survive a container restart (the filesystem is kept) and, because PIDs are reused,
# make avahi think it is "already running". Always start clean.
rm -rf /run/avahi-daemon /run/dbus
mkdir -p /run/dbus /run/avahi-daemon

# avahi-publish talks to the daemon over D-Bus, so run a system bus in the container.
dbus-daemon --system --nofork --nopidfile &
sleep 0.5
avahi-daemon --no-drop-root --no-chroot --no-rlimits &
AVAHI_PID=$!
sleep 1.5

# avahi-publish's own output goes to stderr (the container log); if it stayed on stdout the
# $(publish …) capture below would wait for it forever and only the first name would be announced.
publish() { avahi-publish -a -R "$1.local" "$IP" 1>&2 & echo $!; }

PIDS=""
for name in "$@"; do
  echo "mdns: ${name}.local -> ${IP} on ${IFACE}"
  PIDS="$PIDS $(publish "$name")"
done

# Supervise: if avahi stops, exit so Docker restarts the container; if a publisher stops, restart it.
while kill -0 "$AVAHI_PID" 2>/dev/null; do
  NEW=""
  i=0
  for name in "$@"; do
    i=$((i + 1))
    pid="$(echo $PIDS | cut -d' ' -f$i)"
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "mdns: republishing ${name}.local"
      pid="$(publish "$name")"
    fi
    NEW="$NEW $pid"
  done
  PIDS="$NEW"
  sleep 5
done
echo "mdns: avahi-daemon exited — restarting container"
exit 1
