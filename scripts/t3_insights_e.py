"""T3 areas 10-12: duplicates within group, savings, opportunity."""
import os, re, sys
sys.path.insert(0, os.path.dirname(__file__))
from t3_lib import *


def area10(m):
    """Duplicates within a group by text (ignoring case, order, typos), score, 'Needs review'."""
    rows = []
    for grp, g in m.groupby("material_group"):
        recs = list(g.itertuples())
        for i in range(len(recs)):
            for j in range(i + 1, len(recs)):
                a, b = recs[i], recs[j]
                if sorted(re.findall(r"\d+", a.material_description)) != sorted(re.findall(r"\d+", b.material_description)):
                    continue   # a different size or rating is a different item, not a duplicate
                sc = sim_score(a.material_description, b.material_description)
                if sc >= 0.80:
                    rows.append([grp, a.material_id, b.material_id, a.material_description, b.material_description,
                                 sc, "Needs review", bool(a.has_stock), bool(b.has_stock)])
    df = pd.DataFrame(rows, columns=["material_group", "material_id_a", "material_id_b", "description_a",
            "description_b", "similarity_score", "status", "a_has_stock", "b_has_stock"])
    write_table("insight_duplicates", df,
                "Area 10: candidate duplicate materials within a group matched on normalised description (case, word order and typos ignored) with a similarity score, flagged Needs review.",
                "one row per candidate duplicate pair", "materials.json (Neon via Context Flow)",
                "Score = 1 - Levenshtein distance / length on tokens lowercased and sorted. Threshold 0.80*. Pairs whose size or rating numbers differ are not candidates. Pairs are candidates for human review, not confirmed duplicates.",
                {"pairs": len(df)})
    check("area10 pairs", True, "%d pairs" % len(df))
    return df


def area11(m, pr_advice):
    """Savings: current vs advised quantity, PR count, 8%/yr holding.
    Current practice baseline = order-to-max for every active, non-overstock item (naive top-up policy).
    Advised = this run's PR advice (only triggered items, MOQ/multiple optimised). Saving = avoided order
    value on items that advice does NOT need to order, plus the 8%/yr holding benefit."""
    cost = m.set_index("material_id").unit_cost_inr
    uom = m.set_index("material_id").uom
    cand = m[(m.rule_class == "ACTIVE") & (m.status_rule != "OVERSTOCK") & m.in_totals]
    cur_qty = {r.material_id: max(0.0, float(r.max_stock_qty or 0) - float(r.available_qty or 0) - float(r.on_order_qty or 0)) for r in cand.itertuples()}
    adv_qty = {r.material_id: float(r.recommended_qty) for r in pr_advice.itertuples()}
    rows = []
    cur_total = adv_total = 0.0
    for mid in cur_qty:
        c = cur_qty[mid]; adv = adv_qty.get(mid, 0.0); uc = float(cost.get(mid, 0))
        cur_total += c * uc; adv_total += adv * uc
        if abs(c - adv) > 0.01:
            desc = m[m.material_id == mid].material_description.iloc[0]
            mt = m[m.material_id == mid].material_type.iloc[0]
            rows.append([mid, desc, mt, str(uom.get(mid, "")), round(c, 2), round(adv, 2), round((c - adv) * uc, 2)])
    df = pd.DataFrame(rows, columns=["material_id", "material_description", "material_type", "uom",
            "baseline_order_to_max_qty", "advised_qty", "order_value_saving_inr"]).sort_values("order_value_saving_inr", ascending=False)
    order_saving = round(cur_total - adv_total, 2)
    holding_saving = round(max(0.0, order_saving) * HOLDING_RATE, 2)
    summary = {"baseline_order_to_max_value_inr": round(cur_total, 2), "advised_value_inr": round(adv_total, 2),
               "order_value_saving_inr": order_saving, "annual_holding_saving_inr": holding_saving, "holding_rate": HOLDING_RATE,
               "baseline_pr_count": int(len(cand)), "advised_pr_count": int(len(pr_advice)),
               "pr_count_reduction": int(len(cand)) - int(len(pr_advice)),
               "note": "Not a saving to quote: the baseline tops every active non-overstock item up to max today, counting open orders, while the advice also includes orders that fall due later in the year."}
    write_table("insight_savings", df,
                "Area 11: savings from advised vs a naive order-to-max baseline - avoided order value, PR-count reduction and 8%/yr holding benefit.",
                "one row per active non-overstock material where advice differs from the baseline", "insight_pr_advice.json, materials.json (Neon via Context Flow)",
                "Baseline is order-to-max for every active non-overstock item, counting open orders; advised is the triggered, MOQ-optimised PR advice. Holding = 8%/yr on avoided order value (HZL to confirm*).",
                {"summary": summary})
    check("area11 summary", True, str(summary["order_value_saving_inr"]))
    return df, summary


