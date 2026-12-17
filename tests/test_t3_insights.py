"""T3 insight checks: files exist and parse, areas 1-17 present, rules and label scores hold.
Labels (scoring/) are used only to score and must never appear under public/."""
import os, json, glob
import pytest

D = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "data")
ROOT = os.path.dirname(D)

INSIGHTS = ["insight_inventory_forecast", "insight_stock_status", "insight_sm_nm_obsolete",
    "insight_predicted_sm_nm", "insight_pr_advice", "insight_criticality_score", "insight_alerts",
    "insight_mrp_eligibility", "insight_rop_review", "insight_duplicates", "insight_savings",
    "insight_opportunity", "insight_budget_vs_actual", "insight_kpis", "insight_now_vs_baseline",
    "insight_variable_pay", "insight_poc"]


def load(n):
    return json.load(open(os.path.join(D, n + ".json")))


@pytest.mark.parametrize("n", INSIGHTS)
def test_insight_file_present_and_parses(n):
    d = load(n)
    assert isinstance(d, dict) and d


def test_all_17_areas_in_manifest():
    m = json.load(open(os.path.join(D, "manifest.json")))
    files = {f["file"] for f in m["files"]}
    for n in INSIGHTS:
        assert n + ".json" in files, n
    assert m["version"] == 7


def test_no_labels_under_public():
    # the label dataset (material -> test_case rows) must never be published
    for f in glob.glob(os.path.join(ROOT, "public", "**", "*"), recursive=True):
        if os.path.isfile(f) and f.endswith(".json"):
            txt = open(f, errors="ignore").read()
            assert "EARLY_DECLINE" not in txt and "planned-maintenance days" not in txt, f


def test_area3_classes_and_conversion():
    d = load("insight_sm_nm_obsolete")
    rc = {r[d["columns"].index("rule_class")] for r in d["rows"]}
    assert rc <= {"SM", "NM", "OBSOLETE"}
    assert "obsolescence_conversion_by_fy" in d


def test_area14_has_13_kpis():
    d = load("insight_kpis")
    assert len(d["rows"]) == 13
    assert "history" in d and "by_dimension_kpis_1_4" in d


def test_area17_label_scores():
    d = load("insight_poc")
    sc = d["label_scores"]
    # SM/NM/OBSOLETE should be fully found with no false alarms
    for k in ["3_SM", "3_NM", "3_OBSOLETE"]:
        assert sc[k]["missed"] == 0 and sc[k]["false_alarms"] == 0, k
    # duplicates: all 5 labelled pairs found
    assert sc["10_duplicates"]["found"] == 5 and sc["10_duplicates"]["missed"] == 0


def test_area1_backtest_uses_only_what_was_known():
    """The first month must follow from stock, orders and forecast known on 30 Sep 2025, never from actual receipts or use."""
    d = load("insight_inventory_forecast")
    assert len(d["rows"]) == 3

    def rows(name):
        t = load(name)
        return [dict(zip(t["columns"], r)) for r in t["rows"]]
    cost = {r["material_id"]: r["unit_cost_inr"] for r in rows("materials")}
    stock = {r["material_id"]: r["closing_qty"] for r in rows("stock_history") if r["snapshot_date"] == "2025-09-30"}
    for r in rows("pos"):
        not_received = not r["last_gr_date"] or r["last_gr_date"] > "2025-09-30"
        if r["po_date"] <= "2025-09-30" and not_received and r["promised_delivery_date"][:7] == "2025-10":
            stock[r["material_id"]] += r["ordered_qty"]
    for r in rows("forecast_holdout"):
        if r["ds"][:7] == "2025-10":
            stock[r["material_id"]] -= r["final_forecast"]
    expected = sum(max(0.0, q) * cost[k] for k, q in stock.items())
    assert abs(d["backtest"][0]["predicted_closing_value_inr"] - expected) < 1.0


def test_area1_names_the_spares_that_run_out():
    d = load("insight_inventory_forecast")
    zero = d["columns"].index("lines_at_zero")
    ids = [o["material_id"] for o in d["stock_outs"]]
    assert len(ids) == len(set(ids)) >= max(r[zero] for r in d["rows"])
    assert sum(o["first_month"] == "2026-01" for o in d["stock_outs"]) == d["rows"][0][zero]


