#!/bin/bash
set -euo pipefail

source /var/app/current/.platform/https/common.sh

enabled=$(/opt/elasticbeanstalk/bin/get-config environment -k WOO_STAGING_HTTPS_ENABLED)
if [ "$enabled" != true ]; then
  echo "Staging HTTPS is not enabled; refusing certificate changes" >&2
  exit 1
fi

issued=false
if ! certificate_is_valid; then
  email=$(/opt/elasticbeanstalk/bin/get-config environment -k WOO_HTTPS_EMAIL)
  if [ -z "$email" ]; then
    echo "WOO_HTTPS_EMAIL is required for certificate issuance" >&2
    exit 1
  fi

  token=$(openssl rand -hex 16)
  challenge_dir="$WEBROOT/.well-known/acme-challenge"
  challenge_file="$challenge_dir/woo-instance-$token"
  mkdir -p "$challenge_dir"
  trap 'rm -f "$challenge_file"' EXIT
  printf '%s' "$token" > "$challenge_file"
  chmod 644 "$challenge_file"
  if ! response=$(curl --noproxy '*' --fail --silent --show-error --connect-timeout 5 \
    --max-time 15 "http://$DOMAIN/.well-known/acme-challenge/woo-instance-$token"); then
    echo "Could not reach this instance's public challenge; certificate issuance will be retried" >&2
    exit 1
  fi
  if [ "$response" != "$token" ]; then
    echo "Public DNS does not yet reach this instance; certificate issuance will be retried" >&2
    exit 1
  fi

  certbot certonly --non-interactive --agree-tos --email "$email" \
    --webroot -w "$WEBROOT" --cert-name "$DOMAIN" -d "$DOMAIN" \
    --keep-until-expiring
  if ! certificate_is_valid; then
    echo "Certbot did not produce a valid certificate for $DOMAIN" >&2
    exit 1
  fi
  issued=true
fi

config=/etc/nginx/conf.d/elasticbeanstalk/woo-https.conf
tmp=$(mktemp /etc/nginx/conf.d/elasticbeanstalk/woo-https.XXXXXX)
backup=$(mktemp /etc/nginx/conf.d/elasticbeanstalk/woo-https-backup.XXXXXX)
trap 'rm -f "${challenge_file:-}" "$tmp" "$backup"' EXIT
write_tls_config > "$tmp"
chmod 644 "$tmp"

if [ -f "$config" ] && cmp -s "$tmp" "$config"; then
  if [ "$issued" = true ]; then
    nginx -t
    systemctl reload nginx
  fi
  exit 0
fi

had_config=false
if [ -f "$config" ]; then
  cp -p "$config" "$backup"
  had_config=true
fi
mv "$tmp" "$config"

restore_config() {
  if [ "$had_config" = true ]; then
    cp -p "$backup" "$config"
  else
    rm -f "$config"
  fi
}

if ! nginx -t; then
  restore_config
  echo "Nginx rejected the HTTPS configuration; restored the previous configuration" >&2
  exit 1
fi
if ! systemctl reload nginx; then
  restore_config
  echo "Nginx reload failed; restored the previous configuration" >&2
  exit 1
fi
