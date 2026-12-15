# Cutover runbook: replacing the old deployment on epsm.chalmers.se

This runbook moves epsm.chalmers.se from the old deployment to the new Studio
(`deploy/compose.yml`, see [compose.md](compose.md)) **on the same virtual
machine**, with a way back at every step. That is the route chosen on
15 Dec 2026 (D6, option A): reuse the existing epsm.chalmers.se VM, where
Sanjay has sudo. Studio is installed next to the old deployment on local spare
ports, tested there, and then takes over ports 80 and 443 from the old web
server. Rolling back gives the ports back. The route was rehearsed locally on
15 Dec 2026 (see the end).

Values in angle brackets, such as `<old web server>`, are filled in from the
inventory in step 1. The roles are:

- **Sanjay:** runs the commands (sudo on the VM) and decides on go or rollback.
- **Chalmers IT:** the VM snapshot, the SAML registration, a certificate if
  Studio doesn't use Let's Encrypt, and outbound firewall openings. One email
  covers all of it: [SAML registration request](saml-registration.md).

Throughout, `P` is the production compose command, run from a checkout of the
release tag in `/opt/epsm_studio`:

```sh
P="docker compose -p studio-production --env-file /etc/studio/production.env -f deploy/compose.yml"
```

## Before the day

| Step | Who | Check |
| --- | --- | --- |
| Release tag pushed and the images workflow is green | Sanjay | Job summary lists three digests |
| The three packages on ghcr.io made public (they start private) | Sanjay | `docker pull` of each digest works without signing in |
| [Registration email](saml-registration.md) sent: SAML service provider, VM snapshot, certificate if wanted | Sanjay | Chalmers IT has the SP metadata and replies with the IdP metadata URL |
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
- A worker container uses 0.5 to 1.2 GB, and up to 4 GB while it prepares a
  study of a few hundred cases (less after the next pin update, #142).
- Run files take about 12 MB per case. They are deleted with their project.

For the VM:

| | Recommended |
| --- | --- |
| Slots in all (worker containers × `STUDIO_WORKER_CONCURRENCY`) | number of vCPUs minus 1, which leaves a core for PostgreSQL, the backend and the proxy |
| Memory | 2 GB for the rest of Studio, plus 1.5 GB per slot, plus 3 GB per worker container for preparing large studies. 8 vCPUs: 16 GB |
| Disk for run files | 100 GB. A class of 30 with small studies uses a few GB per session |
| `STUDIO_MAX_CASES_PER_RUN` | 200 until #142 is in the worker (default 500) |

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

Studio signs its SAML requests with its own key pair. Make it once; the
certificate goes into the registration email (inside the SP metadata):

```sh
sudo install -d -m 700 /etc/studio/production-secrets
cd /etc/studio/production-secrets
sudo openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 3650 \
  -subj "/CN=epsm.chalmers.se" -keyout saml.key -out saml.crt
sudo chmod 600 saml.key
```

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
STUDIO_SAML_IDP_METADATA=<IdP metadata URL from Chalmers IT>
STUDIO_SAML_FORM_ACTION=<IdP address, for example https://idp.example.chalmers.se>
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
deploy/smoke.sh https://epsm.chalmers.se          # STUDIO_SMOKE_CONNECT_TO from step 2 still set
curl -sk --resolve epsm.chalmers.se:28443:127.0.0.1 https://epsm.chalmers.se:28443/saml2/metadata/ | head -c 200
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

## Rehearsal, 15 Dec 2026 (same machine)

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
settings, `/saml2/metadata/` returned the metadata described in the
[registration request](saml-registration.md).

The data rollback (`deploy/restore.sh`) was rehearsed in the #91 rehearsal: a
project and a run file deleted after a backup came back.
