import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'woo-https-test-'));
  const app = path.join(root, 'app');
  const bin = path.join(root, 'bin');
  const certDir = path.join(root, 'etc/letsencrypt/live/staging-api.wholesaleofoklahoma.com');
  const configDir = path.join(root, 'etc/nginx/conf.d/elasticbeanstalk');
  const calls = path.join(root, 'calls');
  fs.mkdirSync(app, { recursive: true });
  fs.mkdirSync(bin);
  fs.mkdirSync(configDir, { recursive: true });
  fs.cpSync('.platform', path.join(app, '.platform'), { recursive: true });

  for (const name of ['common.sh', 'prepare.sh', 'activate.sh', 'ensure-certificate.sh']) {
    const file = path.join(app, '.platform/https', name);
    const contents = fs.readFileSync(file, 'utf8')
      .replaceAll('/var/app/current/', `${app}/`)
      .replaceAll('/opt/elasticbeanstalk/bin/get-config', `${bin}/get-config`)
      .replaceAll('/etc/letsencrypt', `${root}/etc/letsencrypt`)
      .replaceAll('/etc/nginx', `${root}/etc/nginx`)
      .replaceAll('/etc/systemd', `${root}/etc/systemd`)
      .replaceAll('/var/www/letsencrypt', `${root}/www/letsencrypt`);
    fs.writeFileSync(file, contents);
  }

  const commands: Record<string, string> = {
    'get-config': `case "$3" in
      WOO_STAGING_HTTPS_ENABLED) printf '%s' "\${WOO_STAGING_HTTPS_ENABLED:-}" ;;
      WOO_HTTPS_EMAIL) printf '%s' "\${WOO_HTTPS_EMAIL:-}" ;;
      *) exit 1 ;;
    esac`,
    openssl: `if [ "$1" = rand ]; then printf 'test-token'; else [ -f "$TEST_ROOT/cert-valid" ]; fi`,
    curl: `case "\${CURL_MODE:-match}" in
      match) printf 'test-token' ;;
      mismatch) printf 'another-instance' ;;
      fail) exit 7 ;;
    esac`,
    certbot: `printf 'certbot\\n' >> "$CALLS"
      mkdir -p "$CERT_DIR"
      for name in fullchain.pem privkey.pem cert.pem chain.pem; do printf 'certificate' > "$CERT_DIR/$name"; done
      touch "$TEST_ROOT/cert-valid"`,
    nginx: `printf 'nginx %s\\n' "$*" >> "$CALLS"; exit "\${NGINX_EXIT:-0}"`,
    systemctl: `printf 'systemctl %s\\n' "$*" >> "$CALLS"; exit "\${SYSTEMCTL_EXIT:-0}"`,
    rpm: 'exit 0',
  };
  for (const [name, script] of Object.entries(commands)) {
    fs.writeFileSync(path.join(bin, name), `#!/bin/bash\nset -eu\n${script}\n`, { mode: 0o755 });
  }

  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    TEST_ROOT: root,
    CERT_DIR: certDir,
    CALLS: calls,
    WOO_STAGING_HTTPS_ENABLED: 'true',
    WOO_HTTPS_EMAIL: 'admin@example.test',
  };
  const run = (script: string, extra: Record<string, string> = {}) =>
    spawnSync('bash', [path.join(app, '.platform/https', script)], {
      cwd: app, env: { ...env, ...extra }, encoding: 'utf8',
    });
  const readCalls = () => fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8') : '';
  const createCert = () => {
    fs.mkdirSync(certDir, { recursive: true });
    for (const name of ['fullchain.pem', 'privkey.pem', 'cert.pem', 'chain.pem']) {
      fs.writeFileSync(path.join(certDir, name), 'certificate');
    }
    fs.writeFileSync(path.join(root, 'cert-valid'), '');
  };
  return { root, app, configDir, run, readCalls, createCert };
}

