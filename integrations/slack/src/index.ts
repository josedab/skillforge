/**
 * SkillForge Slack Integration
 * 
 * Provides slash commands for searching and managing skills from Slack:
 * - /skillforge search <query> - Search for skills
 * - /skillforge install <skill> - Install a skill (requires auth)
 * - /skillforge info <skill> - Get skill details
 * - /skillforge trending - Show trending skills
 */

import { App, LogLevel } from '@slack/bolt';
import dotenv from 'dotenv';

dotenv.config();

const SKILLFORGE_API_URL = process.env.SKILLFORGE_API_URL || 'http://localhost:3001/api/v1';

// Initialize Slack app
const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  logLevel: LogLevel.INFO,
});

// Skill search interface
interface Skill {
  id: string;
  name: string;
  description: string;
  downloadCount: number;
  avgRating: number | null;
  author: { displayName: string };
}

// API helper
async function skillforgeAPI(endpoint: string, options: RequestInit = {}): Promise<any> {
  const response = await fetch(`${SKILLFORGE_API_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  
  if (!response.ok) {
    throw new Error(`API error: ${response.status}`);
  }
  
  return response.json();
}

// Main slash command handler
app.command('/skillforge', async ({ command, ack, respond }) => {
  await ack();

  const args = command.text.trim().split(/\s+/);
  const subcommand = args[0]?.toLowerCase();
  const params = args.slice(1).join(' ');

  try {
    switch (subcommand) {
      case 'search':
        await handleSearch(params, respond);
        break;
      case 'info':
        await handleInfo(params, respond);
        break;
      case 'install':
        await handleInstall(params, command.user_id, respond);
        break;
      case 'trending':
        await handleTrending(respond);
        break;
      case 'help':
      default:
        await handleHelp(respond);
    }
  } catch (error) {
    await respond({
      response_type: 'ephemeral',
      text: `Error: ${(error as Error).message}`,
    });
  }
});

// Search handler
async function handleSearch(query: string, respond: Function): Promise<void> {
  if (!query) {
    await respond({
      response_type: 'ephemeral',
      text: 'Please provide a search query. Usage: `/skillforge search <query>`',
    });
    return;
  }

  const data = await skillforgeAPI(`/skills?q=${encodeURIComponent(query)}&limit=5`);
  const skills: Skill[] = data.skills || [];

  if (skills.length === 0) {
    await respond({
      response_type: 'ephemeral',
      text: `No skills found for "${query}". Try different keywords!`,
    });
    return;
  }

  const blocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: `🔍 Search results for "${query}"`,
        emoji: true,
      },
    },
    { type: 'divider' },
    ...skills.flatMap((skill) => [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*<https://skillforge.dev/skills/${encodeURIComponent(skill.name)}|${skill.name}>*\n${skill.description?.substring(0, 100) || 'No description'}${skill.description?.length > 100 ? '...' : ''}`,
        },
        accessory: {
          type: 'button',
          text: {
            type: 'plain_text',
            text: 'View Details',
            emoji: true,
          },
          value: skill.name,
          action_id: `view_skill_${skill.id}`,
        },
      },
      {
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: `⬇️ ${skill.downloadCount.toLocaleString()} downloads`,
          },
          {
            type: 'mrkdwn',
            text: skill.avgRating ? `⭐ ${skill.avgRating.toFixed(1)}` : '⭐ No ratings',
          },
          {
            type: 'mrkdwn',
            text: `👤 ${skill.author?.displayName || 'Unknown'}`,
          },
        ],
      },
      { type: 'divider' },
    ]),
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `💡 Install with: \`skillforge install ${skills[0]?.name || '<skill-name>'}\``,
        },
      ],
    },
  ];

  await respond({
    response_type: 'in_channel',
    blocks,
  });
}

// Info handler
async function handleInfo(skillName: string, respond: Function): Promise<void> {
  if (!skillName) {
    await respond({
      response_type: 'ephemeral',
      text: 'Please provide a skill name. Usage: `/skillforge info <skill-name>`',
    });
    return;
  }

  const data = await skillforgeAPI(`/skills/${encodeURIComponent(skillName)}`);
  const skill = data.skill;

  if (!skill) {
    await respond({
      response_type: 'ephemeral',
      text: `Skill "${skillName}" not found.`,
    });
    return;
  }

  const blocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: `📦 ${skill.name}`,
        emoji: true,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: skill.description || 'No description available',
      },
    },
    { type: 'divider' },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*Version:*\n${skill.latestVersion || 'N/A'}`,
        },
        {
          type: 'mrkdwn',
          text: `*Category:*\n${skill.category || 'N/A'}`,
        },
        {
          type: 'mrkdwn',
          text: `*Downloads:*\n${skill.downloadCount?.toLocaleString() || 0}`,
        },
        {
          type: 'mrkdwn',
          text: `*Rating:*\n${skill.avgRating ? `⭐ ${skill.avgRating.toFixed(1)}` : 'No ratings'}`,
        },
        {
          type: 'mrkdwn',
          text: `*Author:*\n${skill.author?.displayName || 'Unknown'}`,
        },
        {
          type: 'mrkdwn',
          text: `*License:*\n${skill.license || 'MIT'}`,
        },
      ],
    },
    {
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: {
            type: 'plain_text',
            text: '🌐 View on SkillForge',
            emoji: true,
          },
          url: `https://skillforge.dev/skills/${encodeURIComponent(skill.name)}`,
          action_id: 'view_on_web',
        },
        {
          type: 'button',
          text: {
            type: 'plain_text',
            text: '📋 Copy Install Command',
            emoji: true,
          },
          value: `skillforge install ${skill.name}`,
          action_id: 'copy_install',
        },
      ],
    },
  ];

  await respond({
    response_type: 'in_channel',
    blocks,
  });
}

