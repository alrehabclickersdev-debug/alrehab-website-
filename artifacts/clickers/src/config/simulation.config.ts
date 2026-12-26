/**
 * Centralized Configuration — Temporary Website Unavailability Simulation (Frontend Only)
 *
 * The simulation activates automatically between `START_DATE` and `END_DATE` when
 * `ENABLE_SIMULATION` is `true`, and automatically stops displaying once `END_DATE`
 * is reached — restoring the normal website without any backend or database changes.
 *
 * To immediately disable and remove the overlay at any time:
 * Set `ENABLE_SIMULATION` to `false` and redeploy the frontend.
 */
export interface CyberSimulationConfig {
  /** Master enable/disable switch. Set to `false` to disable completely. */
  ENABLE_SIMULATION: boolean;
  /** ISO-8601 date/time when the scheduled simulation period begins (inclusive). */
  START_DATE: string;
  /** ISO-8601 date/time when the simulation automatically expires and normal site returns. */
  END_DATE: string;
  /** Whether a single session automatically dismisses after SIMULATION_DURATION (false = active for entire date window). */
  AUTO_RETURN: boolean;
  /** Diagnostic cycle duration in milliseconds. */
  SIMULATION_DURATION: number;
}

export const SIMULATION_CONFIG: CyberSimulationConfig = {
  ENABLE_SIMULATION: true,
  START_DATE: '2026-12-01T00:00:00',
  END_DATE: '2027-01-31T23:59:59',
  AUTO_RETURN: false,
  SIMULATION_DURATION: 12000,
};

/**
 * Pure date-window evaluator. Returns `true` only when `ENABLE_SIMULATION` is true
 * and `now` falls within `[START_DATE, END_DATE]`.
 */
export function isSimulationWindowActive(
  config: CyberSimulationConfig = SIMULATION_CONFIG,
  now: Date = new Date()
): boolean {
  if (!config.ENABLE_SIMULATION) return false;

  const nowMs = now.getTime();
  if (Number.isNaN(nowMs)) return false;

  if (config.START_DATE) {
    const startMs = new Date(config.START_DATE).getTime();
    if (!Number.isNaN(startMs) && nowMs < startMs) return false;
  }

  if (config.END_DATE) {
    const endMs = new Date(config.END_DATE).getTime();
    if (!Number.isNaN(endMs) && nowMs > endMs) return false;
  }

  return true;
}
