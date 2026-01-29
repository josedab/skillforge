import { Command } from 'commander';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import chalk from 'chalk';

import { output } from '../utils/output';
import { getSkillsDir } from '../utils/config';

interface LockFile {
  version: string;
  skills: Record<string, {
    version: string;
    resolved: string;
    integrity: string;
  }>;
}

export const listCommand = new Command('list')
  .alias('ls')
  .description('List installed skills')
  .option('-g, --global', 'List globally installed skills')
  .action(async () => {
    const cwd = process.cwd();
    const lockPath = join(cwd, 'skillforge.lock');

    if (!existsSync(lockPath)) {
      output.info('No skills installed in this project.');
      console.log('\nRun `skillforge install <skill>` to install a skill.');
      return;
    }

    const lockFile: LockFile = JSON.parse(readFileSync(lockPath, 'utf-8'));
    const skills = Object.entries(lockFile.skills);

    if (skills.length === 0) {
      output.info('No skills installed.');
      return;
    }

    output.heading(`Installed Skills (${skills.length})`);

    const rows = [['Name', 'Version', 'Status']];

    for (const [name, info] of skills) {
      const skillDir = join(getSkillsDir(), name.replace('/', '-'));
      const status = existsSync(skillDir) ? chalk.green('OK') : chalk.red('missing');
      rows.push([name, info.version, status]);
    }

    output.table(rows);
  });
