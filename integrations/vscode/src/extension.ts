/**
 * SkillForge VS Code Extension
 * 
 * Provides a sidebar for browsing, searching, and installing skills
 * directly from VS Code.
 */

import * as vscode from 'vscode';

// API URL from settings
function getApiUrl(): string {
  return vscode.workspace.getConfiguration('skillforge').get('apiUrl') || 
    'https://api.skillforge.dev/api/v1';
}

// Skill interface
interface Skill {
  id: string;
  name: string;
  description: string;
  downloadCount: number;
  avgRating: number | null;
  category: string;
  latestVersion?: string;
  author?: { displayName: string };
}

// Tree data provider for skills
class SkillsProvider implements vscode.TreeDataProvider<SkillItem> {
  private _onDidChangeTreeData: vscode.EventEmitter<SkillItem | undefined | null | void> = 
    new vscode.EventEmitter<SkillItem | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<SkillItem | undefined | null | void> = 
    this._onDidChangeTreeData.event;

  private category: string;
  private searchQuery: string = '';

  constructor(category: string = 'all') {
    this.category = category;
  }

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  setSearchQuery(query: string): void {
    this.searchQuery = query;
    this.refresh();
  }

  async getChildren(element?: SkillItem): Promise<SkillItem[]> {
    if (element) {
      return []; // Skills don't have children
    }

    try {
      let url = `${getApiUrl()}/skills?limit=20`;
      if (this.searchQuery) {
        url += `&q=${encodeURIComponent(this.searchQuery)}`;
      }
      if (this.category === 'trending') {
        url += '&sort=trending';
      }

      const response = await fetch(url);
      const data = await response.json();
      
      return (data.skills || []).map((skill: Skill) => new SkillItem(skill));
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to fetch skills: ${(error as Error).message}`);
      return [];
    }
  }

  getTreeItem(element: SkillItem): vscode.TreeItem {
    return element;
  }
}

// Tree item for a skill
class SkillItem extends vscode.TreeItem {
  constructor(public readonly skill: Skill) {
    super(skill.name, vscode.TreeItemCollapsibleState.None);
    
    this.tooltip = `${skill.name}\n${skill.description || 'No description'}\n\n` +
      `Downloads: ${skill.downloadCount.toLocaleString()}\n` +
      `Rating: ${skill.avgRating ? skill.avgRating.toFixed(1) : 'N/A'}`;
    
    this.description = skill.avgRating ? `⭐ ${skill.avgRating.toFixed(1)}` : '';
    
    this.iconPath = new vscode.ThemeIcon('package');
    
    this.contextValue = 'skill';
    
    this.command = {
      command: 'skillforge.viewSkill',
      title: 'View Skill',
      arguments: [this],
    };
  }
}

// Installed skills provider
class InstalledSkillsProvider implements vscode.TreeDataProvider<SkillItem> {
  private _onDidChangeTreeData: vscode.EventEmitter<SkillItem | undefined | null | void> = 
    new vscode.EventEmitter<SkillItem | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<SkillItem | undefined | null | void> = 
    this._onDidChangeTreeData.event;

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  async getChildren(): Promise<SkillItem[]> {
    // In production, this would read from a local config file or workspace settings
    // For now, return empty array - CLI handles actual installations
    return [];
  }

  getTreeItem(element: SkillItem): vscode.TreeItem {
    return element;
  }
}

// Webview for skill details
function showSkillDetail(context: vscode.ExtensionContext, skill: Skill): void {
  const panel = vscode.window.createWebviewPanel(
    'skillforgeDetail',
    skill.name,
    vscode.ViewColumn.One,
    {
      enableScripts: true,
    }
  );

  panel.webview.html = getSkillDetailHtml(skill);

  // Handle messages from webview
  panel.webview.onDidReceiveMessage(
    async (message) => {
      switch (message.command) {
        case 'install':
          await installSkill(skill.name);
          break;
        case 'openDocs':
          vscode.env.openExternal(
            vscode.Uri.parse(`https://skillforge.dev/skills/${encodeURIComponent(skill.name)}`)
          );
          break;
      }
    },
    undefined,
    context.subscriptions
  );
}

