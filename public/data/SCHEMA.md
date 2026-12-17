# public/data SCHEMA (v7)

Source: Neon `neondb.public` through Context Flow (fresh syncs on 2026-12-12; T3 insights added 2026-12-13). Plant HZL_DEMO_01 only, material types ZSPR and ZSPN, no all-plants rows. Data as of **2025-12-31** (latest month-end in Neon).  
Every file is `{file, asOf, columns[], rows[][]}` (compact JSON, dates YYYY-MM-DD, missing = null) except `dims.json` (object of lists) and `manifest.json`.
Quantity rows carry `uom` (EA, L, SET); quantities are never added across uoms. Value is INR. `*` = assumed, HZL to confirm. PR, mail, push and the HZL environment: **Simulated - not connected**.

## Rules applied
- Idle-day bands from the last 261 issue to the as-of date: Active 0-90, SM 91-180, NM 181-365, Obsolete >365*. Rules beat source flags; mismatches are in `materials.json` (`class_mismatch`, `status_mismatch`, `dim_class_mismatch`).
- Overstock: available > 1.5 x max stock. Excess = available - max, overstock items only. Understock/critical shortage split follows the source flag* (no documented split rule).
- FY April-March; halves Apr-Sep (H1) and Oct-Mar (H2). Net consumption = 261 issues - 262 returns, daily, 0 when none.
- 5 material codes (HZL1900001-5) have no stock row: kept in `materials.json` (has_stock=false, in_totals=false), excluded from all totals.
- Neon `test_case_labels` (71 rows) is for scoring only and is not published.

## Files

| file | rows | purpose |
|---|---|---|
| materials.json | 97 | Material master and as-of stock position with rule-based idle-day class and stock status (flags kept beside the rules; mismatches marked). |
| inventory_summary.json | 64 | As-of 2025-12-31 stock summary: quantity per uom (never added across uoms), INR value and overstock excess (above max, overstock items only). |
| stock_wh.json | 92 | Stock by warehouse (storage location) at 2025-12-31 per material, with uom. |
| stock_history.json | 4416 | Month-end stock history 2022-01 to 2025-12. |
| kpis.json | 1046 | Monthly KPI series for HZL_DEMO_01 as provided by Neon (simulated POC figures). |
| reorder.json | 63 | Source reorder recommendations at 2025-12-31 (qty to max, MOQ and multiple applied by source) with the rule class and status beside them. |
| plan_vs_actual.json | 687 | Business plan vs actual PO and GR value by month, group and type (Variance = Plan - PO; positive = under plan). |
| consumption_daily.json | 134412 | Daily net consumption (movement 261 issues minus 262 returns) per material, dense calendar, 0 when none. |
| dims.json | 128 | Reference dimensions: plant, warehouses, PR types (with shutdown flag), suppliers, criticality, groups, fiscal calendar, equipment, idle bands and stock rules. |
| categories.json | 12 | Proposed business categories per material group (category > group > type hierarchy). |
| prs.json | 1978 | Purchase requisitions 2022-01..2025-12 for ZSPR/ZSPN at HZL_DEMO_01: type, status, dates and shutdown link. |
| pos.json | 1938 | Purchase orders with ordered qty (from PR), receipts, PO-to-GR days and open quantity. |
| grs.json | 1986 | Goods receipts. |
| lead_times.json | 770 | Lead time PO-to-first-GR per material and supplier (mean, spread) beside the master planned delivery days. |
| pipeline_open_pos.json | 52 | Open purchase orders (pipeline) with promised delivery dates at 2025-12-31. |
| shutdowns.json | 10 | Shutdown events 2022-2026 (completed and planned). |
| shutdown_schedule.json | 172 | Planned material requirement per shutdown and equipment. |
| seasonality.json | 720 | Monthly seasonality, trend and expected level factor by material group, 2022-2026 (forecast period flagged). |
| maintenance_orders.json | 983 | Maintenance orders with equipment type and criticality. |
| maintenance_requirements.json | 1498 | Planned maintenance material requirement per order (planned_maintenance_qty source). |
| projects.json | 12 | Project requirements on due dates (kept separate from the run-rate forecast). |
| rop_history.json | 151 | Reorder point change history. |
| budgets.json | 572 | Budget vs actual consumption and PR value (INR) by month, group and type. |
| initiatives.json | 9 | HZL-directed initiatives affecting inventory value (used to net variable pay). |
| insurance.json | 3 | Insurance spares (insurance_spare_flag = Y) with stock vs safety stock. |
| obsolete_since.json | 12 | Materials obsolete by rule (idle > 365 days) or flagged with an obsolete-since date, with the date from source and by rule. |
| forecast.json | 35405 | Daily 2026 net consumption forecast per material|plant: original (per-demand-type best method), P10-P90 (recalibrated from backtest errors), adjusted (monthly correction) and listed zero-demand items |
| forecast_holdout.json | 27740 | 2025 backtest (BACKTEST, not a live forecast): actual vs Context Flow model vs naive, seasonal naive, average rate, Croston/SBA, base+planned maintenance; final = chosen method per demand type; P10-P90 native and recalibrated |
| forecast_adjustment.json | 1140 | Monthly correction ledger: Oct-Dec 2025 backtest (original, actual, deviation, adjusted, gain) and the 2026 corrections applied to the adjusted series |
| requirement_forecast.json | 291 | Requirement per material and plant cumulative 2026-01-01 to 31 Mar / 30 Jun / 31 Dec 2026: gross, safety stock from lead-time mean/spread, stock, open PO due, net (min 0), INR, first shortage date and PR date |
| forecast_backtest.json | 1 | Backtest metrics (BACKTEST): daily MAE/WAPE/bias, WAPE at 90/180/365 days and monthly WAPE, by demand type, material group, XYZ, class and shutdown day vs naive, seasonal naive, average rate, Croston/SBA, base+planned maintenance; method chosen per demand type; P10-P90 coverage before/after recalibration |
| forecast_series.json | 76 | Series master for the forecast: demand type (classified from training period only), method chosen for 2026, per-series 2025 backtest WAPE for model and baselines |
| insight_inventory_forecast.json | 3 | Area 1: projected month-end inventory value for Jan-Mar 2026 = opening + receipts (open POs due) |
| insight_stock_status.json | 35 | Area 2: items flagged understock, critical shortage, overstock or DOH over 180 days, each with its reason (rule-based). |
| insight_sm_nm_obsolete.json | 3 | Area 3: SM, NM and obsolete item count and INR value at 2025-12-31 (rule-based idle bands). |
| insight_predicted_sm_nm.json | 7 | Area 4: active items projected to become SM/NM (or obsolete), or whose demand is falling steeply, in 3, 6 and 12 months, with a risk score and reason, from the adjusted forecast. |
| insight_pr_advice.json | 57 | Area 5: PR advice for active, non-overstock items |
| insight_criticality_score.json | 92 | Area 6: H/M/L overall criticality with a 0-1 score from material criticality, stockout risk, cover vs lead time and shutdown relevance. |
| insight_alerts.json | 77 | Area 7: alert feed |
| insight_mrp_eligibility.json | 97 | Area 8: MRP Eligible when used in at least 9 of the last 12 months and active, else Manual; with months used and a H2-vs-H1 2025 demand trend. |
| insight_rop_review.json | 92 | Area 9: suggested ROP and safety stock vs current, flagged when they deviate by more than 10%, with the count of historical ROP changes. |
| insight_duplicates.json | 8 | Area 10: candidate duplicate materials within a group matched on normalised description (case, word order and typos ignored) with a similarity score, flagged Needs review. |
| insight_savings.json | 53 | Area 11: savings from advised vs a naive order-to-max baseline |
| insight_opportunity.json | 27 | Area 12: inventory-reduction opportunity = excess plus SM/NM/obsolete value, each material counted once, with INR, the cut needed for the SOW target (10% below the lowest month end of FY2024-25) and phased working-capital release. |
| insight_budget_vs_actual.json | 811 | Area 13: budget vs actual for CY2024 and CY2025 by month, quarter and calendar-YTD, across category > group > type |
| insight_kpis.json | 13 | Area 14: KPIs 1-13 with baseline, target, actual, status and period. KPIs 1-3 baseline = lowest prior-FY month-end; 4 = value that became obsolete in the past FY; 5-11 baseline N/A (process/model). KPIs 1-4 broken down by dimension. |
| insight_now_vs_baseline.json | 5 | Area 15: current state vs baseline for inventory value, stock-outs, SM/NM/obsolete value, forecast accuracy and PR date coverage. |
| insight_variable_pay.json | 1 | Area 16: illustrative quarterly variable-pay statement from NOM days cut (slabs) and SMI quarter-on-quarter change (incentive/penalty bands), paid only if both fall, net of listed initiatives. |
| insight_poc.json | 1 | Area 17: POC results on items 1,2,4,5,8,10 and understock (Oct-Dec 2025 predicted vs actual vs 90% where measurable, else HZL inputs needed) and label scores (found/missed/false alarms) for items 3,4,10. |
| insight_forecast_caveats.json | 1 | T2 QA findings carried into T3: intermittent 2026 planned-maintenance coverage (per-series gap, advisory demand floor and review flag) and the per-type method choice re-scored out of sample (chosen on Jan-Jun 2025, scored on Jul-Dec 2025). |

