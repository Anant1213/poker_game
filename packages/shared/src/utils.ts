export const nowIso = (): string => new Date().toISOString();

export const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export const toInt = (value: string | undefined, fallback: number): number => {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const toBool = (value: string | undefined, fallback = false): boolean => {
  if (!value) return fallback;
  if (value.toLowerCase() === "true") return true;
  if (value.toLowerCase() === "false") return false;
  return fallback;
};
