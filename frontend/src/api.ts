export type ModelStatus = {
  task: "classifier" | "segmenter" | string;
  status: "ready" | "missing" | "invalid" | "runtime_unavailable" | string;
  model_name?: string | null;
  detail: string;
  weights_size_bytes?: number | null;
};

export type ScanInfo = {
  filename: string;
  input_type: string;
  width?: number | null;
  height?: number | null;
  slices?: number | null;
  modality?: string | null;
  note: string;
};

export type Segmentation = {
  mask_png_base64: string;
  mask_overlay_png_base64?: string;
  probability_png_base64?: string;
  threshold: number;
  positive_pixels: number;
  image_pixels: number;
  coverage_percent: number;
  bounding_box: null | { x_min: number; y_min: number; x_max: number; y_max: number };
  model_name: string;
  checkpoint: string;
  mask_semantics: string;
};

export type Explanation = {
  method: string;
  target_class: string;
  target_score: number;
  heatmap_png_base64: string;
  region_bbox: null | { x_min: number; y_min: number; x_max: number; y_max: number };
  region_threshold: number;
  peak_activation: number;
  supporting_evidence: string;
  segmentation_overlap_iou?: number;
  segmentation_overlap_pixels?: number;
  segmentation_overlap_note?: string;
};

export type Analysis = {
  scan: ScanInfo;
  classification: null | {
    label: string;
    scores: Record<string, number>;
    score_semantics: string;
    score_margin: number | null;
    model_name: string;
    checkpoint: string;
  };
  segmentation: Segmentation | null;
  explanation: Explanation | null;
  source_png_base64: string | null;
  models: ModelStatus[];
  warnings: string[];
  durationMs?: number;
  research_use_only: boolean;
};

export type EvaluationReport = {
  task: "classifier" | "segmenter" | string;
  model_name?: string;
  package_sha256?: Record<string, string>;
  architecture?: string;
  split: string;
  dataset?: { id?: string; manifest?: string; test_rows?: number };
  created_utc: string;
  metrics: Record<string, any>;
  limitations?: string[];
};

export type EvaluationSummary = {
  available: boolean;
  detail: string;
  metrics?: Record<string, EvaluationReport> | null;
};

export type AdminSession = { role: "admin" | "researcher"; access_token: string; expires_in: number };
export type AdminActivity = {
  audit: {at: string; staff: string | null; success: boolean}[];
  database: boolean;
  mfa: boolean;
  started_at: string;
  active_admin_sessions: number;
  admin_signins?: number;
  failed_signins?: number;
  scans_analyzed?: number;
  processing_seconds?: number;
  classification?: number;
  segmentation?: number;
  explanation?: number;
};

export const IS_HOSTED_DEMO = import.meta.env.VITE_PUBLIC_DEMO === "true";
const API = (import.meta.env.VITE_API_BASE_URL || (import.meta.env.PROD
  ? "/api"
  : "http://127.0.0.1:8000/api")).trim().replace(/\/+$/, "");

async function readJson<T>(response: Response, fallback: string): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!data) throw new Error(fallback);
  if (response.status === 401 && response.url && !response.url.includes("/auth/admin/")) window.dispatchEvent(new Event("staff-expired"));
  if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : fallback);
  return data as T;
}

export async function getHealth() {
  return readJson<{ status: string; version: string; models: ModelStatus[] }>(
    await fetch(API + "/health"), "API did not respond.",
  );
}

export async function loginAdmin(username: string, password: string, code: string) {
  return readJson<AdminSession>(await fetch(API + "/auth/admin/login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, code }),
  }), "Admin sign-in failed.");
}

export async function logoutAdmin(token: string) {
  await readJson<{ ok: boolean }>(await fetch(API + "/auth/admin/logout", {
    method: "POST", headers: { Authorization: `Bearer ${token}` },
  }), "Could not end the administrator session.");
}

export async function getAdminActivity(token: string) {
  return readJson<AdminActivity>(await fetch(API + "/admin/activity", { headers: { Authorization: `Bearer ${token}` } }), "Admin activity is unavailable.");
}

export async function getEvaluation(token: string) {
  return readJson<EvaluationSummary>(await fetch(API + "/evaluation", { headers: { Authorization: `Bearer ${token}` } }), "Evaluation status is unavailable.");
}

export async function runEvaluation(token: string) {
  return readJson<EvaluationSummary>(await fetch(API + "/evaluation/run", { method: "POST", headers: { Authorization: `Bearer ${token}` } }), "Could not rerun evaluation.");
}

export async function getAccess() {
  return readJson<{restricted: boolean; accounts: boolean}>(await fetch(API + "/access"), "Access settings unavailable.");
}

export async function analyzeFile(file: File, signal: AbortSignal, token?: string | null): Promise<Analysis> {
  const data = new FormData();
  data.append("file", file, "sample." + file.name.split(".").pop());
  return readJson<Analysis>(await fetch(API + "/analyze", { method: "POST", body: data, signal, headers: token ? { Authorization: "Bearer " + token } : {} }), "Could not process this scan.");
}

export function downloadEvaluation(records: EvaluationSummary) {
  const blob = new Blob([JSON.stringify(records, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "neurolab-held-out-evaluation.json";
  link.click();
  URL.revokeObjectURL(url);
}

export type Member = {username: string; token: string; expires_in: number};
export async function userRequest<T>(route: string, body: object, token?: string) {
  const response = await fetch(API + "/user/" + route, {
    method: "POST", headers: {"Content-Type":"application/json", ...(token ? {Authorization: "Bearer " + token} : {})},
    body: JSON.stringify(body),
  });
  return readJson<T>(response, "Account request failed. Check the details and try again.");
}
