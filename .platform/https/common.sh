#!/bin/bash

DOMAIN=staging-api.wholesaleofoklahoma.com
CERT_DIR="/etc/letsencrypt/live/$DOMAIN"
WEBROOT=/var/www/letsencrypt

certificate_is_valid() {
  [ -s "$CERT_DIR/fullchain.pem" ] &&
    [ -s "$CERT_DIR/privkey.pem" ] &&
    [ -s "$CERT_DIR/cert.pem" ] &&
    [ -s "$CERT_DIR/chain.pem" ] &&
    openssl verify -verify_hostname "$DOMAIN" -untrusted "$CERT_DIR/chain.pem" \
      "$CERT_DIR/cert.pem" >/dev/null
}

write_tls_config() {
  cat <<EOF
listen 443 ssl;
ssl_certificate $CERT_DIR/fullchain.pem;
ssl_certificate_key $CERT_DIR/privkey.pem;
ssl_protocols TLSv1.2 TLSv1.3;
EOF
}
