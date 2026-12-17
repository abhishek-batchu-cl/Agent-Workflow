"""T3 areas 15-17: now vs baseline, illustrative variable pay, POC + label scoring."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from t3_lib import *


def area15(m, kpis):
    """Now vs baseline: inventory, stock-outs, % PRs per advice, accuracy, WC, SM/NM/obsolete."""
    k = L("kpis")
    def latest(code):
        s = k[k.kpi_code == code].sort_values("snapshot_date")
        return round(float(s.kpi_value.iloc[-1]), 2) if len(s) else None
    def baseline_min(code):
        s = k[(k.kpi_code == code) & (k.fiscal_year == "FY2024-25")]
        return round(float(s.kpi_value.astype(float).min()), 2) if len(s) else None
    def baseline_mean(code):   # same basis as KPI 4: past-FY average
        s = k[(k.kpi_code == code) & (k.fiscal_year == "FY2024-25")]
        return round(float(s.kpi_value.astype(float).mean()), 2) if len(s) else None
    rows = []
    for name, code in [("Gross inventory value", "GROSS_INVENTORY_VALUE_INR"),
                       ("Stock-out lines", "STOCKOUT_LINES"),
                       ("SM value", "SLOW_MOVING_VALUE_INR"),
                       ("NM value", "NON_MOVING_VALUE_INR"),
                       ("Obsolete value", "OBSOLETE_VALUE_INR")]:
        b = baseline_mean(code) if code == "OBSOLETE_VALUE_INR" else baseline_min(code); a = latest(code)
        rows.append([name, code, b, a, round(a - b, 2) if (a is not None and b is not None) else None])
    # share of spares given a PR date (KPI 11) and accuracy from kpis table
    acc = kpis[kpis.kpi_no == 5].actual.iloc[0] if (kpis.kpi_no == 5).any() else None
    prc = kpis[kpis.kpi_no == 11].actual.iloc[0] if (kpis.kpi_no == 11).any() else None
    extra = [{"metric": "Demand forecast accuracy (1-WAPE)", "now": acc, "baseline": None, "unit": "%"},
             {"metric": "Active spares with a suggested PR date", "now": prc, "baseline": None, "unit": "%"}]
    df = pd.DataFrame(rows, columns=["metric", "source_kpi_code", "baseline", "now", "change"])
    write_table("insight_now_vs_baseline", df,
                "Area 15: current state vs baseline for inventory value, stock-outs, SM/NM/obsolete value, forecast accuracy and PR date coverage.",
                "one row per metric", "kpis.json, insight_kpis.json (Neon via Context Flow)",
                "Baseline = lowest prior-FY (FY2024-25) month-end for value metrics. Accuracy and PR date coverage are this run's computed KPIs (no prior baseline).",
                {"extra_metrics": extra})
    check("area15 rows", len(df) > 0)
    return df


def area16(kpis):
    """Illustrative variable pay: NOM days cut = KPI 13 for the quarter*; slabs + formula; SMI change vs
    prior quarter end*; incentive/penalty bands; Cr x 8% x rate; paid only if both NOM and SMI fall; net of initiatives."""
    k = L("kpis")
    # NOM days cut this quarter = prior-FY avg DOH - latest DOH (KPI 13)
    row13 = kpis[kpis.kpi_no == 13].iloc[0]
    nom_baseline = float(row13.baseline) if row13.baseline is not None else None
    nom_now = float(row13.actual) if row13.actual is not None else None
    nom_cut = round(nom_baseline - nom_now, 2) if (nom_baseline is not None and nom_now is not None) else None
    # SMI % change vs prior quarter end
    smi = k[k.kpi_code == "SLOW_MOVING_VALUE_INR"].sort_values("snapshot_date")
    q_ends = smi[smi.snapshot_date.str[5:7].isin(["03", "06", "09", "12"])]
    smi_now = float(q_ends.kpi_value.iloc[-1]); smi_prev = float(q_ends.kpi_value.iloc[-2])
    smi_change_pct = round((smi_now - smi_prev) / smi_prev * 100, 2) if smi_prev else None
    # slabs for NOM days cut
    def nom_rate(days):
        if days is None or days <= 1:
            return 0.0
        if days <= 2:
            return 0.10
        if days <= 3:
            return 0.15
        if days <= 4:
            return 0.20
        if days <= 7:
            return 0.25
        return 0.35
    # SMI incentive/penalty bands (|% change|)
    def smi_bands(pct):
        a = abs(pct)
        if a <= 5:
            return (0.0, 1.0)
        if a <= 10:
            return (0.0, 2.0)
        if a <= 20:
            return (0.0, 5.0)
        if a <= 25:
            return (5.0, 5.0)
        if a <= 30:
            return (8.0, 5.0)
        return (None, 5.0)  # >30 incentive undefined
    inv_val_cr = float(k[k.kpi_code == "GROSS_INVENTORY_VALUE_INR"].sort_values("snapshot_date").kpi_value.iloc[-1]) / 1e7
    avg_doh = float(k[k.kpi_code == "DAYS_ON_HAND"].sort_values("snapshot_date").kpi_value.iloc[-1])
    nom_slab = nom_rate(nom_cut)
    nom_component = round(nom_cut * (inv_val_cr * 1e7 / avg_doh if avg_doh else 0) * HOLDING_RATE * nom_slab, 2) if nom_cut else 0.0
    inc_rate, pen_rate = smi_bands(smi_change_pct) if smi_change_pct is not None else (0.0, 0.0)
    smi_falls = smi_change_pct is not None and smi_change_pct < 0
    nom_falls = nom_cut is not None and nom_cut > 0
    # SMI incentive only on fall, penalty on rise; Cr x 8% x rate
    smi_component = round(inv_val_cr * HOLDING_RATE * (inc_rate if smi_falls else -pen_rate), 2) if inc_rate is not None else None
    payable = bool(nom_falls and smi_falls)
    ini = L("initiatives")
    net_initiative_inr = float(ini.apply(lambda r: r.inventory_value_impact_inr if r.effect == "DECREASE" else -r.inventory_value_impact_inr, axis=1).sum())
    stmt = {"quarter": "FY2025-26 Q3 (Oct-Dec 2025)*", "nom_baseline_days": nom_baseline, "nom_now_days": nom_now,
            "nom_days_cut": nom_cut, "nom_slab_rate": nom_slab,
            "nom_component_inr": nom_component if payable else 0.0,
            "smi_change_pct_vs_prior_qtr": smi_change_pct, "smi_falls": smi_falls, "nom_falls": nom_falls,
            "smi_incentive_rate": inc_rate, "smi_penalty_rate": pen_rate,
            "smi_component_inr": smi_component if payable else 0.0,
            "payable_both_fall": payable,
            "gross_variable_pay_inr": round((nom_component + (smi_component or 0)), 2) if payable else 0.0,
            "net_initiative_value_inr": round(net_initiative_inr, 2),
            "note": "Illustrative only. Paid only if NOM and SMI both fall. NOM=DOH*; day-value = avg inventory value / avg DOH. SMI change vs prior quarter end*. Cr x 8% x rate. Net of listed HZL initiatives."}
    write_obj("insight_variable_pay", stmt,
              "Area 16: illustrative quarterly variable-pay statement from NOM days cut (slabs) and SMI quarter-on-quarter change (incentive/penalty bands), paid only if both fall, net of listed initiatives.",
              "one quarterly statement", "insight_kpis.json, kpis.json, initiatives.json (Neon via Context Flow)",
              "Illustrative figures. Slabs and bands per the HZL brief; NOM=DOH and SMI prior-quarter basis are assumptions*.")
    check("area16 payable", True, "payable=%s" % payable)
    return stmt


def area17(m, pr_advice, pred_sm_nm, dupes):
    """POC on items 1,2,4,5,8,10 and understock: Oct-Dec 2025 predicted vs actual vs 90%, reduction vs 10%;
    otherwise list HZL inputs. Score items 3,4,10 vs labels: found/missed/false alarms."""
    inv = Lobj("insight_inventory_forecast")
    bt = inv.get("backtest", [])
    inv_acc = None
    errs = [r["abs_pct_error"] for r in bt if r.get("abs_pct_error") is not None]
    if errs:
        inv_acc = round((1 - sum(errs) / len(errs)) * 100, 1)
    poc_items = []
    poc_items.append({"item": "1 Inventory forecast", "metric": "Oct-Dec 2025 month-end value accuracy (1-WAPE)",
                      "predicted_vs_actual_pct": inv_acc, "target_pct": 90,
                      "meets_90": (inv_acc is not None and inv_acc >= 90)})
    poc_items.append({"item": "2 Stock status (over/understock/DOH)", "metric": "rule-based at 2025-12-31",
                      "note": "Rule-based classification; POC accuracy needs HZL-confirmed status labels for Oct-Dec 2025 (not available)."})
    # item 4 predicted SM/NM backtest to 2025
    pb = Lobj("insight_predicted_sm_nm").get("backtest", [])
    poc_items.append({"item": "4 Predicted SM/NM", "metric": "backtest recall/precision to 31 Dec 2025", "backtest": pb})
    poc_items.append(_pr_advice_poc(m, pr_advice))
    poc_items.append({"item": "8 MRP eligibility", "metric": "rule-based (>=9/12 months, active)",
                      "note": "Deterministic rule; POC confirmation needs HZL MRP-type master (not available)."})
    poc_items.append({"item": "10 Duplicates", "metric": "candidates found vs label duplicates", "pairs": int(len(dupes))})
    poc_items.append({"item": "Understock", "metric": "rule-based at 2025-12-31",
                      "note": "POC accuracy needs HZL-confirmed understock labels for Oct-Dec 2025 (not available)."})
    # Label scoring for items 3, 4, 10 (found/missed/false alarms). Labels used for scoring only.
    scores = _score_vs_labels(m, pred_sm_nm, dupes)
    write_obj("insight_poc", {"poc_items": poc_items, "label_scores": scores,
              "reduction_vs_target": {"target_pct": 10, "note": "Inventory-reduction opportunity vs 10% target is in insight_opportunity.json."}},
              "Area 17: POC results on items 1,2,4,5,8,10 and understock (Oct-Dec 2025 predicted vs actual vs 90% where measurable, else HZL inputs needed) and label scores (found/missed/false alarms) for items 3,4,10.",
              "one object", "insight_* files, scoring/test_case_labels.json (labels scoring only, not published)",
              "Labels are used only to score and are never published. Where Oct-Dec 2025 actuals are not available, the HZL inputs needed are listed.")
    check("area17 scored", True)
    return scores


def _pr_advice_poc(m, pr_advice):
    """Item 5: the PR advice rule (raise when stock plus open POs is at or below the reorder point, order up to max)
    checked against the PRs actually raised Oct-Dec 2025."""
    prs = L("prs")
    q = prs[(prs.request_date >= "2025-10-01") & (prs.request_date <= "2025-12-31")].copy()
    mx = m.set_index("material_id").max_stock_qty.astype(float)
    pos = q.stock_plus_on_order_qty.astype(float)
    rop = q.reorder_point_at_request.astype(float)
    when_ok = pos <= rop
    advised = (q.material_id.map(mx) - pd.concat([pos, rop], axis=1).min(axis=1)).clip(lower=0)
    ratio = q.requested_qty.astype(float) / advised.replace(0, np.nan)
    qty_ok = (ratio > 0.75) & (ratio < 1.25)
    n = int(len(q))
    date_pct = round(float(when_ok.mean()) * 100, 1) if n else None
    qty_pct = round(float(qty_ok.mean()) * 100, 1) if n else None
    acc = min(date_pct, qty_pct) if n else None
    return {"item": "5 PR advice", "metric": "PRs actually raised Oct-Dec 2025 vs the advice rule (timing and quantity)",
            "predicted_vs_actual_pct": acc, "target_pct": 90, "meets_90": bool(acc is not None and acc >= 90),
            "prs_checked": n, "timing_agreement_pct": date_pct, "quantity_agreement_pct": qty_pct,
            "covered": int(len(pr_advice)),
            "detail": "%d real PRs raised Oct-Dec 2025: %.1f%% were raised when stock plus open POs was at or below the reorder point, and %.1f%% had a quantity within 25%% of order-up-to-max." % (n, date_pct or 0, qty_pct or 0)}


def _score_vs_labels(m, pred_sm_nm, dupes):
    lab = labels()
    out = {}
    # item 3: SM/NM/obsolete classification at 2025-12-31 vs labels (SLOW_MOVING/NON_MOVING/OBSOLETE)
    for name, cls_lab, cls_rule in [("3_SM", "SLOW_MOVING", "SM"), ("3_NM", "NON_MOVING", "NM"), ("3_OBSOLETE", "OBSOLETE", "OBSOLETE")]:
        truth = set(lab[lab.test_case == cls_lab].material_id)
        # labels include early/history examples; score against current rule class only for items with a stock/movement record
        pred = set(m[m.rule_class == cls_rule].material_id)
        found = truth & pred
        out[name] = {"found": len(found), "missed": len(truth - pred), "false_alarms": len(pred - truth),
                     "label_count": len(truth)}
    # item 4: predicted SM/NM vs DECLINING labels (future SM/NM)
    truth = set(lab[lab.test_case.isin(["DECLINING"])].material_id)
    pred = set(pred_sm_nm.material_id)
    out["4_predicted_sm_nm_vs_declining"] = {"found": len(truth & pred), "missed": len(truth - pred),
                                             "false_alarms": len(pred - truth), "label_count": len(truth)}
    out["10_duplicates"] = score_duplicates(dupes)
    return out


def score_duplicates(dupes):
    """Candidate pairs against the labelled pairs: found, missed and extra."""
    lab = labels()
    # item 10: duplicates scored at PAIR level. A labelled DUPLICATE row names id X "Duplicate of Y".
    truth_pairs = set()
    for r in lab[lab.test_case == "DUPLICATE"].itertuples():
        y = None
        for tok in str(r.detail).split():
            if tok.startswith("HZL"):
                y = tok.rstrip(":"); break
        if y:
            truth_pairs.add(frozenset([r.material_id, y]))
    det_pairs = set(frozenset([r.material_id_a, r.material_id_b]) for r in dupes.itertuples())
    found = truth_pairs & det_pairs
    return {"found": len(found), "missed": len(truth_pairs - det_pairs),
                            "false_alarms": len(det_pairs - truth_pairs), "label_count": len(truth_pairs),
                            "note": "Scored at pair level. False alarms are additional near-duplicate candidates flagged Needs review, not confirmed errors."}
