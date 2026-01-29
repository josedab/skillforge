import { Command } from 'commander';
import chalk from 'chalk';

import { output } from '../utils/output';
import { api } from '../utils/api';

interface SearchResult {
  query: string;
  results: Array<{
    name: string;
    description: string;
    version: string;
    author: string;
    category: string;
    pricingType: string;
    price?: number;
    downloadCount: number;
    avgRating?: number;
  }>;
  pagination: {
    total: number;
  };
}

export const searchCommand = new Command('search')
  .description('Search for skills')
  .argument('<query>', 'Search query')
  .option('-c, --category <category>', 'Filter by category')
  .option('--free', 'Show only free skills')
  .option('--paid', 'Show only paid skills')
  .option('-l, --limit <number>', 'Number of results', '10')
  .action(async (query, options) => {
    try {
      const params = new URLSearchParams({
        q: query,
        limit: options.limit,
      });

      if (options.category) {
        params.set('category', options.category.toUpperCase());
      }

      if (options.free) {
        params.set('priceType', 'free');
      } else if (options.paid) {
        params.set('priceType', 'paid');
      }

      const result = await api.get<SearchResult>(`/api/v1/search?${params}`);

      if (result.results.length === 0) {
        output.info(`No skills found for "${query}"`);
        return;
      }

      output.heading(`Search results for "${query}" (${result.pagination.total} found)`);

      for (const skill of result.results) {
        const price = skill.pricingType === 'FREE' 
          ? chalk.green('Free')
          : chalk.yellow(`$${skill.price}/mo`);
        
        const rating = skill.avgRating 
          ? chalk.yellow(`★ ${skill.avgRating.toFixed(1)}`)
          : chalk.gray('No ratings');
        
        const downloads = chalk.gray(`↓ ${formatNumber(skill.downloadCount)}`);

        console.log(`
  ${chalk.cyan.bold(skill.name)}@${chalk.gray(skill.version)}
  ${skill.description}
  ${price} · ${rating} · ${downloads} · ${chalk.gray(skill.category)}
`);
      }

      output.info(`Run 'skillforge info <skill-name>' for more details`);
    } catch (error) {
      output.error(`Search failed: ${(error as Error).message}`);
      process.exit(1);
    }
  });

function formatNumber(num: number): string {
  if (num >= 1000000) {
    return `${(num / 1000000).toFixed(1)}M`;
  }
  if (num >= 1000) {
    return `${(num / 1000).toFixed(1)}K`;
  }
  return num.toString();
}
