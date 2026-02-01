/**
 * Platform Adapter Service
 * Generates adapters for communication platforms (Slack, Teams, Discord)
 */

import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

const logger = createChildLogger('platform-adapter-service');

interface ToolDefinition {
  name: string;
  description: string;
}

interface SkillManifest {
  name: string;
  version: string;
  description: string;
  tools: ToolDefinition[];
}

export class PlatformAdapterService {
  async generateSlackAdapter(skillId: string): Promise<{ code: string; setupInstructions: string }> {
    const skill = await this.getSkillManifest(skillId);

    const code = `
// Slack Adapter for ${skill.name}
import { App, SlackCommandMiddlewareArgs } from '@slack/bolt';
import { ${this.toPascalCase(skill.name.split('/')[1])}Skill } from "${skill.name}";

export function createSlackApp(config: {
  signingSecret: string;
  token: string;
  skillConfig: any;
}) {
  const app = new App({
    signingSecret: config.signingSecret,
    token: config.token,
  });
  
  const skill = ${this.toPascalCase(skill.name.split('/')[1])}Skill(config.skillConfig);

${skill.tools.map(tool => `
  app.command('/${tool.name.replace(/_/g, '-')}', async ({ command, ack, respond }: SlackCommandMiddlewareArgs) => {
    await ack();
    try {
      const result = await skill.tools["${tool.name}"].execute({ text: command.text });
      await respond({ text: JSON.stringify(result, null, 2) });
    } catch (error) {
      await respond({ text: \`Error: \${error.message}\` });
    }
  });
`).join('')}

  return app;
}
`.trim();

    const setupInstructions = `
## Slack Setup Instructions

1. Create a Slack App at https://api.slack.com/apps
2. Enable Slash Commands and add these commands:
${skill.tools.map(t => `   - /${t.name.replace(/_/g, '-')}: ${t.description}`).join('\n')}
3. Install the app to your workspace
4. Copy Bot Token and Signing Secret
5. Deploy this adapter with the tokens configured
`.trim();

    logger.info({ skillId }, 'Generated Slack adapter');
    return { code, setupInstructions };
  }

  async generateTeamsAdapter(skillId: string): Promise<{ code: string; setupInstructions: string }> {
    const skill = await this.getSkillManifest(skillId);

    const code = `
// Microsoft Teams Adapter for ${skill.name}
import { BotFrameworkAdapter, TurnContext, ActivityTypes } from 'botbuilder';
import { ${this.toPascalCase(skill.name.split('/')[1])}Skill } from "${skill.name}";

export function createTeamsBot(config: {
  appId: string;
  appPassword: string;
  skillConfig: any;
}) {
  const adapter = new BotFrameworkAdapter({
    appId: config.appId,
    appPassword: config.appPassword,
  });
  
  const skill = ${this.toPascalCase(skill.name.split('/')[1])}Skill(config.skillConfig);
  
  const toolHandlers: Record<string, (text: string) => Promise<any>> = {
${skill.tools.map(tool => `    "${tool.name}": (text) => skill.tools["${tool.name}"].execute({ input: text }),`).join('\n')}
  };

  return async (context: TurnContext) => {
    if (context.activity.type === ActivityTypes.Message) {
      const text = context.activity.text?.trim() || '';
      const [command, ...args] = text.split(' ');
      
      const handler = toolHandlers[command];
      if (handler) {
        try {
          const result = await handler(args.join(' '));
          await context.sendActivity(JSON.stringify(result, null, 2));
        } catch (error) {
          await context.sendActivity(\`Error: \${error.message}\`);
        }
      } else {
        await context.sendActivity('Available commands: ${skill.tools.map(t => t.name).join(', ')}');
      }
    }
  };
}
`.trim();

    const setupInstructions = `
## Microsoft Teams Setup Instructions

1. Register a Bot at https://dev.botframework.com/bots/new
2. Configure the messaging endpoint
3. Add the bot to Teams via App Studio
4. Available commands: ${skill.tools.map(t => t.name).join(', ')}
`.trim();

    logger.info({ skillId }, 'Generated Teams adapter');
    return { code, setupInstructions };
  }

  async generateDiscordAdapter(skillId: string): Promise<{ code: string; setupInstructions: string }> {
    const skill = await this.getSkillManifest(skillId);

    const code = `
// Discord Adapter for ${skill.name}
import { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder } from 'discord.js';
import { ${this.toPascalCase(skill.name.split('/')[1])}Skill } from "${skill.name}";

export async function createDiscordBot(config: {
  token: string;
  clientId: string;
  skillConfig: any;
}) {
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  const skill = ${this.toPascalCase(skill.name.split('/')[1])}Skill(config.skillConfig);
  
  // Register slash commands
  const commands = [
${skill.tools.map(tool => `    new SlashCommandBuilder()
      .setName('${tool.name.replace(/_/g, '-').toLowerCase()}')
      .setDescription('${tool.description.substring(0, 100)}')
      .addStringOption(option => 
        option.setName('input').setDescription('Input for the command').setRequired(true)
      ),`).join('\n')}
  ].map(cmd => cmd.toJSON());
  
  const rest = new REST({ version: '10' }).setToken(config.token);
  await rest.put(Routes.applicationCommands(config.clientId), { body: commands });
  
  client.on('interactionCreate', async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    
    const toolName = interaction.commandName.replace(/-/g, '_');
    const input = interaction.options.getString('input', true);
    
    await interaction.deferReply();
    
    try {
      const result = await skill.tools[toolName].execute({ input });
      await interaction.editReply({ content: \`\\\`\\\`\\\`json\\n\${JSON.stringify(result, null, 2)}\\n\\\`\\\`\\\`\` });
    } catch (error) {
      await interaction.editReply({ content: \`Error: \${error.message}\` });
    }
  });
  
  await client.login(config.token);
  return client;
}
`.trim();

    const setupInstructions = `
## Discord Setup Instructions

1. Create a Discord Application at https://discord.com/developers/applications
2. Add a Bot to the application
3. Copy the Bot Token and Client ID
4. Enable required intents (if needed)
5. Invite the bot to your server with slash command permissions
6. Available commands: ${skill.tools.map(t => '/' + t.name.replace(/_/g, '-').toLowerCase()).join(', ')}
`.trim();

    logger.info({ skillId }, 'Generated Discord adapter');
    return { code, setupInstructions };
  }

  private async getSkillManifest(skillId: string): Promise<SkillManifest> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: {
        versions: { orderBy: { publishedAt: 'desc' }, take: 1 },
      },
    });

    if (!skill || skill.versions.length === 0) {
      throw Errors.notFound('Skill not found');
    }

    return skill.versions[0].manifest as unknown as SkillManifest;
  }

  private toPascalCase(str: string): string {
    return str
      .replace(/[-_](.)/g, (_, c) => c.toUpperCase())
      .replace(/^(.)/, (_, c) => c.toUpperCase());
  }
}

export const platformAdapterService = new PlatformAdapterService();