### materials.json
- Purpose: Material master and as-of stock position with rule-based idle-day class and stock status (flags kept beside the rules; mismatches marked).
- Grain: one row per material (ZSPR/ZSPN), plant HZL_DEMO_01
- Rows: 97
- Source tables: Neon public.dim_material, inventory_classification, material_plant_classification, ref_material_group, fact_inventory_snapshot parts, fact_material_movement parts
- Caveats: 5 codes have no stock row (has_stock=false, in_totals=false) and are excluded from every total. Idle days are computed from the last 261 issue to 2025-12-31. dim_* class and *_all_plants fields describe all plants and are not used for HZL_DEMO_01 totals. Max/SS/ROP are plant values.
- Fields: `plant_id` (string), `material_id` (string), `material_description` (string), `material_type` (string), `material_group` (string), `material_subgroup` (string), `uom` (string), `unit_cost_inr` (number), `criticality` (string), `abc_class` (string), `xyz_class` (string), `insurance_spare_flag` (string), `shutdown_material_flag` (string), `shutdown_material_flag_plant` (string), `repairable_flag` (string), `shelf_life_days` (number), `min_order_qty` (number), `order_multiple` (number), `planned_delivery_days` (number), `first_use_date` (string), `material_created_date` (string), `has_stock` (string), `in_totals` (string), `warehouse` (string), `available_qty` (number), `blocked_qty` (number), `quality_inspection_qty` (number), `reserved_qty` (number), `in_transit_qty` (number), `on_order_qty` (number), `inventory_value_inr` (number), `safety_stock_qty` (number), `reorder_point_qty` (number), `max_stock_qty` (number), `trailing_12m_demand_qty` (number), `t12m_net_qty_calc` (number), `doh_source` (number), `doh_calc` (number), `last_issue_261_date` (string), `idle_days` (number), `rule_class` (string), `flag_class` (string), `dim_class` (string), `class_mismatch` (string), `dim_class_mismatch` (string), `status_rule` (string), `flag_status` (string), `status_mismatch` (string), `overstock_rule` (string), `excess_qty` (number), `excess_value_inr` (number), `status_reason` (string), `classification_reason` (string), `forecast_method` (string), `plant_demand_class` (string), `dim_demand_class` (string), `obsolete_since_date_source` (string)

### inventory_summary.json
- Purpose: As-of 2025-12-31 stock summary: quantity per uom (never added across uoms), INR value and overstock excess (above max, overstock items only).
- Grain: dimension x key x uom
- Rows: 64
- Source tables: derived from materials.json (Neon via Context Flow)
- Caveats: Only the 92 materials with stock are summed. Value is INR and may be added across uoms; quantity may not.
- Fields: `dimension` (string), `key` (string), `uom` (string), `materials` (number), `available_qty` (number), `inventory_value_inr` (number), `overstock_items` (number), `excess_qty` (number), `excess_value_inr` (number)

### stock_wh.json
- Purpose: Stock by warehouse (storage location) at 2025-12-31 per material, with uom.
- Grain: one row per material in its warehouse
- Rows: 92
- Source tables: Neon public.inventory_classification, fact_inventory_snapshot parts
- Caveats: Each material sits in one storage location in the source.
- Fields: `material_id` (string), `material_type` (string), `warehouse` (string), `uom` (string), `available_qty` (number), `blocked_qty` (number), `quality_inspection_qty` (number), `reserved_qty` (number), `in_transit_qty` (number), `on_order_qty` (number), `inventory_value_inr` (number)

