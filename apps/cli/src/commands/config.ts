import { Command } from 'commander';

import { output } from '../utils/output';
import { getConfig, setConfig, clearAuth } from '../utils/config';

export const configCommand = new Command('config')
  .description('Manage CLI configuration')
  .addCommand(
    new Command('get')
      .argument('<key>', 'Configuration key')
      .action((key) => {
        const config = getConfig();
        const value = config[key as keyof typeof config];
        if (value !== undefined) {
          console.log(value);
        } else {
          output.error(`Unknown config key: ${key}`);
          process.exit(1);
        }
      })
  )
  .addCommand(
    new Command('set')
      .argument('<key>', 'Configuration key')
      .argument('<value>', 'Configuration value')
      .action((key, value) => {
        if (!['apiUrl'].includes(key)) {
          output.error(`Cannot set ${key}. Only 'apiUrl' is configurable.`);
          process.exit(1);
        }
        setConfig(key as 'apiUrl', value);
        output.success(`Set ${key} = ${value}`);
      })
  )
  .addCommand(
    new Command('list')
      .action(() => {
        const config = getConfig();
        output.heading('Current Configuration');
        console.log(`  API URL:  ${config.apiUrl}`);
        console.log(`  Username: ${config.username || '(not logged in)'}`);
        console.log(`  Auth:     ${config.authToken ? 'Token' : config.apiKey ? 'API Key' : 'None'}`);
      })
  )
  .addCommand(
    new Command('logout')
      .description('Clear authentication')
      .action(() => {
        clearAuth();
        output.success('Logged out successfully');
      })
  );
