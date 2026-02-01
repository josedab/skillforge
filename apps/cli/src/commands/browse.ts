import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';

import { output } from '../utils/output';
import { api } from '../utils/api';

interface SkillSummary {
  id: string;
  name: string;
  description: string;
  version: string;
  author: {
    username: string;
    displayName: string;
  };
  category: string;
  pricingType: string;
  price?: number;
  downloadCount: number;
  avgRating?: number;
  reviewCount: number;
}

interface BrowseResponse {
  skills: SkillSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

const CATEGORIES = [
  { value: 'INTEGRATIONS', label: 'Integrations', emoji: '🔌' },
  { value: 'ANALYSIS', label: 'Analysis', emoji: '🔍' },
  { value: 'CODE_GENERATION', label: 'Code Generation', emoji: '⚙️' },
  { value: 'DOCUMENTATION', label: 'Documentation', emoji: '📝' },
  { value: 'TESTING', label: 'Testing', emoji: '🧪' },
  { value: 'DEVOPS', label: 'DevOps', emoji: '🚀' },
  { value: 'DATA', label: 'Data', emoji: '📊' },
  { value: 'SECURITY', label: 'Security', emoji: '🔒' },
  { value: 'OTHER', label: 'Other', emoji: '📦' },
];

export const browseCommand = new Command('browse')
  .description('Browse skills by category')
  .argument('[category]', 'Category to browse (integrations, analysis, testing, etc.)')
  .option('-p, --page <number>', 'Page number', '1')
  .option('-l, --limit <number>', 'Results per page', '10')
  .option('--free', 'Show only free skills')
  .option('--paid', 'Show only paid skills')
  .option('-s, --sort <sort>', 'Sort by: downloads, rating, newest, name', 'downloads')
  .action(async (categoryArg, options) => {
    // If no category provided, show category list
    if (!categoryArg) {
      output.heading('Skill Categories');
      console.log();
      
      console.log('  Browse skills by category:\n');
      CATEGORIES.forEach(cat => {
        console.log(`    ${cat.emoji}  ${chalk.cyan(cat.value.toLowerCase().padEnd(16))} ${cat.label}`);
      });
      
      console.log(`\n  ${chalk.gray('Usage:')} skillforge browse <category>`);
      console.log(`  ${chalk.gray('Example:')} skillforge browse integrations\n`);
      return;
    }

    // Find matching category
    const category = CATEGORIES.find(
      c => c.value.toLowerCase() === categoryArg.toLowerCase() ||
           c.label.toLowerCase() === categoryArg.toLowerCase()
    );

    if (!category) {
      output.error(`Unknown category: ${categoryArg}`);
      console.log(`\nAvailable categories: ${CATEGORIES.map(c => c.value.toLowerCase()).join(', ')}`);
      process.exit(1);
    }

    const spinner = ora(`Browsing ${category.label} skills...`).start();

    try {
      const params = new URLSearchParams({
        category: category.value,
        page: options.page,
        limit: options.limit,
        sort: options.sort,
      });

      if (options.free) {
        params.set('priceType', 'free');
      } else if (options.paid) {
        params.set('priceType', 'paid');
      }

      const response = await api.get<BrowseResponse>(`/api/v1/skills?${params}`);
      
      spinner.stop();

      const { skills, pagination } = response;

      if (skills.length === 0) {
        output.info(`No skills found in ${category.label} category.`);
        return;
      }

      output.heading(`${category.emoji} ${category.label} Skills`);
      console.log(chalk.gray(`  Showing ${skills.length} of ${pagination.total} skills (page ${pagination.page}/${pagination.totalPages})\n`));

      skills.forEach((skill, index) => {
        const rank = (pagination.page - 1) * pagination.limit + index + 1;
        const rating = skill.avgRating ? `⭐ ${skill.avgRating.toFixed(1)}` : chalk.gray('No ratings');
        const price = skill.pricingType === 'FREE' 
          ? chalk.green('Free') 
          : chalk.yellow(`$${skill.price}/mo`);

        console.log(`  ${chalk.gray(String(rank).padStart(2))}. ${chalk.cyan.bold(skill.name)} ${chalk.gray(`v${skill.version}`)}`);
        console.log(`      ${skill.description}`);
        console.log(`      ${chalk.gray('by')} ${skill.author.displayName}  ${chalk.gray('|')}  ${rating}  ${chalk.gray('|')}  ${formatDownloads(skill.downloadCount)} downloads  ${chalk.gray('|')}  ${price}`);
        console.log();
      });

      // Pagination info
      if (pagination.totalPages > 1) {
        console.log(chalk.gray(`  Page ${pagination.page} of ${pagination.totalPages}`));
        if (pagination.page < pagination.totalPages) {
          console.log(chalk.gray(`  Use --page ${pagination.page + 1} to see more results`));
        }
      }

      console.log(`\n  ${chalk.gray('Install:')} skillforge install <skill-name>\n`);

    } catch (error) {
      spinner.fail('Failed to browse skills');
      output.error((error as Error).message);
      process.exit(1);
    }
  });

function formatDownloads(count: number): string {
  if (count >= 1000000) {
    return `${(count / 1000000).toFixed(1)}M`;
  }
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1)}K`;
  }
  return String(count);
}