// Generate HTML for skill detail view
function getSkillDetailHtml(skill: Skill): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${skill.name}</title>
  <style>
    body {
      font-family: var(--vscode-font-family);
      padding: 20px;
      color: var(--vscode-foreground);
      background-color: var(--vscode-editor-background);
    }
    h1 {
      color: var(--vscode-textLink-foreground);
      margin-bottom: 5px;
    }
    .meta {
      color: var(--vscode-descriptionForeground);
      margin-bottom: 20px;
    }
    .description {
      margin-bottom: 20px;
      line-height: 1.5;
    }
    .stats {
      display: flex;
      gap: 20px;
      margin-bottom: 20px;
    }
    .stat {
      background: var(--vscode-badge-background);
      padding: 10px 15px;
      border-radius: 5px;
    }
    .stat-value {
      font-size: 1.5em;
      font-weight: bold;
    }
    .stat-label {
      font-size: 0.9em;
      color: var(--vscode-descriptionForeground);
    }
    .actions {
      display: flex;
      gap: 10px;
      margin-top: 20px;
    }
    button {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      padding: 10px 20px;
      cursor: pointer;
      border-radius: 3px;
    }
    button:hover {
      background: var(--vscode-button-hoverBackground);
    }
    button.secondary {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
    }
    .install-command {
      background: var(--vscode-textCodeBlock-background);
      padding: 10px;
      border-radius: 3px;
      font-family: var(--vscode-editor-font-family);
      margin-top: 20px;
    }
  </style>
</head>
<body>
  <h1>📦 ${skill.name}</h1>
  <div class="meta">
    by ${skill.author?.displayName || 'Unknown'} • ${skill.category || 'Uncategorized'}
  </div>
  
  <div class="description">
    ${skill.description || 'No description available.'}
  </div>
  
  <div class="stats">
    <div class="stat">
      <div class="stat-value">${skill.downloadCount.toLocaleString()}</div>
      <div class="stat-label">Downloads</div>
    </div>
    <div class="stat">
      <div class="stat-value">${skill.avgRating ? skill.avgRating.toFixed(1) : 'N/A'}</div>
      <div class="stat-label">Rating</div>
    </div>
    <div class="stat">
      <div class="stat-value">${skill.latestVersion || '1.0.0'}</div>
      <div class="stat-label">Version</div>
    </div>
  </div>
  
  <div class="actions">
    <button onclick="install()">Install Skill</button>
    <button class="secondary" onclick="openDocs()">View Documentation</button>
  </div>
  
  <div class="install-command">
    <strong>Install via CLI:</strong><br>
    <code>skillforge install ${skill.name}</code>
  </div>
  
  <script>
    const vscode = acquireVsCodeApi();
    
    function install() {
      vscode.postMessage({ command: 'install' });
    }
    
    function openDocs() {
      vscode.postMessage({ command: 'openDocs' });
    }
  </script>
</body>
</html>`;
}

// Install skill using terminal
async function installSkill(skillName: string): Promise<void> {
  const terminal = vscode.window.createTerminal('SkillForge');
  terminal.show();
  terminal.sendText(`skillforge install ${skillName}`);
  
  vscode.window.showInformationMessage(`Installing ${skillName}...`);
}

// Search command
async function searchSkills(provider: SkillsProvider): Promise<void> {
  const query = await vscode.window.showInputBox({
    prompt: 'Search SkillForge',
    placeHolder: 'Enter search query...',
  });

  if (query !== undefined) {
    provider.setSearchQuery(query);
  }
}

// Activate extension
export function activate(context: vscode.ExtensionContext): void {
  console.log('SkillForge extension is now active');

  // Create providers
  const skillsProvider = new SkillsProvider('all');
  const installedProvider = new InstalledSkillsProvider();
  const trendingProvider = new SkillsProvider('trending');

  // Register tree views
  vscode.window.registerTreeDataProvider('skillforge-explorer', skillsProvider);
  vscode.window.registerTreeDataProvider('skillforge-installed', installedProvider);
  vscode.window.registerTreeDataProvider('skillforge-trending', trendingProvider);

  // Register commands
  context.subscriptions.push(
    vscode.commands.registerCommand('skillforge.search', () => searchSkills(skillsProvider)),
    
    vscode.commands.registerCommand('skillforge.refresh', () => {
      skillsProvider.refresh();
      installedProvider.refresh();
      trendingProvider.refresh();
    }),
    
    vscode.commands.registerCommand('skillforge.install', (item: SkillItem) => {
      if (item) {
        installSkill(item.skill.name);
      }
    }),
    
    vscode.commands.registerCommand('skillforge.viewSkill', (item: SkillItem) => {
      if (item) {
        showSkillDetail(context, item.skill);
      }
    }),
    
    vscode.commands.registerCommand('skillforge.openDocs', (item: SkillItem) => {
      if (item) {
        vscode.env.openExternal(
          vscode.Uri.parse(`https://skillforge.dev/skills/${encodeURIComponent(item.skill.name)}`)
        );
      }
    }),
    
    vscode.commands.registerCommand('skillforge.login', async () => {
      vscode.env.openExternal(
        vscode.Uri.parse('https://skillforge.dev/auth/vscode')
      );
    })
  );

  // Auto refresh if enabled
  const config = vscode.workspace.getConfiguration('skillforge');
  if (config.get('autoRefresh')) {
    setInterval(() => {
      skillsProvider.refresh();
      trendingProvider.refresh();
    }, 5 * 60 * 1000); // Refresh every 5 minutes
  }
}

export function deactivate(): void {
  // Cleanup
}
