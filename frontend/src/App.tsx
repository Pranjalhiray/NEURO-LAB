import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Brain, LogOut } from "lucide-react";
import { getAccess, userRequest, type Member, analyzeFile, getAdminActivity, getEvaluation, getHealth, loginAdmin, logoutAdmin, runEvaluation, type AdminActivity, type Analysis, type EvaluationSummary } from "./api";
import { Preferences, useLanguage } from "./Experience";
import { Landing } from "./Landing";
import { ScanViewer } from "./ScanViewer";
import { AnalysisPanel } from "./AnalysisPanel";
const EvaluationPage = lazy(() => import("./EvaluationPage").then(m => ({ default: m.EvaluationPage })));
const ActivityDashboard = lazy(() => import("./ActivityDashboard").then(m => ({ default: m.ActivityDashboard })));
import { PatientAccess } from "./PatientAccess";
import { readNifti, type Volume } from "./nifti";

type Page = "workbench" | "evaluation" | "activity";
type Role = "patient" | "admin";
const pageFromPath = (): Page => {
  const path = window.location.pathname.replace(/\/$/, "");
  return path === "/evaluation" ? "evaluation" : path === "/activity" ? "activity" : "workbench";
};

function AdminNavigation({ page, navigate, researcher }: { researcher: boolean; page: Page; navigate: (next: Page) => void }) {
  return <nav className="admin-nav" aria-label="Administrator workspace">
    <button className={page === "workbench" ? "active" : ""} onClick={() => navigate("workbench")}>MRI workbench</button>
    {!researcher && <button className={page === "activity" ? "active" : ""} onClick={() => navigate("activity")}>Activity</button>}
    <button className={page === "evaluation" ? "active" : ""} onClick={() => navigate("evaluation")}>Model evaluation</button>
  </nav>;
}

