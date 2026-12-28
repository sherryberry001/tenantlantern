# Docker

## Demo with PostgreSQL

```bash
docker compose up --build
```

Open <http://localhost:3200>. To use another port, set `LANTERN_PORT`.

Demo mode has no sign-in, so the port is only open on your own computer. Do not publish it.

## Demo in one container

```bash
docker build -t lantern .
docker run --rm -p 127.0.0.1:3200:3200 lantern
```

This uses the embedded database. Add `-v lantern-data:/data` to keep the data.

## Live mode

Set the variables from [App registrations](entra-setup.md) and mount the certificate key as a read-only file:

```bash
docker run -d --env-file lantern.env -v ./keys:/keys:ro -p 127.0.0.1:3200:3200 lantern
```

Put a reverse proxy with TLS in front, and set `LANTERN_BASE_URL` to the https address.

## About the image

It runs as a user without root rights, and the file system can be read-only if `/tmp` is writable. The health check is `/api/health`. Database migrations run at startup and are safe with several instances.
