# SAML registration request to Chalmers IT

Studio signs people in with Chalmers accounts through SAML 2.0 (djangosaml2,
see the [backend README](../../backend/README.md)). Before the cutover
([runbook](cutover.md)), Chalmers IT registers Studio as a service provider
and sends back the identity provider's metadata URL. The same email asks for
the VM snapshot and, if wanted, certificate files, so one message covers
everything the cutover needs from Chalmers IT.

## Before sending

1. Make the SAML key pair on the VM (cutover runbook, "SAML key pair"). Only
   `saml.crt` leaves the VM; `saml.key` never does.
2. Attach `saml.crt` to the email. Once Studio runs on its spare port
   (runbook step 2), you can send the full SP metadata instead:

   ```sh
   curl -sk --resolve epsm.chalmers.se:28443:127.0.0.1 \
     https://epsm.chalmers.se:28443/saml2/metadata/ > epsm-studio-sp-metadata.xml
   ```

   Studio serves the metadata only once `STUDIO_SAML_IDP_METADATA` is set, so
   for a first contact `saml.crt` and the values below are enough.
3. Fill in the cutover date and remove the staging or certificate paragraphs if
   you don't need them.

## Service provider details

| Item | Value |
| --- | --- |
| Entity ID | `https://epsm.chalmers.se/saml2/metadata/` |
| Metadata URL | `https://epsm.chalmers.se/saml2/metadata/` (answers after the cutover) |
| Assertion Consumer Service | `https://epsm.chalmers.se/saml2/acs/` (HTTP-POST) |
| Single Logout | `https://epsm.chalmers.se/saml2/ls/` (HTTP-Redirect), `https://epsm.chalmers.se/saml2/ls/post/` (HTTP-POST) |
| Signing and encryption certificate | `saml.crt`, RSA 3072, self-signed, valid 10 years |
| Requests | AuthnRequests are signed; assertions must be signed |
| Attributes | `eduPersonPrincipalName` (required, the account identifier), `mail` and `displayName` (shown in Studio) |

For a staging environment the same values apply with
`https://staging.epsm.chalmers.se` in place of `https://epsm.chalmers.se`.
Studio reads the attribute names from `STUDIO_SAML_SUBJECT_ATTRIBUTE`,
`STUDIO_SAML_EMAIL_ATTRIBUTE` and `STUDIO_SAML_NAME_ATTRIBUTE`, so other names
can be used if Chalmers IT prefers.

## Email

**Subject:** SAML registration and VM snapshot for epsm.chalmers.se

Hello,

We are replacing the web application on epsm.chalmers.se (the EPSM Studio
research tool, Architecture and Civil Engineering, Swedish Energy Agency
project P2024-04053) on the existing virtual machine, planned for
<cutover date>. The new version signs users in with their Chalmers account
through SAML 2.0, and I would like to ask for three things.

**1. Register epsm.chalmers.se as a SAML service provider**

- Entity ID: https://epsm.chalmers.se/saml2/metadata/
- Assertion Consumer Service (HTTP-POST): https://epsm.chalmers.se/saml2/acs/
- Single Logout: https://epsm.chalmers.se/saml2/ls/ (HTTP-Redirect) and
  https://epsm.chalmers.se/saml2/ls/post/ (HTTP-POST)
- Signing and encryption certificate: attached (saml.crt). Authentication
  requests are signed, and we require signed assertions.
- Attributes: eduPersonPrincipalName (used as the account identifier), mail
  and displayName.

The SP metadata will be published at https://epsm.chalmers.se/saml2/metadata/
after the switch; I can send it as an XML file before then if you prefer.

Could you send me the identity provider's metadata URL to configure on our
side, and let me know if you would rather register the service through SWAMID
than locally?

If possible, please register https://staging.epsm.chalmers.se/saml2/metadata/
the same way (same endpoints under that name) for a test environment.

**2. A snapshot of the VM before the switch**

Could you take a snapshot of the epsm.chalmers.se virtual machine on
<date, shortly before the cutover>, and keep it for about two weeks? It is
our fallback if the installation goes wrong. I will let you know when it can
be deleted.

**3. (Optional) A TLS certificate for epsm.chalmers.se**

The new version can use a certificate file and key issued by Chalmers for
epsm.chalmers.se (and staging.epsm.chalmers.se, if possible), which lets us
test under the real name before the switch. If that is not convenient, we
will use Let's Encrypt, which needs ports 80 and 443 on the VM to be
reachable from the internet. Could you confirm that they are?

The VM also needs outbound HTTPS to ghcr.io (container images), the SAML
identity provider, opendata-download-metobs.smhi.se,
opendata-download-metanalys.smhi.se and archive-api.open-meteo.com (weather
data). Please let me know if any of these are blocked.

Thank you,
Sanjay Somanath
