#!/bin/sh
# Uses the certificate in /certs. Without one, makes a self-signed one so the site never runs unencrypted.
set -e
if [ ! -s /certs/fullchain.pem ] || [ ! -s /certs/privkey.pem ]; then
  echo "No certificate in /certs: creating a self-signed one. Browsers will warn until you install a real one."
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj "/CN=${SERVER_NAME:-localhost}" -addext "subjectAltName=DNS:${SERVER_NAME:-localhost}" \
    -keyout /certs/privkey.pem -out /certs/fullchain.pem 2>/dev/null
  chmod 600 /certs/privkey.pem
fi