def test_kpi_status_matches_the_evidence():
    k = {r[0]: r for r in load("insight_kpis")["rows"]}
    c = load("insight_kpis")["columns"]
    actual, status = c.index("actual"), c.index("status")
    assert (k[6][status] == "On track") == (k[6][actual] > 90)
    # extra duplicate pairs are unconfirmed, so finding every known pair is not enough
    assert load("insight_poc")["label_scores"]["10_duplicates"]["false_alarms"] == 0 or k[10][status] == "To confirm"


def test_area4_falling_demand_is_not_called_slow_moving():
    d = load("insight_predicted_sm_nm")
    for r in d["rows"]:
        row = dict(zip(d["columns"], r))
        assert (row["predicted_class"] == "DEMAND_FALLING") == (row["projected_idle_days"] <= 90), row["material_id"]


def test_area12_target_follows_the_sow():
    s = load("insight_opportunity")["summary"]
    assert abs(s["required_reduction_inr"] - (s["total_inventory_value_inr"] - 0.9 * s["baseline_value_inr"])) < 1.0


def test_area16_variable_pay_gated():
    d = load("insight_variable_pay")
    # pay only when both NOM and SMI fall
    if not (d["nom_falls"] and d["smi_falls"]):
        assert d["gross_variable_pay_inr"] == 0.0


def test_area11_baseline_counts_open_orders():
    s = load("insight_savings")["summary"]
    m = load("materials")
    total = 0.0
    for r in m["rows"]:
        x = dict(zip(m["columns"], r))
        if x["in_totals"] and x["rule_class"] == "ACTIVE" and x["status_rule"] != "OVERSTOCK":
            total += max(0.0, x["max_stock_qty"] - x["available_qty"] - (x["on_order_qty"] or 0)) * x["unit_cost_inr"]
    assert abs(s["baseline_order_to_max_value_inr"] - total) < 1.0


def test_area5_pr_advice_has_actions():
    d = load("insight_pr_advice")
    ai = d["columns"].index("action")
    acts = {r[ai] for r in d["rows"]}
    assert acts <= {"Raise now", "Schedule"} and len(d["rows"]) > 0


def test_area5_pr_advice_counts_stock_on_order():
    """The advised quantity tops up from min(stock + open POs, reorder point), never from stock alone, so it cannot overshoot max by more than the MOQ and multiple."""
    d = load("insight_pr_advice")
    c = d["columns"]
    mats = load("materials")
    mi, oi = mats["columns"].index("material_id"), mats["columns"].index("on_order_qty")
    on_order = {r[mi]: r[oi] for r in mats["rows"]}
    for r in d["rows"]:
        row = dict(zip(c, r))
        position = row["available_qty"] + (on_order.get(row["material_id"]) or 0)
        start = min(position, row["reorder_point_qty"])
        assert start + row["recommended_qty"] <= row["max_stock_qty"] + row["min_order_qty"] + row["order_multiple"], row["material_id"]


def test_area7_overdue_pr_alerts_exclude_prs_that_have_a_po():
    pos = load("pos")
    ordered = {(r[pos["columns"].index("pr_number")], r[pos["columns"].index("pr_item")]) for r in pos["rows"]}
    a = load("insight_alerts")
    ti, di = a["columns"].index("alert_type"), a["columns"].index("detail")
    prs = load("prs")
    pc = prs["columns"]
    by_pr = {r[pc.index("pr_number")]: r for r in prs["rows"]}
    for r in a["rows"]:
        if r[ti] == "OVERDUE_PR":
            pr_no = r[di].split()[1]
            assert (pr_no, by_pr[pr_no][pc.index("pr_item")]) not in ordered


def test_next_refresh_is_after_last_refresh():
    import datetime as dt
    r = json.load(open(os.path.join(D, "manifest.json")))["refresh"]
    last = dt.datetime.fromisoformat(r["lastRefresh"].replace("Z", "+00:00"))
    assert dt.datetime.fromisoformat(r["nextRefresh"]) > last