### stock_history.json
- Purpose: Month-end stock history 2022-01 to 2025-12.
- Grain: month-end x material
- Rows: 4416
- Source tables: Neon public.fact_inventory_snapshot_part_001..004
- Caveats: closing_value_inr = closing_qty x current unit_cost_inr (assumed constant*). demand_qty is the source monthly demand.
- Fields: `snapshot_date` (string), `material_id` (string), `warehouse` (string), `uom` (string), `closing_qty` (number), `blocked_qty` (number), `quality_inspection_qty` (number), `reserved_qty` (number), `in_transit_qty` (number), `on_order_qty` (number), `demand_qty` (number), `closing_value_inr` (number)

### kpis.json
- Purpose: Monthly KPI series for HZL_DEMO_01 as provided by Neon (simulated POC figures).
- Grain: kpi_code x month-end
- Rows: 1046
- Source tables: Neon public.inventory_kpi_monthly
- Caveats: Simulated demo figures. Source KPI rows are not split by material type; reconcile with inventory_summary before use. 11 codes run 48 months, 14 codes 37 months.
- Fields: `snapshot_date` (string), `posting_month` (string), `fiscal_year` (string), `fiscal_month` (number), `kpi_code` (string), `kpi_value` (number), `kpi_uom` (string), `scenario_label` (string)

### reorder.json
- Purpose: Source reorder recommendations at 2025-12-31 (qty to max, MOQ and multiple applied by source) with the rule class and status beside them.
- Grain: one row per recommended material
- Rows: 63
- Source tables: Neon public.reorder_recommendation
- Caveats: Source recommendations; T3 recomputes timing from stock plus pipeline. Rows for non-active or overstock items are kept and visible through rule_class/status_rule.
- Fields: `priority` (string), `as_of_date` (string), `data_origin` (string), `material_id` (string), `open_po_qty` (number), `open_pr_qty` (number), `shutdown_id` (string), `available_qty` (number), `max_stock_qty` (number), `min_order_qty` (number), `order_multiple` (number), `recommended_qty` (number), `safety_stock_qty` (number), `recommendation_id` (string), `reorder_point_qty` (number), `estimated_value_inr` (number), `recommended_pr_date` (string), `source_posting_date` (null), `recommendation_reason` (string), `shutdown_material_flag` (string), `uom` (string), `rule_class` (string), `status_rule` (string), `criticality` (string)

### plan_vs_actual.json
- Purpose: Business plan vs actual PO and GR value by month, group and type (Variance = Plan - PO; positive = under plan).
- Grain: calendar_month x material_group x material_type x shutdown_driven
- Rows: 687
- Source tables: Neon public.business_plan_vs_actual
- Caveats: Values in INR. variance_inr/variance_pct are the source columns; variance_plan_minus_po_inr is recomputed.
- Fields: `variance_inr` (number), `variance_pct` (number), `material_type` (string), `calendar_month` (string), `material_group` (string), `plan_value_inr` (number), `shutdown_driven` (string), `actual_gr_value_inr` (number), `actual_po_value_inr` (number), `manual_override_inr` (null), `plan_basis_value_inr` (number), `variance_plan_minus_po_inr` (number), `uom` (string)

### consumption_daily.json
- Purpose: Daily net consumption (movement 261 issues minus 262 returns) per material, dense calendar, 0 when none.
- Grain: day x material (92 materials with movements, 2022-01-01..2025-12-31)
- Rows: 134412
- Source tables: Neon public.fact_material_movement_part_001..003
- Caveats: 5 materials without any movement are not listed (see materials.json). Net can be negative on days with only returns.
- Fields: `posting_date` (string), `material_id` (string), `uom` (string), `net_qty` (number), `issue_261_qty` (number), `return_262_qty` (number)

### dims.json
- Purpose: Reference dimensions: plant, warehouses, PR types (with shutdown flag), suppliers, criticality, groups, fiscal calendar, equipment, idle bands and stock rules.
- Grain: one object, several small lists
- Rows: 128
- Source tables: Neon public.dim_plant, dim_storage_location, dim_pr_type, dim_supplier, ref_criticality, ref_material_group, ref_fiscal_month, dim_equipment
- Caveats: Only HZL_DEMO_01 rows. Material type labels are proposed*.

### categories.json
- Purpose: Proposed business categories per material group (category > group > type hierarchy).
- Grain: one row per material group
- Rows: 12
- Source tables: Neon public.category_map
- Caveats: Proposed mapping, not confirmed by HZL*.
- Fields: `material_group` (string), `business_category` (string), `status` (string), `source_status` (string)

### prs.json
- Purpose: Purchase requisitions 2022-01..2025-12 for ZSPR/ZSPN at HZL_DEMO_01: type, status, dates and shutdown link.
- Grain: one row per PR item
- Rows: 1978
- Source tables: Neon public.fact_purchase_requisition, fact_purchase_requisition_v2, dim_pr_type
- Caveats: Shutdown flag = recorded or inferred shutdown link. Type ZSPR is only partly shutdown driven; inferred links are marked. 40 PRs are CANCELLED. PR system is Simulated - not connected.
- Fields: `pr_number` (string), `pr_item` (string), `material_id` (string), `uom` (string), `pr_type` (string), `type_shutdown_driven` (string), `status` (string), `priority` (string), `request_date` (string), `approval_date` (string), `required_date` (string), `requested_qty` (number), `approved_qty` (number), `shutdown_id` (string), `shutdown_id_inferred` (string), `shutdown_link` (string), `shutdown_link_basis` (string), `shutdown_flag` (string), `stock_plus_on_order_qty` (number), `reorder_point_at_request` (number)

### pos.json
- Purpose: Purchase orders with ordered qty (from PR), receipts, PO-to-GR days and open quantity.
- Grain: one row per PO item
- Rows: 1938
- Source tables: Neon public.fact_purchase_order joined to fact_purchase_requisition and fact_goods_receipt
- Caveats: Ordered qty is the approved PR qty (PO table carries no quantity*). Open qty = ordered - received for OPEN/OPEN_DELAYED.
- Fields: `po_number` (string), `po_item` (string), `pr_number` (string), `pr_item` (string), `material_id` (string), `uom` (string), `supplier_id` (string), `status` (string), `po_date` (string), `promised_delivery_date` (string), `first_gr_date` (string), `last_gr_date` (string), `po_to_gr_days` (number), `ordered_qty` (number), `received_qty` (number), `rejected_qty` (number), `open_qty` (number), `unit_price_inr` (number), `po_value_inr` (number), `expedited_flag` (string)

