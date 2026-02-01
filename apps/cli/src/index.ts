#!/usr/bin/env node

import { Command } from 'commander';

import { initCommand } from './commands/init';
import { loginCommand } from './commands/login';
import { searchCommand } from './commands/search';
import { browseCommand } from './commands/browse';
import { installCommand } from './commands/install';
import { updateCommand } from './commands/update';
import { uninstallCommand, cleanCommand, pruneCommand } from './commands/uninstall';
import { publishCommand } from './commands/publish';
import { listCommand } from './commands/list';
import { infoCommand } from './commands/info';
import { configCommand } from './commands/config';
import { testCommand } from './commands/test';
import { validateCommand } from './commands/validate';

const program = new Command();

program
  .name('skillforge')
  .description('CLI for the SkillForge Copilot Agent Skills Marketplace')
  .version('0.0.1');

// Register commands
program.addCommand(initCommand);
program.addCommand(loginCommand);
program.addCommand(searchCommand);
program.addCommand(browseCommand);
program.addCommand(installCommand);
program.addCommand(updateCommand);
program.addCommand(uninstallCommand);
program.addCommand(cleanCommand);
program.addCommand(pruneCommand);
program.addCommand(publishCommand);
program.addCommand(listCommand);
program.addCommand(infoCommand);
program.addCommand(configCommand);
program.addCommand(testCommand);
program.addCommand(validateCommand);

program.parse();
