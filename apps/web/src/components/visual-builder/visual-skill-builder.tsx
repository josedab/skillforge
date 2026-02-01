'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  Plus,
  Save,
  Trash2,
  Code,
  Zap,
  Database,
  Globe,
  GitBranch,
  ArrowRight,
  X,
  Copy,
  Check,
} from 'lucide-react';

// ============================================================================
// Types
// ============================================================================

export interface NodePosition {
  x: number;
  y: number;
}

export interface NodePort {
  id: string;
  name: string;
  type: 'input' | 'output';
  dataType: string;
}

export interface BuilderNode {
  id: string;
  type: NodeType;
  position: NodePosition;
  data: NodeData;
  ports: {
    inputs: NodePort[];
    outputs: NodePort[];
  };
}

export interface Connection {
  id: string;
  sourceNodeId: string;
  sourcePortId: string;
  targetNodeId: string;
  targetPortId: string;
}

export interface NodeData {
  label: string;
  description?: string;
  config: Record<string, unknown>;
}

export type NodeType =
  | 'api_call'
  | 'transform'
  | 'condition'
  | 'loop'
  | 'input'
  | 'output'
  | 'database'
  | 'webhook'
  | 'ai_prompt'
  | 'code_block';

export interface VisualSkill {
  id: string;
  name: string;
  description: string;
  nodes: BuilderNode[];
  connections: Connection[];
  config: {
    inputSchema: Record<string, unknown>;
    outputSchema: Record<string, unknown>;
  };
}

// ============================================================================
// Node Definitions
// ============================================================================

const NODE_TYPES: Record<NodeType, {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  description: string;
  defaultPorts: { inputs: Omit<NodePort, 'id'>[]; outputs: Omit<NodePort, 'id'>[] };
}> = {
  api_call: {
    label: 'API Call',
    icon: Globe,
    color: 'bg-blue-500',
    description: 'Make HTTP requests to external APIs',
    defaultPorts: {
      inputs: [{ name: 'trigger', type: 'input', dataType: 'any' }],
      outputs: [{ name: 'response', type: 'output', dataType: 'object' }],
    },
  },
  transform: {
    label: 'Transform',
    icon: Zap,
    color: 'bg-yellow-500',
    description: 'Transform data between nodes',
    defaultPorts: {
      inputs: [{ name: 'data', type: 'input', dataType: 'any' }],
      outputs: [{ name: 'result', type: 'output', dataType: 'any' }],
    },
  },
  condition: {
    label: 'Condition',
    icon: GitBranch,
    color: 'bg-purple-500',
    description: 'Branch execution based on conditions',
    defaultPorts: {
      inputs: [{ name: 'check', type: 'input', dataType: 'any' }],
      outputs: [
        { name: 'true', type: 'output', dataType: 'any' },
        { name: 'false', type: 'output', dataType: 'any' },
      ],
    },
  },
  loop: {
    label: 'Loop',
    icon: ArrowRight,
    color: 'bg-green-500',
    description: 'Iterate over arrays or ranges',
    defaultPorts: {
      inputs: [{ name: 'items', type: 'input', dataType: 'array' }],
      outputs: [
        { name: 'item', type: 'output', dataType: 'any' },
        { name: 'complete', type: 'output', dataType: 'array' },
      ],
    },
  },
  input: {
    label: 'Input',
    icon: ArrowRight,
    color: 'bg-emerald-500',
    description: 'Skill input parameters',
    defaultPorts: {
      inputs: [],
      outputs: [{ name: 'params', type: 'output', dataType: 'object' }],
    },
  },
  output: {
    label: 'Output',
    icon: ArrowRight,
    color: 'bg-red-500',
    description: 'Skill output result',
    defaultPorts: {
      inputs: [{ name: 'result', type: 'input', dataType: 'any' }],
      outputs: [],
    },
  },
  database: {
    label: 'Database',
    icon: Database,
    color: 'bg-indigo-500',
    description: 'Query or modify database',
    defaultPorts: {
      inputs: [{ name: 'query', type: 'input', dataType: 'any' }],
      outputs: [{ name: 'result', type: 'output', dataType: 'any' }],
    },
  },
  webhook: {
    label: 'Webhook',
    icon: Globe,
    color: 'bg-orange-500',
    description: 'Receive webhook events',
    defaultPorts: {
      inputs: [],
      outputs: [{ name: 'payload', type: 'output', dataType: 'object' }],
    },
  },
  ai_prompt: {
    label: 'AI Prompt',
    icon: Zap,
    color: 'bg-pink-500',
    description: 'Send prompts to AI models',
    defaultPorts: {
      inputs: [{ name: 'prompt', type: 'input', dataType: 'string' }],
      outputs: [{ name: 'response', type: 'output', dataType: 'string' }],
    },
  },
  code_block: {
    label: 'Code Block',
    icon: Code,
    color: 'bg-gray-600',
    description: 'Execute custom TypeScript code',
    defaultPorts: {
      inputs: [{ name: 'input', type: 'input', dataType: 'any' }],
      outputs: [{ name: 'output', type: 'output', dataType: 'any' }],
    },
  },
};