### grs.json
- Purpose: Goods receipts.
- Grain: one row per GR line
- Rows: 1986
- Source tables: Neon public.fact_goods_receipt
- Caveats: PARTIAL receipts have several lines per PO item.
- Fields: `gr_number` (string), `gr_item` (string), `po_number` (string), `po_item` (string), `material_id` (string), `uom` (string), `supplier_id` (string), `status` (string), `posting_date` (string), `received_qty` (number), `rejected_qty` (number)

### lead_times.json
- Purpose: Lead time PO-to-first-GR per material and supplier (mean, spread) beside the master planned delivery days.
- Grain: material x supplier
- Rows: 770
- Source tables: derived from pos.json / grs.json (Neon)
- Caveats: std_days is empty with one PO. Lead time from PO date to first GR; PR-to-PO delay is not included.
- Fields: `material_id` (string), `supplier_id` (string), `po_count` (number), `mean_days` (number), `std_days` (number), `min_days` (number), `max_days` (number), `uom` (string), `master_planned_days` (number)

### pipeline_open_pos.json
- Purpose: Open purchase orders (pipeline) with promised delivery dates at 2025-12-31.
- Grain: one row per open PO item
- Rows: 52
- Source tables: Neon public.fact_purchase_order, fact_goods_receipt, fact_purchase_requisition
- Caveats: Promised dates come from the PO. Open qty by material is reconciled to snapshot on_order_qty in manifest checks.
- Fields: `po_number` (string), `material_id` (string), `uom` (string), `supplier_id` (string), `status` (string), `po_date` (string), `promised_delivery_date` (string), `ordered_qty` (number), `received_qty` (null), `open_qty` (number), `days_to_promised` (number), `overdue_vs_asof` (string)

### shutdowns.json
- Purpose: Shutdown events 2022-2026 (completed and planned).
- Grain: one row per shutdown event
- Rows: 10
- Source tables: Neon public.dim_shutdown_event, fact_shutdown_schedule
- Caveats: 2026 events are PLANNED; plan dates, not actuals.
- Fields: `status` (string), `shutdown_id` (string), `planned_end_date` (string), `is_backcast_period` (string), `planned_start_date` (string), `scheduled_materials` (number), `scheduled_lines` (number), `duration_days` (number), `fiscal_year` (string)

### shutdown_schedule.json
- Purpose: Planned material requirement per shutdown and equipment.
- Grain: shutdown x equipment x material
- Rows: 172
- Source tables: Neon public.fact_shutdown_schedule
- Caveats: required_qty in the material's uom.
- Fields: `material_id` (string), `shutdown_id` (string), `equipment_id` (string), `required_qty` (number), `uom` (string)

### seasonality.json
- Purpose: Monthly seasonality, trend and expected level factor by material group, 2022-2026 (forecast period flagged).
- Grain: month x material group
- Rows: 720
- Source tables: Neon public.seasonality_monthly
- Caveats: Index is derived from value consumption 2022-2025; manual overrides below.
- Fields: `trend_factor` (number), `season_factor` (number), `calendar_month` (string), `material_group` (string), `calendar_month_no` (number), `is_forecast_period` (string), `expected_level_factor` (number)

### maintenance_orders.json
- Purpose: Maintenance orders with equipment type and criticality.
- Grain: one row per maintenance order
- Rows: 983
- Source tables: Neon public.dim_maintenance_order, dim_equipment
- Caveats: Backcast periods flagged.
- Fields: `priority` (string), `equipment_id` (string), `maintenance_type` (string), `planned_end_date` (string), `requirement_date` (string), `is_backcast_period` (string), `planned_start_date` (string), `maintenance_order_id` (string), `equipment_type` (string), `equipment_criticality` (string)

### maintenance_requirements.json
- Purpose: Planned maintenance material requirement per order (planned_maintenance_qty source).
- Grain: one row per order x material
- Rows: 1498
- Source tables: Neon public.fact_maintenance_requirement
- Fields: `status` (string), `pr_type` (string), `material_id` (string), `required_qty` (number), `planned_month` (string), `maintenance_order_id` (string), `uom` (string), `equipment_id` (string), `maintenance_type` (string), `requirement_date` (string)

### projects.json
- Purpose: Project requirements on due dates (kept separate from the run-rate forecast).
- Grain: one row per project x material
- Rows: 12
- Source tables: Neon public.fact_project_requirement
- Caveats: Synthetic demo data (data_origin).
- Fields: `project_id` (string), `data_origin` (string), `material_id` (string), `project_name` (string), `required_qty` (number), `required_date` (string), `uom` (string)

### rop_history.json
- Purpose: Reorder point change history.
- Grain: one row per change
- Rows: 151
- Source tables: Neon public.fact_rop_change_history
- Caveats: Synthetic demo data (data_origin).
- Fields: `mrp_type` (string), `change_date` (string), `data_origin` (string), `material_id` (string), `change_reason` (string), `lead_time_days` (number), `new_reorder_point_qty` (number), `old_reorder_point_qty` (number), `avg_daily_demand_at_change` (number), `uom` (string)

### budgets.json
- Purpose: Budget vs actual consumption and PR value (INR) by month, group and type.
- Grain: calendar_month x material_group x material_type
- Rows: 572
- Source tables: Neon public.budget_consumption_pr
- Caveats: Months 2024-01..2025-12. Synthetic demo data.
- Fields: `data_origin` (string), `actual_pr_inr` (number), `material_type` (string), `pr_budget_inr` (number), `calendar_month` (string), `material_group` (string), `actual_consumption_inr` (number), `consumption_budget_inr` (number), `uom` (string)

### initiatives.json
- Purpose: HZL-directed initiatives affecting inventory value (used to net variable pay).
- Grain: one row per initiative x material x event
- Rows: 9
- Source tables: Neon public.fact_hzl_initiative
- Caveats: Synthetic demo data; impact in INR.
- Fields: `effect` (string), `data_origin` (string), `material_id` (string), `initiative_id` (string), `effective_date` (string), `initiative_name` (string), `inventory_value_impact_inr` (number), `uom` (string)

