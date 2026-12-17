#!/bin/bash
set -euo pipefail

case "${WOO_STAGING_HTTPS_ENABLED:-}" in
  ""|false)
    if [ -f /etc/systemd/system/woo-staging-https.timer ]; then
      systemctl disable --now woo-staging-https.timer
    fi
    exit 0
    ;;
  true) ;;
  *) echo "WOO_STAGING_HTTPS_ENABLED must be true or false" >&2; exit 1 ;;
esac

mkdir -p /etc/letsencrypt/renewal-hooks/deploy
install -m 755 .platform/https/reload-nginx.sh \
  /etc/letsencrypt/renewal-hooks/deploy/woo-staging-reload-nginx
install -m 644 .platform/https/woo-staging-https.service \
  /etc/systemd/system/woo-staging-https.service
install -m 644 .platform/https/woo-staging-https.timer \
  /etc/systemd/system/woo-staging-https.timer
systemctl daemon-reload
systemctl enable --now certbot-renew.timer woo-staging-https.timer
systemctl start --no-block woo-staging-https.service