// ============================================================================
// Node Component
// ============================================================================

interface NodeComponentProps {
  node: BuilderNode;
  isSelected: boolean;
  onSelect: () => void;
  onMove: (position: NodePosition) => void;
  onDelete: () => void;
  onPortClick: (nodeId: string, portId: string, portType: 'input' | 'output') => void;
  scale: number;
}

function NodeComponent({
  node,
  isSelected,
  onSelect,
  onMove,
  onDelete,
  onPortClick,
  scale,
}: NodeComponentProps) {
  const nodeType = NODE_TYPES[node.type];
  const Icon = nodeType.icon;
  const dragRef = useRef<{ startX: number; startY: number; nodeX: number; nodeY: number } | null>(null);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelect();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      nodeX: node.position.x,
      nodeY: node.position.y,
    };
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      
      const dx = (e.clientX - dragRef.current.startX) / scale;
      const dy = (e.clientY - dragRef.current.startY) / scale;
      
      onMove({
        x: dragRef.current.nodeX + dx,
        y: dragRef.current.nodeY + dy,
      });
    };

    const handleMouseUp = () => {
      dragRef.current = null;
    };

    if (dragRef.current) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [onMove, scale]);

  return (
    <div
      className={`absolute bg-white rounded-lg shadow-lg border-2 min-w-[180px] cursor-move select-none
        ${isSelected ? 'border-blue-500 ring-2 ring-blue-200' : 'border-gray-200'}
      `}
      style={{
        left: node.position.x,
        top: node.position.y,
        transform: `scale(${1 / scale})`,
        transformOrigin: 'top left',
      }}
      onMouseDown={handleMouseDown}
    >
      {/* Header */}
      <div className={`${nodeType.color} text-white px-3 py-2 rounded-t-md flex items-center justify-between`}>
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4" />
          <span className="font-medium text-sm">{node.data.label}</span>
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          className="hover:bg-white/20 rounded p-0.5"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      {/* Content */}
      <div className="p-3">
        {node.data.description && (
          <p className="text-xs text-gray-500 mb-2">{node.data.description}</p>
        )}

        {/* Input Ports */}
        {node.ports.inputs.length > 0 && (
          <div className="mb-2">
            {node.ports.inputs.map((port) => (
              <div key={port.id} className="flex items-center gap-2 mb-1">
                <button
                  onClick={(e) => { e.stopPropagation(); onPortClick(node.id, port.id, 'input'); }}
                  className="w-3 h-3 rounded-full bg-gray-400 hover:bg-blue-500 border-2 border-white shadow -ml-5"
                />
                <span className="text-xs text-gray-600">{port.name}</span>
              </div>
            ))}
          </div>
        )}

        {/* Output Ports */}
        {node.ports.outputs.length > 0 && (
          <div>
            {node.ports.outputs.map((port) => (
              <div key={port.id} className="flex items-center justify-end gap-2 mb-1">
                <span className="text-xs text-gray-600">{port.name}</span>
                <button
                  onClick={(e) => { e.stopPropagation(); onPortClick(node.id, port.id, 'output'); }}
                  className="w-3 h-3 rounded-full bg-gray-400 hover:bg-green-500 border-2 border-white shadow -mr-5"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Connection Line Component
// ============================================================================

interface ConnectionLineProps {
  connection: Connection;
  nodes: BuilderNode[];
  isSelected: boolean;
  onSelect: () => void;
  onDelete: () => void;
}

function ConnectionLine({ connection, nodes, isSelected, onSelect, onDelete }: ConnectionLineProps) {
  const sourceNode = nodes.find(n => n.id === connection.sourceNodeId);
  const targetNode = nodes.find(n => n.id === connection.targetNodeId);

  if (!sourceNode || !targetNode) return null;

  const sourceX = sourceNode.position.x + 180;
  const sourceY = sourceNode.position.y + 60;
  const targetX = targetNode.position.x;
  const targetY = targetNode.position.y + 60;

  const midX = (sourceX + targetX) / 2;

  const path = `M ${sourceX} ${sourceY} C ${midX} ${sourceY}, ${midX} ${targetY}, ${targetX} ${targetY}`;

  return (
    <g onClick={(e) => { e.stopPropagation(); onSelect(); }}>
      <path
        d={path}
        fill="none"
        stroke={isSelected ? '#3b82f6' : '#9ca3af'}
        strokeWidth={isSelected ? 3 : 2}
        className="cursor-pointer hover:stroke-blue-400"
      />
      {isSelected && (
        <foreignObject x={(sourceX + targetX) / 2 - 12} y={(sourceY + targetY) / 2 - 12} width={24} height={24}>
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
            className="w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center hover:bg-red-600"
          >
            <X className="w-3 h-3" />
          </button>
        </foreignObject>
      )}
    </g>
  );
}

// ============================================================================
// Node Palette Component
// ============================================================================

interface NodePaletteProps {
  onAddNode: (type: NodeType) => void;
}

function NodePalette({ onAddNode }: NodePaletteProps) {
  return (
    <div className="w-64 bg-white border-r border-gray-200 p-4 overflow-y-auto">
      <h3 className="text-sm font-semibold text-gray-700 mb-3">Nodes</h3>
      <div className="space-y-2">
        {(Object.entries(NODE_TYPES) as [NodeType, typeof NODE_TYPES[NodeType]][]).map(([type, config]) => {
          const Icon = config.icon;
          return (
            <button
              key={type}
              onClick={() => onAddNode(type)}
              className="w-full flex items-center gap-3 p-2 rounded-lg border border-gray-200 hover:border-blue-300 hover:bg-blue-50 transition-colors"
            >
              <div className={`${config.color} p-1.5 rounded`}>
                <Icon className="w-4 h-4 text-white" />
              </div>
              <div className="text-left">
                <div className="text-sm font-medium text-gray-700">{config.label}</div>
                <div className="text-xs text-gray-500 truncate">{config.description}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// Properties Panel Component
// ============================================================================

interface PropertiesPanelProps {
  selectedNode: BuilderNode | null;
  onUpdateNode: (nodeId: string, updates: Partial<BuilderNode['data']>) => void;
}

function PropertiesPanel({ selectedNode, onUpdateNode }: PropertiesPanelProps) {
  if (!selectedNode) {
    return (
      <div className="w-72 bg-white border-l border-gray-200 p-4">
        <div className="text-sm text-gray-500 text-center">
          Select a node to view properties
        </div>
      </div>
    );
  }

  const nodeType = NODE_TYPES[selectedNode.type];
  const Icon = nodeType.icon;

  return (
    <div className="w-72 bg-white border-l border-gray-200 p-4 overflow-y-auto">
      <div className="flex items-center gap-2 mb-4">
        <div className={`${nodeType.color} p-2 rounded`}>
          <Icon className="w-5 h-5 text-white" />
        </div>
        <div>
          <h3 className="font-semibold text-gray-800">{nodeType.label}</h3>
          <p className="text-xs text-gray-500">{nodeType.description}</p>
        </div>
      </div>

      <div className="space-y-4">
        {/* Label */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Label</label>
          <input
            type="text"
            value={selectedNode.data.label}
            onChange={(e) => onUpdateNode(selectedNode.id, { label: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Description */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
          <textarea
            value={selectedNode.data.description || ''}
            onChange={(e) => onUpdateNode(selectedNode.id, { description: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            rows={2}
          />
        </div>

        {/* Type-specific config */}
        {selectedNode.type === 'api_call' && (
          <>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">URL</label>
              <input
                type="text"
                value={(selectedNode.data.config.url as string) || ''}
                onChange={(e) => onUpdateNode(selectedNode.id, {
                  config: { ...selectedNode.data.config, url: e.target.value }
                })}
                placeholder="https://api.example.com/endpoint"
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Method</label>
              <select
                value={(selectedNode.data.config.method as string) || 'GET'}
                onChange={(e) => onUpdateNode(selectedNode.id, {
                  config: { ...selectedNode.data.config, method: e.target.value }
                })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="DELETE">DELETE</option>
                <option value="PATCH">PATCH</option>
              </select>
            </div>
          </>
        )}

        {selectedNode.type === 'condition' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Condition Expression</label>
            <input
              type="text"
              value={(selectedNode.data.config.expression as string) || ''}
              onChange={(e) => onUpdateNode(selectedNode.id, {
                config: { ...selectedNode.data.config, expression: e.target.value }
              })}
              placeholder="data.value > 10"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        )}

        {selectedNode.type === 'code_block' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Code</label>
            <textarea
              value={(selectedNode.data.config.code as string) || ''}
              onChange={(e) => onUpdateNode(selectedNode.id, {
                config: { ...selectedNode.data.config, code: e.target.value }
              })}
              placeholder="// TypeScript code here\nreturn input;"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              rows={6}
            />
          </div>
        )}

        {selectedNode.type === 'ai_prompt' && (
          <>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Model</label>
              <select
                value={(selectedNode.data.config.model as string) || 'gpt-4'}
                onChange={(e) => onUpdateNode(selectedNode.id, {
                  config: { ...selectedNode.data.config, model: e.target.value }
                })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="gpt-4">GPT-4</option>
                <option value="gpt-3.5-turbo">GPT-3.5 Turbo</option>
                <option value="claude-3-sonnet">Claude 3 Sonnet</option>
                <option value="claude-3-haiku">Claude 3 Haiku</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">System Prompt</label>
              <textarea
                value={(selectedNode.data.config.systemPrompt as string) || ''}
                onChange={(e) => onUpdateNode(selectedNode.id, {
                  config: { ...selectedNode.data.config, systemPrompt: e.target.value }
                })}
                placeholder="You are a helpful assistant..."
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                rows={3}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Code Preview Component
// ============================================================================

interface CodePreviewProps {
  skill: VisualSkill;
  onClose: () => void;
}

function CodePreview({ skill, onClose }: CodePreviewProps) {
  const [copied, setCopied] = useState(false);
  const code = generateSkillCode(skill);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-[800px] max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
          <h3 className="font-semibold text-gray-800">Generated TypeScript Code</h3>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="flex items-center gap-1 px-3 py-1.5 text-sm bg-gray-100 hover:bg-gray-200 rounded-md"
            >
              {copied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied!' : 'Copy'}
            </button>
            <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto p-4 bg-gray-900">
          <pre className="text-sm text-gray-100 font-mono whitespace-pre-wrap">{code}</pre>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Code Generation
// ============================================================================

function generateSkillCode(skill: VisualSkill): string {
  const skillName = skill.name.replace(/[^a-zA-Z0-9]/g, '');
  const pascalName = skillName.charAt(0).toUpperCase() + skillName.slice(1);

  const toolFunctions = skill.nodes
    .filter(n => n.type !== 'input' && n.type !== 'output')
    .map(node => {
      const funcName = node.data.label.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
      return generateNodeFunction(node, funcName);
    })
    .join('\n\n');

  return `// Auto-generated by SkillForge Visual Builder
import { defineSkill, defineTool } from '@skillforge/sdk';

export interface ${pascalName}Config {
  // Add your configuration options here
}

${toolFunctions}

export const ${skillName}Skill = defineSkill<${pascalName}Config>({
  name: '@skillforge/${skill.name.toLowerCase().replace(/\s+/g, '-')}',
  version: '1.0.0',

  tools: [
${skill.nodes
  .filter(n => n.type !== 'input' && n.type !== 'output')
  .map(node => {
    const funcName = node.data.label.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
    return `    defineTool({
      name: '${funcName}',
      description: '${node.data.description || node.data.label}',
      parameters: {
        type: 'object',
        properties: {
          input: { type: 'string', description: 'Input data' },
        },
        required: ['input'],
      },
      execute: ${funcName}Execute,
    })`;
  })
  .join(',\n')}
  ],
});
`;
}

function generateNodeFunction(node: BuilderNode, funcName: string): string {
  switch (node.type) {
    case 'api_call':
      return `async function ${funcName}Execute(params: { input: string }, context: any) {
  const response = await fetch('${node.data.config.url || 'https://api.example.com'}', {
    method: '${node.data.config.method || 'GET'}',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return response.json();
}`;

    case 'transform':
      return `async function ${funcName}Execute(params: { input: string }, context: any) {
  // Transform the input data
  const data = JSON.parse(params.input);
  return { result: data };
}`;

    case 'condition':
      return `async function ${funcName}Execute(params: { input: string }, context: any) {
  const data = JSON.parse(params.input);
  const condition = ${node.data.config.expression || 'true'};
  return { result: condition, branch: condition ? 'true' : 'false' };
}`;

    case 'code_block':
      return `async function ${funcName}Execute(params: { input: string }, context: any) {
  const input = JSON.parse(params.input);
  ${node.data.config.code || '// Custom code here\n  return input;'}
}`;

    case 'ai_prompt':
      return `async function ${funcName}Execute(params: { input: string }, context: any) {
  // AI prompt execution
  // Model: ${node.data.config.model || 'gpt-4'}
  // System: ${node.data.config.systemPrompt || 'You are a helpful assistant.'}
  return { response: 'AI response placeholder' };
}`;

    default:
      return `async function ${funcName}Execute(params: { input: string }, context: any) {
  return { result: params.input };
}`;
  }
}

// ============================================================================
// Main Visual Builder Component
// ============================================================================

export interface VisualSkillBuilderProps {
  initialSkill?: VisualSkill;
  onSave?: (skill: VisualSkill) => void;
}

export function VisualSkillBuilder({ initialSkill, onSave }: VisualSkillBuilderProps) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [skill, setSkill] = useState<VisualSkill>(initialSkill || {
    id: crypto.randomUUID(),
    name: 'New Skill',
    description: '',
    nodes: [],
    connections: [],
    config: { inputSchema: {}, outputSchema: {} },
  });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [showCodePreview, setShowCodePreview] = useState(false);
  const [scale, setScale] = useState(1);
  const [connectingFrom, setConnectingFrom] = useState<{ nodeId: string; portId: string; type: 'input' | 'output' } | null>(null);

  const selectedNode = skill.nodes.find(n => n.id === selectedNodeId) || null;

  const addNode = useCallback((type: NodeType) => {
    const nodeType = NODE_TYPES[type];
    const newNode: BuilderNode = {
      id: crypto.randomUUID(),
      type,
      position: { x: 200 + Math.random() * 100, y: 150 + Math.random() * 100 },
      data: {
        label: nodeType.label,
        description: '',
        config: {},
      },
      ports: {
        inputs: nodeType.defaultPorts.inputs.map((p, i) => ({ ...p, id: `in-${i}` })),
        outputs: nodeType.defaultPorts.outputs.map((p, i) => ({ ...p, id: `out-${i}` })),
      },
    };

    setSkill(prev => ({ ...prev, nodes: [...prev.nodes, newNode] }));
    setSelectedNodeId(newNode.id);
  }, []);

  const updateNodePosition = useCallback((nodeId: string, position: NodePosition) => {
    setSkill(prev => ({
      ...prev,
      nodes: prev.nodes.map(n => n.id === nodeId ? { ...n, position } : n),
    }));
  }, []);

  const updateNodeData = useCallback((nodeId: string, updates: Partial<BuilderNode['data']>) => {
    setSkill(prev => ({
      ...prev,
      nodes: prev.nodes.map(n => n.id === nodeId ? { ...n, data: { ...n.data, ...updates } } : n),
    }));
  }, []);

  const deleteNode = useCallback((nodeId: string) => {
    setSkill(prev => ({
      ...prev,
      nodes: prev.nodes.filter(n => n.id !== nodeId),
      connections: prev.connections.filter(c => c.sourceNodeId !== nodeId && c.targetNodeId !== nodeId),
    }));
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
  }, [selectedNodeId]);

  const deleteConnection = useCallback((connectionId: string) => {
    setSkill(prev => ({
      ...prev,
      connections: prev.connections.filter(c => c.id !== connectionId),
    }));
    setSelectedConnectionId(null);
  }, []);

  const handlePortClick = useCallback((nodeId: string, portId: string, portType: 'input' | 'output') => {
    if (!connectingFrom) {
      setConnectingFrom({ nodeId, portId, type: portType });
    } else {
      // Complete the connection
      if (connectingFrom.type === 'output' && portType === 'input') {
        const newConnection: Connection = {
          id: crypto.randomUUID(),
          sourceNodeId: connectingFrom.nodeId,
          sourcePortId: connectingFrom.portId,
          targetNodeId: nodeId,
          targetPortId: portId,
        };
        setSkill(prev => ({ ...prev, connections: [...prev.connections, newConnection] }));
      } else if (connectingFrom.type === 'input' && portType === 'output') {
        const newConnection: Connection = {
          id: crypto.randomUUID(),
          sourceNodeId: nodeId,
          sourcePortId: portId,
          targetNodeId: connectingFrom.nodeId,
          targetPortId: connectingFrom.portId,
        };
        setSkill(prev => ({ ...prev, connections: [...prev.connections, newConnection] }));
      }
      setConnectingFrom(null);
    }
  }, [connectingFrom]);

  const handleCanvasClick = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedConnectionId(null);
    setConnectingFrom(null);
  }, []);

  const handleSave = useCallback(() => {
    onSave?.(skill);
  }, [skill, onSave]);

  return (
    <div className="flex h-full bg-gray-50">
      {/* Node Palette */}
      <NodePalette onAddNode={addNode} />

      {/* Canvas Area */}
      <div className="flex-1 flex flex-col">
        {/* Toolbar */}
        <div className="bg-white border-b border-gray-200 px-4 py-2 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <input
              type="text"
              value={skill.name}
              onChange={(e) => setSkill(prev => ({ ...prev, name: e.target.value }))}
              className="text-lg font-semibold bg-transparent border-b border-transparent hover:border-gray-300 focus:border-blue-500 focus:outline-none px-1"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setScale(s => Math.min(2, s + 0.1))}
              className="p-2 hover:bg-gray-100 rounded"
              title="Zoom in"
            >
              <Plus className="w-4 h-4" />
            </button>
            <span className="text-sm text-gray-500 w-12 text-center">{Math.round(scale * 100)}%</span>
            <button
              onClick={() => setScale(s => Math.max(0.5, s - 0.1))}
              className="p-2 hover:bg-gray-100 rounded"
              title="Zoom out"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <div className="w-px h-6 bg-gray-200 mx-2" />
            <button
              onClick={() => setShowCodePreview(true)}
              className="flex items-center gap-2 px-3 py-1.5 text-sm bg-gray-100 hover:bg-gray-200 rounded-md"
            >
              <Code className="w-4 h-4" />
              Preview Code
            </button>
            <button
              onClick={handleSave}
              className="flex items-center gap-2 px-3 py-1.5 text-sm bg-blue-500 hover:bg-blue-600 text-white rounded-md"
            >
              <Save className="w-4 h-4" />
              Save
            </button>
          </div>
        </div>

        {/* Canvas */}
        <div
          ref={canvasRef}
          className="flex-1 overflow-auto relative bg-gray-100"
          style={{ backgroundImage: 'radial-gradient(circle, #d1d5db 1px, transparent 1px)', backgroundSize: `${20 * scale}px ${20 * scale}px` }}
          onClick={handleCanvasClick}
        >
          <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ minWidth: 2000, minHeight: 1500 }}>
            {skill.connections.map(conn => (
              <ConnectionLine
                key={conn.id}
                connection={conn}
                nodes={skill.nodes}
                isSelected={selectedConnectionId === conn.id}
                onSelect={() => { setSelectedConnectionId(conn.id); setSelectedNodeId(null); }}
                onDelete={() => deleteConnection(conn.id)}
              />
            ))}
          </svg>

          <div className="relative" style={{ minWidth: 2000, minHeight: 1500, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
            {skill.nodes.map(node => (
              <NodeComponent
                key={node.id}
                node={node}
                isSelected={selectedNodeId === node.id}
                onSelect={() => { setSelectedNodeId(node.id); setSelectedConnectionId(null); }}
                onMove={(pos) => updateNodePosition(node.id, pos)}
                onDelete={() => deleteNode(node.id)}
                onPortClick={handlePortClick}
                scale={scale}
              />
            ))}
          </div>

          {connectingFrom && (
            <div className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-blue-500 text-white px-4 py-2 rounded-full text-sm shadow-lg">
              Click another port to connect, or click canvas to cancel
            </div>
          )}
        </div>
      </div>

      {/* Properties Panel */}
      <PropertiesPanel
        selectedNode={selectedNode}
        onUpdateNode={updateNodeData}
      />

      {/* Code Preview Modal */}
      {showCodePreview && (
        <CodePreview skill={skill} onClose={() => setShowCodePreview(false)} />
      )}
    </div>
  );
}