### insurance.json
- Purpose: Insurance spares (insurance_spare_flag = Y) with stock vs safety stock.
- Grain: one row per insurance spare
- Rows: 3
- Source tables: Neon public.dim_material, inventory_classification
- Caveats: 3 materials; see stock_at_or_above_ss.
- Fields: `material_id` (string), `material_description` (string), `material_type` (string), `uom` (string), `criticality` (string), `has_stock` (string), `available_qty` (number), `safety_stock_qty` (number), `reorder_point_qty` (number), `max_stock_qty` (number), `inventory_value_inr` (number), `status_rule` (string), `rule_class` (string), `stock_at_or_above_ss` (string)

### obsolete_since.json
- Purpose: Materials obsolete by rule (idle > 365 days) or flagged with an obsolete-since date, with the date from source and by rule.
- Grain: one row per material
- Rows: 12
- Source tables: Neon public.dim_material, inventory_classification, fact_material_movement
- Caveats: Rule date = last 261 issue + 366 days*. Where source and rule dates differ both are shown. No-stock codes are kept, valued 0.
- Fields: `material_id` (string), `material_type` (string), `uom` (string), `has_stock` (string), `rule_class` (string), `dim_nm_sm_class` (string), `last_issue_261_date` (string), `idle_days` (number), `source_obsolete_since` (string), `rule_obsolete_since` (string), `fiscal_year_source` (string), `fiscal_year_rule` (string), `since_basis` (string), `available_qty` (number), `inventory_value_inr` (number)

## Known mismatches (rules vs flags)
```
{"flag_vs_rule_class": 0, "flag_vs_rule_status": 0, "dim_class_vs_rule_class": 5, "available_vs_snapshot_closing_diff_lines": 0}
```
`dim_class_vs_rule_class` = 5 are the no-stock codes (no movement, so no rule class). `available_vs_snapshot_closing_diff_lines` = 0.
<!-- T2 -->

## T2 forecast files (v6)

Context Flow AutoML experiment `6b1d8c65f624f0875def47cb` (time_series, predictionLength 365, preset fast, primary metric RMSE, engine onprem, 76 series, 111,036 training rows 2022-01-01..2025-12-31). Train asset `6b1d8c3218d083fc09824bdf`, forecast asset `6b1d8d91f624f0875def47d7`, known-covariate asset `6b1d8c5718d083fc09824be0`. Best model WeightedEnsemble, validation RMSE 66.10 (Theta 67.54, ETS 68.15, SeasonalNaive 76.96). **Covariates used:** material_type, shutdown_day, planned_maintenance_qty, season_index - all four passed as knownCovariateColumns (future values present for every series and day of 2026). Trained on past shutdowns (2022-2025), passed for 2026 (planned shutdown SD0049 20 Mar-3 Apr, SD0050 16-23 Sep).  
Demand types are classified from the training period only (backtest: 2022-2024; forecast: 2022-2025); spikes are never removed. Where the model loses for a demand type the best baseline is used (shown in `method`). Backtest rows are labelled BACKTEST.

Method per demand type (2025 holdout): declining -> croston_sba (daily_wape 0.4014); intermittent -> base_plus_pm (monthly_wape 0.0024); steady -> model (daily_wape 0.1284); variable -> model (daily_wape 0.1017).

### forecast.json
- Purpose: Daily 2026 net consumption forecast per material|plant: original (per-demand-type best method), P10-P90 (recalibrated from backtest errors), adjusted (monthly correction) and listed zero-demand items
- Grain: series_id x day (2026-01-01..2026-12-31), 76 moving series + zero-demand listed materials
- Rows: 35405
- Source tables: Neon via Context Flow: facts-train/future syncs (fact_material_movement parts, dim_shutdown_event, fact_maintenance_requirement, seasonality_monthly), AutoML experiment forecast asset; baselines computed by script
- Caveats: model_mean = Context Flow mean forecast (blank-free); original = chosen method per demand type; adjusted differs from original only where a correction factor is listed in forecast_adjustment. Planned maintenance quantity is inside the forecast (covariate / base+pm), so requirement_forecast does not add it again. Zero-demand rows: forecast = planned maintenance requirements only.
- Fields: `series_id` (number), `material_id` (number), `ds` (number), `uom` (number), `demand_type` (number), `method` (number), `shutdown_day` (number), `planned_maintenance_qty` (number), `model_mean` (number), `original` (number), `p10` (number), `p90` (number), `factor` (number), `adjusted` (number), `adj_p10` (number), `adj_p90` (number), `reason` (number)

### forecast_holdout.json
- Purpose: 2025 backtest (BACKTEST, not a live forecast): actual vs Context Flow model vs naive, seasonal naive, average rate, Croston/SBA, base+planned maintenance; final = chosen method per demand type; P10-P90 native and recalibrated
- Grain: series_id x day (2025-01-01..2025-12-31), 76 moving series
- Rows: 27740
- Source tables: Neon via Context Flow (actuals: net 261-262 movements); Context Flow forecast-evaluation download (model); baselines by script
- Caveats: Actuals are Neon movements, not test_case_labels. Demand type is classified from 2022-2024 only. final_p10/final_p90 calibration is in-sample on 2025 (see forecast_backtest.json split check).
- Fields: `series_id` (number), `material_id` (number), `ds` (number), `uom` (number), `demand_type` (number), `shutdown_day` (number), `planned_maintenance_qty` (number), `actual` (number), `model_mean` (number), `model_p10` (number), `model_p90` (number), `naive` (number), `snaive7` (number), `snaive365` (number), `avg_rate` (number), `croston_sba` (number), `base_plus_pm` (number), `final_method` (number), `final_forecast` (number), `final_p10` (number), `final_p90` (number)

### forecast_adjustment.json
- Purpose: Monthly correction ledger: Oct-Dec 2025 backtest (original, actual, deviation, adjusted, gain) and the 2026 corrections applied to the adjusted series
- Grain: series_id x month
- Rows: 1140
- Source tables: forecast_holdout (actuals from Neon), forecast
- Caveats: Gain = |original-actual| - |adjusted-actual| in quantity (uom per row). 2026: only January can be corrected (December 2025 actuals are the latest); later months are corrected as actuals arrive, using the same script.
- Fields: `phase` (number), `series_id` (number), `month` (number), `demand_type` (number), `original_qty` (number), `actual_qty` (number), `deviation_pct` (number), `prior_month_deviation_pct` (number), `applied` (number), `correction_factor` (number), `adjusted_qty` (number), `gain_qty` (number), `uom` (number), `material_id` (number)

