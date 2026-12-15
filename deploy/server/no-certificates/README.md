# No certificate files

The proxy mounts this empty folder at `/certs` when `STUDIO_TLS_DIR` is not
set, that is, when Studio gets its certificate from Let's Encrypt. To use
certificate files from Chalmers IT instead, set `STUDIO_TLS_DIR` to the host
folder that holds them and `STUDIO_TLS` to their paths under `/certs`. See
[running Studio on a server](../../../docs/deployment/compose.md).
