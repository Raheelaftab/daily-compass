export type ActionResult =
  | { ok: true; alerts?: string[] }
  | { ok: false; error: string };

export function ok(extra?: { alerts?: string[] }): ActionResult {
  if (extra?.alerts && extra.alerts.length > 0) {
    return { ok: true, alerts: extra.alerts };
  }
  return { ok: true };
}

export function fail(error: string): ActionResult {
  return { ok: false, error };
}