### requirement_forecast.json
- Purpose: Requirement per material and plant cumulative 2026-01-01 to 31 Mar / 30 Jun / 31 Dec 2026: gross, safety stock from lead-time mean/spread, stock, open PO due, net (min 0), INR, first shortage date and PR date
- Grain: material x plant x horizon (97 materials x 3 horizons)
- Rows: 291
- Source tables: forecast.json (adjusted), projects.json, pipeline_open_pos.json, lead_times.json, materials.json (stock, current SS, unit cost) - Neon via Context Flow
- Caveats: Project requirements (12 lines, source data_origin SYNTHETIC) are on their due dates and not part of the forecast. Planned maintenance is inside the forecast only (no double count). Safety stock z=1.65* (95%) is assumed, HZL to confirm; current Neon SS shown beside it. Quantities are per uom; INR = qty x unit cost. in_totals=false rows (no stock row) are excluded from totals. Open POs are counted at promised date (overdue POs count as due now).
- Fields: `material_id` (number), `plant_id` (number), `series_id` (number), `material_type` (number), `material_group` (number), `uom` (number), `rule_class` (number), `demand_type` (number), `method` (number), `horizon_end` (number), `horizon_label` (number), `forecast_original_qty` (number), `forecast_adjusted_qty` (number), `planned_maintenance_in_forecast_qty` (number), `project_qty` (number), `gross_qty` (number), `safety_stock_qty` (number), `safety_stock_current_qty` (number), `stock_qty` (number), `open_po_due_qty` (number), `net_qty` (number), `unit_cost_inr` (number), `gross_value_inr` (number), `net_value_inr` (number), `lead_time_mean_days` (number), `lead_time_std_days` (number), `lead_time_source` (number), `safety_stock_basis` (number), `first_shortage_date` (number), `pr_date` (number), `pr_timing_note` (number), `has_stock` (number), `in_totals` (number), `reason` (number)

### forecast_backtest.json
- Purpose: Backtest metrics (BACKTEST): daily MAE/WAPE/bias, WAPE at 90/180/365 days and monthly WAPE, by demand type, material group, XYZ, class and shutdown day vs naive, seasonal naive, average rate, Croston/SBA, base+planned maintenance; method chosen per demand type; P10-P90 coverage before/after recalibration
- Grain: one object (metrics by slice)
- Rows: 1
- Source tables: forecast_holdout.json
- Caveats: Never read a single overall RMSE: use per-type results. Wape = sum|a-f|/sum a, bias = (sum f - sum a)/sum a, quantities only within the same uom (all spares EA/L/SET summed as quantity units - treat overall as indicative*).

### forecast_series.json
- Purpose: Series master for the forecast: demand type (classified from training period only), method chosen for 2026, per-series 2025 backtest WAPE for model and baselines
- Grain: series_id (76 moving materials at HZL_DEMO_01)
- Rows: 76
- Source tables: Neon via Context Flow (net 261-262 history); script classification
- Caveats: demand_type_backtest uses 2022-2024 only; demand_type_forecast uses 2022-2025 for the 2026 forecast. Spikes are kept. Moving items = a 261 issue on or after 2025-07-04 (last 180 days).
- Fields: `series_id` (number), `material_id` (number), `plant_id` (number), `demand_type_backtest` (number), `demand_type_forecast` (number), `zero_share_train` (number), `top5pct_share` (number), `cv_nonshutdown` (number), `yoy_ratio` (number), `material_type` (number), `material_group` (number), `xyz_class` (number), `rule_class` (number), `uom` (number), `unit_cost_inr` (number), `criticality` (number), `method_2026` (number), `wape_2025_model` (number), `wape_2025_naive` (number), `wape_2025_snaive365` (number), `wape_2025_base_plus_pm` (number), `bias_2025_model` (number), `mae_2025_model` (number)

Quantities are in the material's `uom` (EA, L, SET); value columns are INR. `*` = assumed, HZL to confirm: monthly correction threshold 20%, z = 1.65 for safety stock, moving item = a 261 issue in the last 180 days of history. PR, mail, push and the HZL environment: **Simulated - not connected**.

## Insight files (T3)

Computed by script from the published data and the forecast; rules beat source flags. Each insight row carries its reason. `*` = assumed, HZL to confirm. Labels (`scoring/test_case_labels.json`) are used only to score areas 3/4/10 and are never published.

### insight_inventory_forecast.json
- Purpose: Area 1. Area 1: projected month-end inventory value for Jan-Mar 2026 = opening + receipts (open POs due) - forecast consumption, floored at 0.
- Grain: one row per forecast month
- Rows: 3
- Source tables: materials.json, forecast.json, pipeline_open_pos.json, stock_history.json, pos.json, forecast_holdout.json (Neon via Context Flow)
- Caveats: Projected on the adjusted forecast; value in INR. stock_outs lists the spares that reach zero, with the demand that cannot be met; orders already past their promised date on 31 Dec are not counted as arriving. Backtest (BACKTEST) walks the same method over Oct-Dec 2025 using only opening stock, orders open on 30 Sep and the holdout forecast. Orders placed after 30 Sep are not known then and are left out. The holdout forecast uses completed maintenance orders, which flatters it slightly. no_change_abs_pct_error is the error of assuming stock stays as it was on 30 Sep.
- Fields: `month` (string), `projected_opening_value_inr` (number), `receipts_value_inr` (number), `forecast_consumption_value_inr` (number), `projected_closing_value_inr` (number), `lines_at_zero` (number)

### insight_stock_status.json
- Purpose: Area 2. Area 2: items flagged understock, critical shortage, overstock or DOH over 180 days, each with its reason (rule-based).
- Grain: one row per flagged material
- Rows: 35
- Source tables: materials.json (Neon via Context Flow)
- Caveats: Rules beat source flags. DOH from last-365d net consumption; blank when no demand. Only in-totals (stocked) materials.
- Fields: `plant_id` (string), `material_id` (string), `material_description` (string), `material_type` (string), `material_group` (string), `uom` (string), `criticality` (string), `available_qty` (number), `safety_stock_qty` (number), `reorder_point_qty` (number), `max_stock_qty` (number), `inventory_value_inr` (number), `days_on_hand` (number), `status` (string), `doh_over_180` (string), `rule_class` (string), `reason` (string)