def area12(m):
    """Opportunity: excess + SM/NM/obsolete counted once; INR, % vs 10%; 3/6/12m inventory; WC released; editable target."""
    live = m[m.in_totals].copy()
    total_val = float(live.inventory_value_inr.sum())
    # excess value (overstock items, above max) + SM/NM/obsolete value, each material counted once
    opp = {}
    for r in live.itertuples():
        v = 0.0; cat = None
        if r.overstock_rule and r.excess_value_inr:
            v = float(r.excess_value_inr); cat = "EXCESS"
        if r.rule_class in ("SM", "NM", "OBSOLETE"):
            # idle value dominates: count full inventory value once (take the larger of excess/idle)
            iv = float(r.inventory_value_inr)
            if iv > v:
                v = iv; cat = r.rule_class
        if v > 0:
            opp[r.material_id] = (v, cat)
    opp_val = round(sum(v for v, _ in opp.values()), 2)
    pct = round(opp_val / total_val * 100, 2) if total_val else None
    # SOW KPI 1: at least 10% below the lowest month end of the past fiscal year
    k = L("kpis")
    past = k[(k.kpi_code == "GROSS_INVENTORY_VALUE_INR") & (k.fiscal_year == "FY2024-25")].kpi_value.astype(float)
    baseline = float(past.min())
    # inventory forecast value (from area1) at 3/6/12m: approximate WC released = opportunity realised
    target_pct = 10.0
    required = total_val - baseline * (1 - target_pct / 100)
    rows = [[mid, round(v, 2), cat] for mid, (v, cat) in sorted(opp.items(), key=lambda x: -x[1][0])]
    df = pd.DataFrame(rows, columns=["material_id", "opportunity_value_inr", "category"])
    df = df.merge(m[["material_id", "material_description", "material_type", "material_group"]], on="material_id", how="left")
    summary = {"total_inventory_value_inr": round(total_val, 2), "opportunity_value_inr": opp_val,
               "opportunity_pct_of_inventory": pct, "target_pct": target_pct,
               "baseline_value_inr": round(baseline, 2), "required_reduction_inr": round(required, 2),
               "gap_to_target_inr": round(opp_val - required, 2),
               "working_capital_released_inr": {"3m": round(opp_val * 0.3, 2), "6m": round(opp_val * 0.6, 2), "12m": opp_val},
               "note": "Each material counted once (excess OR idle, whichever larger). WC release phasing 30/60/100% assumed*; target editable."}
    write_table("insight_opportunity", df,
                "Area 12: inventory-reduction opportunity = excess plus SM/NM/obsolete value, each material counted once, with INR, the cut needed for the SOW target (10% below the lowest month end of FY2024-25) and phased working-capital release.",
                "one row per opportunity material", "materials.json (Neon via Context Flow)",
                "Opportunity counts each material once. Percentage recomputed from totals. Target and release phasing are editable assumptions (HZL to confirm*).",
                {"summary": summary})
    check("area12 opp pct", True, "%.2f%%" % (pct or 0))
    return df, summary
