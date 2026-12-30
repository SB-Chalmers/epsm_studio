# Cutover runbook: replacing the old deployment on epsm.chalmers.se

This runbook moves epsm.chalmers.se from the old deployment to the new Studio
(`deploy/compose.yml`, see [compose.md](compose.md)) **on the same virtual
machine**, with a way back at every step. That is the route chosen on
15 Dec 2026 (D6, option A): reuse the existing epsm.chalmers.se VM, where
Sanjay has sudo. Studio is installed next to the old deployment on local spare
ports, tested there, and then takes over ports 80 and 443 from the old web
server. Rolling back gives the ports back. The route was rehearsed twice on 15 Dec 2026,
the second time end to end with SAML and real runs ([Rehearsals](#rehearsals)).
The [copy-paste checklist](#copy-paste-checklist-for-the-vm) has every command for the day.

Values in angle brackets, such as `<old web server>`, are filled in from the
inventory in step 1. The roles are:

- **Sanjay:** runs the commands (sudo on the VM) and decides on go or rollback.
- **Chalmers IT:** the VM snapshot and any extra memory or disk. Sign-in keeps
  the old deployment's [SAML registration](saml-registration.md).

Throughout, `P` is the production compose command, run as root (the env file
is readable by root only) from a checkout of the release tag in
`/opt/epsm_studio`:

```sh
P="docker compose -p studio-production --env-file /etc/studio/production.env -f deploy/compose.yml"
```

## Copy-paste checklist for the VM

Everything Sanjay types on the day, in order. Each block links to its step for
the why and the checks. Replace the values in angle brackets first; the
versions and names come from the release and from step 1.

Run it all in one root shell (`sudo -i`): the env file is readable by root
only, and `$P`, `deploy.sh` and the backup scripts all read it. The `sudo` in
front of some commands is then harmless.

```sh
# Values for today
VERSION=<release version, for example 0.4.0>
HOST=epsm.chalmers.se
OLD_WEB=<old web server, from step 1: for example nginx>
BACKUPS=<backup destination off the VM, for example /mnt/backup/studio>
P="docker compose -p studio-production --env-file /etc/studio/production.env -f deploy/compose.yml"
```

**Before the day** ([details](#before-the-day)):

```sh
docker compose version                         # 2.20 or newer
df -h /var/lib/docker                          # at least 30 GB free
curl -sI https://ghcr.io | head -1             # outbound HTTPS works
docker buildx imagetools inspect ghcr.io/sb-chalmers/epsm-studio-backend:$VERSION   # public, no sign-in
# SAML key pair: the old deployment's, which Chalmers IT already has registered:
sudo install -d -m 700 /etc/studio/production-secrets
sudo cp /opt/epsm/backend/saml_certs/sp_private_key.pem /etc/studio/production-secrets/saml.key
sudo cp /opt/epsm/backend/saml_certs/sp_certificate.pem /etc/studio/production-secrets/saml.crt
sudo chmod 600 /etc/studio/production-secrets/saml.key
sudo chown -R 10001:10001 /etc/studio/production-secrets
# Certificate files from Chalmers IT (or copied from the old web server):
sudo install -d -m 755 /etc/studio/tls && sudo cp <certificate>.pem <key>.pem /etc/studio/tls/
```

**Step 1, inventory and backup** ([details](#1-inventory-and-back-up-the-old-deployment)): run the
block in step 1 as it stands, then copy `~/cutover` to `$BACKUPS`.

**Step 2, install next to the old deployment** ([details](#2-install-studio-next-to-the-old-deployment)):

```sh
sudo git clone --branch v$VERSION https://github.com/SB-Chalmers/epsm_studio /opt/epsm_studio
cd /opt/epsm_studio
sudo install -m 600 deploy/env/production.env.example /etc/studio/production.env
openssl rand -base64 48 | tr -d "/+=\n"; echo   # run twice: DJANGO_SECRET_KEY and POSTGRES_PASSWORD
sudo nano /etc/studio/production.env          # the values in step 2, spare ports 28080/28443 on 127.0.0.1
export STUDIO_SMOKE_CONNECT_TO=$HOST:443:127.0.0.1:28443
deploy/deploy.sh studio-production /etc/studio/production.env $VERSION https://$HOST
$P ps                                         # every service up; backend and frontend healthy
```

**Step 3, readiness** ([details](#3-readiness-checks)):

```sh
deploy/smoke.sh https://$HOST
$P logs --tail 20 worker                      # "Starting worker"
# From your own computer: the /etc/hosts line and ssh tunnel in step 3, then sign in and run a small Assess study.
```

Go or no-go. On no-go: `$P down`, and stop here.

**Step 4, switch** ([details](#4-switch-the-web-server-over)):

```sh
sudo systemctl stop $OLD_WEB                   # or: docker stop $OLD_WEB
sudo sed -i 's/^STUDIO_BIND_ADDRESS=.*/STUDIO_BIND_ADDRESS=0.0.0.0/; s/^STUDIO_HTTP_PORT=.*/STUDIO_HTTP_PORT=80/; s/^STUDIO_HTTPS_PORT=.*/STUDIO_HTTPS_PORT=443/' /etc/studio/production.env
$P up -d proxy
unset STUDIO_SMOKE_CONNECT_TO
deploy/smoke.sh https://$HOST
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://$HOST/        # 308 https://epsm.chalmers.se/
# From your own computer: sign in, then the journey test in step 4.
sudo systemctl disable $OLD_WEB                # or: docker update --restart=no $OLD_WEB
```

**Step 5, watch** ([details](#5-watch)), daily:

```sh
$P ps
$P logs --since 1h backend worker proxy | grep -iE "error|exception"
deploy/backup.sh studio-production /etc/studio/production.env $BACKUPS
```

**Step 6, rollback** ([details](#6-rollback)), only if needed:

```sh
$P stop proxy
sudo systemctl enable --now $OLD_WEB           # or: docker start $OLD_WEB
curl -sI https://$HOST/ | head -1
```

## Before the day

| Step | Who | Check |
| --- | --- | --- |
| Release verification run on `dev` before tagging (Actions → Release verification → Run workflow) | Sanjay | Green, including the three image builds |
| Release tag pushed and the images workflow is green | Sanjay | Job summary lists three digests |
| The three packages on ghcr.io made public (they start private) | Sanjay | `docker pull` of each digest works without signing in |
| Old SAML key pair copied for Studio ([SAML key pair](#saml-key-pair)) | Sanjay | `saml.key` and `saml.crt` in `/etc/studio/production-secrets`, owned by uid 10001 |
| Docker Engine and the compose plugin on the VM | Sanjay | `docker compose version` (2.20 or newer) |
| Free disk for images, database and run files | Sanjay | `df -h /var/lib/docker` shows at least 30 GB free |
| Outbound HTTPS from the VM to ghcr.io, the SAML IdP, SMHI and Open-Meteo | Sanjay, Chalmers IT | `curl -sI https://ghcr.io` and the hosts in the [backend README](../../backend/README.md) |
| Users told the date, and that work in the old deployment after `<freeze time>` won't carry over | Sanjay | Message sent |

### Sizing the workers

Measured with the [classroom load test](load-test.md) on 15 Dec 2026. Each
case runs single-threaded in its own process, so a *slot* (one run at a time
in one worker) needs about one CPU core:

- A case takes about 7 s on EPSM RC and 12 s on EnergyPlus for a small
  apartment block. A Compare study with two versions on both engines is about
  a minute of worker time; a 200-sample Explore study on RC is about half an
  hour.
- A worker container uses 0.5 to 1.2 GB, and about 2 GB while it prepares a
  study of 200 cases (about 2 minutes).
- Run files take about 12 MB per case. They are deleted with their project.

For the VM:

| | Recommended |
| --- | --- |
| Slots in all (worker containers × `STUDIO_WORKER_CONCURRENCY`) | number of vCPUs minus 1, which leaves a core for PostgreSQL, the backend and the proxy |
| Memory | 2 GB for the rest of Studio, plus 1.5 GB per slot, plus 2 GB per worker container for preparing large studies. 8 vCPUs: 16 GB |
| Disk for run files | 100 GB. A class of 30 with small studies uses a few GB per session |
| `STUDIO_WEATHER_CACHE` | leave unset: SMHI downloads are cached on the runs volume. A run failing at the weather step with `Permission denied: '.smhi_cache'` means the worker image is older than 16 December 2026 ([details](compose.md#install-upgrade-and-roll-back)) |
| `STUDIO_MAX_CASES_PER_RUN` | the default, 200. Raise it per account with `manage.py run_limit` ([Run limits](compose.md#run-limits)) |

With 7 slots, a class of 30 that all start a small Compare study at once
(about 180 cases) has every result in about 5 minutes; with 4 slots, about
8. Runs take turns every `STUDIO_RUN_SLICE_SECONDS` (2 minutes), so a student
with a large study doesn't hold up the others, but the class as a whole still
waits for its total worker time. Before a large class, run the load test on
staging with the expected mix.

Set the slots in the env file: `STUDIO_WORKERS` worker containers, each
carrying out `STUDIO_WORKER_CONCURRENCY` runs at once. Prefer more containers
to a high concurrency in one, so a container that is preparing a large study
holds fewer slots. For 8 vCPUs:

```sh
STUDIO_WORKERS=2
STUDIO_WORKER_CONCURRENCY=3
```

`deploy/deploy.sh` and `$P up -d` keep that number of workers.

### Certificate: decide which way

Studio's proxy (Caddy) can get its certificate in one of two ways (`STUDIO_TLS`,
see [compose.md](compose.md#certificates)):

- **Certificate files from Chalmers IT (recommended on this VM).** They work
  before the switch, so Studio can be tested under its real name on the spare
  ports, and they don't depend on the VM being reachable from the internet.
  If the old web server already uses Chalmers-issued files for
  epsm.chalmers.se, copy those. Studio reads them from `/etc/studio/tls`.
- **Let's Encrypt.** Caddy can only get the certificate once it holds port 80
  or 443, that is, after the switch, and only if the VM is reachable from the
  internet on port 80 or 443. Until the switch, run with `STUDIO_TLS=internal`.
  If the certificate doesn't arrive within a minute of the switch, roll back
  (step 6).

### SAML key pair

Studio signs its SAML requests with a key pair that Chalmers IT has the
certificate of. The old deployment's pair is registered for epsm.chalmers.se
and valid until October 2035, and Studio uses the same addresses, so copy that
pair and no new registration is needed ([details](saml-registration.md)):

```sh
sudo install -d -m 700 /etc/studio/production-secrets
cd /etc/studio/production-secrets
sudo cp /opt/epsm/backend/saml_certs/sp_private_key.pem saml.key
sudo cp /opt/epsm/backend/saml_certs/sp_certificate.pem saml.crt
sudo chmod 600 saml.key
sudo chown -R 10001:10001 /etc/studio/production-secrets   # the backend and worker run as uid 10001
```

Without the `chown`, the containers can't read `saml.key`: Studio starts, but
`/saml/metadata/` and sign-in fail with a server error. The smoke test
checks the metadata, so it catches this.

## 0. Snapshot

Ask Chalmers IT for a snapshot of the VM shortly before you start, and note
its name. It is the last-resort rollback if the VM itself is harmed. Nothing
in this runbook should need it.

## 1. Inventory and back up the old deployment

Record what runs now, then back it up. Nothing here changes the old
deployment.

```sh
mkdir -p ~/cutover && cd ~/cutover
sudo ss -ltnp > old-ports.txt                         # who holds 80 and 443
systemctl list-units --type=service --state=running > old-services.txt
docker ps -a > old-containers.txt 2>/dev/null || true
sudo nginx -T > old-nginx.txt 2>/dev/null || sudo apachectl -S > old-apache.txt 2>/dev/null || true
echo | openssl s_client -connect epsm.chalmers.se:443 -servername epsm.chalmers.se 2>/dev/null \
  | openssl x509 -noout -subject -issuer -enddate > certificate.txt
sudo tar -czf old-config.tar.gz <old config dirs, for example /etc/nginx /etc/letsencrypt>
<old database dump command> > old-database.dump
sudo tar -czf old-files.tar.gz <old data dirs>
sha256sum * > SHA256SUMS
```

From `old-ports.txt` and the web server config, fill in:

- `<old web server>`: the service that holds ports 80 and 443, for example
  `nginx` or `apache2` (or the container name, if the old deployment runs in
  Docker).
- `<old app services>`: anything behind it, which can keep running until
  step 7.

**Check:** the dump and archives are not empty, the checksums are written, and
a copy is off the VM (`<backup destination>`).

## 2. Install Studio next to the old deployment

Studio's proxy listens on spare ports bound to `127.0.0.1`, so the old
deployment keeps serving epsm.chalmers.se and nobody outside the VM sees
Studio yet.

```sh
sudo git clone --branch v<version> https://github.com/SB-Chalmers/epsm_studio /opt/epsm_studio
cd /opt/epsm_studio
sudo install -d -m 755 /etc/studio
sudo install -m 600 deploy/env/production.env.example /etc/studio/production.env   # then fill in
```

In `/etc/studio/production.env` for steps 2 and 3:

```sh
STUDIO_BIND_ADDRESS=127.0.0.1
STUDIO_HTTP_PORT=28080
STUDIO_HTTPS_PORT=28443
# Chalmers certificate files:
STUDIO_TLS=/certs/<certificate>.pem /certs/<key>.pem
STUDIO_TLS_DIR=/etc/studio/tls
# or, for Let's Encrypt after the switch:
# STUDIO_TLS=internal
STUDIO_SAML_IDP_METADATA=https://www.ita.chalmers.se/idp.chalmers.se.xml
STUDIO_SAML_FORM_ACTION=https://idp.chalmers.se
```

Then install by digest:

```sh
export STUDIO_SMOKE_CONNECT_TO=epsm.chalmers.se:443:127.0.0.1:28443
deploy/deploy.sh studio-production /etc/studio/production.env <version> https://epsm.chalmers.se
```

`STUDIO_SMOKE_CONNECT_TO` points the smoke test at the spare port while still
asking for epsm.chalmers.se, so the proxy answers with Studio's certificate
(add `STUDIO_SMOKE_FLAGS=--insecure` while `STUDIO_TLS=internal`).
`deploy.sh` looks up the release's image digests on ghcr.io, writes them into
the env file, migrates, starts everything and runs the smoke test.

**Check:** `$P ps` shows every service up, and backend and frontend healthy.

## 3. Readiness checks

On the VM:

```sh
deploy/smoke.sh https://epsm.chalmers.se          # STUDIO_SMOKE_CONNECT_TO from step 2 still set; checks the SAML metadata too
$P logs --tail 20 worker                                # "Starting worker"
```

With Chalmers certificate files you can also try sign-in before the switch,
from your own computer: point epsm.chalmers.se at yourself and tunnel port 443
to Studio's spare port.

```sh
echo "127.0.0.1 epsm.chalmers.se" | sudo tee -a /etc/hosts       # on your computer
sudo ssh -N -L 443:127.0.0.1:28443 <you>@epsm.chalmers.se       # keep it open
```

Open https://epsm.chalmers.se in a private window, sign in with Chalmers SAML,
create a project, run a small Assess study and see its results. Then remove
the `/etc/hosts` line and close the tunnel.

**Go or no-go:** Sanjay decides. On no-go, stop here. The old deployment was
never touched; `$P down` removes Studio's containers.

## 4. Switch the web server over

Stop the old web server so it lets go of ports 80 and 443, then give them to
Studio's proxy. Leave `<old app services>` running.

```sh
sudo systemctl stop <old web server>          # or: docker stop <old web server>
sudo sed -i 's/^STUDIO_BIND_ADDRESS=.*/STUDIO_BIND_ADDRESS=0.0.0.0/; s/^STUDIO_HTTP_PORT=.*/STUDIO_HTTP_PORT=80/; s/^STUDIO_HTTPS_PORT=.*/STUDIO_HTTPS_PORT=443/' /etc/studio/production.env
# Let's Encrypt only: sudo sed -i 's/^STUDIO_TLS=.*/STUDIO_TLS=<your email>@chalmers.se/' /etc/studio/production.env
$P up -d proxy
```

**Check:**

```sh
unset STUDIO_SMOKE_CONNECT_TO
deploy/smoke.sh https://epsm.chalmers.se
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://epsm.chalmers.se/   # 308 https://epsm.chalmers.se/
echo | openssl s_client -connect epsm.chalmers.se:443 -servername epsm.chalmers.se 2>/dev/null | openssl x509 -noout -subject -issuer -enddate
```

Then sign in through Chalmers SAML in a private window, and run the journey
test from your own machine ([journey-test.md](journey-test.md)): it creates a
project, runs a small study on both engines with SMHI weather and downloads the
results, then deletes what it made.

```sh
cd epsm_studio/frontend
npx playwright open --save-storage=signed-in.json https://epsm.chalmers.se   # sign in, close the window
STUDIO_URL=https://epsm.chalmers.se STUDIO_STORAGE_STATE=signed-in.json npm run test:journey
rm signed-in.json
```

When the checks pass,
stop the old web server from starting again at boot:

```sh
sudo systemctl disable <old web server>        # or: docker update --restart=no <old web server>
```

## 5. Watch

For `<watch period, for example 48 hours>`:

```sh
$P ps
$P logs --since 1h backend worker proxy | grep -iE "error|exception"
curl -s https://epsm.chalmers.se/api/ready
deploy/backup.sh studio-production /etc/studio/production.env <backup destination>   # daily
```

Keep the old deployment stopped but **not removed**, with its data and
configuration in place.

## 6. Rollback

Roll back when sign-in, saving or running studies fails and can't be fixed
quickly, when a Let's Encrypt certificate doesn't arrive, or when Sanjay calls
it. Studio's proxy gives the ports back and the old web server takes them
again:

```sh
$P stop proxy
sudo systemctl enable --now <old web server>   # or: docker start <old web server>
curl -sI https://epsm.chalmers.se/ | head -1   # the old deployment answers
```

Work saved in the new Studio after the switch stays in its database and is
not copied to the old deployment. To try again later, put the spare ports back
in `/etc/studio/production.env` (step 2) and `$P up -d proxy`.

To bring the new Studio's own data back to an earlier state, restore one of
its backups:

```sh
deploy/restore.sh studio-production /etc/studio/production.env <backup folder>
```

If the old deployment itself was harmed, restore it from step 1's backup with
`<old restore commands>`, or, as a last resort, ask Chalmers IT to revert to
the step 0 snapshot (this also undoes Studio's install).

## 7. Retire the old deployment

Only after acceptance (Sanjay's go, and no rollback during the watch period):

```sh
<final backup of the old deployment, as in step 1, kept for <retention period>>
sudo systemctl disable --now <old app services>
<remove the old packages, containers or files only after the retention period>
```

Ask Chalmers IT to delete the step 0 snapshot. Close #65 with the date and the
backup location.

## Rehearsals

### 15 Dec 2026, afternoon (same machine)

Done locally against `deploy/compose.yml` with the images built from this
repository. An nginx container stood in for the old web server on the
"public" ports 38080 and 38443.

1. Installed Studio next to it with `deploy.sh` (44 s) on `127.0.0.1:28080`
   and `28443`, using certificate files mounted through `STUDIO_TLS_DIR` for
   the name `epsm.localhost`. The smoke test passed, and the proxy served
   that certificate.
2. Switch: stopped the stand-in, moved Studio to 38080/38443 and ran
   `up -d proxy`. The smoke test passed, and HTTP returned a 308 redirect to
   HTTPS. It took 4 s.
3. Rollback: stopped Studio's proxy and started the stand-in. The old page
   answered again after 2 s.
4. Switched a second time: the smoke test passed again.

The SAML metadata endpoint was checked separately, because the locally built
backend image has no `xmlsec1` (local Docker builds can't reach the Debian
mirror; the image built in CI installs it). With `xmlsec1` and production
settings, `/saml/metadata/` returned the metadata described in
[the SAML registration](saml-registration.md).

The data rollback (`deploy/restore.sh`) was rehearsed in the #91 rehearsal: a
project and a run file deleted after a backup came back.

### 15 Dec 2026, evening (full rehearsal with SAML and real runs)

Done with [rehearsal.md](rehearsal.md): all three images built from this
repository (backend with `xmlsec1`, worker with EnergyPlus 24.2 and the EPSM
packages at their pins), `deploy/compose.yml` plus the SAML test identity
provider, an nginx container holding ports 80 and 443 as the old web server,
and a Göteborg EPW in place of SMHI weather. Every command in the checklist
above was run in order:

1. Steps 1 to 3: `deploy.sh` installed Studio on 127.0.0.1:28080/28443 in 47 s
   and the smoke test passed. Signing in through the test identity provider,
   with the browser pointed at the spare port as the ssh tunnel would, worked.
2. Step 4: the switch took 1 s; smoke test, 308 redirect and certificate as
   expected. Both journey tests passed against the switched server: a drawn
   building with the student's own wall on both engines (4 cases), and a
   ready-made plus a staged renovation package.
3. Steps 5 and 6: `backup.sh`, rollback to the old web server (1.4 s), switch
   again, `restore.sh` from the backup and an upgrade with `deploy.sh -`
   (backup, migrations, smoke test) all worked.

What the rehearsal found and fixed:

- The frontend image didn't build: a test reads `worker/epsm-packages.json`,
  which the Dockerfile didn't copy. CI builds the images only on a release
  tag, so the Release verification workflow now builds all three.
- The SAML key made as written was unreadable inside the containers (root
  owned, mode 600; they run as uid 10001), so sign-in failed while the smoke
  test still passed. The runbook now `chown`s the secrets directory, and the
  smoke test checks `/saml/metadata/`.
