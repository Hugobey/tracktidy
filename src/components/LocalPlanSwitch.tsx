import { isLocalDev, setLocalDevPlan } from '../lib/pro.ts';
import { usePro } from './pro-context.ts';

export function LocalPlanSwitch() {
  const pro = usePro();
  if (!isLocalDev()) return null;

  return (
    <div className="plan-switch" role="group" aria-label="Local plan">
      <span className="plan-switch-label">Plan</span>
      <button type="button" aria-pressed={!pro.pro} onClick={() => setLocalDevPlan('free')}>
        Free
      </button>
      <button type="button" aria-pressed={pro.pro} onClick={() => setLocalDevPlan('pro')}>
        Pro
      </button>
    </div>
  );
}
