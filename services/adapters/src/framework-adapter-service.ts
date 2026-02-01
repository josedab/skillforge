/**
 * Framework Adapter Service
 * Generates adapters for AI agent frameworks (LangChain, CrewAI, etc.)
 */

import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import * as crypto from 'crypto';

const logger = createChildLogger('framework-adapter-service');

export type AdapterFramework = 
  | 'LANGCHAIN' 
  | 'CREWAI' 
  | 'SEMANTIC_KERNEL' 
  | 'AUTOGEN' 
  | 'OPENAI_FUNCTIONS' 
  | 'MCP';

interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, { type: string; description?: string }>;
    required?: string[];
  };
}

interface SkillManifest {
  name: string;
  version: string;
  description: string;
  tools: ToolDefinition[];
}

export class FrameworkAdapterService {
  async generateAdapter(
    skillId: string,
    framework: AdapterFramework
  ): Promise<{ id: string; adapterCode: string }> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: {
        versions: { orderBy: { publishedAt: 'desc' }, take: 1 },
      },
    });

    if (!skill || skill.versions.length === 0) {
      throw Errors.notFound('Skill not found');
    }

    const manifest = skill.versions[0].manifest as unknown as SkillManifest;
    const adapterCode = this.generateAdapterCode(manifest, framework);
    const adapterHash = crypto.createHash('sha256').update(adapterCode).digest('hex');

    const adapter = await prisma.frameworkAdapter.upsert({
      where: {
        skillId_framework: { skillId, framework },
      },
      create: {
        skillId,
        framework,
        adapterCode,
        adapterHash,
        generatedFrom: skill.versions[0].version,
        isValid: true,
      },
      update: {
        adapterCode,
        adapterHash,
        generatedFrom: skill.versions[0].version,
        generatedAt: new Date(),
        isValid: true,
      },
    });

    logger.info({ skillId, framework }, 'Framework adapter generated');
    return { id: adapter.id, adapterCode };
  }

  async getAdapter(skillId: string, framework: AdapterFramework): Promise<{
    id: string;
    adapterCode: string;
    framework: string;
    generatedAt: Date;
  } | null> {
    const adapter = await prisma.frameworkAdapter.findUnique({
      where: { skillId_framework: { skillId, framework } },
    });

    if (!adapter) return null;

    return {
      id: adapter.id,
      adapterCode: adapter.adapterCode,
      framework: adapter.framework,
      generatedAt: adapter.generatedAt,
    };
  }

  async listAvailableAdapters(skillId: string): Promise<Array<{
    framework: string;
    isAvailable: boolean;
    generatedAt?: Date;
  }>> {
    const adapters = await prisma.frameworkAdapter.findMany({
      where: { skillId },
      select: { framework: true, generatedAt: true },
    });

    const adapterMap = new Map(adapters.map(a => [a.framework, a.generatedAt]));
    const allFrameworks: AdapterFramework[] = [
      'LANGCHAIN', 'CREWAI', 'SEMANTIC_KERNEL', 'AUTOGEN', 'OPENAI_FUNCTIONS', 'MCP'
    ];

    return allFrameworks.map(framework => ({
      framework,
      isAvailable: adapterMap.has(framework),
      generatedAt: adapterMap.get(framework) || undefined,
    }));
  }

  private generateAdapterCode(manifest: SkillManifest, framework: AdapterFramework): string {
    switch (framework) {
      case 'LANGCHAIN':
        return this.generateLangChainAdapter(manifest);
      case 'CREWAI':
        return this.generateCrewAIAdapter(manifest);
      case 'SEMANTIC_KERNEL':
        return this.generateSemanticKernelAdapter(manifest);
      case 'AUTOGEN':
        return this.generateAutoGenAdapter(manifest);
      case 'OPENAI_FUNCTIONS':
        return this.generateOpenAIFunctionsAdapter(manifest);
      case 'MCP':
        return this.generateMCPAdapter(manifest);
      default:
        throw Errors.validation(`Unsupported framework: ${framework}`);
    }
  }

  private generateLangChainAdapter(manifest: SkillManifest): string {
    const toolCode = manifest.tools.map(tool => `
  new DynamicTool({
    name: "${tool.name}",
    description: "${tool.description}",
    func: async (input: string) => {
      const params = JSON.parse(input);
      return JSON.stringify(await skillInstance.tools.${tool.name}.execute(params));
    },
  })`).join(',\n');

    return `
// Auto-generated LangChain adapter for ${manifest.name}
import { DynamicTool } from "langchain/tools";
import { ${this.toPascalCase(manifest.name.split('/')[1])}Skill } from "${manifest.name}";

export function create${this.toPascalCase(manifest.name.split('/')[1])}Tools(config: any) {
  const skillInstance = ${this.toPascalCase(manifest.name.split('/')[1])}Skill(config);
  
  return [${toolCode}
  ];
}
`.trim();
  }

  private generateCrewAIAdapter(manifest: SkillManifest): string {
    const toolCode = manifest.tools.map(tool => `
class ${this.toPascalCase(tool.name)}Tool(BaseTool):
    name = "${tool.name}"
    description = "${tool.description}"
    
    def _run(self, **kwargs):
        return skill_instance.tools["${tool.name}"].execute(kwargs)`).join('\n\n');

    return `
# Auto-generated CrewAI adapter for ${manifest.name}
from crewai import BaseTool
from ${manifest.name.replace('@', '').replace('/', '_')} import ${this.toPascalCase(manifest.name.split('/')[1])}Skill

skill_instance = None

def init_skill(config):
    global skill_instance
    skill_instance = ${this.toPascalCase(manifest.name.split('/')[1])}Skill(config)

${toolCode}

def get_tools():
    return [${manifest.tools.map(t => `${this.toPascalCase(t.name)}Tool()`).join(', ')}]
`.trim();
  }

  private generateSemanticKernelAdapter(manifest: SkillManifest): string {
    const functionCode = manifest.tools.map(tool => {
      const params = Object.entries(tool.parameters.properties || {})
        .map(([name, prop]) => `[SKParameter("${(prop as { description?: string }).description || name}")] ${this.toCSharpType((prop as { type: string }).type)} ${name}`)
        .join(', ');

      return `
    [SKFunction("${tool.description}")]
    public async Task<string> ${this.toPascalCase(tool.name)}(${params})
    {
        var result = await _skill.Tools["${tool.name}"].ExecuteAsync(new { ${Object.keys(tool.parameters.properties || {}).join(', ')} });
        return JsonSerializer.Serialize(result);
    }`;
    }).join('\n');

    return `
// Auto-generated Semantic Kernel adapter for ${manifest.name}
using Microsoft.SemanticKernel;
using System.Text.Json;

public class ${this.toPascalCase(manifest.name.split('/')[1])}Plugin
{
    private readonly dynamic _skill;

    public ${this.toPascalCase(manifest.name.split('/')[1])}Plugin(object config)
    {
        _skill = ${this.toPascalCase(manifest.name.split('/')[1])}Skill.Create(config);
    }
${functionCode}
}
`.trim();
  }

  private generateAutoGenAdapter(manifest: SkillManifest): string {
    const toolsJson = JSON.stringify(manifest.tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    })), null, 2);

    return `
# Auto-generated AutoGen adapter for ${manifest.name}
from autogen import AssistantAgent, UserProxyAgent

SKILL_TOOLS = ${toolsJson}

def register_skill_functions(agent, skill_instance):
    """Register skill tools with AutoGen agent"""
    for tool in SKILL_TOOLS:
        @agent.register_for_execution()
        @agent.register_for_llm(description=tool["description"])
        def skill_function(**kwargs):
            return skill_instance.tools[tool["name"]].execute(kwargs)
        skill_function.__name__ = tool["name"]
`.trim();
  }

  private generateOpenAIFunctionsAdapter(manifest: SkillManifest): string {
    const functions = manifest.tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    }));

    return `
// Auto-generated OpenAI Functions adapter for ${manifest.name}
import { ${this.toPascalCase(manifest.name.split('/')[1])}Skill } from "${manifest.name}";

export const functions = ${JSON.stringify(functions, null, 2)};

export function createFunctionHandler(config: any) {
  const skill = ${this.toPascalCase(manifest.name.split('/')[1])}Skill(config);
  
  return async (name: string, args: any) => {
    const tool = skill.tools[name];
    if (!tool) throw new Error(\`Unknown function: \${name}\`);
    return await tool.execute(args);
  };
}
`.trim();
  }

  private generateMCPAdapter(manifest: SkillManifest): string {
    return `
// Auto-generated MCP (Model Context Protocol) adapter for ${manifest.name}
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { ${this.toPascalCase(manifest.name.split('/')[1])}Skill } from "${manifest.name}";

export function createMCPServer(config: any) {
  const skill = ${this.toPascalCase(manifest.name.split('/')[1])}Skill(config);
  const server = new Server({ name: "${manifest.name}", version: "${manifest.version}" });
  
  server.setRequestHandler("tools/list", async () => ({
    tools: ${JSON.stringify(manifest.tools.map(t => ({
      name: t.name,
      description: t.description,
      inputSchema: t.parameters,
    })), null, 4)}
  }));
  
  server.setRequestHandler("tools/call", async (request) => {
    const { name, arguments: args } = request.params;
    const tool = skill.tools[name];
    if (!tool) throw new Error(\`Unknown tool: \${name}\`);
    const result = await tool.execute(args);
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  });
  
  return server;
}
`.trim();
  }

  private toPascalCase(str: string): string {
    return str
      .replace(/[-_](.)/g, (_, c) => c.toUpperCase())
      .replace(/^(.)/, (_, c) => c.toUpperCase());
  }

  private toCSharpType(tsType: string): string {
    const typeMap: Record<string, string> = {
      string: 'string',
      number: 'double',
      boolean: 'bool',
      object: 'object',
      array: 'object[]',
    };
    return typeMap[tsType] || 'object';
  }
}

export const frameworkAdapterService = new FrameworkAdapterService();