### insight_sm_nm_obsolete.json
- Purpose: Area 3. Area 3: SM, NM and obsolete item count and INR value at 2025-12-31 (rule-based idle bands).
- Grain: one row per class (SM/NM/OBSOLETE)
- Rows: 3
- Source tables: materials.json, obsolete_since.json (Neon via Context Flow)
- Caveats: Rules beat source flags. Value in INR; quantity is not summed across mixed uoms. Obsolescence conversion (newly-obsolete value by FY*) in the conversion block.
- Fields: `rule_class` (string), `materials` (number), `value_inr` (number)

### insight_predicted_sm_nm.json
- Purpose: Area 4. Area 4: active items projected to become SM/NM (or obsolete), or whose demand is falling steeply, in 3, 6 and 12 months, with a risk score and reason, from the adjusted forecast.
- Grain: one row per material x horizon that is predicted to lapse
- Rows: 7
- Source tables: materials.json, forecast.json, forecast_series.json (Neon via Context Flow)
- Caveats: Projection carries the last expected demand day from the forecast; risk from demand type and 2025 backtest WAPE. Backtest (BACKTEST) trains to 2024-12-31 and scores on 2025-03/06/12 month-ends; it tests a simpler rule (sharp recent fall or use in 6 months or fewer), not the rule that makes this list.
- Fields: `material_id` (string), `material_description` (string), `material_type` (string), `material_group` (string), `uom` (string), `criticality` (string), `inventory_value_inr` (number), `horizon` (string), `horizon_end` (string), `projected_idle_days` (number), `predicted_class` (string), `demand_type` (string), `risk_score` (number), `risk_level` (string), `reason` (string)

### insight_pr_advice.json
- Purpose: Area 5. Area 5: PR advice for active, non-overstock items - date stock plus pipeline reaches ROP, quantity to max (MOQ and multiple applied), 'Raise now' with days overdue at or below ROP, shutdown flag and PR type.
- Grain: one row per advised material
- Rows: 57
- Source tables: materials.json, forecast.json, pipeline_open_pos.json, requirement_forecast.json (Neon via Context Flow)
- Caveats: Projected position = stock + open PO due by date - cumulative adjusted forecast. PR date = ROP hit date - (lead time mean + 1 sd). PR type: ZSDN for shutdown materials, otherwise the material's usual PR type from the PR history (ZMNT, ZSTD or ZSPR).
- Fields: `material_id` (string), `material_description` (string), `material_type` (string), `material_group` (string), `uom` (string), `criticality` (string), `available_qty` (number), `reorder_point_qty` (number), `max_stock_qty` (number), `min_order_qty` (number), `order_multiple` (number), `recommended_qty` (number), `rop_hit_date` (string), `pr_date` (string), `action` (string), `days_overdue` (number), `lead_time_mean_days` (number), `shutdown_material` (string), `pr_type` (string), `recommended_value_inr` (number)

### insight_criticality_score.json
- Purpose: Area 6. Area 6: H/M/L overall criticality with a 0-1 score from material criticality, stockout risk, cover vs lead time and shutdown relevance.
- Grain: one row per stocked material
- Rows: 92
- Source tables: materials.json, requirement_forecast.json (Neon via Context Flow)
- Caveats: Equipment criticality is folded into the shutdown and material-criticality weights (no direct material-equipment link in HZL_DEMO_01)*. Weights 0.4/0.25/0.2/0.15; HZL to confirm*.
- Fields: `material_id` (string), `material_description` (string), `material_type` (string), `material_criticality` (string), `material_crit_weight` (number), `stockout_risk` (number), `cover_vs_lead` (number), `shutdown_weight` (number), `criticality_score` (number), `criticality_level` (string), `lead_time_mean_days` (number), `days_on_hand` (number), `shutdown_material` (string)

### insight_alerts.json
- Purpose: Area 7. Area 7: alert feed - over/understock, SM/NM, predicted SM/NM, PR timing, overdue PR and PO, each with severity, owner, action and Rule or Prediction basis.
- Grain: one row per alert
- Rows: 77
- Source tables: materials.json, pipeline_open_pos.json, prs.json, insight_pr_advice.json, insight_predicted_sm_nm.json (Neon via Context Flow)
- Caveats: Rule-based and prediction-based alerts are separated by the basis column. Excess-on-order is covered by OVERSTOCK with open-PO detail.
- Fields: `material_id` (string), `alert_type` (string), `severity` (string), `owner` (string), `action` (string), `basis` (string), `detail` (string), `material_description` (string), `material_type` (string)

### insight_mrp_eligibility.json
- Purpose: Area 8. Area 8: MRP Eligible when used in at least 9 of the last 12 months and active, else Manual; with months used and a H2-vs-H1 2025 demand trend.
- Grain: one row per material
- Rows: 97
- Source tables: materials.json, consumption_daily.json (Neon via Context Flow)
- Caveats: Months counted from 261 issues in 2025. Trend is H2/H1 2025 issue qty (>+/-10%).
- Fields: `material_id` (string), `material_description` (string), `material_type` (string), `uom` (string), `rule_class` (string), `months_used_last_12` (number), `mrp_recommendation` (string), `demand_trend` (string), `issue_qty_h1_2025` (number), `issue_qty_h2_2025` (number)

### insight_rop_review.json
- Purpose: Area 9. Area 9: suggested ROP and safety stock vs current, flagged when they deviate by more than 10%, with the count of historical ROP changes.
- Grain: one row per stocked material
- Rows: 92
- Source tables: materials.json, rop_history.json, requirement_forecast.json, consumption_daily.json (Neon via Context Flow)
- Caveats: Suggested ROP = avg daily demand (2025) x lead-time mean + suggested safety stock (z=1.65*). ROP history detail in rop_history.json.
- Fields: `material_id` (string), `material_description` (string), `material_type` (string), `uom` (string), `avg_daily_demand` (number), `lead_time_mean_days` (number), `current_rop` (number), `suggested_rop` (number), `rop_deviation_pct` (number), `current_safety_stock` (number), `suggested_safety_stock` (number), `ss_deviation_pct` (number), `review_flag` (string), `rop_change_count` (number)

