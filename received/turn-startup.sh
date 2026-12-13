#!/bin/bash
set -euo pipefail
umask 077
export DEBIAN_FRONTEND=noninteractive
if ! command -v turnserver >/dev/null; then
 apt-get -o Acquire::Retries=4 update -qq
 apt-get -o Acquire::Retries=4 install -y -qq coturn curl python3
fi
meta(){ curl --fail --retry 5 -sS -H 'Metadata-Flavor: Google' "http://metadata.google.internal/computeMetadata/v1/$1"; }
project=$(meta project/project-id)
token=$(meta instance/service-accounts/default/token | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])')
key=$(curl --fail --retry 5 -sS -H "Authorization: Bearer $token" "https://secretmanager.googleapis.com/v1/projects/$project/secrets/turn-key/versions/latest:access" | python3 -c 'import sys,json,base64; print(base64.b64decode(json.load(sys.stdin)["payload"]["data"]).decode().strip())')
[[ "$key" =~ ^[a-f0-9]{64}$ ]]
lan=$(meta instance/network-interfaces/0/ip)
wan=$(meta instance/network-interfaces/0/access-configs/0/external-ip)
cat > /etc/turnserver.conf <<EOF
listening-port=3478
listening-ip=$lan
relay-ip=$lan
external-ip=$wan/$lan
min-port=49160
max-port=49260
realm=received
fingerprint
use-auth-secret
static-auth-secret=$key
no-cli
no-tls
no-dtls
no-tcp-relay
no-multicast-peers
no-software-attribute
no-rfc5780
user-quota=14
total-quota=40
max-bps=260000
bps-capacity=10400000
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=100.64.0.0-100.127.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=198.18.0.0-198.19.255.255
denied-peer-ip=224.0.0.0-255.255.255.255
denied-peer-ip=::-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff
EOF
chown root:turnserver /etc/turnserver.conf
chmod 640 /etc/turnserver.conf
systemctl enable coturn
systemctl restart coturn
systemctl is-active coturn
echo "Received relay ready"
