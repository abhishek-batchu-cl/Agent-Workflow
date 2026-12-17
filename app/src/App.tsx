import { useApp } from './app/state'
import { Shell } from './components/Shell'
import { Summary } from './screens/Summary'
import { Overview } from './screens/Overview'
import { Visibility } from './screens/Visibility'
import { MtdYtd } from './screens/MtdYtd'
import { StockStatus } from './screens/StockStatus'
import { Idle } from './screens/Idle'
import { Forecast } from './screens/Forecast'
import { Requirements } from './screens/Requirements'
import { InventoryForecast } from './screens/InventoryForecast'
import { PrAdvice } from './screens/PrAdvice'
import { Criticality } from './screens/Criticality'
import { Alerts } from './screens/Alerts'
import { Planning } from './screens/Planning'
import { Mrp } from './screens/Mrp'
import { Value } from './screens/Value'
import { Budget } from './screens/Budget'
import { Kpis } from './screens/Kpis'
import { VariablePay } from './screens/VariablePay'
import { Notifications } from './screens/Notifications'
import { Milestones } from './screens/Milestones'
import { Reports } from './screens/Reports'

const SCREENS: Record<string, () => React.ReactElement> = {
  summary: Summary,
  overview: Overview,
  visibility: Visibility,
  'mtd-ytd': MtdYtd,
  'stock-status': StockStatus,
  idle: Idle,
  forecast: Forecast,
  requirements: Requirements,
  'inventory-forecast': InventoryForecast,
  pr: PrAdvice,
  criticality: Criticality,
  alerts: Alerts,
  planning: Planning,
  mrp: Mrp,
  value: Value,
  budget: Budget,
  kpis: Kpis,
  'variable-pay': VariablePay,
  notifications: Notifications,
  milestones: Milestones,
  reports: Reports,
}

export default function App() {
  const { route } = useApp()
  const Screen = SCREENS[route] ?? Summary
  return (
    <Shell>
      <Screen />
    </Shell>
  )
}
