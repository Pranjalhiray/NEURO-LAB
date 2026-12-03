# NEURO/LAB — Brain MRI Research Workstation

NEURO/LAB is an educational research prototype for exploring how computer-vision models process 2D brain MRI images. It combines a scan viewer, separate image-classification and tumor-segmentation models, and an AI-assisted summary in one web application.

LIVE : https://neurolab-full.onrender.com

## What the project does

The workbench accepts 2D JPG, PNG, TIFF, and BMP images. For each submitted scan, it can:

- Predict one of four image categories: glioma, meningioma, pituitary, or no tumor.
- Produce a pixel-level segmentation mask and overlay for the displayed image.
- Show a Grad-CAM visualization of image regions that influenced the classifier's output.
- Compare the original image with model overlays, inspect the mask, and adjust the preview threshold.
- Generate a downloadable PDF summary when requested.

The classifier and segmenter are independent models. A classification category does not confirm a tumor boundary, and a segmentation mask does not establish tumor type. The administrator interface also provides model status, activity summaries, and evaluation pages. Evaluation reruns require the local dataset and manifest, which are not included in the hosted deployment.

## Technical stack

| Part | Technologies | Role |
|---|---|---|
| Web interface | React, TypeScript, Vite | Scan workbench, image overlays, patient and administrator views |
| API | Python, FastAPI, Uvicorn | Image inspection and analysis endpoints, health status, admin actions, and PDF reports |
| Image processing | Pillow, NumPy, NiBabel | 2D image handling and NIfTI inspection; the frontend also has a browser-side NIfTI volume preview |
| Classifier | MobileNetV3-Small, PyTorch, torchvision | Predicts one of the four configured image categories |
| Segmenter | Residual Attention U-Net, PyTorch | Predicts a binary region mask for a 2D image |
| Deployment | Docker, Render | Builds the frontend and serves it with the API from one web service and one origin |

The production Docker build compiles the React frontend, installs the CPU PyTorch runtime, and packages the active classifier and segmenter. FastAPI serves the built frontend and handles requests under `/api`. Locally, Vite and FastAPI can run as separate development servers.

## How it can help

NEURO/LAB provides a hands-on way for students, researchers, and developers to explore an end-to-end medical-image machine-learning workflow. It makes model outputs visible alongside the source scan, which can help users learn the difference between image classification, segmentation, and saliency visualizations. The project also demonstrates how to connect a browser interface, an inference API, model packages, status reporting, and downloadable summaries.

It is intended for education and experimentation, not for clinical review or patient care.

## Models and data

The active models were developed using the BRISC 2025 v3 dataset. The classifier and segmenter packages used by the demo are included in this repository. The dataset, archived checkpoints, training records, and evaluation reports are not included.

The corrected dataset manifest groups decoded-pixel-identical images to reduce train/test leakage. The reported residual Attention U-Net result is 84.08% mean Dice on the project's held-out BRISC test split; this is an internal dataset result, not external clinical validation. BRISC does not provide patient identifiers, so patient-independent separation cannot be confirmed. See the [model card](docs/MODEL_CARD.md) and [local evaluation notes](docs/LOCAL_BASELINE_RESULTS.md) for details and limitations.

## Privacy and limitations

- This is not a medical device and has not been clinically validated. Do not use it to diagnose, rule out, or guide treatment for a brain tumor.
- Classifier scores are uncalibrated model scores. Grad-CAM is an approximate visualization, not a tumor boundary or explanation of biological cause. Segmentation masks are experimental predictions, not measurements of tumor size or severity.
- When using the hosted app, uploaded scans are sent to its API for analysis. Use only public, de-identified sample images; do not upload patient scans or personal information.
- The app has no patient database or persistent case history. Admin sessions and activity counters are held in memory and reset when the service restarts.
- The models process 2D images only. NIfTI viewing is a browser-side preview and does not run 3D inference.

## More information

- [Model card and limitations](docs/MODEL_CARD.md)
- [Research review](docs/RESEARCH_REVIEW.md)
- [Render deployment](docs/GITHUB_RENDER_DEPLOYMENT.md)
- [Dataset and evaluation notes](docs/LOCAL_BASELINE_RESULTS.md)
