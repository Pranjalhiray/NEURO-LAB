# Deploy one combined service on Render

This setup builds the React interface and serves it from the FastAPI web service, so the browser and API use one Render URL. The root `render.yaml` defines one Docker-based web service on Render's free plan.

## Before deployment

- The Render service is public. Uploaded scans are sent to the service for analysis. Use only public, de-identified sample images; do not upload patient scans or personal information.
- Admin credentials are set in Render's protected environment settings. Do not add them to Git or the Docker image.
- The active classifier and segmenter metadata and weights are included in Git and copied into the Docker image. The Docker build installs the matching CPU-only PyTorch and torchvision versions. Dataset files, archived checkpoints, training records, and raw evaluation files remain excluded. The image includes aggregate metric snapshots and a credited research figure. See [staff setup](STAFF.md) for two-factor authentication and optional PostgreSQL.
- This is a research demonstration, not a clinical system.

## Deploy

1. Push the deployment changes to the `main` branch of the GitHub repository.
2. In Render, choose **New → Blueprint** and connect the repository. Select the `main` branch, then review the service defined in `render.yaml`.
3. Provision the [PostgreSQL staff directory and authenticator secrets](STAFF.md) before switching traffic. Set BTDS_DATABASE_URL and the staff factor variables on the service. Set BTDS_USER_DATABASE_URL for member signup and login. The old username/password pair alone cannot enable restricted access.
4. Create the Blueprint and wait for the Docker build and deploy to finish. Render builds the frontend, copies it into the API service, and starts FastAPI on Render's assigned port.
5. Open the service URL. The React interface should load at `/`; the API health check is `/api/health`.

The production frontend uses the same service origin and calls `/api` on that origin. No `VITE_API_BASE_URL` or cross-origin CORS setting is needed for this one-service setup. Render should use `main` for subsequent auto-deploys.

The Blueprint uses Render's Free plan. CPU inference can be slow, and large scans may exceed the plan's available memory; use reduced-size, de-identified sample scans for the demo. Free services also spin down when idle.

## Existing split services

This Blueprint creates a new combined service. It does not modify or delete the existing static site or API service. Keep those until the combined service is working; remove them later from Render if you no longer need them.

## Local run

For the two-server local workflow, run the FastAPI API on `127.0.0.1:8000` and Vite on `127.0.0.1:5173`, as described in the project README. The development frontend defaults to `http://127.0.0.1:8000/api`; the production build defaults to the same-origin `/api` path.
