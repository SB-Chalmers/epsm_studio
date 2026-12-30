# Rehearsing a server install

Run the [cutover runbook](cutover.md) on your own Linux machine (or a
throwaway VM) before doing it for real. It uses the production compose file
unchanged, plus `deploy/compose.rehearsal.yml`, which adds:

- a SAML test identity provider (SimpleSAMLphp) with the users `user1` /
  `user1pass` and `user2` / `user2pass`;
- an EPW file in place of SMHI weather, so runs work without SMHI access.

Never use `compose.rehearsal.yml` on a server: anyone can sign in through the
test provider. (`compose.saml.yml` is the same provider for the development
stack, `compose.dev.yml`.)

The machine needs Docker Engine with the compose plugin, ports 80 and 443
free (SAML only works on 443, because Studio's SAML addresses come from
`https://<STUDIO_HOSTNAME>` without a port), and about 15 GB of disk for the
images.

## 1. Build the images

From the repository root, on the branch or tag to rehearse:

```sh
for image in frontend backend worker; do
  docker build -f $image/Dockerfile -t epsm-studio-$image:rehearsal .
done
```

The worker image takes longest (EnergyPlus and the EPSM packages at their
pins). To rehearse a published release instead, skip this and let
`deploy.sh` pull it by version.

## 2. A stand-in for the old deployment (optional)

To rehearse the switch and the rollback, put something on ports 80 and 443
first, for example:

```sh
docker run -d --name old-web -p 80:80 nginx:alpine
```

## 3. Name, certificate and secrets

Use `epsm.localhost`: browsers send `*.localhost` to your own machine.
Command-line tools (curl, Node and so the journey test) need a hosts entry:

```sh
echo "127.0.0.1 epsm.localhost" | sudo tee -a /etc/hosts
```

A self-signed certificate stands in for the Chalmers certificate files:

```sh
sudo install -d -m 755 /etc/studio/tls
sudo openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=epsm.localhost" \
  -addext "subjectAltName=DNS:epsm.localhost" \
  -keyout /etc/studio/tls/key.pem -out /etc/studio/tls/cert.pem
```

Then make a SAML key pair with the `openssl` command in
[saml-registration.md](saml-registration.md#if-a-new-registration-is-needed),
with `/CN=epsm.localhost`, in `/etc/studio/production-secrets`, and set its
mode and owner as in the runbook's [SAML key pair](cutover.md#saml-key-pair) step.

## 4. The env file

Copy `deploy/env/production.env.example` to `/etc/studio/production.env`
(mode 600) and fill it in as the runbook says, with these values:

```sh
STUDIO_HOSTNAME=epsm.localhost
STUDIO_TLS=/certs/cert.pem /certs/key.pem
STUDIO_TLS_DIR=/etc/studio/tls
STUDIO_BIND_ADDRESS=127.0.0.1          # the spare ports, as in step 2 of the runbook
STUDIO_HTTP_PORT=28080
STUDIO_HTTPS_PORT=28443
STUDIO_FRONTEND_IMAGE=epsm-studio-frontend:rehearsal
STUDIO_BACKEND_IMAGE=epsm-studio-backend:rehearsal
STUDIO_WORKER_IMAGE=epsm-studio-worker:rehearsal
STUDIO_SAML_IDP_METADATA=http://idp-proxy:8081/simplesaml/saml2/idp/metadata.php
STUDIO_SAML_FORM_ACTION=http://localhost:8081
STUDIO_WORKERS=1
STUDIO_WORKER_CONCURRENCY=2
STUDIO_REHEARSAL_EPW=/path/to/a/swedish.epw
```

## 5. Follow the runbook

Every script takes the rehearsal file through `STUDIO_COMPOSE_EXTRA`, and `P`
gets it as a second `-f`:

```sh
export STUDIO_COMPOSE_EXTRA=deploy/compose.rehearsal.yml
export STUDIO_SKIP_PULL=1                       # local images; leave out for a published release
export STUDIO_SMOKE_FLAGS=--insecure            # self-signed certificate
export STUDIO_SMOKE_CONNECT_TO=epsm.localhost:443:127.0.0.1:28443
P="docker compose -p studio-production --env-file /etc/studio/production.env -f deploy/compose.yml -f deploy/compose.rehearsal.yml"
deploy/deploy.sh studio-production /etc/studio/production.env - https://epsm.localhost
```

`-` in place of a version keeps the image names in the env file. From there,
run the [copy-paste checklist](cutover.md#copy-paste-checklist-for-the-vm)
with `HOST=epsm.localhost`, `OLD_WEB=old-web` and the `docker` forms of the
old web server commands. Add `--insecure` after the address whenever you run
`deploy/smoke.sh` by hand, and `-k` to `curl`, because of the self-signed
certificate.

Signing in before the switch (step 3) needs the browser to reach the spare
port while asking for epsm.localhost on 443. On one machine, start Chromium
with `--host-resolver-rules="MAP epsm.localhost:443 127.0.0.1:28443"` in place
of the ssh tunnel. Sign in with `user1` / `user1pass`.

## 6. Journey tests

After the switch, save a signed-in session and run both journey tests
([journey-test.md](journey-test.md)):

```sh
cd frontend
npx playwright open --ignore-https-errors --save-storage=signed-in.json https://epsm.localhost   # sign in as user1, close the window
STUDIO_URL=https://epsm.localhost STUDIO_STORAGE_STATE=signed-in.json STUDIO_INSECURE=1 \
  STUDIO_JOURNEY_MINUTES=7 npm run test:journey
```

`STUDIO_INSECURE=1` accepts the self-signed certificate. Don't use it
against the real server.

## 7. Clean up

```sh
$P --profile release down -v                    # -v deletes the rehearsal database and run files
docker rm -f old-web
sudo rm -r /etc/studio                         # only on a rehearsal machine
```

Remove the `/etc/hosts` line too.
