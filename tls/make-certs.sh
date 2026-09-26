#!/bin/sh
# Creates a private root CA (once) and a server certificate for MEDS_HOST + the LAN IP.
#   sh tls/make-certs.sh            # create what is missing (or renew a leaf that expires within 30 days)
#   sh tls/make-certs.sh --renew    # force a new server certificate (same CA — phones stay trusted)
# Reads MEDS_HOST, LAN_IP, EXTRA_SANS from ../.env when present. openssl runs in a throwaway
# alpine/openssl container unless USE_HOST_OPENSSL=1.
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$DIR")"
[ -f "$ROOT/.env" ] && { set -a; . "$ROOT/.env"; set +a; }
MEDS_HOST="${MEDS_HOST:-meds.local}"
CA_DAYS="${CA_DAYS:-3650}"
LEAF_DAYS="${LEAF_DAYS:-820}"   # Apple rejects leaf certificates valid for more than 825 days
FORCE=0; [ "$1" = "--renew" ] && FORCE=1

if [ -z "$LAN_IP" ]; then
  LAN_IP="$(ip route get 1.1.1.1 2>/dev/null | awk '/src/ {for (i=1;i<=NF;i++) if ($i=="src") print $(i+1); exit}')"
fi
[ -n "$LAN_IP" ] || { echo "Could not detect the LAN IP: set LAN_IP in .env" >&2; exit 1; }

# MEDS_HOST may hold several names ("meds.local meds.home"): all become DNS SANs, the first is the CN
set -- $MEDS_HOST; PRIMARY_HOST="$1"
SAN="IP:${LAN_IP}"; for h in $MEDS_HOST; do SAN="DNS:${h},${SAN}"; done
if [ -n "$EXTRA_SANS" ]; then
  for s in $(printf '%s' "$EXTRA_SANS" | tr ',' ' '); do
    case "$s" in DNS:*|IP:*) SAN="$SAN,$s" ;; *) SAN="$SAN,DNS:$s" ;; esac
  done
fi

if [ "${USE_HOST_OPENSSL:-0}" = "1" ]; then
  ossl() { (cd "$DIR" && openssl "$@"); }
else
  ossl() { docker run --rm --user "$(id -u):$(id -g)" -v "$DIR:/certs" -w /certs --entrypoint openssl alpine/openssl "$@"; }
fi

mkdir -p "$DIR/ca"
if [ ! -f "$DIR/ca/ca.key" ] || [ ! -f "$DIR/ca/ca.crt" ]; then
  echo "tls: creating root CA (valid ${CA_DAYS} days)"
  ossl req -x509 -new -nodes -newkey rsa:4096 -sha256 -days "$CA_DAYS" \
    -keyout ca/ca.key -out ca/ca.crt -subj "/CN=Home Meds Local CA/O=Home" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -addext "subjectKeyIdentifier=hash"
  FORCE=1
fi

NEED=$FORCE
[ -f "$DIR/server.crt" ] && [ -f "$DIR/server.key" ] || NEED=1
if [ "$NEED" = 0 ]; then
  # renew when it expires within 30 days or the names changed
  ossl x509 -in server.crt -noout -checkend 2592000 >/dev/null 2>&1 || { echo "tls: server certificate expires soon"; NEED=1; }
  [ "$(cat "$DIR/server.ext" 2>/dev/null | grep '^subjectAltName=' | cut -d= -f2-)" = "$SAN" ] || { echo "tls: names changed"; NEED=1; }
fi

if [ "$NEED" = 1 ]; then
  echo "tls: issuing server certificate for ${SAN} (valid ${LEAF_DAYS} days)"
  cat > "$DIR/server.ext" <<EXT
basicConstraints=CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid,issuer
subjectAltName=${SAN}
EXT
  ossl req -new -nodes -newkey rsa:2048 -keyout server.key -out server.csr -subj "/CN=${PRIMARY_HOST}"
  ossl x509 -req -in server.csr -CA ca/ca.crt -CAkey ca/ca.key -CAcreateserial -days "$LEAF_DAYS" -sha256 \
    -extfile server.ext -out server.crt
  rm -f "$DIR/server.csr"
fi

cp "$DIR/ca/ca.crt" "$DIR/ca.crt"
chmod 600 "$DIR/server.key" "$DIR/ca/ca.key" 2>/dev/null || true
echo "tls: root CA fingerprint (compare on the phone before trusting):"
ossl x509 -in ca/ca.crt -noout -fingerprint -sha256
ossl x509 -in server.crt -noout -subject -enddate -ext subjectAltName
echo "tls: done. If the proxy is running: docker compose restart proxy"
