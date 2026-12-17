#!/bin/bash
set -euo pipefail

source .platform/https/common.sh

if [ -f /etc/systemd/system/woo-staging-https.timer ]; then
  systemctl stop woo-staging-https.timer
  systemctl stop woo-staging-https.service
fi

rm -f .platform/nginx/conf.d/woo-https-map.conf \
  .platform/nginx/conf.d/elasticbeanstalk/woo-acme.conf \
  .platform/nginx/conf.d/elasticbeanstalk/woo-https.conf

case "${WOO_STAGING_HTTPS_ENABLED:-}" in
  ""|false) exit 0 ;;
  true) ;;
  *) echo "WOO_STAGING_HTTPS_ENABLED must be true or false" >&2; exit 1 ;;
esac

if [ -z "${WOO_HTTPS_EMAIL:-}" ]; then
  echo "WOO_HTTPS_EMAIL is required for staging HTTPS" >&2
  exit 1
fi

if ! rpm -q certbot >/dev/null 2>&1; then
  dnf install -y certbot
fi
mkdir -p "$WEBROOT/.well-known/acme-challenge"
mkdir -p .platform/nginx/conf.d/elasticbeanstalk

cat > .platform/nginx/conf.d/woo-https-map.conf <<'EOF'
map "$scheme:$uri" $woo_redirect_http {
    ~^http:/\.well-known/acme-challenge/ 0;
    ~^http: 1;
    default 0;
}
EOF

cat > .platform/nginx/conf.d/elasticbeanstalk/woo-acme.conf <<EOF
location ^~ /.well-known/acme-challenge/ {
    root $WEBROOT;
}
if (\$woo_redirect_http) {
    return 308 https://$DOMAIN\$request_uri;
}
EOF

if certificate_is_valid; then
  write_tls_config > .platform/nginx/conf.d/elasticbeanstalk/woo-https.conf
fi
