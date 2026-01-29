import chalk from 'chalk';

export const output = {
  success: (message: string) => console.log(chalk.green('✓'), message),
  error: (message: string) => console.error(chalk.red('✗'), message),
  warn: (message: string) => console.log(chalk.yellow('⚠'), message),
  info: (message: string) => console.log(chalk.blue('ℹ'), message),
  
  formatInfo: (text: string) => chalk.blue(text),
  formatSuccess: (text: string) => chalk.green(text),
  formatError: (text: string) => chalk.red(text),
  formatWarn: (text: string) => chalk.yellow(text),
  
  heading: (text: string) => console.log(chalk.bold.blue(`\n${text}\n`)),
  
  skill: (name: string, version: string, description: string) => {
    console.log(`  ${chalk.cyan(name)}@${chalk.gray(version)}`);
    console.log(`    ${description}`);
  },
  
  table: (rows: string[][]) => {
    const colWidths = rows[0].map((_, i) => 
      Math.max(...rows.map(row => (row[i] || '').length))
    );
    
    rows.forEach((row, i) => {
      const formatted = row.map((cell, j) => 
        cell.padEnd(colWidths[j])
      ).join('  ');
      
      if (i === 0) {
        console.log(chalk.bold(formatted));
        console.log(chalk.gray('-'.repeat(formatted.length)));
      } else {
        console.log(formatted);
      }
    });
  },
};
