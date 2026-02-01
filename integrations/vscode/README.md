# SkillForge VS Code Extension

Browse, search, and install GitHub Copilot Skills directly from VS Code.

## Features

- **Skill Explorer** - Browse skills by category
- **Search** - Find skills with natural language
- **Quick Install** - One-click installation
- **Trending** - Discover popular skills
- **Details View** - Rich skill information panel

## Installation

### From Marketplace (Recommended)

Search for "SkillForge" in the VS Code Extensions panel.

### Manual Installation

```bash
# Build the extension
npm install
npm run compile

# Package it
npm run package

# Install the .vsix file
code --install-extension skillforge-vscode-1.0.0.vsix
```

## Usage

### Skill Explorer

1. Click the SkillForge icon in the Activity Bar
2. Browse skills in the explorer
3. Click on a skill to view details
4. Right-click to install or view documentation

### Search

1. Open Command Palette (`Cmd+Shift+P` / `Ctrl+Shift+P`)
2. Type "SkillForge: Search Skills"
3. Enter your search query
4. Browse results in the explorer

### Quick Install

- Right-click any skill → "Install Skill"
- Or click "Install" in the skill detail view
- The CLI command runs in the integrated terminal

## Commands

| Command | Description |
|---------|-------------|
| `SkillForge: Search Skills` | Search for skills |
| `SkillForge: Install Skill` | Install selected skill |
| `SkillForge: Refresh` | Refresh skill lists |
| `SkillForge: Login` | Link your SkillForge account |

## Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `skillforge.apiUrl` | `https://api.skillforge.dev/api/v1` | API endpoint |
| `skillforge.autoRefresh` | `true` | Auto-refresh skill lists |
| `skillforge.showNotifications` | `true` | Show update notifications |

## Requirements

- VS Code 1.85.0 or higher
- SkillForge CLI installed (for installation commands)

## Development

```bash
# Install dependencies
npm install

# Watch mode
npm run watch

# Run tests
npm test

# Package for distribution
npm run package
```

## Views

### Skills Explorer
Browse all available skills, searchable and filterable.

### Installed Skills
View skills installed in the current workspace.

### Trending
Discover what's popular in the SkillForge ecosystem.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Submit a pull request

## License

MIT
