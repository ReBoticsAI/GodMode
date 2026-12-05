import {
  PASSENGER_MODE_KEY,
  readStorageKey,
  writeStorageKey,
} from "@/lib/storage-keys";

/** Product name for Agent-driven shell mode. Never call this takeover. */
export const PASSENGER_MODE_LABEL = "Passenger";

export function readPassengerModeEnabled(): boolean {
  if (typeof window === "undefined") return false;
  const raw = readStorageKey(PASSENGER_MODE_KEY);
  return raw === "1" || raw === "true";
}

export function writePassengerModeEnabled(enabled: boolean): void {
  writeStorageKey(PASSENGER_MODE_KEY, enabled ? "1" : "0");
}

export function passengerBannerText(agentLabel: string): string {
  const name = agentLabel.trim() || "Agent";
  return `${PASSENGER_MODE_LABEL}: ${name} is driving GodMode. Watch, or turn Passenger off to drive yourself.`;
}
