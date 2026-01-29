import { defineSkill, defineTool } from '@skillforge/sdk';

export interface GitHubConfig {
  token: string;
  baseUrl?: string;
}

const GITHUB_API = 'https://api.github.com';

async function githubFetch<T>(
  path: string,
  config: GitHubConfig,
  options?: RequestInit
): Promise<T> {
  const baseUrl = config.baseUrl || GITHUB_API;
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${config.token}`,
      Accept: 'application/vnd.github.v3+json',
      'User-Agent': 'SkillForge-GitHub-Skill/1.0',
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as { message?: string };
    throw new Error(
      `GitHub API error: ${response.status} ${error.message || response.statusText}`
    );
  }

  return response.json() as Promise<T>;
}

export const githubSkill = defineSkill<GitHubConfig>({
  name: '@skillforge/github',
  version: '1.0.0',

  tools: [
    defineTool({
      name: 'github_get_repo',
      description: 'Get information about a GitHub repository',
      parameters: {
        type: 'object',
        properties: {
          owner: { type: 'string', description: 'Repository owner (username or org)' },
          repo: { type: 'string', description: 'Repository name' },
        },
        required: ['owner', 'repo'],
      },
      execute: async (params: { owner: string; repo: string }, ctx) => {
        const data = await githubFetch(
          `/repos/${params.owner}/${params.repo}`,
          ctx.config
        );
        return { repository: data };
      },
    }),

    defineTool({
      name: 'github_list_issues',
      description: 'List issues in a GitHub repository',
      parameters: {
        type: 'object',
        properties: {
          owner: { type: 'string', description: 'Repository owner' },
          repo: { type: 'string', description: 'Repository name' },
          state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'Issue state filter' },
          labels: { type: 'string', description: 'Comma-separated list of labels' },
          per_page: { type: 'number', description: 'Results per page (max 100)' },
        },
        required: ['owner', 'repo'],
      },
      execute: async (params: { owner: string; repo: string; state?: string; labels?: string; per_page?: number }, ctx) => {
        const queryParams = new URLSearchParams();
        if (params.state) queryParams.set('state', params.state);
        if (params.labels) queryParams.set('labels', params.labels);
        if (params.per_page) queryParams.set('per_page', params.per_page.toString());

        const data = await githubFetch(
          `/repos/${params.owner}/${params.repo}/issues?${queryParams}`,
          ctx.config
        );
        return { issues: data };
      },
    }),

    defineTool({
      name: 'github_get_issue',
      description: 'Get details of a specific issue',
      parameters: {
        type: 'object',
        properties: {
          owner: { type: 'string', description: 'Repository owner' },
          repo: { type: 'string', description: 'Repository name' },
          issue_number: { type: 'number', description: 'Issue number' },
        },
        required: ['owner', 'repo', 'issue_number'],
      },
      execute: async (params: { owner: string; repo: string; issue_number: number }, ctx) => {
        const data = await githubFetch(
          `/repos/${params.owner}/${params.repo}/issues/${params.issue_number}`,
          ctx.config
        );
        return { issue: data };
      },
    }),

    defineTool({
      name: 'github_create_issue',
      description: 'Create a new issue in a repository',
      parameters: {
        type: 'object',
        properties: {
          owner: { type: 'string', description: 'Repository owner' },
          repo: { type: 'string', description: 'Repository name' },
          title: { type: 'string', description: 'Issue title' },
          body: { type: 'string', description: 'Issue body (markdown supported)' },
          labels: { type: 'array', items: { type: 'string' }, description: 'Labels to add' },
          assignees: { type: 'array', items: { type: 'string' }, description: 'Assignees (usernames)' },
        },
        required: ['owner', 'repo', 'title'],
      },
      execute: async (params: { owner: string; repo: string; title: string; body?: string; labels?: string[]; assignees?: string[] }, ctx) => {
        const data = await githubFetch(
          `/repos/${params.owner}/${params.repo}/issues`,
          ctx.config,
          {
            method: 'POST',
            body: JSON.stringify({
              title: params.title,
              body: params.body,
              labels: params.labels,
              assignees: params.assignees,
            }),
          }
        );
        return { issue: data };
      },
    }),

    defineTool({
      name: 'github_list_prs',
      description: 'List pull requests in a repository',
      parameters: {
        type: 'object',
        properties: {
          owner: { type: 'string', description: 'Repository owner' },
          repo: { type: 'string', description: 'Repository name' },
          state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'PR state filter' },
          base: { type: 'string', description: 'Filter by base branch' },
          head: { type: 'string', description: 'Filter by head branch' },
        },
        required: ['owner', 'repo'],
      },
      execute: async (params: { owner: string; repo: string; state?: string; base?: string; head?: string }, ctx) => {
        const queryParams = new URLSearchParams();
        if (params.state) queryParams.set('state', params.state);
        if (params.base) queryParams.set('base', params.base);
        if (params.head) queryParams.set('head', params.head);

        const data = await githubFetch(
          `/repos/${params.owner}/${params.repo}/pulls?${queryParams}`,
          ctx.config
        );
        return { pull_requests: data };
      },
    }),

    defineTool({
      name: 'github_get_pr',
      description: 'Get details of a specific pull request',
      parameters: {
        type: 'object',
        properties: {
          owner: { type: 'string', description: 'Repository owner' },
          repo: { type: 'string', description: 'Repository name' },
          pull_number: { type: 'number', description: 'Pull request number' },
        },
        required: ['owner', 'repo', 'pull_number'],
      },
      execute: async (params: { owner: string; repo: string; pull_number: number }, ctx) => {
        const data = await githubFetch(
          `/repos/${params.owner}/${params.repo}/pulls/${params.pull_number}`,
          ctx.config
        );
        return { pull_request: data };
      },
    }),

    defineTool({
      name: 'github_get_file',
      description: 'Get contents of a file from a repository',
      parameters: {
        type: 'object',
        properties: {
          owner: { type: 'string', description: 'Repository owner' },
          repo: { type: 'string', description: 'Repository name' },
          path: { type: 'string', description: 'File path in the repository' },
          ref: { type: 'string', description: 'Branch, tag, or commit SHA (defaults to default branch)' },
        },
        required: ['owner', 'repo', 'path'],
      },
      execute: async (params: { owner: string; repo: string; path: string; ref?: string }, ctx) => {
        const queryParams = params.ref ? `?ref=${params.ref}` : '';
        const data = await githubFetch<{ content: string; encoding: string }>(
          `/repos/${params.owner}/${params.repo}/contents/${params.path}${queryParams}`,
          ctx.config
        );

        let content = data.content;
        if (data.encoding === 'base64') {
          content = Buffer.from(data.content, 'base64').toString('utf-8');
        }

        return { content, path: params.path };
      },
    }),
  ],
});

export default githubSkill;
