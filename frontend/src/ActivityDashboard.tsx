import { RefreshCw, ShieldCheck } from "lucide-react";
import type { AdminActivity } from "./api";

type Props = { activity: AdminActivity | null; loading: boolean; error: string; onRefresh: () => void };

export function ActivityDashboard({activity, loading, error, onRefresh}: Props) {
  const count = activity?.scans_analyzed ?? 0;
  return <section className="ops">
    <div><h1>Service activity</h1>
      <button className="secondary-button" disabled={loading} onClick={onRefresh}><RefreshCw size={16}/> Refresh</button></div>
    <p role="status">{error || (activity ? "Totals since " + new Date(activity.started_at).toLocaleString() : "Loading activity…")}</p>
    {activity && <>
      <dl>{[
        ["Analyses completed", count],
        ["Average processing time", count ? ((activity.processing_seconds ?? 0) / count).toFixed(2) + " s" : "—"],
        ["Classifications returned", activity.classification ?? 0],
        ["Masks returned", activity.segmentation ?? 0],
        ["Grad-CAM maps returned", activity.explanation ?? 0],
        ["Active admin sessions", activity.active_admin_sessions],
        ["Admin sign-ins", activity.admin_signins ?? 0],
        ["Failed sign-ins", activity.failed_signins ?? 0],
      ].map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
      <p><ShieldCheck size={17}/> Scan activity is summarized in memory. Restarting the service clears them. Individual images, predictions and visitor identities are excluded.</p>
      <h2>Staff access</h2>
      <p>{activity.mfa ? "Authenticator enabled" : "Password only · configure an authenticator"} · {activity.database ? "PostgreSQL · latest 20 attempts within 30 days" : "Session counters only"}</p>
      {activity.audit?.map((event,index) => <p key={index}>{new Date(event.at).toLocaleString()} · {event.staff ?? "Unknown account"} · {event.success ? "Signed in" : "Failed"}</p>)}
    </>}
  </section>;
}
