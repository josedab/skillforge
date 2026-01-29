import Conf from 'conf';
import { homedir } from 'os';
import { join } from 'path';

export interface CliConfig {
  apiUrl: string;
  authToken?: string;
  apiKey?: string;
  username?: string;
}

const config = new Conf<CliConfig>({
  projectName: 'skillforge',
  defaults: {
    apiUrl: 'https://api.skillforge.dev',
  },
});

export function getConfig(): CliConfig {
  return {
    apiUrl: config.get('apiUrl'),
    authToken: config.get('authToken'),
    apiKey: config.get('apiKey'),
    username: config.get('username'),
  };
}

export function setConfig(key: keyof CliConfig, value: string | undefined): void {
  if (value === undefined) {
    config.delete(key);
  } else {
    config.set(key, value);
  }
}

export function clearAuth(): void {
  config.delete('authToken');
  config.delete('apiKey');
  config.delete('username');
}

export function isAuthenticated(): boolean {
  return !!(config.get('authToken') || config.get('apiKey'));
}

export function getSkillsDir(): string {
  return join(process.cwd(), 'node_modules', '.skillforge');
}

export function getConfigDir(): string {
  return join(homedir(), '.skillforge');
}
