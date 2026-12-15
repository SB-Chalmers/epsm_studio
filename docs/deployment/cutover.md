# Cutover runbook: replacing the old deployment on epsm.chalmers.se

This runbook moves epsm.chalmers.se from the old deployment to the new Studio
(`deploy/compose.yml`, see [compose.md](compose.md)), with a way back at every
step. It was rehearsed locally on 14 Dec 2026 (see the end).

Values in angle brackets, such as `<old-service>`, are **filled in on Studio
day** once server access is known (#61). The roles are:

- **Sanjay:** runs the commands and decides on go or rollback.
- **Chalmers IT:** server access, DNS, firewall, certificates if not
  automatic, and the SAML registration.

Throughout, `P` is the production compose command:

```sh
P="docker compose -p studio-production --env-file /etc/studio/production.env -f deploy/compose.yml"
```

## Before the day

| Step | Who | Check |
| --- | --- | --- |
| Release tag pushed and the images workflow is green | Sanjay | Job summary lists three digests |
| The three packages on ghcr.io made public (they start private) | Sanjay | `docker pull` of each digest works without signing in |
| Studio registered as a SAML service provider, using `https://epsm.chalmers.se/saml2/metadata/` | Sanjay, Chalmers IT | IdP metadata URL known |
| Outbound HTTPS from the server to ghcr.io, the SAML IdP, SMHI and Open-Meteo | Chalmers IT | `curl -sI https://ghcr.io` from the server |
| Users told the date, and that work in the old deployment after `<freeze time>` won't carry over | Sanjay | Message sent |

## 1. Inventory and back up the old deployment

Record what runs now, then back it up. Nothing here changes the old
deployment.

```sh
docker ps -a > ~/cutover/old-containers.txt        # or: systemctl list-units > ...
sudo ss -ltnp > ~/cutover/old-ports.txt
sudo cp -a <old-config-dir> ~/cutover/old-config/
dig +short epsm.chalmers.se > ~/cutover/dns.txt
echo | openssl s_client -connect epsm.chalmers.se:443 -servername epsm.chalmers.se 2>/dev/null \
  | openssl x509 -noout -subject -issuer -enddate > ~/cutover/certificate.txt
<old database dump command> > ~/cutover/old-database.dump
sudo tar -czf ~/cutover/old-files.tar.gz <old data dirs>
sha256sum ~/cutover/* > ~/cutover/SHA256SUMS
```

**Check:** the dump and archive are not empty, the checksums are written, and
a copy is off the host (`<backup destination>`).

## 2. Deploy staging, then production, by digest

Production starts on spare ports, so the old deployment keeps serving
epsm.chalmers.se until step 4.

```sh
sudo install -m 600 deploy/env/staging.env.example    /etc/studio/staging.env     # then fill in
sudo install -m 600 deploy/env/production.env.example /etc/studio/production.env  # then fill in
# production.env during steps 2-3: STUDIO_HTTP_PORT=<spare http>, STUDIO_HTTPS_PORT=<spare https>

deploy/deploy.sh studio-staging    /etc/studio/staging.env    <version> https://<staging hostname>
deploy/deploy.sh studio-production /etc/studio/production.env <version> https://localhost:<spare https>
S="docker compose -p studio-staging    --env-file /etc/studio/staging.env    -f deploy/compose.yml"
P="docker compose -p studio-production --env-file /etc/studio/production.env -f deploy/compose.yml"
```

`deploy.sh` looks up the release's image digests on ghcr.io, writes them into
the env file, migrates, starts everything and runs the smoke test. Use
`STUDIO_SMOKE_FLAGS=--insecure` for the spare-port check if the certificate
is not for `localhost`.

**Check:** `$S ps` and `$P ps` show every service up, and backend and frontend
healthy.

## 3. Readiness checks

```sh
deploy/smoke.sh https://localhost:<spare https> --insecure
curl -sk https://localhost:<spare https>/saml2/metadata/ | head -c 200
$P logs --tail 20 worker                                # "Starting worker"
```

On staging, sign in with SAML, create a project, run a small Assess study, and
see its results.

**Go or no-go:** Sanjay decides. On no-go, stop here. The old deployment was
never touched.

## 4. Switch routing

Same host (the old deployment holds ports 80 and 443):

```sh
<stop the old deployment: docker stop <old-service> or systemctl stop <old-service>>
sudo sed -i 's/^STUDIO_HTTP_PORT=.*/STUDIO_HTTP_PORT=80/; s/^STUDIO_HTTPS_PORT=.*/STUDIO_HTTPS_PORT=443/' /etc/studio/production.env
$P up -d proxy
```

If the new Studio runs on another host instead, Chalmers IT points the DNS
record for epsm.chalmers.se at it (lower the TTL to 300 a day before).

**Check:**

```sh
curl -s https://epsm.chalmers.se/api/ready                         # {"status": "ready"}
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://epsm.chalmers.se/   # 308 https://epsm.chalmers.se/
echo | openssl s_client -connect epsm.chalmers.se:443 -servername epsm.chalmers.se 2>/dev/null | openssl x509 -noout -issuer -enddate
```

Then sign in through Chalmers SAML in a private window.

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
quickly, or when Sanjay calls it.

Back to the old deployment:

```sh
$P stop proxy
<start the old deployment: docker start <old-service> or systemctl start <old-service>>
curl -sI https://epsm.chalmers.se/ | head -1          # the old deployment answers
```

With a DNS switch instead, Chalmers IT points the record back.

Work saved in the new Studio after the switch stays in its database and is
not copied to the old deployment. To bring the new Studio's own data back to
an earlier state, restore one of its backups:

```sh
deploy/restore.sh studio-production /etc/studio/production.env <backup folder>
```

If the old deployment itself was harmed, restore it from step 1's backup with
`<old restore commands>`.

## 7. Retire the old deployment

Only after acceptance (Sanjay's go, and no rollback during the watch period):

```sh
<final backup of the old deployment, as in step 1, kept for <retention period>>
<remove the old deployment: docker rm <old-service> / disable the systemd unit>
<remove the old data directories only after the retention period>
```

Close #65 with the date and the backup location.

## Rehearsal, 14 Dec 2026

Done locally against `deploy/compose.yml` (see [compose.md](compose.md)). A
small nginx container stood in for the old deployment on the "public" port
38080, and production waited on spare ports 28080 and 28443.

1. Took a production backup with `deploy/backup.sh`.
2. Readiness on the spare port: `/api/ready` answered `{"status": "ready"}`.
3. Switch: stopped the old container, set the production ports to
   38080/38443, then `up -d proxy`. `/api/ready` was ready, HTTP returned a 308
   redirect to HTTPS, and the page title was EPSM Studio.
4. Rollback: stopped the new proxy and started the old container. The old page
   answered again.
5. Cut over a second time: ready again. The whole switch, rollback and switch
   took 14 seconds.

The data rollback (`deploy/restore.sh`) was rehearsed separately in the #91
rehearsal: a project and a run file deleted after a backup came back.
