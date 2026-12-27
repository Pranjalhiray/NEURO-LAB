# NEURO/LAB — Brain MRI Research Workstation

NEURO/LAB is an educational research prototype for exploring how computer-vision models process 2D brain MRI images. It combines a scan viewer, separate image-classification and tumor-segmentation models, and an AI-assisted summary in one web application.

LIVE : https://neurolab-full.onrender.com

## What the project does

The workbench accepts 2D JPG, PNG, TIFF, and BMP images. For each submitted scan, it can:

- Predict one of four image categories: glioma, meningioma, pituitary, or no tumor.
- Produce a pixel-level segmentation mask and overlay for the displayed image.
- Show a Grad-CAM visualization of image regions that influenced the classifier's output.
- Compare the original image with model overlays, inspect the mask, and adjust the preview threshold.
- Print or save a summary as PDF using the browser. The summary uses the default model mask.

The classifier and segmenter are independent models. A classification category does not confirm a tumor boundary, and a segmentation mask does not establish tumor type. The administrator interface also provides model status, activity summaries, and evaluation pages. Evaluation reruns require the local dataset and manifest, which are not included in the hosted deployment.

## Technical stack

| Part | Technologies | Role |
|---|---|---|
| Web interface | React, TypeScript, Vite | Scan workbench, image overlays, member and administrator views |
| API | Python, FastAPI, Uvicorn | Image inspection and analysis endpoints, health status, admin actions, and aggregate service statistics |
| Image processing | Pillow, NumPy, NiBabel | 2D image handling and NIfTI inspection; the frontend also has a browser-side NIfTI volume preview |
| Classifier | MobileNetV3-Small, PyTorch, torchvision | Predicts one of the four configured image categories |
| Segmenter | Residual Attention U-Net, PyTorch | Predicts a binary region mask for a 2D image |
| Deployment | Docker, Render | Builds the frontend and serves it with the API from one web service and one origin |

The production Docker build compiles the React frontend, installs the CPU PyTorch runtime, and packages the active classifier and segmenter. FastAPI serves the built frontend and handles requests under `/api`. Locally, Vite and FastAPI can run as separate development servers.

## How it can help

NEURO/LAB provides a hands-on way for students, researchers, and developers to explore an end-to-end medical-image machine-learning workflow. It makes model outputs visible alongside the source scan, which can help users learn the difference between image classification, segmentation, and saliency visualizations. The project also demonstrates how to connect a browser interface, an inference API, model packages, status reporting, and browser-generated summaries.

It is intended for education and experimentation, not for clinical review or patient care.

## Models and data

The active models were developed using the BRISC 2025 v3 dataset. The classifier and segmenter packages used by the demo are included in this repository. The public research figure and two aggregate evaluation reports are included. The full dataset, archived checkpoints and training records are excluded.

The corrected dataset manifest groups decoded-pixel-identical images to reduce train/test leakage. The reported residual Attention U-Net result is 84.08% mean Dice on the project's held-out BRISC test split; this is an internal dataset result, not external clinical validation. BRISC does not provide patient identifiers, so patient-independent separation cannot be confirmed. See the [model card](docs/MODEL_CARD.md) and [local evaluation notes](docs/LOCAL_BASELINE_RESULTS.md) for details and limitations.

## Privacy and limitations

- This is not a medical device and has not been clinically validated. Do not use it to diagnose, rule out, or guide treatment for a brain tumor.
- Classifier scores are uncalibrated model scores. Grad-CAM is an approximate visualization, not a tumor boundary or explanation of biological cause. Segmentation masks are experimental predictions, not measurements of tumor size or severity.
- When using the hosted app, uploaded scans are sent to its API for analysis. Use only public, de-identified sample images; do not upload patient scans or personal information.
- The app has no patient database or persistent case history. Members can opt in to keeping five labels and times in tab memory until refresh, sign-out or deletion. Admin sessions and activity counters are held in memory and reset when the service restarts.
- The models process 2D images only. NIfTI viewing is a browser-side preview and does not run 3D inference.

## Access and performance

Local analysis requires a signed-in account. Render uses restricted access by default. Set up [staff and member accounts](docs/STAFF.md) before deploying. Members can sign up, sign in, and delete their accounts. Only provisioned staff can run analysis in restricted mode. The browser sends the selected image for analysis after confirmation, using a generic filename. Images may contain identifying text or metadata. Use only public, de-identified samples. Clearing an image stops the browser waiting for a response. The server may finish processing an upload already received.

The administrator can view processing times, successful output counts, sign-in totals, active admin session counts, and available evaluation reports. The activity dashboard keeps no individual predictions or scan history. Admin sessions expire after 30 minutes. The hosted build disables evaluation reruns.

The default API accepts 2D uploads up to 10 MiB and 4,096,000 pixels. One analysis or inspection can run at a time. Each server process allows 20 requests per minute for each scan route and 12 admin login attempts per minute, shared across visitors. These routes require Content-Length. The browser's NIfTI preview has a separate 64 MiB file limit.

API changes for existing clients: scan inspection requires admin authentication. The member session start/end and server PDF routes have been retired. The admin activity endpoint returns totals only.

## Staff access and sample images

See [Staff setup and privacy](docs/STAFF.md) for authenticator setup, optional PostgreSQL accounts, researcher permissions, and audit retention. English and Hindi member guidance, dark mode, and opt-in session history are available in the viewer. Image checks flag low contrast and resolution, but cannot establish that an upload is an MRI.

The landing figure uses BRISC Dataset, [BRISC 2025 v3](https://doi.org/10.17632/c7dj4pwhcv.3), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), test image 00009. The display copy was converted to WebP. The binary overlay was generated by the packaged segmenter from the original image.

## More information

- [Model card and limitations](docs/MODEL_CARD.md)
- [Research review](docs/RESEARCH_REVIEW.md)
- [Render deployment](docs/GITHUB_RENDER_DEPLOYMENT.md)
- [Dataset and evaluation notes](docs/LOCAL_BASELINE_RESULTS.md)