### insight_duplicates.json
- Purpose: Area 10. Area 10: candidate duplicate materials within a group matched on normalised description (case, word order and typos ignored) with a similarity score, flagged Needs review.
- Grain: one row per candidate duplicate pair
- Rows: 8
- Source tables: materials.json (Neon via Context Flow)
- Caveats: Score = 1 - Levenshtein distance / length on tokens lowercased and sorted. Threshold 0.80*. Pairs whose size or rating numbers differ are not candidates. Pairs are candidates for human review, not confirmed duplicates.
- Fields: `material_group` (string), `material_id_a` (string), `material_id_b` (string), `description_a` (string), `description_b` (string), `similarity_score` (number), `status` (string), `a_has_stock` (string), `b_has_stock` (string)

### insight_savings.json
- Purpose: Area 11. Area 11: savings from advised vs a naive order-to-max baseline - avoided order value, PR-count reduction and 8%/yr holding benefit.
- Grain: one row per active non-overstock material where advice differs from the baseline
- Rows: 53
- Source tables: insight_pr_advice.json, materials.json (Neon via Context Flow)
- Caveats: Baseline is order-to-max for every active non-overstock item, counting open orders; advised is the triggered, MOQ-optimised PR advice. Holding = 8%/yr on avoided order value (HZL to confirm*).
- Fields: `material_id` (string), `material_description` (string), `material_type` (string), `uom` (string), `baseline_order_to_max_qty` (number), `advised_qty` (number), `order_value_saving_inr` (number)

### insight_opportunity.json
- Purpose: Area 12. Area 12: inventory-reduction opportunity = excess plus SM/NM/obsolete value, each material counted once, with INR, the cut needed for the SOW target (10% below the lowest month end of FY2024-25) and phased working-capital release.
- Grain: one row per opportunity material
- Rows: 27
- Source tables: materials.json (Neon via Context Flow)
- Caveats: Opportunity counts each material once. Percentage recomputed from totals. Target and release phasing are editable assumptions (HZL to confirm*).
- Fields: `material_id` (string), `opportunity_value_inr` (number), `category` (string), `material_description` (string), `material_type` (string), `material_group` (string)

### insight_budget_vs_actual.json
- Purpose: Area 13. Area 13: budget vs actual for CY2024 and CY2025 by month, quarter and calendar-YTD, across category > group > type - consumption and PR from budgets, PO and GR from plan vs actual.
- Grain: period_type x period x category x group x type
- Rows: 811
- Source tables: budgets.json, plan_vs_actual.json, categories.json (Neon via Context Flow)
- Caveats: Consumption/PR budget and actual from budgets; PO/GR from plan_vs_actual (both are INR). Category mapping proposed*. Warehouse not in these sources (N/A). Variance = Plan - PO (positive = under plan).
- Fields: `period_type` (string), `period` (string), `business_category` (string), `material_group` (string), `material_type` (string), `consumption_budget_inr` (number), `actual_consumption_inr` (number), `pr_budget_inr` (number), `actual_pr_inr` (number), `plan_value_inr` (number), `actual_po_value_inr` (number), `actual_gr_value_inr` (number), `consumption_variance_inr` (number), `pr_variance_inr` (number), `po_variance_plan_minus_po_inr` (number)

### insight_kpis.json
- Purpose: Area 14. Area 14: KPIs 1-13 with baseline, target, actual, status and period. KPIs 1-3 baseline = lowest prior-FY month-end; 4 = value that became obsolete in the past FY; 5-11 baseline N/A (process/model). KPIs 1-4 broken down by dimension.
- Grain: one row per KPI (1-13)
- Rows: 13
- Source tables: kpis.json and the insight files (Neon via Context Flow)
- Caveats: Model/process KPIs (5-11) are computed in this run; source-series KPIs (1-4, 12, 13) read inventory_kpi_monthly. Small-base percentages show the INR base in by_dimension. Targets per the HZL brief*.
- Fields: `kpi_no` (number), `kpi_name` (string), `source_kpi_code` (string), `unit` (string), `baseline` (number), `actual` (number), `target` (string), `good_direction` (string), `status` (string), `period` (string), `has_source_series` (string)

### insight_now_vs_baseline.json
- Purpose: Area 15. Area 15: current state vs baseline for inventory value, stock-outs, SM/NM/obsolete value, forecast accuracy and PR date coverage.
- Grain: one row per metric
- Rows: 5
- Source tables: kpis.json, insight_kpis.json (Neon via Context Flow)
- Caveats: Baseline = lowest prior-FY (FY2024-25) month-end for value metrics. Accuracy and PR date coverage are this run's computed KPIs (no prior baseline).
- Fields: `metric` (string), `source_kpi_code` (string), `baseline` (number), `now` (number), `change` (number)

### insight_variable_pay.json
- Purpose: Area 16. Area 16: illustrative quarterly variable-pay statement from NOM days cut (slabs) and SMI quarter-on-quarter change (incentive/penalty bands), paid only if both fall, net of listed initiatives.
- Grain: one quarterly statement
- Rows: 1 (object, not a row table)
- Source tables: insight_kpis.json, kpis.json, initiatives.json (Neon via Context Flow)
- Caveats: Illustrative figures. Slabs and bands per the HZL brief; NOM=DOH and SMI prior-quarter basis are assumptions*.

### insight_poc.json
- Purpose: Area 17. Area 17: POC results on items 1,2,4,5,8,10 and understock (Oct-Dec 2025 predicted vs actual vs 90% where measurable, else HZL inputs needed) and label scores (found/missed/false alarms) for items 3,4,10.
- Grain: one object
- Rows: 1 (object, not a row table)
- Source tables: insight_* files, scoring/test_case_labels.json (labels scoring only, not published)
- Caveats: Labels are used only to score and are never published. Where Oct-Dec 2025 actuals are not available, the HZL inputs needed are listed.

### insight_forecast_caveats.json
- Purpose: Forecast caveats (T2 QA findings). T2 QA findings carried into T3: intermittent 2026 planned-maintenance coverage (per-series gap, advisory demand floor and review flag) and the per-type method choice re-scored out of sample (chosen on Jan-Jun 2025, scored on Jul-Dec 2025).
- Grain: one object: two findings, one row per intermittent series and one block per demand type
- Rows: 1 (object, not a row table)
- Source tables: forecast.json, forecast_holdout.json, forecast_backtest.json, maintenance_requirements.json, materials.json (Neon via Context Flow)
- Caveats: The advisory floor is not applied to the published forecast*. Out-of-sample scores use a half-year split of the same 2025 holdout, which is the only labelled period available.

