import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";

const FAB_CONFIG_DIR = ".fab";
const API_KEY_FILE = "api-key.txt";

/**
 * Get the path to the fab config directory (~/.fab)
 */
export function getConfigDir(): string {
  return join(homedir(), FAB_CONFIG_DIR);
}

/**
 * Get the path to the API key file (~/.fab/api-key.txt)
 */
export function getApiKeyPath(): string {
  return join(getConfigDir(), API_KEY_FILE);
}

/**
 * Read the API key from the config file.
 * Returns null if the file doesn't exist or is empty.
 */
export function readApiKeyFromConfig(): string | null {
  const apiKeyPath = getApiKeyPath();

  if (!existsSync(apiKeyPath)) {
    return null;
  }

  try {
    const content = readFileSync(apiKeyPath, "utf-8").trim();
    return content || null;
  } catch {
    return null;
  }
}

/**
 * Get the API key from (in order of precedence):
 * 1. Provided value (e.g., from CLI flag)
 * 2. FAB_API_KEY environment variable
 * 3. ~/.fab/api-key.txt config file
 */
export function getApiKey(providedKey?: string): string | undefined {
  if (providedKey) {
    return providedKey;
  }

  if (process.env.FAB_API_KEY) {
    return process.env.FAB_API_KEY;
  }

  const configKey = readApiKeyFromConfig();
  if (configKey) {
    return configKey;
  }

  return undefined;
}
