# SkillForge Slack Integration

Search, discover, and install GitHub Copilot Skills directly from Slack.

## Features

- **Search skills** - Find skills with natural language queries
- **Skill details** - View comprehensive skill information
- **Trending skills** - Discover popular and rising skills
- **Install commands** - Get quick install commands

## Setup

### 1. Create a Slack App

1. Go to [api.slack.com/apps](https://api.slack.com/apps)
2. Click "Create New App" → "From scratch"
3. Name it "SkillForge" and select your workspace

### 2. Configure Bot Permissions

Add these OAuth scopes under "OAuth & Permissions":
- `commands` - For slash commands
- `chat:write` - To send messages

### 3. Create Slash Command

Under "Slash Commands", create:
- Command: `/skillforge`
- Request URL: `https://your-domain.com/slack/events`
- Description: "Search and manage SkillForge skills"
- Usage hint: `[search|info|install|trending|help] [args]`

### 4. Install to Workspace

Click "Install to Workspace" and authorize the app.

### 5. Deploy the Integration

```bash
# Set environment variables
export SLACK_BOT_TOKEN=xoxb-your-bot-token
export SLACK_SIGNING_SECRET=your-signing-secret
export SKILLFORGE_API_URL=https://api.skillforge.dev/api/v1

# Install dependencies
npm install

# Start the server
npm start
```

## Commands

| Command | Description | Example |
|---------|-------------|---------|
| `/skillforge search <query>` | Search for skills | `/skillforge search code review` |
| `/skillforge info <name>` | Get skill details | `/skillforge info @acme/jira-integration` |
| `/skillforge install <name>` | Get install command | `/skillforge install @acme/jira-integration` |
| `/skillforge trending` | View trending skills | `/skillforge trending` |
| `/skillforge help` | Show help | `/skillforge help` |

## Notifications (Webhook Integration)

Configure SkillForge webhooks to post to Slack channels:

1. Create an Incoming Webhook in Slack
2. In SkillForge, add the webhook URL to your organization
3. Select events to notify on (e.g., new reviews, security alerts)

## Development

```bash
# Run in development mode
npm run dev

# Type check
npm run typecheck

# Build
npm run build
```

## License

MIT
