# Visual Skill Builder

The Visual Skill Builder provides a drag-and-drop interface for creating SkillForge skills without writing code. It generates production-ready skill code from visual node graphs.

## Overview

The Visual Builder enables:

- **No-code skill creation**: Build skills through visual interfaces
- **Node-based composition**: Connect nodes to create data flows
- **Live preview**: See generated code and test skills in real-time
- **Export to code**: Generate TypeScript/JavaScript skill packages

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                  Visual Builder UI                       │
├─────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐ │
│  │   Canvas    │  │   Node      │  │    Property     │ │
│  │   Editor    │  │   Palette   │  │    Panel        │ │
│  └──────┬──────┘  └──────┬──────┘  └────────┬────────┘ │
│         │                │                   │          │
│  ┌──────▼──────────────▼─────────────────▼────────┐   │
│  │           Visual Builder Service                │   │
│  │    (Node Validation / Code Generation)          │   │
│  └─────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

## Node Types

### Tool Node
Defines a skill tool that can be invoked:

```typescript
{
  type: 'TOOL',
  data: {
    name: 'search_documents',
    description: 'Search for documents',
    parameters: [
      { name: 'query', type: 'string', required: true },
      { name: 'limit', type: 'number', default: 10 }
    ],
    returns: { type: 'array', items: 'Document' }
  }
}
```

### API Node
Makes HTTP requests to external services:

```typescript
{
  type: 'API',
  data: {
    method: 'GET',
    url: 'https://api.example.com/search',
    headers: { 'Authorization': '{{API_KEY}}' },
    queryParams: { q: '{{input.query}}' }
  }
}
```

### Transform Node
Transforms data between nodes:

```typescript
{
  type: 'TRANSFORM',
  data: {
    operation: 'map',
    expression: 'item => ({ id: item.id, title: item.name })'
  }
}
```

### Condition Node
Branches logic based on conditions:

```typescript
{
  type: 'CONDITION',
  data: {
    condition: 'input.results.length > 0',
    trueBranch: 'format_results',
    falseBranch: 'return_empty'
  }
}
```

### Loop Node
Iterates over collections:

```typescript
{
  type: 'LOOP',
  data: {
    collection: 'input.items',
    itemVariable: 'item',
    body: ['process_item', 'store_result']
  }
}
```

## React Components

### VisualBuilderCanvas

The main canvas component for the node editor:

```tsx
import { VisualBuilderCanvas } from '@skillforge/visual-builder';

function SkillEditor() {
  const [nodes, setNodes] = useState([]);
  const [connections, setConnections] = useState([]);

  return (
    <VisualBuilderCanvas
      nodes={nodes}
      connections={connections}
      onNodesChange={setNodes}
      onConnectionsChange={setConnections}
      onSave={handleSave}
    />
  );
}
```

### NodePalette

Sidebar with available node types:

```tsx
import { NodePalette } from '@skillforge/visual-builder';

<NodePalette
  categories={['tools', 'api', 'transform', 'logic']}
  onDragStart={handleDragStart}
/>
```

### PropertyPanel

Panel for editing selected node properties:

```tsx
import { PropertyPanel } from '@skillforge/visual-builder';

<PropertyPanel
  selectedNode={selectedNode}
  onChange={handleNodeUpdate}
  onDelete={handleNodeDelete}
/>
```

## Service API

### VisualBuilderService

```typescript
import { VisualBuilderService } from '@skillforge/visual-builder';

const service = new VisualBuilderService();

// Save a visual definition
const definition = await service.saveDefinition(userId, {
  name: 'My Skill',
  description: 'A skill built visually',
  nodes: [...],
  connections: [...],
});

// Get a definition
const def = await service.getDefinition(definitionId);

// List user's definitions
const defs = await service.listDefinitions(userId);
```

### Code Generation

Generate skill code from visual definitions:

```typescript
// Generate TypeScript code
const code = await service.generateCode(definitionId, {
  language: 'typescript',
  includeTests: true,
  format: 'esm',
});

// Preview generated code without saving
const preview = await service.previewCode(nodes, connections);
```

### Validation

Validate visual definitions before code generation:

```typescript
const validation = await service.validateDefinition({
  nodes: [...],
  connections: [...],
});

if (!validation.valid) {
  console.error('Validation errors:', validation.errors);
  // e.g., "Tool node 'search' has no output connection"
}
```

### Publishing

Publish a visual skill to the marketplace:

```typescript
const skill = await service.publishSkill(definitionId, {
  version: '1.0.0',
  changelog: 'Initial release',
  isPrivate: false,
});
```

## Node Connections

Connections define data flow between nodes:

```typescript
{
  id: 'conn-1',
  sourceNodeId: 'api-node',
  sourcePort: 'response',
  targetNodeId: 'transform-node',
  targetPort: 'input'
}
```

### Port Types

- **input**: Receives data from other nodes
- **output**: Sends data to other nodes
- **trigger**: Execution flow control
- **error**: Error handling paths

## Templates

Pre-built skill templates to start from:

```typescript
const templates = await service.listTemplates();

// Available templates:
// - basic-api: Simple API integration
// - crud-operations: Create/Read/Update/Delete
// - data-pipeline: Data transformation pipeline
// - webhook-handler: Webhook processing skill

const definition = await service.createFromTemplate('basic-api', {
  name: 'My API Skill',
  apiUrl: 'https://api.example.com',
});
```

## Example: Building a Search Skill

```typescript
// 1. Create tool node
const toolNode = {
  id: 'tool-1',
  type: 'TOOL',
  position: { x: 100, y: 100 },
  data: {
    name: 'search',
    description: 'Search for items',
    parameters: [
      { name: 'query', type: 'string', required: true }
    ]
  }
};

// 2. Create API node
const apiNode = {
  id: 'api-1',
  type: 'API',
  position: { x: 300, y: 100 },
  data: {
    method: 'GET',
    url: 'https://api.example.com/search',
    queryParams: { q: '{{tool-1.query}}' }
  }
};

// 3. Create transform node
const transformNode = {
  id: 'transform-1',
  type: 'TRANSFORM',
  position: { x: 500, y: 100 },
  data: {
    operation: 'map',
    expression: 'item => ({ id: item.id, name: item.title })'
  }
};

// 4. Connect nodes
const connections = [
  { sourceNodeId: 'tool-1', targetNodeId: 'api-1' },
  { sourceNodeId: 'api-1', targetNodeId: 'transform-1' }
];

// 5. Generate code
const code = await service.generateCode({
  nodes: [toolNode, apiNode, transformNode],
  connections
});
```

## Best Practices

1. **Start simple**: Begin with basic node graphs before adding complexity
2. **Name nodes clearly**: Use descriptive names for easier debugging
3. **Validate often**: Run validation before attempting code generation
4. **Use templates**: Start from templates when possible
5. **Test incrementally**: Use the playground to test partial implementations

## Database Models

The Visual Builder uses these Prisma models:

- `VisualSkillDefinition`: Stores the visual definition (nodes, connections, config)

## API Reference

See the full API documentation at `/services/visual-builder/src/index.ts`.
