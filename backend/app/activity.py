"""Process-local operational totals. No individual events or scan data."""
from collections import Counter
from datetime import datetime, timezone
from threading import Lock


class ActivityLedger:
    def __init__(self):
        self.lock = Lock()
        self.started_at = datetime.now(timezone.utc).isoformat()
        self.counts = Counter()

    def increment(self, key):
        with self.lock:
            self.counts[key] += 1

    def record_analysis(self, result, seconds):
        with self.lock:
            self.counts["scans_analyzed"] += 1
            self.counts["processing_seconds"] += seconds
            for key in ("classification", "segmentation", "explanation"):
                self.counts[key] += int(result.get(key) is not None)

    def snapshot(self, active):
        with self.lock:
            return dict(self.counts, started_at=self.started_at, active_admin_sessions=active)


activity_ledger = ActivityLedger()