// Install handler
async function handleInstall(skillName: string, userId: string, respond: Function): Promise<void> {
  if (!skillName) {
    await respond({
      response_type: 'ephemeral',
      text: 'Please provide a skill name. Usage: `/skillforge install <skill-name>`',
    });
    return;
  }

  // Check if user has linked their SkillForge account
  // In production, this would check a database for the user's linked account
  const hasLinkedAccount = false; // Placeholder

  if (!hasLinkedAccount) {
    await respond({
      response_type: 'ephemeral',
      blocks: [
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `To install skills from Slack, you need to link your SkillForge account.`,
          },
        },
        {
          type: 'actions',
          elements: [
            {
              type: 'button',
              text: {
                type: 'plain_text',
                text: '🔗 Link Account',
                emoji: true,
              },
              url: `https://skillforge.dev/integrations/slack/link?slack_user=${userId}`,
              action_id: 'link_account',
              style: 'primary',
            },
          ],
        },
        {
          type: 'context',
          elements: [
            {
              type: 'mrkdwn',
              text: `Alternatively, run this command locally:\n\`\`\`skillforge install ${skillName}\`\`\``,
            },
          ],
        },
      ],
    });
    return;
  }

  // If account is linked, trigger installation via API
  await respond({
    response_type: 'ephemeral',
    text: `🚀 Installing ${skillName}... This feature requires CLI access. Run: \`skillforge install ${skillName}\``,
  });
}

// Trending handler
async function handleTrending(respond: Function): Promise<void> {
  const data = await skillforgeAPI('/skills?sort=trending&limit=5');
  const skills: Skill[] = data.skills || [];

  const blocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: '🔥 Trending Skills',
        emoji: true,
      },
    },
    { type: 'divider' },
    ...skills.map((skill, index) => ({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*${index + 1}. <https://skillforge.dev/skills/${encodeURIComponent(skill.name)}|${skill.name}>*\n${skill.description?.substring(0, 80) || 'No description'}... | ⬇️ ${skill.downloadCount.toLocaleString()}`,
      },
    })),
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: '📊 Based on downloads in the last 7 days',
        },
      ],
    },
  ];

  await respond({
    response_type: 'in_channel',
    blocks,
  });
}

// Help handler
async function handleHelp(respond: Function): Promise<void> {
  const blocks = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: '📚 SkillForge Commands',
        emoji: true,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '*Available commands:*',
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '`/skillforge search <query>` - Search for skills\n`/skillforge info <skill-name>` - Get detailed skill information\n`/skillforge install <skill-name>` - Install a skill\n`/skillforge trending` - View trending skills\n`/skillforge help` - Show this help message',
      },
    },
    {
      type: 'divider',
    },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: '🌐 Visit <https://skillforge.dev|skillforge.dev> for the full experience',
        },
      ],
    },
  ];

  await respond({
    response_type: 'ephemeral',
    blocks,
  });
}

// Button action handlers
app.action(/^view_skill_/, async ({ ack, body, respond }) => {
  await ack();
  const skillName = (body as any).actions?.[0]?.value;
  if (skillName) {
    await handleInfo(skillName, respond);
  }
});

app.action('view_on_web', async ({ ack }) => {
  await ack();
  // URL buttons don't need additional handling
});

app.action('copy_install', async ({ ack, respond, body }) => {
  await ack();
  const command = (body as any).actions?.[0]?.value;
  await respond({
    response_type: 'ephemeral',
    text: `📋 Install command:\n\`\`\`${command}\`\`\``,
  });
});

app.action('link_account', async ({ ack }) => {
  await ack();
  // URL buttons don't need additional handling
});

// Start the app
(async () => {
  const port = process.env.PORT || 3002;
  await app.start(port);
  console.log(`⚡️ SkillForge Slack app is running on port ${port}`);
})();

export { app };
