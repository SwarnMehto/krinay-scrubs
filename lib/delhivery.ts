import "server-only";

export type DelhiveryConfigurationStatus = {
  configured: boolean;
  missing: string[];
};

export function getDelhiveryConfigurationStatus(): DelhiveryConfigurationStatus {
  const required = [
    "DELHIVERY_API_TOKEN",
    "DELHIVERY_API_BASE_URL",
    "DELHIVERY_PICKUP_LOCATION",
  ];

  const missing = required.filter(
    (name) => !process.env[name]?.trim(),
  );

  return {
    configured: missing.length === 0,
    missing,
  };
}

export function getDelhiveryTrackingUrlTemplate(): string {
  return process.env.DELHIVERY_TRACKING_URL_TEMPLATE?.trim() ?? "";
}
