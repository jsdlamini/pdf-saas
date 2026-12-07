"use client";

import { SignInButton, useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { showToast } from "@/app/components/toast";

type AnalyticsData = {
  totalPageviews: number;
  uniqueVisitors: number;
  tools: Array<{ tool: string; count: string }>;
  daily: Array<{ date: string; count: string }>;
  dailyVisitors?: Array<{ date: string; count: string }>;
  referrers: Array<{ referrer: string; count: string }>;
  countries: Array<{ country: string; count: string }>;
  cities: Array<{ city: string; country: string; count: string }>;
  events?: Array<{ event: string; count: string }>;
  recentEvents?: Array<{ event: string; detail: string | null; user_id: string | null; ip_hash: string | null; country?: string | null; duration_ms?: number | null; created_at: string; name?: string }>;
  homePageviews?: number;
  topPaths?: Array<{ path: string; count: string }>;
  returningVisitors?: number;
  weekOverWeek?: { current: number; previous: number };
  hourly?: Array<{ hour: number; count: string }>;
  funnel?: { home: number; tools: number; actions: number };
  retention?: Array<{ week: string; visitors: number; returned: number }>;
  liveUsers?: Array<{ user_id: string; last_seen: string; name?: string }>;
  countryEvents?: Array<{ user_id: string | null; ip_hash: string | null; event: string; detail: string | null; tool: string | null; path: string | null; city: string | null; created_at: string; name?: string }>;
};

export default function DashboardPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(15);
  const [tab, setTab] = useState<"reporting" | "users" | "settings">("reporting");
  const [countryDrill, setCountryDrill] = useState<{ country: string; events: AnalyticsData["countryEvents"] } | null>(null);
  const [countryLoading, setCountryLoading] = useState(false);

  async function viewCountry(country: string) {
    setCountryDrill({ country, events: [] });
    setCountryLoading(true);
    try {
      const r = await fetch(`/api/analytics-data?country=${encodeURIComponent(country)}`);
      const d = await r.json();
      setCountryDrill({ country, events: d.countryEvents || [] });
    } catch {
      setCountryDrill({ country, events: [] });
    } finally {
      setCountryLoading(false);
    }
  }

  useEffect(() => {
    if (!isSignedIn) { setLoading(false); return; }
    setLoading(true);
    fetch(`/api/analytics-data?days=${days}`)
      .then((r) => {
        if (!r.ok) throw new Error(r.status === 403 ? "Access denied" : "Failed");
        return r.json();
      })
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [isSignedIn, days]);

  // Poll live users every 15s so the "online now" card updates in real time.
  useEffect(() => {
    if (!isSignedIn) return;
    let cancelled = false;
    const poll = () => {
      fetch("/api/analytics-data?live=1")
        .then((r) => r.json())
        .then((d) => {
          if (cancelled || !d.liveUsers) return;
          setData((cur) => (cur ? { ...cur, liveUsers: d.liveUsers } : cur));
        })
        .catch(() => { /* best-effort */ });
    };
    poll();
    const id = setInterval(poll, 15000);
    return () => { cancelled = true; clearInterval(id); };
  }, [isSignedIn]);

  if (!isLoaded || loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan-200 border-t-cyan-600" />
          <p className="text-sm text-slate-500">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-20 text-center">
        <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-cyan-900 p-12 shadow-2xl">
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10 ">
            <svg viewBox="0 0 24 24" className="h-8 w-8 text-cyan-400" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
          </div>
          <h1 className="mt-6 font-display text-3xl font-bold text-white">Analytics Dashboard</h1>
          <p className="mt-3 text-slate-300">Sign in with an authorized account to access.</p>
          <div className="mt-8">
            <span className="inline-flex rounded-full bg-gradient-to-r from-cyan-400 to-sky-500 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-cyan-500/30 transition hover:shadow-xl hover:shadow-cyan-500/40">
              <SignInButton mode="modal">Sign in to dashboard</SignInButton>
            </span>
          </div>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-20 text-center">
        <div className="rounded-3xl border border-rose-200 bg-rose-50 p-12">
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-100">
            <svg viewBox="0 0 24 24" className="h-8 w-8 text-rose-500" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 8v4M12 16h.01" strokeLinecap="round" />
            </svg>
          </div>
          <h1 className="mt-6 font-display text-2xl font-bold text-slate-950">Access Denied</h1>
          <p className="mt-2 text-slate-600">Your account is not authorized to view this dashboard.</p>
        </div>
      </main>
    );
  }

  if (!data) return null;

  const maxDaily = Math.max(...data.daily.map((d) => parseInt(d.count)), 1);
  const maxTool = Math.max(...data.tools.map((t) => parseInt(t.count)), 1);

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50">
      {/* Hero header */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-cyan-900 pb-16 pt-10">
        <div className="mx-auto max-w-5xl px-6 md:px-10">
          <div className="flex items-center gap-3">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 ">
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-cyan-400" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-white">WiserFiles Analytics</h1>
              <p className="text-sm text-slate-400">Last 15 days</p>
            </div>
          </div>
        </div>
      </div>

      {/* Tab navigation */}
      <div className="relative z-20 mx-auto max-w-5xl px-6 md:px-10 pt-6">
        <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          {(["reporting", "users", "settings"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`flex-1 rounded-lg px-4 py-2 text-sm font-semibold capitalize transition ${tab === t ? "bg-cyan-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"}`}
            >
              {t === "users" ? "Users & Roles" : t === "settings" ? "Settings" : "Reporting"}
            </button>
          ))}
        </div>
      </div>

      {tab === "reporting" && (
      <>
      {/* KPI cards — below the tab bar */}
      <div className="mx-auto max-w-5xl px-6 md:px-10 mt-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="group rounded-2xl border border-slate-200/60 bg-white  p-5 shadow-lg shadow-slate-200/50 transition hover:shadow-xl hover:-translate-y-0.5">
            <div className="flex items-center gap-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-100 to-sky-100">
                <svg viewBox="0 0 20 20" className="h-5 w-5 text-cyan-600" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM10 6v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">Pageviews</p>
                <p className="font-display text-2xl font-bold text-slate-950">{data.totalPageviews.toLocaleString()}</p>
              </div>
            </div>
          </div>
          <div className="group rounded-2xl border border-slate-200/60 bg-white  p-5 shadow-lg shadow-slate-200/50 transition hover:shadow-xl hover:-translate-y-0.5">
            <div className="flex items-center gap-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-100 to-pink-100">
                <svg viewBox="0 0 20 20" className="h-5 w-5 text-purple-600" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M10 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
                  <path d="M2 18c0-3.3 3.6-6 8-6s8 2.7 8 6" strokeLinecap="round" />
                </svg>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">Visitors</p>
                <p className="font-display text-2xl font-bold text-slate-950">{data.uniqueVisitors.toLocaleString()}</p>
              </div>
            </div>
          </div>
          <div className="group rounded-2xl border border-slate-200/60 bg-white  p-5 shadow-lg shadow-slate-200/50 transition hover:shadow-xl hover:-translate-y-0.5">
            <div className="flex items-center gap-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-100 to-teal-100">
                <svg viewBox="0 0 20 20" className="h-5 w-5 text-emerald-600" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M14 2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V6l-4-4z" />
                  <path d="M14 2v4h4M8 13h4M8 9h2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">Tools</p>
                <p className="font-display text-2xl font-bold text-slate-950">{data.tools.length}</p>
              </div>
            </div>
          </div>
          <div className="group rounded-2xl border border-slate-200/60 bg-white  p-5 shadow-lg shadow-slate-200/50 transition hover:shadow-xl hover:-translate-y-0.5">
            <div className="flex items-center gap-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-100 to-orange-100">
                <svg viewBox="0 0 20 20" className="h-5 w-5 text-amber-600" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M9 5H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                  <rect x="9" y="2" width="4" height="4" rx="1" />
                  <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">Referrers</p>
                <p className="font-display text-2xl font-bold text-slate-950">{data.referrers.length}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Live now */}
      {(data.liveUsers && data.liveUsers.length > 0) ? (
        <div className="mx-auto max-w-5xl px-6 md:px-10">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              <h2 className="text-sm font-semibold text-emerald-900">{data.liveUsers.length} user{data.liveUsers.length !== 1 ? "s" : ""} online now</h2>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {data.liveUsers.map((u) => (
                <span key={u.user_id} className="rounded-full bg-white px-3 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">{u.name || u.user_id.slice(0, 12)}</span>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Charts section */}
      <div className="mx-auto max-w-5xl px-6 md:px-10 py-6 space-y-6">
        {/* Daily chart */}
        <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Daily Pageviews</h2>
              <p className="text-xs text-slate-500 mt-0.5">Last {days} days</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-lg border border-slate-200 p-0.5">
                {[15, 30, 90].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${days === d ? "bg-cyan-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
              <a
                href={`/api/analytics-data?format=csv&days=${days}`}
                download
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Download CSV
              </a>
              <span className="rounded-full bg-cyan-100 px-2.5 py-0.5 text-[10px] font-bold text-cyan-800">
                {data.daily.reduce((sum, d) => sum + parseInt(d.count), 0).toLocaleString()} total
              </span>
            </div>
          </div>
          <div className="relative flex items-end gap-1 h-44 border-b border-slate-100">
            {data.daily.length === 0 ? (
              <div className="flex w-full items-center justify-center h-full text-sm text-slate-400">
                No data yet — activity will appear here as visitors arrive
              </div>
            ) : (
              (() => {
                const sorted = [...data.daily].sort((a, b) => (a.date || "").toString().localeCompare((b.date || "").toString()));
                const max = Math.max(...sorted.map((d) => Number(d.count) || 0), 1);
                const barCount = sorted.length;
                const barWidth = barCount > 0 ? Math.max(8, Math.floor(100 / barCount) - 1) : 8;
                return sorted.slice(0, 30).map((d, i) => {
                  const count = Number(d.count) || 0;
                  const dateLabel = (d.date || "").toString().slice(0, 10);
                  const heightPx = Math.max(4, Math.round((count / max) * 156));
                  return (
                    <div key={dateLabel || i} className="group relative flex flex-col justify-end items-center"
                      style={{ width: `${barWidth}%`, minWidth: 8 }}>
                      <div
                        className="w-full rounded-md transition-all duration-300 cursor-pointer group-hover:brightness-110"
                        style={{
                          height: `${heightPx}px`,
                          minWidth: 8,
                          background: "linear-gradient(to top, #06b6d4, #38bdf8)",
                          boxShadow: "0 0 0 1px rgba(6, 182, 212, 0.08), 0 2px 6px rgba(6, 182, 212, 0.12)",
                        }}
                      />
                      {/* Hover tooltip */}
                      <div className="absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 -translate-y-1 opacity-0 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 pointer-events-none">
                        <div className="flex flex-col items-center whitespace-nowrap rounded-lg bg-slate-900/95 px-3 py-1.5 shadow-xl ring-1 ring-white/10">
                          <span className="text-[11px] font-bold text-white tabular-nums">{count.toLocaleString()} views</span>
                          <span className="text-[9px] font-medium uppercase tracking-wide text-cyan-300/90">{dateLabel}</span>
                        </div>
                        <div className="mx-auto h-1.5 w-1.5 rotate-45 bg-slate-900/95 -mt-0.5" />
                      </div>
                    </div>
                  );
                });
              })()
            )}
          </div>
          <div className="mt-8 flex justify-between text-[10px] text-slate-400">
            <span>{(data.daily[data.daily.length - 1]?.date || "").toString().slice(0, 10)}</span>
            <span>{(data.daily[0]?.date || "").toString().slice(0, 10)}</span>
          </div>
        </div>

        {/* More analytics */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Engagement</h2>
            <p className="text-xs text-slate-500 mt-0.5">Repeat visits and week-over-week momentum</p>
            <div className="mt-4 grid grid-cols-2 gap-4">
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Returning visitors</p>
                <p className="mt-1 text-2xl font-bold text-slate-800">{data.returningVisitors?.toLocaleString() ?? "—"}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">7-day pageviews</p>
                <p className="mt-1 text-2xl font-bold text-slate-800">{data.weekOverWeek?.current?.toLocaleString() ?? "—"}</p>
                {(() => {
                  const prev = data.weekOverWeek?.previous ?? 0;
                  const cur = data.weekOverWeek?.current ?? 0;
                  const pct = prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;
                  return pct == null ? null : (
                    <p className={`text-xs font-semibold ${pct >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                      {pct >= 0 ? "▲" : "▼"} {Math.abs(pct)}% vs prior 7 days
                    </p>
                  );
                })()}
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">Top Pages</h2>
            <p className="text-xs text-slate-500 mt-0.5">Most visited routes</p>
            <div className="mt-4 space-y-2">
              {(data.topPaths && data.topPaths.length > 0)
                ? data.topPaths.map((p) => (
                    <div key={p.path} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                      <span className="truncate font-mono text-xs text-slate-700">{p.path}</span>
                      <span className="text-xs font-semibold text-slate-500">{p.count}</span>
                    </div>
                  ))
                : <p className="text-sm text-slate-400">No page data yet.</p>}
            </div>
          </div>
        </div>

        {/* Peak hours */}
        <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">Peak Hours</h2>
            <p className="text-xs text-slate-500 mt-0.5">Pageviews by hour of day (last {days} days)</p>
          </div>
          {(() => {
            const hours = data.hourly ?? [];
            const max = Math.max(...hours.map((h) => Number(h.count) || 0), 1);
            const byHour = new Map(hours.map((h) => [h.hour, Number(h.count) || 0]));
            return (
              <div className="flex items-end gap-1 h-36">
                {Array.from({ length: 24 }, (_, hour) => {
                  const count = byHour.get(hour) || 0;
                  const height = Math.max(4, Math.round((count / max) * 128));
                  return (
                    <div key={hour} className="group relative flex flex-1 flex-col items-center justify-end">
                      <div className="w-full rounded-t bg-gradient-to-t from-cyan-500 to-sky-400" style={{ height: `${height}px` }} />
                      <span className="mt-1 text-[9px] text-slate-400">{hour % 6 === 0 ? `${hour}h` : ""}</span>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* Conversion funnel */}
        <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Conversion Funnel</h2>
          <p className="text-xs text-slate-500 mt-0.5">Home → tool → completed action</p>
          <div className="mt-4 space-y-3">
            {(() => {
              const f = data.funnel ?? { home: 0, tools: 0, actions: 0 };
              const steps = [
                { label: "Visited home", value: f.home, color: "#f59e0b" },
                { label: "Used a tool", value: f.tools, color: "#06b6d4" },
                { label: "Completed an action", value: f.actions, color: "#10b981" },
              ];
              const max = Math.max(...steps.map((s) => s.value), 1);
              return steps.map((s) => (
                <div key={s.label}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-700">{s.label}</span>
                    <span className="text-slate-500">{s.value.toLocaleString()}</span>
                  </div>
                  <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-slate-100">
                    <div style={{ width: `${(s.value / max) * 100}%`, background: s.color }} className="h-full rounded-full" />
                  </div>
                </div>
              ));
            })()}
          </div>
        </div>

        {/* Weekly retention */}
        <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Weekly Retention</h2>
          <p className="text-xs text-slate-500 mt-0.5">Visitors who returned the following week</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Week of</th>
                  <th className="py-2 pr-3 font-semibold">Visitors</th>
                  <th className="py-2 pr-3 font-semibold">Returned next week</th>
                  <th className="py-2 font-semibold">Retention</th>
                </tr>
              </thead>
              <tbody>
                {(data.retention ?? []).map((r) => {
                  const pct = r.visitors > 0 ? Math.round((r.returned / r.visitors) * 100) : 0;
                  return (
                    <tr key={r.week} className="border-b border-slate-100">
                      <td className="py-2 pr-3 text-slate-700">{r.week}</td>
                      <td className="py-2 pr-3 text-slate-700">{r.visitors}</td>
                      <td className="py-2 pr-3 text-slate-700">{r.returned}</td>
                      <td className="py-2">
                        <span className="inline-flex items-center gap-1.5">
                          <div className="h-1.5 w-20 rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
                          <span className="text-xs font-semibold text-slate-600">{pct}%</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Traffic distribution */}
        <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Traffic Distribution</h2>
              <p className="text-xs text-slate-500 mt-0.5">Where visitors land — homepage vs. tools vs. research studio</p>
            </div>
          </div>
          {(() => {
            const home = data.homePageviews ?? 0;
            const studio = parseInt(data.tools.find((t) => t.tool === "research-studio")?.count || "0", 10);
            const toolsTotal = data.tools.filter((t) => t.tool !== "research-studio").reduce((sum, t) => sum + parseInt(t.count, 10), 0);
            const total = Math.max(home + studio + toolsTotal, 1);
            const segments = [
              { label: "Homepage", value: home, color: "#f59e0b" },
              { label: "Research Studio", value: studio, color: "#06b6d4" },
              { label: "PDF Tools", value: toolsTotal, color: "#818cf8" },
            ];
            return (
              <div className="space-y-4">
                <div className="flex h-8 w-full overflow-hidden rounded-full ring-1 ring-inset ring-slate-200/70">
                  {segments.map((s) => (
                    <div
                      key={s.label}
                      style={{ width: `${(s.value / total) * 100}%`, background: s.color }}
                      title={`${s.label}: ${s.value.toLocaleString()}`}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {segments.map((s) => (
                    <div key={s.label} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{s.label}</span>
                      </div>
                      <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">{s.value.toLocaleString()}</div>
                      <div className="text-[11px] text-slate-400">{Math.round((s.value / total) * 100)}% of visits</div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Tools + Referrers grid */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Top tools */}
          <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 mb-4">Top Tools</h2>
            <div className="space-y-3">
              {data.tools.slice(0, 10).map((t, i) => (
                <div key={t.tool} className="flex items-center gap-3 group">
                  <span className="w-5 text-right text-[11px] font-bold text-slate-400">#{i + 1}</span>
                  <span className="w-36 truncate text-sm font-medium text-slate-700 group-hover:text-cyan-700">{t.tool}</span>
                  <div className="flex-1 h-6 rounded-full bg-slate-100/80 ring-1 ring-inset ring-slate-200/60 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${(parseInt(t.count) / maxTool) * 100}%`,
                        background: `linear-gradient(to right, #06b6d4, #38bdf8)`,
                        boxShadow: "0 1px 3px rgba(6, 182, 212, 0.25)",
                      }}
                    />
                  </div>
                  <span className="w-10 text-right text-xs font-semibold text-slate-600 tabular-nums">{t.count}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Top referrers */}
          <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 mb-4">Top Referrers</h2>
            {data.referrers.length > 0 ? (
              <div className="space-y-2">
                {data.referrers.map((r, i) => {
                  const host = (() => {
                    try { return new URL(r.referrer).hostname; } catch { return r.referrer; }
                  })();
                  const maxRef = Math.max(...data.referrers.map((x) => parseInt(x.count)), 1);
                  return (
                    <div key={r.referrer} className="flex items-center gap-3 group">
                      <span className="w-5 text-right text-[11px] font-bold text-slate-400">#{i + 1}</span>
                      <span className="flex-1 truncate text-sm text-slate-600 group-hover:text-cyan-700">{host}</span>
                      <span className="text-xs font-semibold text-slate-500">{r.count}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-10 text-slate-400">
                <svg viewBox="0 0 24 24" className="h-8 w-8 mb-2 opacity-50" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                </svg>
                <p className="text-sm">No external referrers yet</p>
              </div>
            )}
          </div>
        </div>

        {/* Geo distribution */}
        <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 mb-4">Visitors by Country</h2>
          {data.countries && data.countries.length > 0 ? (
            <div className="space-y-1">
              {data.countries.slice(0, 15).map((c) => {
                const maxCountry = Math.max(...data.countries.map((x) => parseInt(x.count)), 1);
                const flag = { 'South Africa': '🇿🇦', 'United States': '🇺🇸', 'United Kingdom': '🇬🇧', 'Germany': '🇩🇪', 'France': '🇫🇷', 'India': '🇮🇳', 'Canada': '🇨🇦', 'Australia': '🇦🇺', 'Nigeria': '🇳🇬', 'Kenya': '🇰🇪', 'Botswana': '🇧🇼', 'Zimbabwe': '🇿🇼', 'Namibia': '🇳🇦', 'Mozambique': '🇲🇿', 'Lesotho': '🇱🇸', 'Malawi': '🇲🇼', 'Zambia': '🇿🇲', 'Tanzania': '🇹🇿', 'Ghana': '🇬🇭' }[c.country] || '🌍';
                return (
                  <button key={c.country} type="button" onClick={() => void viewCountry(c.country)} className="group flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-50" title="See who did what">
                    <span className="text-lg">{flag}</span>
                    <span className="w-36 truncate text-sm font-medium text-slate-700 group-hover:text-cyan-700">{c.country}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-sky-400" style={{ width: `${(parseInt(c.count) / maxCountry) * 100}%` }} />
                    </div>
                    <span className="w-12 text-right text-xs font-semibold text-slate-500">{c.count}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-10 text-slate-400">
              <p className="text-sm">No geo data collected yet</p>
            </div>
          )}
        </div>
      </div>

        {/* User Activity */}
        <UserActivity data={data} />
        {/* Top active users (non-students) */}
        <ActiveUsers />
        {/* LaTeX usage */}
        <LatexUsage />
        {/* Feedback */}
        <Feedback />
        {/* Group switch log */}
        <GroupSwitchLog />
        {/* Multi-join flags */}
        <MultiJoinFlags />
      </>
      )}

      {tab === "users" && (
        <div className="mx-auto max-w-5xl px-6 md:px-10 py-6 space-y-6">
          {/* User Management */}
          <UserManagement />
        </div>
      )}

      {tab === "settings" && (
        <div className="mx-auto max-w-5xl px-6 md:px-10 py-6 space-y-6">
          {/* Studio Button Visibility */}
          <ButtonVisibilitySettings />

          {/* Student Marks Visibility */}
          <StudentMarksVisibilitySettings />

          {/* Assessment Editing Windows */}
          <AssessmentWindowsSettings />

          {/* Lecturer Email Domains */}
          <LecturerEmailDomainsSettings />

          {/* AI Quota Settings */}
          <AiQuotaSettings />

          {/* Marketing Snippets */}
          <MarketingSection />
        </div>
      )}

      {countryDrill ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={() => setCountryDrill(null)}>
          <div className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Activity from {countryDrill.country}</h3>
              <button type="button" onClick={() => setCountryDrill(null)} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>
            {countryLoading ? (
              <p className="text-sm text-slate-500 mt-3">Loading…</p>
            ) : countryDrill.events && countryDrill.events.length > 0 ? (
              <div className="mt-4 space-y-1">
                {countryDrill.events.map((e, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded bg-slate-50 px-3 py-2 text-sm">
                    <span className="font-medium text-slate-800">{e.event}</span>
                    <span className="flex-1 min-w-[160px] text-slate-500">{e.detail || e.path || e.tool || "—"}</span>
                    <span className="text-slate-700">{e.name || (e.ip_hash ? `anon · ${e.ip_hash.slice(0, 8)}` : "Guest")}</span>
                    <span className="text-xs text-slate-400">{new Date(e.created_at).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-400 mt-3">No activity recorded for this country.</p>
            )}
          </div>
        </div>
      ) : null}
    </main>
  );
}

type UserMetrics = {
  userId: string;
  country: string | null;
  city: string | null;
  pageviews: number;
  totalEvents: number;
  firstSeen: string | null;
  lastSeen: string | null;
  tools: Array<{ tool: string; count: number; last_used: string | null }>;
  daily: Array<{ date: string; count: number }>;
  referrers: Array<{ referrer: string; count: number }>;
  recent: Array<{
    event: string;
    tool: string | null;
    path: string | null;
    detail: string | null;
    country: string | null;
    city: string | null;
    created_at: string;
  }>;
};

function UserManagement() {
  const [users, setUsers] = useState<Array<{ user_id: string; email: string; role: string; created_at: string }>>([]);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<{ user_id: string; email: string } | null>(null);
  const [metrics, setMetrics] = useState<UserMetrics | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metricsError, setMetricsError] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [sortField, setSortField] = useState<"email" | "role" | "created_at">("email");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const PER_PAGE = 15;

  useEffect(() => {
    fetch("/api/admin-users")
      .then((r) => r.json())
      .then((d) => setUsers(d.users || []))
      .catch(() => { /* deliberately silent: best-effort */ })
      .finally(() => setLoaded(true));
  }, []);

  async function setRole(userId: string, role: string) {
    const r = await fetch("/api/admin-users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, role }),
    });
    if (r.ok) {
      setUsers((prev) =>
        prev.map((u) => (u.user_id === userId ? { ...u, role } : u))
      );
    }
  }

  async function viewMetrics(userId: string, email: string) {
    setSelected({ user_id: userId, email });
    setMetrics(null);
    setMetricsError("");
    setMetricsLoading(true);
    try {
      const r = await fetch(`/api/admin-user-metrics?userId=${encodeURIComponent(userId)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not load metrics.");
      setMetrics(d.metrics);
    } catch (e) {
      setMetricsError(e instanceof Error ? e.message : "Could not load metrics.");
    } finally {
      setMetricsLoading(false);
    }
  }

  function closeMetrics() {
    setSelected(null);
    setMetrics(null);
    setMetricsError("");
  }

  function toggleSort(field: "email" | "role" | "created_at") {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
    setPage(1);
  }

  const filtered = users
    .filter((u) => {
      const q = search.trim().toLowerCase();
      const matchQ = !q || u.email.toLowerCase().includes(q);
      const matchRole = !roleFilter || u.role === roleFilter;
      return matchQ && matchRole;
    })
    .sort((a, b) => {
      const av = String(a[sortField] ?? "");
      const bv = String(b[sortField] ?? "");
      const cmp = av.localeCompare(bv);
      return sortDir === "asc" ? cmp : -cmp;
    });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const paged = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  if (!loaded) return null;

  return (
    <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between mb-1 flex-wrap gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">User Management</h2>
          <p className="text-xs text-slate-500 mt-0.5">Search, filter, and manage users.</p>
        </div>
        <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[10px] font-bold text-purple-800">
          {filtered.length} user{filtered.length !== 1 ? "s" : ""}
        </span>
      </div>
      <div className="flex items-center gap-2 mt-3 mb-4 flex-wrap">
        <input
          type="search"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search email…"
          className="h-9 w-full max-w-xs rounded-lg border border-slate-200 px-3 text-sm text-slate-700"
        />
        <select
          value={roleFilter}
          onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
          className="h-9 rounded-lg border border-slate-200 px-2 text-sm text-slate-700"
          aria-label="Filter by role"
        >
          <option value="">All roles</option>
          <option value="user">user</option>
          <option value="assistant">assistant</option>
          <option value="admin">admin</option>
        </select>
      </div>
      {!users.length ? (
        <div className="flex flex-col items-center justify-center py-10 text-slate-400">
          <svg viewBox="0 0 24 24" className="h-8 w-8 mb-2 opacity-50" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
          </svg>
          <p className="text-sm">No registered users yet</p>
          <p className="text-xs mt-1">Users appear here after signing in and accessing the app.</p>
        </div>
      ) : (
        <>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-[0.1em] text-slate-500">
                <th className="py-2 pr-4 font-semibold">
                  <button type="button" onClick={() => toggleSort("email")} className="uppercase tracking-[0.1em] hover:text-slate-800">Email {sortField === "email" ? (sortDir === "asc" ? "↑" : "↓") : ""}</button>
                </th>
                <th className="py-2 pr-4 font-semibold">
                  <button type="button" onClick={() => toggleSort("role")} className="uppercase tracking-[0.1em] hover:text-slate-800">Role {sortField === "role" ? (sortDir === "asc" ? "↑" : "↓") : ""}</button>
                </th>
                <th className="py-2 pr-4 font-semibold">
                  <button type="button" onClick={() => toggleSort("created_at")} className="uppercase tracking-[0.1em] hover:text-slate-800">Joined {sortField === "created_at" ? (sortDir === "asc" ? "↑" : "↓") : ""}</button>
                </th>
                <th className="py-2 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((u) => (
                <tr key={u.user_id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                  <td className="py-2.5 pr-4 text-slate-700">
                    <button
                      type="button"
                      onClick={() => viewMetrics(u.user_id, u.email)}
                      className="font-medium text-cyan-700 hover:text-cyan-900 hover:underline underline-offset-2 transition text-left"
                    >
                      {u.email}
                    </button>
                  </td>
                  <td className="py-2.5 pr-4">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        u.role === "admin"
                          ? "bg-purple-100 text-purple-800 border border-purple-200"
                          : u.role === "assistant"
                            ? "bg-amber-100 text-amber-800 border border-amber-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                      }`}
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-slate-500">
                    {new Date(u.created_at).toLocaleDateString()}
                  </td>
                  <td className="py-2.5">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => viewMetrics(u.user_id, u.email)}
                        className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline underline-offset-2 transition"
                      >
                        Metrics
                      </button>
                      <select
                        value={u.role}
                        onChange={(e) => void setRole(u.user_id, e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700"
                      >
                        <option value="user">user</option>
                        <option value="assistant">assistant</option>
                        <option value="admin">admin</option>
                      </select>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {totalPages > 1 ? (
          <div className="mt-4 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              Page {page} of {totalPages} · {filtered.length} user{filtered.length !== 1 ? "s" : ""}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40">Previous</button>
              <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40">Next</button>
            </div>
          </div>
        ) : null}
        </>
      )}

      {selected ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={closeMetrics}>
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">{selected.email}</h3>
                <p className="text-xs text-slate-500 mt-0.5">User activity &amp; demographics</p>
              </div>
              <button
                type="button"
                onClick={closeMetrics}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            {metricsLoading ? (
              <div className="flex items-center justify-center py-12">
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-slate-600" />
              </div>
            ) : metricsError ? (
              <p className="mt-4 text-sm text-rose-600">{metricsError}</p>
            ) : metrics ? (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <MetricCard label="Country" value={metrics.country || "—"} />
                  <MetricCard label="City" value={metrics.city || "—"} />
                  <MetricCard label="Page views" value={String(metrics.pageviews)} />
                  <MetricCard label="Events" value={String(metrics.totalEvents)} />
                </div>

                <div className="rounded-xl border border-slate-200 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Activity window</p>
                  <p className="mt-1 text-sm text-slate-700">
                    First seen: {metrics.firstSeen ? new Date(metrics.firstSeen).toLocaleString() : "—"}
                  </p>
                  <p className="text-sm text-slate-700">
                    Last seen: {metrics.lastSeen ? new Date(metrics.lastSeen).toLocaleString() : "—"}
                  </p>
                </div>

                {metrics.tools.length ? (
                  <div className="rounded-xl border border-slate-200 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tools / services used</p>
                    <div className="mt-2 divide-y divide-slate-100">
                      {metrics.tools.map((t) => (
                        <div key={t.tool} className="flex items-center justify-between py-1.5">
                          <span className="text-sm font-medium text-slate-700">{t.tool}</span>
                          <span className="text-xs text-slate-500">
                            {t.count} use{t.count !== 1 ? "s" : ""}
                            {t.last_used ? ` · last ${new Date(t.last_used).toLocaleDateString()}` : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-slate-400">No tool activity recorded yet.</p>
                )}

                {metrics.recent.length ? (
                  <div className="rounded-xl border border-slate-200 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Recent activity</p>
                    <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
                      {metrics.recent.map((ev, i) => (
                        <div key={i} className="flex items-center justify-between gap-3 text-xs">
                          <span className="truncate text-slate-700">
                            {ev.event}
                            {ev.tool ? ` · ${ev.tool}` : ""}
                            {ev.detail ? ` · ${ev.detail}` : ""}
                          </span>
                          <span className="shrink-0 text-slate-400">
                            {new Date(ev.created_at).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

type ButtonConfigShape = Record<"user" | "assistant" | "admin", Record<string, boolean>>;

const STUDIO_BUTTONS: Array<{ key: string; label: string }> = [
  { key: "newProject", label: "New Project" },
  { key: "template", label: "Start from a template" },
  { key: "learn", label: "Learn to Code" },
  { key: "contests", label: "Contests" },
  { key: "groups", label: "Practical Groups" },
  { key: "scores", label: "View My Assessment Scores" },
  { key: "assessClass", label: "Assess whole class" },
  { key: "editStudent", label: "Edit student details" },
  { key: "deleteStudent", label: "Delete student" },
];
const STUDIO_ROLES = ["user", "assistant", "admin"] as const;

function GroupSwitchLog() {
  const [rows, setRows] = useState<Array<{
    id: number; name: string; surname: string; studentId: string;
    fromName: string; toName: string; switchedAt: string;
  }> | null>(null);

  useEffect(() => {
    fetch("/api/groups/switches")
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d) => setRows((d as { switches?: typeof rows }).switches ?? []))
      .catch(() => setRows([]));
  }, []);

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="mx-auto max-w-5xl px-6 md:px-10 mt-6">
      <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
        <div className="mb-1">
          <h2 className="text-base font-semibold text-slate-900">Group Switch Log</h2>
          <p className="text-xs text-slate-500 mt-0.5">Students who moved between practical groups — their marks moved with them.</p>
        </div>
        {!rows ? (
          <p className="text-xs text-slate-400 mt-3">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="text-xs text-slate-400 mt-3">No group switches recorded yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-[0.1em] text-slate-500">
                  <th className="py-2 pr-4 font-semibold">Student</th>
                  <th className="py-2 pr-4 font-semibold">Student ID</th>
                  <th className="py-2 pr-4 font-semibold">From</th>
                  <th className="py-2 pr-4 font-semibold">To</th>
                  <th className="py-2 pr-4 font-semibold">When</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100">
                    <td className="py-2 pr-4 text-slate-700">{r.name} {r.surname}</td>
                    <td className="py-2 pr-4 text-slate-500">{r.studentId}</td>
                    <td className="py-2 pr-4 text-slate-500">{r.fromName}</td>
                    <td className="py-2 pr-4 text-slate-700 font-medium">{r.toName}</td>
                    <td className="py-2 pr-4 text-slate-500">{fmt(r.switchedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function MultiJoinFlags() {
  const [rows, setRows] = useState<Array<{
    userId: string; name: string; surname: string; studentId: string; groups: string[];
  }> | null>(null);

  useEffect(() => {
    fetch("/api/groups/multi-joins")
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d) => setRows((d as { members?: typeof rows }).members ?? []))
      .catch(() => setRows([]));
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-6 md:px-10 mt-6">
      <div className="rounded-2xl border border-amber-200/70 bg-amber-50/40 p-6 shadow-sm">
        <div className="mb-1">
          <h2 className="text-base font-semibold text-slate-900">Multi-join flags</h2>
          <p className="text-xs text-slate-500 mt-0.5">Accounts holding membership in more than one practical group (legacy duplicates).</p>
        </div>
        {!rows ? (
          <p className="text-xs text-slate-400 mt-3">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="text-xs text-slate-400 mt-3">No multi-join accounts.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-amber-200 text-left text-xs uppercase tracking-[0.1em] text-slate-500">
                  <th className="py-2 pr-4 font-semibold">Student</th>
                  <th className="py-2 pr-4 font-semibold">Student ID</th>
                  <th className="py-2 pr-4 font-semibold">Groups</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.userId} className="border-b border-amber-100">
                    <td className="py-2 pr-4 text-slate-700">{r.name} {r.surname}</td>
                    <td className="py-2 pr-4 text-slate-500">{r.studentId}</td>
                    <td className="py-2 pr-4 text-slate-700 font-medium">{r.groups.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function ButtonVisibilitySettings() {
  const [config, setConfig] = useState<ButtonConfigShape | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/studio-buttons")
      .then((r) => r.json())
      .then((d) => { if (d.config) setConfig(d.config); })
      .catch(() => { /* best-effort */ });
  }, []);

  function toggle(role: keyof ButtonConfigShape, key: string) {
    setConfig((cur) =>
      cur ? { ...cur, [role]: { ...cur[role], [key]: !cur[role][key] } } : cur
    );
  }

  async function save() {
    if (!config) return;
    setSaving(true);
    setNotice("");
    try {
      const r = await fetch("/api/studio-buttons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      if (!r.ok) throw new Error();
      setNotice("Saved.");
    } catch {
      setNotice("Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  if (!config) return null;

  return (
    <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between mb-1">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Studio Button Visibility</h2>
          <p className="text-xs text-slate-500 mt-0.5">Choose which buttons appear on the research studio home per role.</p>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="rounded-lg bg-cyan-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
      {notice ? <p className="text-xs text-emerald-600">{notice}</p> : null}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-[0.1em] text-slate-500">
              <th className="py-2 pr-4 font-semibold">Button</th>
              {STUDIO_ROLES.map((r) => (
                <th key={r} className="py-2 pr-4 font-semibold capitalize">{r}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {STUDIO_BUTTONS.map((b) => (
              <tr key={b.key} className="border-b border-slate-100">
                <td className="py-2.5 pr-4 text-slate-700">{b.label}</td>
                {STUDIO_ROLES.map((r) => (
                  <td key={r} className="py-2.5 pr-4">
                    <input
                      type="checkbox"
                      checked={Boolean(config[r][b.key])}
                      onChange={() => toggle(r, b.key)}
                      className="h-4 w-4 accent-cyan-700"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

type MarksVisibilityConfigShape = {
  hiddenKinds: string[];
  hiddenSessions: { kind: string; order: number }[];
  hiddenCa: boolean;
  hiddenTest3Capped: boolean;
  hiddenExam: boolean;
};

type MarksSession = { order: number; title: string };

function StudentMarksVisibilitySettings() {
  const [config, setConfig] = useState<MarksVisibilityConfigShape | null>(null);
  const [sessions, setSessions] = useState<{ practicals: MarksSession[]; tests: MarksSession[] }>({
    practicals: [],
    tests: [],
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/student-marks-visibility")
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d) => {
        if (d.config) setConfig(d.config);
        setSessions({ practicals: d.practicals || [], tests: d.tests || [] });
      })
      .catch(() => { /* best-effort */ });
  }, []);

  const kindHidden = (kind: "practical" | "test") => config?.hiddenKinds.includes(kind) ?? false;
  const sessionHidden = (kind: "practical" | "test", order: number) => {
    if (kindHidden(kind)) return true;
    return config?.hiddenSessions.some((s) => s.kind === kind && s.order === order) ?? false;
  };

  function toggleKind(kind: "practical" | "test") {
    setConfig((cur) => {
      if (!cur) return cur;
      const hiddenKinds = cur.hiddenKinds.includes(kind)
        ? cur.hiddenKinds.filter((k) => k !== kind)
        : [...cur.hiddenKinds, kind];
      return { ...cur, hiddenKinds };
    });
  }

  function toggleSession(kind: "practical" | "test", order: number) {
    setConfig((cur) => {
      if (!cur) return cur;
      const already = cur.hiddenSessions.some((s) => s.kind === kind && s.order === order);
      const hiddenSessions = already
        ? cur.hiddenSessions.filter((s) => !(s.kind === kind && s.order === order))
        : [...cur.hiddenSessions, { kind, order }];
      return { ...cur, hiddenSessions };
    });
  }

  function toggleCa() {
    setConfig((cur) => (cur ? { ...cur, hiddenCa: !cur.hiddenCa } : cur));
  }

  function toggleTest3Capped() {
    setConfig((cur) => (cur ? { ...cur, hiddenTest3Capped: !cur.hiddenTest3Capped } : cur));
  }

  function toggleExam() {
    setConfig((cur) => (cur ? { ...cur, hiddenExam: !cur.hiddenExam } : cur));
  }

  async function save() {
    if (!config) return;
    setSaving(true);
    setNotice("");
    try {
      const r = await fetch("/api/student-marks-visibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      if (!r.ok) throw new Error();
      setNotice("Saved.");
    } catch {
      setNotice("Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  if (!config) return null;

  const renderKindRows = (kind: "practical" | "test", label: string, items: MarksSession[]) => (
    <>
      <tr className="border-b border-slate-100">
        <td className="py-2.5 pr-4 text-slate-700 font-medium">{label}</td>
        <td className="py-2.5 pr-4">
          <input
            type="checkbox"
            checked={!kindHidden(kind)}
            onChange={() => toggleKind(kind)}
            className="h-4 w-4 accent-cyan-700"
            aria-label={`Show all ${kind}s`}
          />
        </td>
      </tr>
      {items.map((s) => (
        <tr key={`${kind}-${s.order}`} className="border-b border-slate-100">
          <td className="py-2.5 pr-4 pl-5 text-slate-500">{s.title}</td>
          <td className="py-2.5 pr-4">
            <input
              type="checkbox"
              checked={!sessionHidden(kind, s.order)}
              disabled={kindHidden(kind)}
              onChange={() => toggleSession(kind, s.order)}
              className="h-4 w-4 accent-cyan-700 disabled:opacity-40"
              aria-label={`Show ${s.title}`}
            />
          </td>
        </tr>
      ))}
    </>
  );

  return (
    <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between mb-1">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Student Marks Visibility</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Choose which practical, test, derived, and exam marks students can see in their
            &quot;My scores&quot; view.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="rounded-lg bg-cyan-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
      {notice ? <p className="text-xs text-emerald-600">{notice}</p> : null}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-[0.1em] text-slate-500">
              <th className="py-2 pr-4 font-semibold">Assessment</th>
              <th className="py-2 pr-4 font-semibold">Visible to students</th>
            </tr>
          </thead>
          <tbody>
            {renderKindRows("practical", "All practicals", sessions.practicals)}
            {renderKindRows("test", "All tests", sessions.tests)}
            <tr className="border-b border-slate-100">
              <td className="py-2.5 pr-4 text-slate-700 font-medium">Test 3 capped</td>
              <td className="py-2.5 pr-4">
                <input
                  type="checkbox"
                  checked={!config.hiddenTest3Capped}
                  onChange={() => toggleTest3Capped()}
                  className="h-4 w-4 accent-cyan-700"
                  aria-label="Show Test 3 capped"
                />
              </td>
            </tr>
            <tr className="border-b border-slate-100">
              <td className="py-2.5 pr-4 text-slate-700 font-medium">Continuous Assessment (CA)</td>
              <td className="py-2.5 pr-4">
                <input
                  type="checkbox"
                  checked={!config.hiddenCa}
                  onChange={() => toggleCa()}
                  className="h-4 w-4 accent-cyan-700"
                  aria-label="Show Continuous Assessment (CA)"
                />
              </td>
            </tr>
            <tr className="border-b border-slate-100">
              <td className="py-2.5 pr-4 text-slate-700 font-medium">Exam</td>
              <td className="py-2.5 pr-4">
                <input
                  type="checkbox"
                  checked={!config.hiddenExam}
                  onChange={() => toggleExam()}
                  className="h-4 w-4 accent-cyan-700"
                  aria-label="Show Exam marks"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

type AssessmentWindowConfig = {
  kind: "practical" | "test" | "exam";
  order: number;
  startDate: string | null;
  endDate: string | null;
  enforced: boolean;
};

function AssessmentWindowsSettings() {
  const [windows, setWindows] = useState<AssessmentWindowConfig[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/assessment-windows")
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d) => { if (Array.isArray(d.windows)) setWindows(d.windows); })
      .catch(() => { /* best-effort */ });
  }, []);

  function patch(kind: AssessmentWindowConfig["kind"], order: number, changes: Partial<AssessmentWindowConfig>) {
    setWindows((cur) =>
      cur
        ? cur.map((w) => (w.kind === kind && w.order === order ? { ...w, ...changes } : w))
        : cur
    );
  }

  async function save() {
    if (!windows) return;
    setSaving(true);
    setNotice("");
    try {
      const r = await fetch("/api/assessment-windows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ windows }),
      });
      if (!r.ok) throw new Error();
      setNotice("Saved.");
    } catch {
      setNotice("Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  if (!windows) return null;

  const titleFor = (w: AssessmentWindowConfig) =>
    w.kind === "practical" ? `Practical ${w.order}` : w.kind === "test" ? `Test ${w.order}` : "Exam";

  return (
    <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between mb-1">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Assessment Editing Windows</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Optionally lock a practical, test, or exam column outside its date window. When a
            window is enforced and today is outside it, that column&apos;s mark inputs are
            disabled for everyone (admin included).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="rounded-lg bg-cyan-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
      {notice ? <p className="text-xs text-emerald-600">{notice}</p> : null}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-[0.1em] text-slate-500">
              <th className="py-2 pr-4 font-semibold">Assessment</th>
              <th className="py-2 pr-4 font-semibold">Enforced</th>
              <th className="py-2 pr-4 font-semibold">Start date</th>
              <th className="py-2 pr-4 font-semibold">End date</th>
            </tr>
          </thead>
          <tbody>
            {windows.map((w) => (
              <tr key={`${w.kind}-${w.order}`} className="border-b border-slate-100">
                <td className="py-2.5 pr-4 text-slate-700">{titleFor(w)}</td>
                <td className="py-2.5 pr-4">
                  <input
                    type="checkbox"
                    checked={w.enforced}
                    onChange={(e) => patch(w.kind, w.order, { enforced: e.target.checked })}
                    className="h-4 w-4 accent-cyan-700"
                    aria-label={`Enforce editing window for ${titleFor(w)}`}
                  />
                </td>
                <td className="py-2.5 pr-4">
                  <input
                    type="date"
                    value={w.startDate ?? ""}
                    onChange={(e) => patch(w.kind, w.order, { startDate: e.target.value || null })}
                    className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700"
                  />
                </td>
                <td className="py-2.5 pr-4">
                  <input
                    type="date"
                    value={w.endDate ?? ""}
                    onChange={(e) => patch(w.kind, w.order, { endDate: e.target.value || null })}
                    className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-0.5 truncate text-sm font-semibold text-slate-800">{value}</p>
    </div>
  );
}

function AiQuotaSettings() {
  const [limits, setLimits] = useState<{ guestDailyLimit: number; registeredDailyLimit: number } | null>(null);
  const [guestInput, setGuestInput] = useState("");
  const [registeredInput, setRegisteredInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/admin-quota")
      .then((r) => r.json())
      .then((d) => {
        if (d.limits) {
          setLimits(d.limits);
          setGuestInput(String(d.limits.guestDailyLimit));
          setRegisteredInput(String(d.limits.registeredDailyLimit));
        }
      })
      .catch(() => { /* deliberately silent: best-effort */ });
  }, []);

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const r = await fetch("/api/admin-quota", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestDailyLimit: parseInt(guestInput, 10) || 0,
          registeredDailyLimit: parseInt(registeredInput, 10) || 0,
        }),
      });
      const d = await r.json();
      if (r.ok && d.limits) {
        setLimits(d.limits);
        setMessage("Saved.");
      } else {
        setMessage(d.error || "Could not save.");
      }
    } catch {
      setMessage("Could not save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm mt-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">AI Usage Quotas</h2>
          <p className="text-xs text-slate-500 mt-0.5">Daily AI feature limits (writing, review, code assistant).</p>
        </div>
        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
          {limits ? "Configured" : "Loading…"}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Unregistered users (per day)</span>
          <input
            type="number"
            min="0"
            value={guestInput}
            onChange={(e) => setGuestInput(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
          />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Registered users (per day)</span>
          <input
            type="number"
            min="0"
            value={registeredInput}
            onChange={(e) => setRegisteredInput(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
          />
        </label>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save quotas"}
        </button>
        {message ? <span className="text-xs text-slate-500">{message}</span> : null}
      </div>
      <p className="mt-3 text-[11px] text-slate-400">
        Subscriptions are not enabled yet. When they are, subscriber tiers will get their own quota overrides here.
      </p>
    </div>
  );
}

function LecturerEmailDomainsSettings() {
  const [value, setValue] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/admin-settings")
      .then((r) => r.json())
      .then((d) => { if (typeof d.lecturerEmailDomains === "string") setValue(d.lecturerEmailDomains); })
      .catch(() => { /* best-effort */ });
  }, []);

  async function save() {
    if (value === null) return;
    setSaving(true);
    setMessage("");
    try {
      const r = await fetch("/api/admin-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lecturerEmailDomains: value }),
      });
      const d = await r.json();
      if (r.ok && typeof d.lecturerEmailDomains === "string") {
        setValue(d.lecturerEmailDomains);
        setMessage("Saved.");
      } else {
        setMessage(d.error || "Could not save.");
      }
    } catch {
      setMessage("Could not save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Lecturer Email Domains</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Verified emails on these domains can create courses, host contests, and manage groups (comma-separated).
          </p>
        </div>
        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
          {value === null ? "Loading…" : "Configured"}
        </span>
      </div>

      <label className="block">
        <span className="text-xs font-semibold text-slate-700">Domains</span>
        <input
          type="text"
          value={value ?? ""}
          onChange={(e) => setValue(e.target.value)}
          placeholder="uneswa.ac.sz"
          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
        />
      </label>

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving || value === null}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save domains"}
        </button>
        {message ? <span className="text-xs text-slate-500">{message}</span> : null}
      </div>
    </div>
  );
}

function UserActivity({ data }: { data: AnalyticsData | null }) {
  const events = data?.events || [];
  const recent = data?.recentEvents || [];
  const [day, setDay] = useState("");
  const [search, setSearch] = useState("");
  const [dayEvents, setDayEvents] = useState<Array<{ event: string; detail: string | null; user_id: string | null; ip_hash: string | null; country: string | null; duration_ms: number | null; created_at: string; name?: string }>>([]);
  const [daySummary, setDaySummary] = useState<Array<{ event: string; count: string }>>([]);
  const [dayLoading, setDayLoading] = useState(false);
  const [userMetrics, setUserMetrics] = useState<any | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metricsError, setMetricsError] = useState("");

  useEffect(() => {
    if (!day) { setDayEvents([]); setDaySummary([]); return; }
    let cancelled = false;
    setDayLoading(true);
    fetch(`/api/analytics-data?day=${day}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        setDayEvents(d.dayEvents || []);
        setDaySummary(d.daySummary || []);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setDayLoading(false); });
    return () => { cancelled = true; };
  }, [day]);

  async function viewUser(userId: string) {
    setUserMetrics(null);
    setMetricsError("");
    setMetricsLoading(true);
    try {
      const r = await fetch(`/api/admin-user-metrics?userId=${encodeURIComponent(userId)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not load metrics.");
      setUserMetrics(d.metrics);
    } catch (e) {
      setMetricsError(e instanceof Error ? e.message : "Could not load metrics.");
    } finally {
      setMetricsLoading(false);
    }
  }

  const baseList = day ? dayEvents : recent;
  const q = search.trim().toLowerCase();
  const list = q
    ? baseList.filter((e) =>
        `${e.event} ${e.detail || ""} ${e.name || ""} ${e.user_id || ""} ${e.ip_hash || ""} ${e.country || ""}`.toLowerCase().includes(q)
      )
    : baseList;
  const summary = day ? daySummary : events;

  return (
    <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm mt-6">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">User Activity</h2>
          <p className="text-xs text-slate-500 mt-0.5">Every action and visit — pageviews, compiles, AI use, exports, invites.</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search activity…"
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700"
            aria-label="Search activity"
          />
          <input
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700"
            aria-label="Filter activity by day"
          />
          {day ? (
            <button type="button" onClick={() => setDay("")} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100">Clear</button>
          ) : null}
          <span className="rounded-full bg-cyan-100 px-2.5 py-0.5 text-[10px] font-bold text-cyan-800">
            {list.length} shown
          </span>
        </div>
      </div>

      {summary.length > 0 ? (
        <div className="mb-4 flex flex-wrap gap-2">
          {summary.map((e) => (
            <span key={e.event} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
              {e.event} <span className="font-bold">{e.count}</span>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400 mb-4">{day ? (dayLoading ? "Loading…" : "No activity recorded that day.") : "No activity events recorded yet."}</p>
      )}

      {list.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2 pr-3 font-semibold">Event</th>
                <th className="py-2 pr-3 font-semibold">Detail</th>
                <th className="py-2 pr-3 font-semibold">Who</th>
                <th className="py-2 pr-3 font-semibold">Location</th>
                <th className="py-2 pr-3 font-semibold">Duration</th>
                <th className="py-2 font-semibold">Time</th>
              </tr>
            </thead>
            <tbody>
              {list.map((e, i) => {
                const clickable = e.user_id && e.user_id !== "guest";
                return (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="py-2 pr-3 font-medium text-slate-800">{e.event}</td>
                    <td className="py-2 pr-3 text-slate-500">{e.detail || "—"}</td>
                    <td className="py-2 pr-3 text-slate-700">
                      {clickable ? (
                        <button type="button" onClick={() => void viewUser(e.user_id as string)} className="font-semibold text-cyan-700 hover:text-cyan-900 hover:underline underline-offset-2">
                          {e.name || (e.user_id as string).slice(0, 12)}
                        </button>
                      ) : (
                        e.name || (e.ip_hash ? `anon · ${e.ip_hash.slice(0, 8)}` : "Guest")
                      )}
                    </td>
                    <td className="py-2 pr-3 text-slate-500">{e.country || "—"}</td>
                    <td className="py-2 pr-3 text-slate-500">{e.duration_ms != null ? `${(e.duration_ms / 1000).toFixed(1)}s` : "—"}</td>
                    <td className="py-2 text-slate-400">{new Date(e.created_at).toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {userMetrics || metricsLoading || metricsError ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={() => { setUserMetrics(null); setMetricsError(""); }}>
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">User Metrics</h3>
              <button type="button" onClick={() => { setUserMetrics(null); setMetricsError(""); }} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>
            {metricsLoading ? (
              <p className="text-sm text-slate-500 mt-3">Loading…</p>
            ) : metricsError ? (
              <p className="text-sm text-rose-600 mt-3">{metricsError}</p>
            ) : userMetrics ? (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Pageviews</p><p className="text-lg font-bold text-slate-800">{userMetrics.pageviews}</p></div>
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Events</p><p className="text-lg font-bold text-slate-800">{userMetrics.totalEvents}</p></div>
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Location</p><p className="text-sm font-semibold text-slate-800">{[userMetrics.city, userMetrics.country].filter(Boolean).join(", ") || "—"}</p></div>
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Last seen</p><p className="text-sm font-semibold text-slate-800">{userMetrics.lastSeen ? new Date(userMetrics.lastSeen).toLocaleString() : "—"}</p></div>
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">Tools used</h4>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(userMetrics.tools || []).map((t: any) => (
                      <span key={t.tool} className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">{t.tool} · {t.count}</span>
                    ))}
                    {(!userMetrics.tools || userMetrics.tools.length === 0) ? <span className="text-xs text-slate-400">None recorded</span> : null}
                  </div>
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">Recent activity</h4>
                  <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                    {(userMetrics.recent || []).map((r: any, i: number) => (
                      <div key={i} className="flex items-center justify-between rounded bg-slate-50 px-2 py-1 text-xs">
                        <span className="text-slate-700">{r.event}{r.detail ? ` — ${r.detail}` : ""}</span>
                        <span className="text-slate-400">{new Date(r.created_at).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Feedback() {
  const [feedback, setFeedback] = useState<Array<{
    id: number; email: string; kind: string; rating: number | null;
    reason: string; message: string; path: string; createdAt: string;
  }> | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/feedback')
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setFeedback((d as { feedback?: typeof feedback }).feedback ?? []); })
      .catch(() => { if (!cancelled) setFeedback([]); });
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-6 md:px-10 mt-6">
      <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-900">User feedback</h2>
          <p className="text-xs text-slate-500 mt-0.5">Ratings and comments submitted in the studio, including post-compile "what went wrong" prompts.</p>
        </div>
        {!feedback ? (
          <p className="text-xs text-slate-400">Loading…</p>
        ) : feedback.length === 0 ? (
          <p className="text-xs text-slate-400">No feedback yet.</p>
        ) : (
          <div className="space-y-3">
            {feedback.map((f) => (
              <div key={f.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <div className="flex items-center gap-2 flex-wrap">
                  {f.rating != null ? (
                    <span className="text-sm font-bold text-slate-800">{'★'.repeat(f.rating)}{'☆'.repeat(5 - f.rating)}</span>
                  ) : null}
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${f.kind === 'compile-failed' ? 'bg-amber-100 text-amber-800' : 'bg-cyan-100 text-cyan-800'}`}>
                    {f.kind === 'compile-failed' ? 'compile issue' : 'general'}
                  </span>
                  <span className="text-xs text-slate-400">{f.email || 'anonymous'} · {new Date(f.createdAt).toLocaleString()}</span>
                </div>
                {f.reason ? <p className="mt-1 text-xs text-slate-600">{f.reason}</p> : null}
                {f.message ? <p className="mt-1 text-sm text-slate-700">{f.message}</p> : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function LatexUsage() {
  const [users, setUsers] = useState<Array<{
    user_id: string; name: string; email: string; compiles: number; attempts: number; failed: number;
    activeDays: number; projects: number; lastSeen: string;
  }> | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin-latex-usage')
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setUsers((d as { users?: typeof users }).users ?? []); })
      .catch(() => { if (!cancelled) setUsers([]); });
    return () => { cancelled = true; };
  }, []);

  const [emailOpen, setEmailOpen] = useState(false);
  const [emailTarget, setEmailTarget] = useState<{ userId: string; name: string } | null>(null);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [emailSending, setEmailSending] = useState(false);
  const [emailResult, setEmailResult] = useState<string | null>(null);

  function openEmailFor(userId: string, name: string) {
    setEmailTarget({ userId, name });
    setEmailSubject("Your research project is ready to compile");
    setEmailBody(
      `Hi ${name || "there"},\n\nWe noticed you set up a research project but haven't been able to compile it yet. We've just fixed the LaTeX compiler, so it should work now.\n\nReturn to the Research Studio here:\nhttps://pdf.idealsoftwaresolutions.com/research-studio\n\nIf anything still fails, the error message will tell you exactly what to fix.`
    );
    setEmailResult(null);
    setEmailOpen(true);
  }

  function openBulkEmail() {
    setEmailTarget(null);
    setEmailSubject("");
    setEmailBody("");
    setEmailResult(null);
    setEmailOpen((v) => !v);
  }

  async function sendEmails(mode: 'encouragement' | 'custom') {
    setEmailSending(true);
    setEmailResult(null);
    try {
      const r = await fetch('/api/admin-email-users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          mode === 'encouragement'
            ? { mode, ...(emailTarget ? { userId: emailTarget.userId } : {}) }
            : { mode, subject: emailSubject, body: emailBody, ...(emailTarget ? { userId: emailTarget.userId } : {}) }
        ),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Send failed.');
      setEmailResult(`Sent ${d.sent}, failed ${d.failed}.`);
      showToast(`Email sent — ${d.sent} delivered, ${d.failed} failed.`, d.failed ? 'error' : 'success');
      setEmailOpen(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Send failed.';
      setEmailResult(msg);
      showToast(msg, 'error');
    } finally {
      setEmailSending(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-6 md:px-10 mt-6">
      <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-base font-semibold text-slate-900">LaTeX users</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Users who have used the Research Studio LaTeX editor — how often they compile and how many projects they hold.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void sendEmails('encouragement')}
              disabled={emailSending}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
            >
              Send encouragement email
            </button>
            <button
              type="button"
              onClick={() => openBulkEmail()}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Bulk email
            </button>
          </div>
        </div>
        {emailResult ? <p className="mb-3 text-xs font-semibold text-slate-700">{emailResult}</p> : null}
        {emailOpen ? (
          <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="mb-2 text-xs font-semibold text-slate-700">
              {emailTarget ? `Email ${emailTarget.name}` : 'Bulk email — sends to all LaTeX users'}
            </p>
            <input
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
              placeholder="Subject"
              className="mb-2 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-700 outline-none focus:border-emerald-400"
            />
            <textarea
              value={emailBody}
              onChange={(e) => setEmailBody(e.target.value)}
              placeholder="Message — paste links and they'll become clickable; the Research Studio link is appended automatically."
              className="h-28 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-700 outline-none focus:border-emerald-400"
            />
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setEmailOpen(false)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-200">Cancel</button>
              <button
                type="button"
                onClick={() => void sendEmails('custom')}
                disabled={emailSending || !emailSubject.trim() || !emailBody.trim()}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {emailSending ? 'Sending…' : emailTarget ? 'Send email' : 'Send to all'}
              </button>
            </div>
          </div>
        ) : null}
        {!users ? (
          <p className="text-xs text-slate-400">Loading…</p>
        ) : users.length === 0 ? (
          <p className="text-xs text-slate-400">No LaTeX usage recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-[0.1em] text-slate-500">
                  <th className="py-2 pr-4 font-semibold">User</th>
                  <th className="py-2 pr-4 font-semibold">Succeeded</th>
                  <th className="py-2 pr-4 font-semibold">Failed</th>
                  <th className="py-2 pr-4 font-semibold">Projects</th>
                  <th className="py-2 font-semibold">Last seen</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.user_id} className="border-b border-slate-100">
                    <td className="py-2 pr-4">
                      <span className="font-semibold text-slate-800">{u.name || u.email || u.user_id.slice(0, 12)}</span>
                      {u.email && u.name ? <p className="text-xs text-slate-400">{u.email}</p> : null}
                      {u.email ? (
                        <button type="button" onClick={() => openEmailFor(u.user_id, u.name || u.email)} className="mt-1 text-[11px] font-semibold text-cyan-700 hover:text-cyan-900 hover:underline">
                          Email
                        </button>
                      ) : null}
                    </td>
                    <td className="py-2 pr-4 text-slate-700">{u.compiles}</td>
                    <td className="py-2 pr-4 text-slate-700">{u.failed}</td>
                    <td className="py-2 pr-4 text-slate-700">{u.projects}</td>
                    <td className="py-2 text-slate-400">{new Date(u.lastSeen).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function ActiveUsers() {
  const [users, setUsers] = useState<Array<{
    user_id: string; name: string; email: string; isStudent: boolean;
    events: number; activeDays: number; pageviews: number; actions: number;
    lastSeen: string; topTools: string[];
  }> | null>(null);
  const [nonStudentsOnly, setNonStudentsOnly] = useState(true);
  const [days, setDays] = useState(30);
  const [detail, setDetail] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin-active-users?days=${days}&students=${nonStudentsOnly ? "0" : "1"}`)
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setUsers((d as { users?: typeof users }).users ?? []); })
      .catch(() => { if (!cancelled) setUsers([]); });
    return () => { cancelled = true; };
  }, [days, nonStudentsOnly]);

  async function viewUser(userId: string) {
    setDetail(null);
    setDetailError("");
    setDetailLoading(true);
    try {
      const r = await fetch(`/api/admin-user-metrics?userId=${encodeURIComponent(userId)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not load metrics.");
      setDetail(d.metrics);
    } catch (e) {
      setDetailError(e instanceof Error ? e.message : "Could not load metrics.");
    } finally {
      setDetailLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-6 md:px-10 mt-6">
      <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Top active users</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ranked by activity. Non-students are signed-in users not in a practical group — the people to watch and support.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700" aria-label="Activity window">
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
              <option value={365}>1 year</option>
            </select>
            <button
              type="button"
              onClick={() => setNonStudentsOnly((v) => !v)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${nonStudentsOnly ? "border-cyan-200 bg-cyan-50 text-cyan-800" : "border-slate-200 text-slate-600 hover:bg-slate-100"}`}
            >
              {nonStudentsOnly ? "Non-students" : "All users"}
            </button>
          </div>
        </div>

        {!users ? (
          <p className="text-xs text-slate-400">Loading…</p>
        ) : users.length === 0 ? (
          <p className="text-xs text-slate-400">No active {nonStudentsOnly ? "non-student" : ""} users in this window.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-[0.1em] text-slate-500">
                  <th className="py-2 pr-4 font-semibold">User</th>
                  <th className="py-2 pr-4 font-semibold">Type</th>
                  <th className="py-2 pr-4 font-semibold">Events</th>
                  <th className="py-2 pr-4 font-semibold">Days active</th>
                  <th className="py-2 pr-4 font-semibold">Top tools</th>
                  <th className="py-2 font-semibold">Last seen</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.user_id} className="border-b border-slate-100">
                    <td className="py-2 pr-4">
                      <button type="button" onClick={() => void viewUser(u.user_id)} className="font-semibold text-cyan-700 hover:text-cyan-900 hover:underline underline-offset-2">
                        {u.name || u.email || u.user_id.slice(0, 12)}
                      </button>
                      {u.email && u.name ? <p className="text-xs text-slate-400">{u.email}</p> : null}
                    </td>
                    <td className="py-2 pr-4">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${u.isStudent ? "bg-slate-100 text-slate-600" : "bg-cyan-100 text-cyan-800"}`}>
                        {u.isStudent ? "Student" : "Non-student"}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-slate-700">{u.events} <span className="text-xs text-slate-400">({u.actions} actions)</span></td>
                    <td className="py-2 pr-4 text-slate-700">{u.activeDays}</td>
                    <td className="py-2 pr-4 text-slate-500">{u.topTools.length ? u.topTools.join(", ") : "—"}</td>
                    <td className="py-2 text-slate-400">{new Date(u.lastSeen).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detail || detailLoading || detailError ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={() => { setDetail(null); setDetailError(""); }}>
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">User activity detail</h3>
              <button type="button" onClick={() => { setDetail(null); setDetailError(""); }} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>
            {detailLoading ? (
              <p className="text-sm text-slate-500 mt-3">Loading…</p>
            ) : detailError ? (
              <p className="text-sm text-rose-600 mt-3">{detailError}</p>
            ) : detail ? (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Pageviews</p><p className="text-lg font-bold text-slate-800">{detail.pageviews}</p></div>
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Events</p><p className="text-lg font-bold text-slate-800">{detail.totalEvents}</p></div>
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Location</p><p className="text-sm font-semibold text-slate-800">{[detail.city, detail.country].filter(Boolean).join(", ") || "—"}</p></div>
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Last seen</p><p className="text-sm font-semibold text-slate-800">{detail.lastSeen ? new Date(detail.lastSeen).toLocaleString() : "—"}</p></div>
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">Tools used</h4>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(detail.tools || []).map((t: any) => (
                      <span key={t.tool} className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">{t.tool} · {t.count}</span>
                    ))}
                    {(!detail.tools || detail.tools.length === 0) ? <span className="text-xs text-slate-400">None recorded</span> : null}
                  </div>
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">Recent activity</h4>
                  <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                    {(detail.recent || []).map((r: any, i: number) => (
                      <div key={i} className="flex items-center justify-between rounded bg-slate-50 px-2 py-1 text-xs">
                        <span className="text-slate-700">{r.event}{r.detail ? ` — ${r.detail}` : ""}{r.tool ? ` · ${r.tool}` : ""}</span>
                        <span className="text-slate-400">{new Date(r.created_at).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function MarketingSection() {
  const [snippets, setSnippets] = useState<Array<{ platform: string; text: string; id: number }>>([]);
  const [content, setContent] = useState("");
  const [platform, setPlatform] = useState("twitter");
  const [copied, setCopied] = useState<number | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [loading, setLoading] = useState(false);

  async function fetchSnippets(p: string, rotate = false) {
    setLoading(true);
    setContent("");
    setSnippets([]);
    try {
      const r = await fetch(`/api/marketing-snippets?platform=${p}${rotate ? "&rotate=1" : ""}`);
      if (!r.ok) throw new Error("Failed");
      const d = await r.json();
      if (typeof d.content === "string") setContent(d.content);
      else if (d.snippets) setSnippets(d.snippets.map((s: any) => ({ ...s, platform: p })));
    } catch {
      setSnippets([]);
      setContent("");
    } finally {
      setLoading(false);
    }
  }

  function loadPlatform(p: string) {
    setPlatform(p);
    setSnippets([]);
    fetchSnippets(p);
  }

  async function copyToClipboard(text: string, id: number) {
    await navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  }

  async function copyAll() {
    await navigator.clipboard.writeText(content);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  }

  return (
    <div className="rounded-2xl border border-slate-200/60 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between mb-1">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Marketing Snippets</h2>
          <p className="text-xs text-slate-500 mt-0.5">Ready-to-post content — click any card to copy.</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {[
          { key: "twitter", label: "Twitter/X", color: "bg-sky-100 text-sky-800 border-sky-200" },
          { key: "linkedin", label: "LinkedIn", color: "bg-blue-100 text-blue-800 border-blue-200" },
          { key: "tiktok", label: "TikTok", color: "bg-pink-100 text-pink-800 border-pink-200" },
          { key: "reddit", label: "Reddit", color: "bg-orange-100 text-orange-800 border-orange-200" },
          { key: "producthunt", label: "Product Hunt", color: "bg-amber-100 text-amber-800 border-amber-200" },
        ].map(({ key, label, color }) => (
          <button
            key={key}
            type="button"
            onClick={() => loadPlatform(key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition border ${
              platform === key
                ? `${color} shadow-sm`
                : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-cyan-200 border-t-cyan-600" />
        </div>
      ) : content ? (
        <div className="relative mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <pre className="max-h-[28rem] overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-700">{content}</pre>
          <button
            type="button"
            onClick={copyAll}
            className="absolute right-3 top-3 rounded-full bg-slate-900 px-3 py-1 text-[10px] font-bold text-white transition hover:bg-slate-700"
          >
            {copiedAll ? "✓ Copied" : "Copy all"}
          </button>
        </div>
      ) : snippets.length > 0 ? (
        <div className="mt-4 space-y-3">
          {snippets.map((s) => (
            <div
              key={s.id}
              className="group relative rounded-xl border border-slate-200 bg-slate-50 p-4 pr-16 cursor-pointer hover:border-cyan-300 hover:bg-gradient-to-r hover:from-cyan-50 hover:to-blue-50 transition-all duration-200"
              onClick={() => copyToClipboard(s.text, s.id)}
            >
              <p className="text-sm text-slate-700 leading-relaxed">{s.text}</p>
              <span className={`absolute right-3 top-3 text-[10px] font-bold transition ${
                copied === s.id
                  ? "text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full"
                  : "text-slate-400 group-hover:text-cyan-600"
              }`}>
                {copied === s.id ? "✓ Copied!" : "Click to copy"}
              </span>
            </div>
          ))}
          <button
            type="button"
            onClick={() => fetchSnippets(platform, true)}
            className="inline-flex items-center gap-1.5 mt-2 text-xs font-semibold text-cyan-700 hover:text-cyan-900 transition"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 4v6c0 1.1 1.2 1.8 2.2 1.2L5 10h7a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H3a2 2 0 0 0-2 2z" />
              <path d="M3 14c0 1.1 1.2 1.8 2.2 1.2L7 14h5a2 2 0 0 0 2-2V8" />
            </svg>
            Regenerate snippets
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-10 text-slate-400">
          <svg viewBox="0 0 24 24" className="h-8 w-8 mb-2 opacity-50" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
          </svg>
          <p className="text-sm">Select a platform to load marketing snippets</p>
        </div>
      )}
    </div>
  );
}
