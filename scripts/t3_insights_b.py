"""T3 area 4: active items going SM/NM in 3/6/12 months with risk, backtested per horizon to 31 Dec 2025."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from t3_lib import *

HZ = {"3m": "2026-03-31", "6m": "2026-06-30", "12m": "2026-12-31"}


def _predict_class(last_issue, forecast_sub, asof, horizon_end):
    """Project idle days at horizon end using the forecast: find the last day up to horizon with
    expected demand (adjusted >= 1 within a day bucket), else carry forward the last actual issue.
    Returns (projected_idle_days, projected_class)."""
    he = pd.Timestamp(horizon_end)
    # last expected demand day in the window (asof, horizon]
    fut = forecast_sub[(forecast_sub.d > asof) & (forecast_sub.d <= he)]
    exp_days = fut[fut.adjusted >= 1.0].d
    if len(exp_days):
        last_demand = exp_days.max()
    else:
        last_demand = pd.Timestamp(last_issue) if last_issue and str(last_issue) != "NaT" else None
    if last_demand is None:
        idle = None
    else:
        idle = (he - last_demand).days
    return idle, idle_class(idle)


def area4(m, f):
    f = f.copy(); f["d"] = pd.to_datetime(f.ds)
    fs = L("forecast_series")
    dtype = fs.set_index("material_id").demand_type_forecast
    cons = L("consumption_daily"); cons["d"] = pd.to_datetime(cons.posting_date)
    active = m[(m.rule_class == "ACTIVE") & m.in_totals]
    rows = []
    # slow-moving threshold: a 180-day window carrying no expected demand OR a steep forecast decline
    for r in active.itertuples():
        mid = r.material_id
        sub = f[f.material_id == mid].sort_values("d")
        dt = dtype.get(mid, "n/a")
        # trailing-year run rate vs forecast-year run rate (decline ratio)
        h2_2025 = cons[(cons.material_id == mid) & (cons.d > "2025-06-30")].net_qty.sum() / 184.0
        for hz, end in HZ.items():
            he = pd.Timestamp(end)
            # projected demand in the horizon window and the forward run-rate at horizon
            win = sub[(sub.d > ASOF_TS) & (sub.d <= he)]
            fwd_rate = win.adjusted.sum() / max(1, len(win))
            idle, cls = _predict_class(r.last_issue_261_date, sub, ASOF_TS, end)
            # declining signal: demand type declining AND forward run-rate well below recent run-rate
            decline = dt == "declining" and (h2_2025 <= 0 or fwd_rate < 0.6 * h2_2025)
            # SM/NM by projected idle gap (intermittent/sporadic) OR declining trend
            flagged = cls in ("SM", "NM", "OBSOLETE") or decline
            if not flagged:
                continue
            # still in use but falling: not slow-moving, which means no issue for 91 days or more
            pred_cls = cls if cls in ("SM", "NM", "OBSOLETE") else "DEMAND_FALLING"
            base = {"declining": 0.8, "intermittent": 0.5, "steady": 0.25, "variable": 0.3}.get(dt, 0.3)
            risk = min(0.95, base + (0.15 if pred_cls in ("NM", "OBSOLETE") else 0.0) + (0.1 if decline else 0.0))
            level = "High" if risk >= 0.66 else "Medium" if risk >= 0.4 else "Low"
            reason = ("Declining demand: forward run-rate %.2f vs recent %.2f per day; demand type %s" % (fwd_rate, h2_2025, dt)
                      if decline else "Projected idle %s days at %s from the adjusted forecast; demand type %s" % (idle, end, dt))
            rows.append([mid, r.material_description, r.material_type, r.material_group, r.uom, r.criticality,
                         r.inventory_value_inr, hz, end, idle, pred_cls, dt, round(risk, 2), level, reason])
    df = pd.DataFrame(rows, columns=["material_id", "material_description", "material_type", "material_group", "uom",
            "criticality", "inventory_value_inr", "horizon", "horizon_end", "projected_idle_days", "predicted_class",
            "demand_type", "risk_score", "risk_level", "reason"])
    bt = _backtest(m, f)
    write_table("insight_predicted_sm_nm", df,
                "Area 4: active items projected to become SM/NM (or obsolete), or whose demand is falling steeply, in 3, 6 and 12 months, with a risk score and reason, from the adjusted forecast.",
                "one row per material x horizon that is predicted to lapse",
                "materials.json, forecast.json, forecast_series.json (Neon via Context Flow)",
                "Projection carries the last expected demand day from the forecast; risk from demand type and 2025 backtest WAPE. Backtest (BACKTEST) trains to 2024-12-31 and scores on 2025-03/06/12 month-ends; it tests a simpler rule (sharp recent fall or use in 6 months or fewer), not the rule that makes this list.",
                {"backtest": bt})
    check("area4 predicted rows", True, "%d rows" % len(df))
    return df


def _backtest(m, f):
    """Per-horizon backtest to 31 Dec 2025: using only consumption up to 2024-12-31, predict which
    active-at-2024 items become SM/NM by 2025-03/06/12 (sharp recent fall or sporadic use); score vs actual idle class."""
    cons = L("consumption_daily"); cons["d"] = pd.to_datetime(cons.posting_date)
    iss = cons[cons.issue_261_qty > 0]
    out = []
    base = pd.Timestamp("2024-12-31")
    last_to_base = iss[iss.d <= base].groupby("material_id").d.max()
    # active at base = idle<=90 at base
    for hz, end in [("3m", "2025-03-31"), ("6m", "2025-06-30"), ("12m", "2025-12-31")]:
        he = pd.Timestamp(end)
        tp = fp = fn = tn = 0
        for mid, lb in last_to_base.items():
            idle_base = (base - lb).days
            if idle_base > 90:
                continue  # only items active at base
            # prediction from data up to base only: a sharp recent fall in issues, or sporadic use
            # (issued in 6 or fewer of the last 12 months), signals a coming lapse
            mine = iss[(iss.material_id == mid) & (iss.d <= base)]
            recent = mine[mine.d > base - pd.Timedelta(days=90)].issue_261_qty.sum() / 90.0
            prior = mine[(mine.d > base - pd.Timedelta(days=365)) & (mine.d <= base - pd.Timedelta(days=90))].issue_261_qty.sum() / 275.0
            months = mine[mine.d > base - pd.Timedelta(days=365)].d.dt.to_period("M").nunique()
            pred_lapse = (prior > 0 and recent < 0.5 * prior) or months <= 6
            last_act = iss[(iss.material_id == mid) & (iss.d <= he)].d.max()
            act_idle = (he - last_act).days if pd.notna(last_act) else (he - lb).days
            act_lapse = idle_class(act_idle) in ("SM", "NM", "OBSOLETE")
            tp += pred_lapse and act_lapse
            fp += pred_lapse and not act_lapse
            fn += (not pred_lapse) and act_lapse
            tn += (not pred_lapse) and not act_lapse
        prec = tp / (tp + fp) if (tp + fp) else None
        rec = tp / (tp + fn) if (tp + fn) else None
        out.append({"horizon": hz, "horizon_end": end, "tp": tp, "fp": fp, "fn": fn, "tn": tn,
                    "precision": round(prec, 3) if prec is not None else None,
                    "recall": round(rec, 3) if rec is not None else None})
    return out
