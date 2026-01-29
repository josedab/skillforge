import { Command } from 'commander';
import chalk from 'chalk';

import { output } from '../utils/output';
import { api } from '../utils/api';

interface SkillDetail {
  name: string;
  description: string;
  longDescription?: string;
  version: string;
  author: {
    username: string;
    displayName: string;
  };
  organization?: {
    slug: string;
    displayName: string;
  };
  category: string;
  pricingType: string;
  price?: number;
  currency?: string;
  downloadCount: number;
  avgRating?: number;
  reviewCount: number;
  license: string;
  repository?: string;
  documentation?: string;
  keywords: string[];
  capabilities: string[];
  latestVersion: {
    tools: Array<{
      name: string;
      description: string;
    }>;
    changelog?: string;
    publishedAt: string;
  };
  versions: Array<{
    version: string;
    publishedAt: string;
  }>;
}

export const infoCommand = new Command('info')
  .description('Get detailed information about a skill')
  .argument('<skill>', 'Skill name (e.g., @acme/jira-integration)')
  .option('-v, --version <version>', 'Show info for specific version')
  .action(async (skillName, options) => {
    try {
      const encodedName = encodeURIComponent(skillName);
      const path = options.version 
        ? `/api/v1/skills/${encodedName}/versions/${options.version}`
        : `/api/v1/skills/${encodedName}`;

      const skill = await api.get<SkillDetail>(path);

      console.log(`
${chalk.cyan.bold(skill.name)}@${skill.version}
${chalk.gray('-'.repeat(50))}

${skill.description}
${skill.longDescription ? `\n${skill.longDescription}` : ''}

${chalk.bold('Author:')} ${skill.author.displayName} (@${skill.author.username})
${skill.organization ? `${chalk.bold('Organization:')} ${skill.organization.displayName}` : ''}
${chalk.bold('License:')} ${skill.license}
${chalk.bold('Category:')} ${skill.category}

${chalk.bold('Stats:')}
  Downloads: ${formatNumber(skill.downloadCount)}
  Rating: ${skill.avgRating ? `* ${skill.avgRating.toFixed(1)} (${skill.reviewCount} reviews)` : 'No ratings yet'}

${chalk.bold('Pricing:')} ${skill.pricingType === 'FREE' ? chalk.green('Free') : chalk.yellow(`$${skill.price}/${skill.currency}/month`)}
`);

      if (skill.latestVersion.tools.length > 0) {
        console.log(`${chalk.bold('Tools Provided:')}`);
        for (const tool of skill.latestVersion.tools) {
          console.log(`  ${chalk.cyan(tool.name)}`);
          console.log(`    ${tool.description}`);
        }
      }

      if (skill.keywords.length > 0) {
        console.log(`\n${chalk.bold('Keywords:')} ${skill.keywords.join(', ')}`);
      }
      if (skill.capabilities.length > 0) {
        console.log(`${chalk.bold('Capabilities:')} ${skill.capabilities.join(', ')}`);
      }

      console.log(`\n${chalk.bold('Links:')}`);
      if (skill.repository) console.log(`  Repository: ${skill.repository}`);
      if (skill.documentation) console.log(`  Documentation: ${skill.documentation}`);

      console.log(`\n${chalk.bold('Recent Versions:')}`);
      for (const v of skill.versions.slice(0, 5)) {
        const date = new Date(v.publishedAt).toLocaleDateString();
        console.log(`  ${v.version} - ${chalk.gray(date)}`);
      }

      console.log(`\n${chalk.bold('Install:')}`);
      console.log(`  skillforge install ${skill.name}`);

    } catch (error) {
      output.error(`Failed to get skill info: ${(error as Error).message}`);
      process.exit(1);
    }
  });

function formatNumber(num: number): string {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
}