export default function App() {
  const [portal,setPortal] = useState<"home"|"member"|"staff"|"signup">(location.pathname === "/" ? "home" : "staff");
  const [collapsed,setCollapsed] = useState(false);
  const [access,setAccess] = useState<{restricted:boolean; accounts:boolean} | null>(null);
  const [accessError,setAccessError] = useState(false);
  useEffect(() => { getAccess().then(setAccess).catch(() => setAccessError(true)); }, []);
  const [member,setMember] = useState<Member | null>(null);
  const [saving,setSaving] = useState(false);
  const [researcher, setResearcher] = useState(false);
  const [remember, setRemember] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const { hindi, toggle } = useLanguage();
  const preferences = <Preferences hindi={hindi} toggle={toggle}/>;
  const [page, setPage] = useState<Page>(pageFromPath);
  const [role, setRole] = useState<Role | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const pending = useRef<AbortController | null>(null);
  const expiry = useRef<number>();
  const [apiState, setApiState] = useState<"checking" | "online" | "offline">("checking");
  const [evaluation, setEvaluation] = useState<EvaluationSummary | null>(null);
  const [evaluationError, setEvaluationError] = useState("");
  const [evaluationBusy, setEvaluationBusy] = useState(false);
  const [activity, setActivity] = useState<AdminActivity | null>(null);
  const [activityError, setActivityError] = useState("");
  const [activityBusy, setActivityBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [volume, setVolume] = useState<Volume | null>(null);
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const previewRequest = useRef(0);
  const isVolumeFile = Boolean(file && /\.nii(?:\.gz)?$/i.test(file.name));

  useEffect(() => {
    const onPopState = () => setPage(pageFromPath());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    getHealth().then(data => setApiState(data.models.every(m => m.status === "ready") ? "online" : "offline")).catch(() => setApiState("offline"));
  }, []);

  useEffect(() => {
    if (role !== "admin" || !adminToken || page !== "evaluation") { setEvaluation(null); return; }
    let active = true;
    getEvaluation(adminToken).then(data => { if (active) setEvaluation(data); }).catch((e) => {
      if (!active) return;
      setEvaluation(null);
      setEvaluationError(e instanceof Error ? e.message : "Evaluation status is unavailable.");
    });
    return () => { active = false; };
  }, [role, adminToken, page]);

  useEffect(() => {
    if (researcher || role !== "admin" || !adminToken || page !== "activity") return;
    let active = true;
    const refresh = async () => {
      try {
        const next = await getAdminActivity(adminToken);
        if (active) { setActivity(next); setActivityError(""); }
      } catch (e) {
        if (active) setActivityError(e instanceof Error ? e.message : "Admin activity is unavailable.");
      }
    };
    setActivityBusy(true);
    void refresh().finally(() => { if (active) setActivityBusy(false); });
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [role, adminToken, page, researcher]);

  useEffect(() => {
    if ((page !== "workbench" && role === "patient") || (page === "activity" && researcher)) {
      window.history.replaceState({}, "", "/");
      setPage("workbench");
    }
  }, [page, role, researcher]);

  const navigate = (next: Page) => {
    const path = next === "evaluation" ? "/evaluation" : next === "activity" ? "/activity" : "/";
    if (window.location.pathname !== path) window.history.pushState({}, "", path);
    setPage(next);
  };

  const clearScan = () => {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setFile(null);
    setVolume(null);
    setResult(null);
    setError("");
    setAccepted(false);
    previewRequest.current += 1;
    if (fileInput.current) fileInput.current.value = "";
  };

  const endSession = (deleted = false) => {
    if (member && !deleted) void userRequest("logout", {}, member.token).catch(() => undefined);
    setMember(null);
    setCollapsed(false);
    setHistory([]);
    setRemember(false);
    setResearcher(false);
    window.clearTimeout(expiry.current);
    setActivity(null);
    setEvaluation(null);
    setActivityError("");
    setEvaluationError("");
    if (role === "admin" && adminToken) void logoutAdmin(adminToken).catch(() => undefined);
    clearScan();
    setRole(null);
    setAdminToken(null);
    navigate("workbench");
  };

  useEffect(() => {
    if (!adminToken && !member) return;
    const expire = () => endSession();
    window.addEventListener("staff-expired", expire);
    return () => window.removeEventListener("staff-expired", expire);
  }, [adminToken,member]);

  async function deleteAccount() {
    if (!member || saving || !window.confirm("Permanently delete your account?")) return;
    setSaving(true);
    try { await userRequest("delete", {}, member.token); endSession(true); }
    catch { setError("Could not delete account. Please sign in again."); }
    finally { setSaving(false); }
  }

  const signInPatient = (account: Member) => {
    setMember(account ?? null);
    if (account) expiry.current = window.setTimeout(() => endSession(true), account.expires_in * 1000);
    setRole("patient");
    navigate("workbench");
  };

  const signInAdmin = async (username: string, password: string, code: string) => {
    const session = await loginAdmin(username, password, code);
    setResearcher(session.role === "researcher");
    expiry.current = window.setTimeout(() => {
      setResearcher(false);
      clearScan();
      setActivity(null);
      setEvaluation(null);
      setAdminToken(null);
      setRole(null);
      navigate("workbench");
    }, session.expires_in * 1000);
    setRole("admin");
    setAdminToken(session.access_token);
    navigate("workbench");
  };

  const pickFile = (next?: File) => {
    const request = ++previewRequest.current;
    setError("");
    setResult(null);
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setFile(null);
    setVolume(null);
    setAccepted(false);
    if (!next) return;
    const name = next.name.toLowerCase();
    const isNifti = /\.nii(?:\.gz)?$/.test(name);
    const isImage = /\.(png|jpe?g|bmp|tiff?)$/.test(name);
    if (!isImage && !(role === "admin" && isNifti)) {
      setError(role === "admin" ? "Choose a JPG, PNG, TIFF, BMP, or NIfTI MRI scan." : "Choose a 2D MRI image in JPG, PNG, TIFF, or BMP format.");
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    if (next.size > (isNifti ? 64 : 10) * 1024 * 1024) {
      setError(isNifti ? "Choose a volume under 64 MB." : "Choose an image under 10 MB.");
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    setFile(next);
    if (isNifti) {
      readNifti(next).then((nextVolume) => {
        if (previewRequest.current === request) setVolume(nextVolume);
      }).catch((e) => {
        if (previewRequest.current === request) setError(e instanceof Error ? e.message : "This volume could not be previewed.");
      });
    }
  };

  const run = async () => {
    if (!file || isVolumeFile || !accepted) return;
    setBusy(true);
    setCollapsed(false);
    setResult(null);
    setError("");
    const controller = new AbortController();
    pending.current = controller;
    const started = performance.now();
    const timeout = window.setTimeout(() => controller.abort(), 120000);
    try {
      const response = await analyzeFile(file, controller.signal, adminToken ?? member?.token);
      response.durationMs = performance.now() - started;
      if (pending.current === controller) {
        setResult(response);
        if (remember && role === "patient" && response.classification) {
          const label = response.classification.label.replace(/_/g, " ");
          setHistory(rows => [new Date().toLocaleTimeString() + " · " + label, ...rows].slice(0, 5));
        }
      }
    } catch (e) {
      if (pending.current === controller) setError(controller.signal.aborted ? "Analysis timed out. Please retry." : e instanceof TypeError
        ? "Connection lost. Check your network and try again."
        : e instanceof Error ? e.message : "The scan could not be reviewed.");
    } finally {
      window.clearTimeout(timeout);
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  };

  const rerunEvaluation = async () => {
    if (!adminToken) { setEvaluationError("Sign in with an administrator account to evaluate models."); return; }
    setEvaluationBusy(true);
    setEvaluationError("");
    try { setEvaluation(await runEvaluation(adminToken)); }
    catch (e) { setEvaluationError(e instanceof Error ? e.message : "Evaluation failed."); }
    finally { setEvaluationBusy(false); }
  };

  if (!role && portal === "home") return <Landing accounts={!!access?.accounts} open={(admin,signup)=>{setPortal(admin?"staff":signup?"signup":"member"); window.scrollTo(0,0);}}/>;
  if (!access) return <main className="entry">{accessError ? <button onClick={() => location.reload()}>Service unavailable · Retry</button> : <p role="status">Connecting to NEURO/LAB…</p>}</main>;
  if (!role) return <>{preferences}<PatientAccess signupMode={portal==="signup"} initialAdmin={portal==="staff"} back={()=>setPortal("home")} access={access} hindi={hindi} onPatientLogin={signInPatient} onAdminLogin={signInAdmin} /></>;

  if (page === "evaluation" && role === "admin") return <div className="app-shell evaluation-shell">
    <main className="main">
      <header className="topbar evaluation-topbar"><div className="evaluation-brand"><span className="brand-mark"><Brain size={19} /></span><strong>NEURO<span>/</span>LAB</strong><small>RESEARCHER / JUDGE VIEW</small></div><AdminNavigation researcher={researcher} page={page} navigate={navigate} /><button className="secondary-button" onClick={() => endSession()}><LogOut size={14} /> Sign out</button></header>
      <section className="page-wrap"><Suspense fallback={<p>Loading evaluation…</p>}><EvaluationPage researcher={researcher} evaluation={evaluation} loading={evaluationBusy} error={evaluationError} onRerun={rerunEvaluation} /></Suspense></section>
    </main>
  </div>;

  if (page === "activity" && role === "admin") return <div className="patient-app">
    <header className="patient-topbar">
      <div className="patient-brand"><span className="brand-mark"><Brain size={20} /></span><div><b>NEURO<span>/</span>LAB</b><small>ADMINISTRATOR SESSION</small></div></div>
      <div className="patient-topbar-right"><AdminNavigation researcher={researcher} page={page} navigate={navigate} /><span className={"patient-connection " + apiState}><i />{apiState === "online" ? "Models installed" : apiState === "offline" ? "Service unavailable" : "Connecting"}</span><button className="secondary-button" onClick={() => endSession()}><LogOut size={15} /> Sign out</button></div>
    </header>
    <main className="admin-activity-main"><Suspense fallback={<p>Loading activity…</p>}><ActivityDashboard activity={activity} loading={activityBusy} error={activityError} onRefresh={() => {
      if (!adminToken) return;
      setActivityBusy(true);
      getAdminActivity(adminToken).then((next) => { setActivity(next); setActivityError(""); }).catch((e) => setActivityError(e instanceof Error ? e.message : "Admin activity is unavailable.")).finally(() => setActivityBusy(false));
    }} /></Suspense></main>
  </div>;

  return <div className="patient-app">
    <header className="patient-topbar">
      <div className="patient-brand"><span className="brand-mark"><Brain size={20} /></span><div><b>NEURO<span>/</span>LAB</b><small>{role === "admin" ? (researcher ? "RESEARCHER SESSION" : "ADMINISTRATOR SESSION") : member?.username}</small></div></div>
      <div className="patient-topbar-right">{role === "admin" && <AdminNavigation researcher={researcher} page={page} navigate={navigate} />}<span className={"patient-connection " + apiState}><i />{apiState === "online" ? "Models installed" : apiState === "offline" ? "Service unavailable" : "Connecting"}</span><button className="secondary-button" onClick={() => endSession()}><LogOut size={15} /> Sign out</button></div>
    </header>
    <main className={"imaging"+(collapsed?" focused":"")}>
      <aside className="rail">
        <h1>Imaging workspace</h1>
        <button onClick={clearScan}>New analysis</button>
        <button onClick={()=>fileInput.current?.click()} disabled={busy}>{file?"Replace scan":"Open MRI"}</button>
        <p>JPG · PNG · TIFF · BMP<br/>10 MiB · 4.096 MP max</p>
        {role==="admin" && <p>NIfTI · local preview only<br/>64 MiB max</p>}
        <button aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}>{collapsed?"Show findings":"Hide findings"}</button>
        {preferences}
        {role==="patient" && <details><summary>Session history</summary>
          <label><input type="checkbox" disabled={busy} checked={remember} onChange={e=>{setRemember(e.target.checked);setHistory([]);}}/> Remember five labels in this tab</label>
          <p>Uncheck or sign out to clear.</p>{history.map((row,i)=><p key={i}>{row}</p>)}</details>}
        {member && <details><summary>Account</summary><button disabled={saving} onClick={deleteAccount}>Delete account</button></details>}
      </aside>
      <ScanViewer key={previewRequest.current} file={file} volume={volume} result={result} busy={busy} fileInput={fileInput} onPick={pickFile} onClear={clearScan} patientMode={role==="patient"} />
      <div className="findings">{access.restricted && !adminToken ? <section><h2>Local preview</h2><p>Analysis requires an authorized staff account. Your image stays in this browser.</p>{error && <p role="alert">{error}</p>}</section> : isVolumeFile ? <section><h2>Volume preview</h2><p>Local voxel view only. Anatomical orientation is unverified. Analysis supports 2D images.</p>{error && <p role="alert">{error}</p>}</section> :
      <AnalysisPanel hindi={hindi} result={result} error={error} busy={busy} hasFile={Boolean(file)} accepted={accepted} onAccept={setAccepted} onRun={run}/>}</div>
    </main>
  </div>;
}
