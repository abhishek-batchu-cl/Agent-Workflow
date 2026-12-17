"""T3 area 14: KPIs 1-13 with baseline, target, actual, status, period; month/quarter/FY history;
KPIs 1-4 by warehouse/type/group/criticality; filters per KPI."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from t3_lib import *
from t3_insights_h import score_duplicates

# KPI definitions (commander's targets). 1-3 baseline = lowest prior-FY (FY24-25) month-end; 5-11 baseline N/A.
KPI_DEFS = [
    (1, "Gross inventory value", "GROSS_INVENTORY_VALUE_INR", "-10% Q/Y", "down", "INR"),
    (2, "Non-moving inventory value (NMI)", "NON_MOVING_VALUE_INR", "-10% M", "down", "INR"),
    (3, "Slow-moving inventory value (SMI)", "SLOW_MOVING_VALUE_INR", "-20% M", "down", "INR"),
    (4, "Newly obsolete value (conversion)", "OBSOLETE_VALUE_INR", "-5% vs past FY", "down", "INR"),
    (5, "Demand forecast accuracy (1-WAPE)", None, "100%", "up", "%"),
    (6, "Inventory forecast accuracy (1-WAPE)", None, ">90%*", "up", "%"),
    (7, "SM/NM prediction (recall + precision)", None, "100%*", "up", "%"),
    (8, "Vital+insurance stock >= SS", None, ">95%*", "up", "%"),
    (9, "ROP within 10% of suggested", None, "100%*", "up", "%"),
    (10, "Duplicates found (H/Y)", None, "100%", "up", "%"),
    (11, "PR date coverage", None, "100%*", "up", "%"),
    (12, "PR count reduction (PRs raised in the half-year)", "PR_COUNT", "-10% vs same half of prior FY", "down", "count"),
    (13, "Days on hand (NOM) cut vs prior-FY monthly average", "DAYS_ON_HAND", ">=1 day", "up", "days"),
]


def _prior_fy_month_ends(k, code):
    s = k[(k.kpi_code == code)].copy()
    s = s[s.fiscal_year == "FY2024-25"]
    return s.kpi_value.astype(float)


def area14(m, bt, pr_review, dupes, pr_advice, savings):
    k = L("kpis")
    latest = {c: _latest(k, c) for _, _, c, _, _, _ in KPI_DEFS if c}
    # model/process actuals
    dem_acc = _demand_acc(bt)
    inv_acc = _inv_acc()
    smnm = _smnm_recall_prec(m)
    vital_ss = _vital_insurance_ss(m)
    rop_rev = round(float((pr_review.rop_deviation_pct.abs() <= 10).mean()) * 100, 1) if len(pr_review) else None
    dup = score_duplicates(dupes)
    dup_found = round(dup["found"] / dup["label_count"] * 100, 1) if dup["label_count"] else None
    pr_cov = _pr_coverage(pr_advice, m)
    rows = []
    for num, name, code, target, good, unit in KPI_DEFS:
        baseline = actual = None
        period = "2025-12 (latest)"
        if num in (1, 2, 3):
            pf = _prior_fy_month_ends(k, code)
            baseline = round(float(pf.min()), 2) if len(pf) else None
            actual = latest.get(code)
        elif num == 4:
            # conversion = stock that became obsolete in the year, not the total obsolete stock
            conv = {r["fy"]: r["newly_obsolete_value_inr"] for r in Lobj("insight_sm_nm_obsolete")["obsolescence_conversion_by_fy"]}
            baseline, actual = conv.get("FY2024-25"), conv.get("FY2025-26")
            period = "FY2025-26 to Dec (9 of 12 months) vs FY2024-25"
        elif num == 5:
            actual = dem_acc; period = "2025 backtest"
        elif num == 6:
            actual = inv_acc; period = "Oct-Dec 2025 backtest"
        elif num == 7:
            actual = smnm; period = "2025 backtest, 3/6/12-month horizons"
        elif num == 8:
            actual = vital_ss
        elif num == 9:
            actual = rop_rev
        elif num == 10:
            actual = dup_found; period = "2025 (H/Y) vs labels"
        elif num == 11:
            actual = pr_cov
        elif num == 12:
            baseline, actual = _pr_half(k)
            period = "Apr-Sep 2025 vs Apr-Sep 2024"
        elif num == 13:
            baseline = _nom_baseline(k)
            actual = latest.get(code)
            period = "latest month-end vs prior-FY avg"
        status = _status(num, baseline, actual, target, good)
        if num == 10 and dup["false_alarms"]:
            status = "To confirm"   # every known pair is found, but the extra pairs may be wrong
        rows.append([num, name, code or "", unit, baseline, actual, target, good, status, period,
                     num not in (5, 6, 7, 8, 9, 10, 11)])
    df = pd.DataFrame(rows, columns=["kpi_no", "kpi_name", "source_kpi_code", "unit", "baseline", "actual",
            "target", "good_direction", "status", "period", "has_source_series"])
    hist = _history(k)
    bydim = _by_dim(m, k)
    write_table("insight_kpis", df,
                "Area 14: KPIs 1-13 with baseline, target, actual, status and period. KPIs 1-3 baseline = lowest prior-FY month-end; 4 = value that became obsolete in the past FY; 5-11 baseline N/A (process/model). KPIs 1-4 broken down by dimension.",
                "one row per KPI (1-13)", "kpis.json and the insight files (Neon via Context Flow)",
                "Model/process KPIs (5-11) are computed in this run; source-series KPIs (1-4, 12, 13) read inventory_kpi_monthly. Small-base percentages show the INR base in by_dimension. Targets per the HZL brief*.",
                {"history": hist, "by_dimension_kpis_1_4": bydim,
                 "filters": ["warehouse", "material_type", "material_group", "criticality"],
                 "small_base_note": "Where a percentage has a small INR base, the base value is shown beside it in by_dimension."})
    check("area14 13 kpis", len(df) == 13)
    return df


def _latest(k, code):
    s = k[k.kpi_code == code].sort_values("snapshot_date")
    return round(float(s.kpi_value.iloc[-1]), 2) if len(s) else None


def _status(num, baseline, actual, target, good):
    if actual is None:
        return "Not available"
    if num in (1, 2, 3, 4) and baseline:
        pct = {1: -10, 2: -10, 3: -20, 4: -5}[num]
        goal = baseline * (1 + pct / 100.0)
        if num == 4:
            actual = actual * 12 / 9   # nine months so far: compare at the full-year rate
        return "On track" if actual <= goal else "Behind"
    if num in (5, 7, 10, 11):
        return "On track" if actual >= 99.5 else "Behind"
    if num == 6:
        return "On track" if actual > 90 else "Behind"
    if num == 8:
        return "On track" if actual > 95 else "Behind"
    if num == 9:
        return "On track" if actual >= 99.5 else "Behind"
    if num == 12 and baseline:
        return "On track" if actual <= baseline * 0.9 else "Behind"
    if num == 13 and baseline is not None:
        return "On track" if (baseline - actual) >= 1 else "Behind"
    return "Measured"


def _demand_acc(bt):
    try:
        w = bt["final_overall"]["wape"] if isinstance(bt.get("final_overall"), dict) and "wape" in bt["final_overall"] else None
        if w is None:
            w = bt["overall"].get("wape") if isinstance(bt.get("overall"), dict) else None
        return round((1 - float(w)) * 100, 1) if w is not None else None
    except Exception:
        return None


def _inv_acc():
    d = Lobj("insight_inventory_forecast")
    bt = d.get("backtest", [])
    errs = [r["abs_pct_error"] for r in bt if r.get("abs_pct_error") is not None]
    return round((1 - sum(errs) / len(errs)) * 100, 1) if errs else None


def _smnm_recall_prec(m):
    """Prediction quality: mean of recall and precision, averaged over the 3/6/12-month backtest horizons."""
    bt = Lobj("insight_predicted_sm_nm").get("backtest", [])
    vals = [(r["recall"] + r["precision"]) / 2 for r in bt if r.get("recall") is not None and r.get("precision") is not None]
    return round(sum(vals) / len(vals) * 100, 1) if vals else None


def _vital_insurance_ss(m):
    sel = m[((m.criticality == "VITAL") | (m.insurance_spare_flag == True)) & m.in_totals]
    if not len(sel):
        return None
    ok = (sel.available_qty >= sel.safety_stock_qty).mean()
    return round(float(ok) * 100, 1)


def _pr_coverage(pr_advice, m):
    active = m[(m.rule_class == "ACTIVE") & (m.status_rule != "OVERSTOCK") & m.in_totals]
    covered = set(pr_advice.material_id)
    return round(len(set(active.material_id) & covered) / len(active) * 100, 1) if len(active) else None


def _pr_half(k):
    """PRs raised in the latest complete FY half (Apr-Sep 2025) and in the same half of the prior FY (Apr-Sep 2024)."""
    s = k[k.kpi_code == "PR_COUNT"].copy()
    s["d"] = pd.to_datetime(s.snapshot_date)
    s["v"] = s.kpi_value.astype(float)
    def half(y):
        return float(s[(s.d >= "%d-04-01" % y) & (s.d <= "%d-09-30" % y)].v.sum())
    return half(2024), half(2025)


def _nom_baseline(k):
    s = k[(k.kpi_code == "DAYS_ON_HAND") & (k.fiscal_year == "FY2024-25")]
    return round(float(s.kpi_value.astype(float).mean()), 2) if len(s) else None


def _history(k):
    out = {}
    for code in ["GROSS_INVENTORY_VALUE_INR", "NON_MOVING_VALUE_INR", "SLOW_MOVING_VALUE_INR", "OBSOLETE_VALUE_INR", "PR_COUNT", "DAYS_ON_HAND"]:
        s = k[k.kpi_code == code].sort_values("snapshot_date")
        out[code] = [{"month": r.snapshot_date, "value": round(float(r.kpi_value), 2)} for r in s.itertuples()]
    return out


def _by_dim(m, k):
    live = m[m.in_totals]
    dims = {}
    for dim, col in [("warehouse", "warehouse"), ("material_type", "material_type"),
                     ("material_group", "material_group"), ("criticality", "criticality")]:
        rows = []
        for key, g in live.groupby(col):
            tv = float(g.inventory_value_inr.sum())
            nm = float(g[g.rule_class == "NM"].inventory_value_inr.sum())
            sm = float(g[g.rule_class == "SM"].inventory_value_inr.sum())
            ob = float(g[g.rule_class == "OBSOLETE"].inventory_value_inr.sum())
            rows.append({"key": str(key), "gross_inventory_value_inr": round(tv, 2),
                         "nm_value_inr": round(nm, 2), "sm_value_inr": round(sm, 2), "obsolete_value_inr": round(ob, 2),
                         "nm_pct": round(nm / tv * 100, 2) if tv else None,
                         "sm_pct": round(sm / tv * 100, 2) if tv else None,
                         "obsolete_pct": round(ob / tv * 100, 2) if tv else None})
        dims[dim] = rows
    return dims