test('staging HTTPS is opt-in and restores its nginx configuration when a certificate exists', (t) => {
  const f = fixture();
  t.after(() => fs.rmSync(f.root, { recursive: true, force: true }));
  const snippets = path.join(f.app, '.platform/nginx/conf.d/elasticbeanstalk');

  assert.equal(f.run('prepare.sh', { WOO_STAGING_HTTPS_ENABLED: '' }).status, 0);
  assert.equal(fs.existsSync(path.join(snippets, 'woo-acme.conf')), false);

  f.createCert();
  const result = f.run('prepare.sh');
  assert.equal(result.status, 0, result.stderr);
  assert.match(fs.readFileSync(path.join(snippets, 'woo-acme.conf'), 'utf8'), /return 308 https:/);
  assert.match(fs.readFileSync(path.join(snippets, 'woo-https.conf'), 'utf8'), /listen 443 ssl/);

  assert.equal(f.run('prepare.sh', { WOO_STAGING_HTTPS_ENABLED: 'false' }).status, 0);
  assert.equal(fs.existsSync(path.join(snippets, 'woo-https.conf')), false);
});

test('replacement instance waits for public DNS before requesting and installing a certificate', (t) => {
  const f = fixture();
  t.after(() => fs.rmSync(f.root, { recursive: true, force: true }));
  const config = path.join(f.configDir, 'woo-https.conf');

  const waiting = f.run('ensure-certificate.sh', { CURL_MODE: 'mismatch' });
  assert.notEqual(waiting.status, 0);
  assert.match(waiting.stderr, /Public DNS does not yet reach this instance/);
  assert.equal(f.readCalls().includes('certbot'), false);
  assert.equal(fs.existsSync(config), false);

  const installed = f.run('ensure-certificate.sh');
  assert.equal(installed.status, 0, installed.stderr);
  assert.match(f.readCalls(), /certbot/);
  assert.match(f.readCalls(), /systemctl reload nginx/);
  assert.match(fs.readFileSync(config, 'utf8'), /listen 443 ssl/);
});

test('new instances install the renewal hook and start both timers', (t) => {
  const f = fixture();
  t.after(() => fs.rmSync(f.root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(f.root, 'etc/systemd/system'), { recursive: true });

  const result = f.run('activate.sh');
  assert.equal(result.status, 0, result.stderr);
  assert.ok(fs.existsSync(path.join(f.root, 'etc/letsencrypt/renewal-hooks/deploy/woo-staging-reload-nginx')));
  assert.match(f.readCalls(), /systemctl enable --now certbot-renew\.timer woo-staging-https\.timer/);
  assert.match(f.readCalls(), /systemctl start --no-block woo-staging-https\.service/);
});

test('a replaced certificate reloads nginx even if the configuration is unchanged', (t) => {
  const f = fixture();
  t.after(() => fs.rmSync(f.root, { recursive: true, force: true }));
  f.createCert();
  assert.equal(f.run('prepare.sh').status, 0);
  fs.copyFileSync(
    path.join(f.app, '.platform/nginx/conf.d/elasticbeanstalk/woo-https.conf'),
    path.join(f.configDir, 'woo-https.conf'),
  );
  fs.unlinkSync(path.join(f.root, 'cert-valid'));

  const result = f.run('ensure-certificate.sh');
  assert.equal(result.status, 0, result.stderr);
  assert.match(f.readCalls(), /certbot/);
  assert.match(f.readCalls(), /systemctl reload nginx/);
});

test('an nginx configuration failure restores the previous HTTPS configuration', (t) => {
  const f = fixture();
  t.after(() => fs.rmSync(f.root, { recursive: true, force: true }));
  f.createCert();
  const config = path.join(f.configDir, 'woo-https.conf');
  fs.writeFileSync(config, 'previous configuration\n');

  const result = f.run('ensure-certificate.sh', { NGINX_EXIT: '1' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /restored the previous configuration/);
  assert.equal(fs.readFileSync(config, 'utf8'), 'previous configuration\n');
  assert.doesNotMatch(f.readCalls(), /systemctl reload nginx/);
});
