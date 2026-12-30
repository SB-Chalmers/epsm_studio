# SAML registration at Chalmers

Studio signs people in with Chalmers accounts through SAML 2.0 (djangosaml2,
see the [backend README](../../backend/README.md)). It keeps the registration
that the previous deployment on epsm.chalmers.se has at Chalmers IT: the same
addresses and the same key pair. The switch therefore needs no new
registration.

## What is registered

| Item | Value |
| --- | --- |
| Entity ID and metadata | `https://epsm.chalmers.se/saml/metadata/` |
| Assertion Consumer Service | `https://epsm.chalmers.se/saml/acs/` (HTTP-POST) |
| Single Logout | `https://epsm.chalmers.se/saml/sls/` (HTTP-Redirect) |
| Certificate | `sp_certificate.pem` of the previous deployment, RSA 2048, self-signed, valid until 7 October 2035 |
| Identity provider metadata | `https://www.ita.chalmers.se/idp.chalmers.se.xml` (AD FS, sign-in at `https://idp.chalmers.se`) |
| Attributes Studio uses | `subject-id` (the account identifier), `mail` and `displayName` |

Copy the key pair as in the runbook's [SAML key pair](cutover.md#saml-key-pair)
step. The key never leaves the server.

## Signed assertions

Studio accepts only signed assertions, which is what stops a forged sign-in.
The previous deployment didn't require them. If the first sign-in
([runbook step 3](cutover.md#3-readiness-checks)) fails with a signature error
in the backend log, ask Chalmers IT to sign the assertions for this service.
Don't turn the check off.

## If a new registration is needed

For another host name, or if the key pair is lost or exposed, make a new pair
on the server and send Chalmers IT only the certificate, with the addresses
above under the new name:

```sh
sudo openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 3650 \
  -subj "/CN=<host name>" -keyout saml.key -out saml.crt
```

Changing the key of the existing registration stops sign-in until Chalmers IT
has the new certificate.
