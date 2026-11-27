# Deploy one combined service on Render

This setup builds the React interface and serves it from the FastAPI web service, so the browser and API use one Render URL. The root `render.yaml` defines one Docker-based web service on Render's free plan.

## Before deployment

- The Render service is public. Uploaded scans are sent to the service for analysis. Use only public, de-identified sample images; do not upload patient scans or personal information.
- Admin credentials are set in Render's protected environment settings. Do not add them to Git or the Docker image.
- Dataset files, trained model weights, and evaluation reports are excluded from Git and from the Docker build. The service can start without them, but the API will report missing models and cannot perform trained inference until model packages and a compatible runtime are provisioned separately.
- This is a research demonstration, not a clinical system.

## Deploy

1. Push the `codex/render-single-service` branch to the GitHub repository.
2. In Render, choose **New → Blueprint** and connect the repository. Select the `codex/render-single-service` branch, then review the service defined in `render.yaml`.
3. Enter a new `BTDS_ADMIN_USERNAME` and a unique, long `BTDS_ADMIN_PASSWORD` when Render requests the values. Do not reuse the local password.
4. Create the Blueprint and wait for the Docker build and deploy to finish. Render builds the frontend, copies it into the API service, and starts FastAPI on Render's assigned port.
5. Open the service URL. The React interface should load at `/`; the API health check is `/api/health`.

The production frontend uses the same service origin and calls `/api` on that origin. No `VITE_API_BASE_URL` or cross-origin CORS setting is needed for this one-service setup. Render should use the branch named in `render.yaml` for subsequent auto-deploys.

## Existing split services

This Blueprint creates a new combined service. It does not modify or delete the existing static site or API service. Keep those until the combined service is working; remove them later from Render if you no longer need them.

## Local run

For the two-server local workflow, run the FastAPI API on `127.0.0.1:8000` and Vite on `127.0.0.1:5173`, as described in the project README. The development frontend defaults to `http://127.0.0.1:8000/api`; the production build defaults to the same-origin `/api` path.
