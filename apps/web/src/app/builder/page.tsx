'use client';

import React, { useState, useCallback } from 'react';
import Link from 'next/link';
import { ArrowLeft, Import, Play, Download, Settings } from 'lucide-react';
import { VisualSkillBuilder, APIConnector, VisualSkill, APISchema, BuilderNode } from '../../components/visual-builder';

export default function BuilderPage() {
  const [showAPIConnector, setShowAPIConnector] = useState(false);
  const [skill, setSkill] = useState<VisualSkill | null>(null);

  const handleSave = useCallback((savedSkill: VisualSkill) => {
    setSkill(savedSkill);
    // In production, this would save to the API
    console.log('Saving skill:', savedSkill);
    alert('Skill saved successfully!');
  }, []);

  const handleAPIImport = useCallback((schema: APISchema, selectedEndpoints: string[]) => {
    // Convert API endpoints to builder nodes
    const nodes: BuilderNode[] = [
      // Add input node
      {
        id: 'input-1',
        type: 'input',
        position: { x: 50, y: 200 },
        data: {
          label: 'Input',
          description: 'Skill input parameters',
          config: {},
        },
        ports: {
          inputs: [],
          outputs: [{ id: 'out-0', name: 'params', type: 'output', dataType: 'object' }],
        },
      },
    ];

    // Add API call nodes for each selected endpoint
    let yPosition = 100;
    const selectedOps = schema.endpoints.filter(e => selectedEndpoints.includes(e.operationId));

    for (const endpoint of selectedOps) {
      nodes.push({
        id: `api-${endpoint.operationId}`,
        type: 'api_call',
        position: { x: 300, y: yPosition },
        data: {
          label: endpoint.summary || endpoint.operationId,
          description: endpoint.description || `${endpoint.method} ${endpoint.path}`,
          config: {
            url: `${schema.baseUrl}${endpoint.path}`,
            method: endpoint.method,
            parameters: endpoint.parameters,
          },
        },
        ports: {
          inputs: [{ id: 'in-0', name: 'trigger', type: 'input', dataType: 'any' }],
          outputs: [{ id: 'out-0', name: 'response', type: 'output', dataType: 'object' }],
        },
      });
      yPosition += 150;
    }

    // Add output node
    nodes.push({
      id: 'output-1',
      type: 'output',
      position: { x: 550, y: 200 },
      data: {
        label: 'Output',
        description: 'Skill output result',
        config: {},
      },
      ports: {
        inputs: [{ id: 'in-0', name: 'result', type: 'input', dataType: 'any' }],
        outputs: [],
      },
    });

    setSkill({
      id: crypto.randomUUID(),
      name: schema.title || 'Imported API Skill',
      description: schema.description || `Generated from ${schema.baseUrl}`,
      nodes,
      connections: [],
      config: { inputSchema: {}, outputSchema: {} },
    });

    setShowAPIConnector(false);
  }, []);

  return (
    <div className="h-screen flex flex-col bg-gray-100">
      {/* Top Navigation */}
      <header className="bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link 
            href="/dashboard" 
            className="flex items-center gap-2 text-gray-600 hover:text-gray-800"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-sm">Back to Dashboard</span>
          </Link>
          <div className="w-px h-6 bg-gray-200" />
          <h1 className="text-lg font-semibold text-gray-800">Visual Skill Builder</h1>
        </div>
        
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAPIConnector(true)}
            className="flex items-center gap-2 px-3 py-1.5 text-sm bg-gray-100 hover:bg-gray-200 rounded-md"
          >
            <Import className="w-4 h-4" />
            Import API
          </button>
          <button className="flex items-center gap-2 px-3 py-1.5 text-sm bg-gray-100 hover:bg-gray-200 rounded-md">
            <Settings className="w-4 h-4" />
            Settings
          </button>
          <button className="flex items-center gap-2 px-3 py-1.5 text-sm bg-green-500 hover:bg-green-600 text-white rounded-md">
            <Play className="w-4 h-4" />
            Test
          </button>
          <button className="flex items-center gap-2 px-3 py-1.5 text-sm bg-blue-500 hover:bg-blue-600 text-white rounded-md">
            <Download className="w-4 h-4" />
            Publish
          </button>
        </div>
      </header>

      {/* Main Builder Area */}
      <main className="flex-1 overflow-hidden">
        <VisualSkillBuilder 
          initialSkill={skill || undefined}
          onSave={handleSave}
        />
      </main>

      {/* API Connector Modal */}
      {showAPIConnector && (
        <APIConnector
          onImport={handleAPIImport}
          onCancel={() => setShowAPIConnector(false)}
        />
      )}
    </div>
  );
}
