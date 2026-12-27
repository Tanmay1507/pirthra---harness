/**
 * Reads a required environment variable and throws if it is missing or blank.
 */
export function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

/**
 * Reads a required environment variable and parses it as a finite number.
 */
export function requireNumberEnv(name: string): number {
  const raw = requireEnv(name);
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new Error(
      `Environment variable ${name} must be a valid number (got "${raw}").`
    );
  }
  return parsed;
}
