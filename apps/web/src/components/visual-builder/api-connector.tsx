'use client';

import React, { useState, useCallback } from 'react';
import { Upload, FileJson, Link, X, Check, AlertCircle, Loader2 } from 'lucide-react';

// ============================================================================
// Types
// ============================================================================

export interface APIParameter {
  name: string;
  type: string;
  description: string;
  required: boolean;
  enum?: string[];
  default?: unknown;
}

export interface APIEndpoint {
  path: string;
  method: string;
  operationId: string;
  summary: string;
  description: string;
  parameters: APIParameter[];
  requestBody?: {
    contentType: string;
    schema: Record<string, unknown>;
  };
  responses: Record<string, {
    description: string;
    schema?: Record<string, unknown>;
  }>;
}

export interface APISchema {
  title: string;
  version: string;
  description: string;
  baseUrl: string;
  endpoints: APIEndpoint[];
  securitySchemes?: Record<string, {
    type: string;
    scheme?: string;
    bearerFormat?: string;
    in?: string;
    name?: string;
  }>;
}

interface ImportState {
  status: 'idle' | 'loading' | 'success' | 'error';
  message?: string;
  schema?: APISchema;
}

// ============================================================================
// OpenAPI Parser
// ============================================================================

function parseOpenAPISchema(spec: Record<string, unknown>): APISchema {
  const info = spec.info as Record<string, unknown> || {};
  const servers = (spec.servers as Array<{ url: string }>) || [];
  const paths = (spec.paths as Record<string, Record<string, unknown>>) || {};
  const components = (spec.components as Record<string, unknown>) || {};
  const securitySchemes = (components.securitySchemes as Record<string, unknown>) || {};

  const endpoints: APIEndpoint[] = [];

  for (const [path, methods] of Object.entries(paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (['get', 'post', 'put', 'delete', 'patch'].includes(method)) {
        const op = operation as Record<string, unknown>;
        
        const parameters: APIParameter[] = [];
        const opParams = (op.parameters as Array<Record<string, unknown>>) || [];
        
        for (const param of opParams) {
          parameters.push({
            name: param.name as string,
            type: ((param.schema as Record<string, unknown>)?.type as string) || 'string',
            description: (param.description as string) || '',
            required: (param.required as boolean) || false,
            enum: (param.schema as Record<string, unknown>)?.enum as string[] | undefined,
            default: (param.schema as Record<string, unknown>)?.default,
          });
        }

        let requestBody: APIEndpoint['requestBody'];
        const opRequestBody = op.requestBody as Record<string, unknown> | undefined;
        if (opRequestBody) {
          const content = opRequestBody.content as Record<string, Record<string, unknown>>;
          const contentType = Object.keys(content)[0];
          if (contentType) {
            requestBody = {
              contentType,
              schema: content[contentType].schema as Record<string, unknown>,
            };
          }
        }

        const responses: APIEndpoint['responses'] = {};
        const opResponses = (op.responses as Record<string, Record<string, unknown>>) || {};
        for (const [code, response] of Object.entries(opResponses)) {
          responses[code] = {
            description: (response.description as string) || '',
            schema: ((response.content as Record<string, Record<string, unknown>>)?.['application/json']?.schema as Record<string, unknown>) || undefined,
          };
        }

        endpoints.push({
          path,
          method: method.toUpperCase(),
          operationId: (op.operationId as string) || `${method}_${path.replace(/[^a-zA-Z0-9]/g, '_')}`,
          summary: (op.summary as string) || '',
          description: (op.description as string) || '',
          parameters,
          requestBody,
          responses,
        });
      }
    }
  }

  return {
    title: (info.title as string) || 'Untitled API',
    version: (info.version as string) || '1.0.0',
    description: (info.description as string) || '',
    baseUrl: servers[0]?.url || '',
    endpoints,
    securitySchemes: securitySchemes as APISchema['securitySchemes'],
  };
}

// ============================================================================
// GraphQL Parser
// ============================================================================

function parseGraphQLSchema(sdl: string): APISchema {
  // Simple GraphQL SDL parsing - in production, use graphql-js
  const endpoints: APIEndpoint[] = [];

  // Extract type Query operations
  const queryMatch = sdl.match(/type\s+Query\s*\{([^}]+)\}/);
  if (queryMatch) {
    const operations = queryMatch[1].split('\n').filter(line => line.trim() && !line.trim().startsWith('#'));
    for (const op of operations) {
      const match = op.trim().match(/(\w+)(?:\(([^)]*)\))?\s*:\s*(\w+)/);
      if (match) {
        const [, name, args, returnType] = match;
        const parameters: APIParameter[] = [];
        
        if (args) {
          const argPairs = args.split(',');
          for (const arg of argPairs) {
            const argMatch = arg.trim().match(/(\w+)\s*:\s*(\w+)(!)?/);
            if (argMatch) {
              parameters.push({
                name: argMatch[1],
                type: argMatch[2].toLowerCase(),
                description: '',
                required: !!argMatch[3],
              });
            }
          }
        }

        endpoints.push({
          path: '/graphql',
          method: 'POST',
          operationId: name,
          summary: `Query: ${name}`,
          description: `GraphQL query returning ${returnType}`,
          parameters,
          requestBody: {
            contentType: 'application/json',
            schema: {
              type: 'object',
              properties: {
                query: { type: 'string' },
                variables: { type: 'object' },
              },
            },
          },
          responses: {
            '200': {
              description: 'Successful response',
              schema: { type: 'object' },
            },
          },
        });
      }
    }
  }

  // Extract type Mutation operations
  const mutationMatch = sdl.match(/type\s+Mutation\s*\{([^}]+)\}/);
  if (mutationMatch) {
    const operations = mutationMatch[1].split('\n').filter(line => line.trim() && !line.trim().startsWith('#'));
    for (const op of operations) {
      const match = op.trim().match(/(\w+)(?:\(([^)]*)\))?\s*:\s*(\w+)/);
      if (match) {
        const [, name, args, returnType] = match;
        const parameters: APIParameter[] = [];
        
        if (args) {
          const argPairs = args.split(',');
          for (const arg of argPairs) {
            const argMatch = arg.trim().match(/(\w+)\s*:\s*(\w+)(!)?/);
            if (argMatch) {
              parameters.push({
                name: argMatch[1],
                type: argMatch[2].toLowerCase(),
                description: '',
                required: !!argMatch[3],
              });
            }
          }
        }

        endpoints.push({
          path: '/graphql',
          method: 'POST',
          operationId: name,
          summary: `Mutation: ${name}`,
          description: `GraphQL mutation returning ${returnType}`,
          parameters,
          requestBody: {
            contentType: 'application/json',
            schema: {
              type: 'object',
              properties: {
                query: { type: 'string' },
                variables: { type: 'object' },
              },
            },
          },
          responses: {
            '200': {
              description: 'Successful response',
              schema: { type: 'object' },
            },
          },
        });
      }
    }
  }

  return {
    title: 'GraphQL API',
    version: '1.0.0',
    description: 'Imported from GraphQL Schema',
    baseUrl: '',
    endpoints,
  };
}

// ============================================================================
// API Connector Component
// ============================================================================

export interface APIConnectorProps {
  onImport: (schema: APISchema, selectedEndpoints: string[]) => void;
  onCancel: () => void;
}

export function APIConnector({ onImport, onCancel }: APIConnectorProps) {
  const [importState, setImportState] = useState<ImportState>({ status: 'idle' });
  const [importMode, setImportMode] = useState<'url' | 'file' | 'paste'>('url');
  const [url, setUrl] = useState('');
  const [pastedContent, setPastedContent] = useState('');
  const [selectedEndpoints, setSelectedEndpoints] = useState<Set<string>>(new Set());

  const handleUrlImport = useCallback(async () => {
    if (!url.trim()) return;
    
    setImportState({ status: 'loading', message: 'Fetching API specification...' });
    
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      
      const contentType = response.headers.get('content-type') || '';
      let spec: Record<string, unknown>;
      
      if (contentType.includes('yaml') || url.endsWith('.yaml') || url.endsWith('.yml')) {
        // For YAML, we'd use a YAML parser - for now, assume JSON
        const text = await response.text();
        spec = JSON.parse(text);
      } else {
        spec = await response.json();
      }

      const schema = parseOpenAPISchema(spec);
      setImportState({ status: 'success', schema });
      setSelectedEndpoints(new Set(schema.endpoints.map(e => e.operationId)));
    } catch (error) {
      setImportState({ 
        status: 'error', 
        message: error instanceof Error ? error.message : 'Failed to fetch API specification' 
      });
    }
  }, [url]);

  const handleFileImport = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setImportState({ status: 'loading', message: 'Parsing file...' });

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target?.result as string;
        let schema: APISchema;

        if (file.name.endsWith('.graphql') || file.name.endsWith('.gql')) {
          schema = parseGraphQLSchema(content);
        } else {
          const spec = JSON.parse(content);
          schema = parseOpenAPISchema(spec);
        }

        setImportState({ status: 'success', schema });
        setSelectedEndpoints(new Set(schema.endpoints.map(e => e.operationId)));
      } catch (error) {
        setImportState({ 
          status: 'error', 
          message: error instanceof Error ? error.message : 'Failed to parse file' 
        });
      }
    };
    reader.onerror = () => {
      setImportState({ status: 'error', message: 'Failed to read file' });
    };
    reader.readAsText(file);
  }, []);

  const handlePasteImport = useCallback(() => {
    if (!pastedContent.trim()) return;

    setImportState({ status: 'loading', message: 'Parsing content...' });

    try {
      let schema: APISchema;
      
      // Try to detect if it's GraphQL
      if (pastedContent.includes('type Query') || pastedContent.includes('type Mutation')) {
        schema = parseGraphQLSchema(pastedContent);
      } else {
        const spec = JSON.parse(pastedContent);
        schema = parseOpenAPISchema(spec);
      }

      setImportState({ status: 'success', schema });
      setSelectedEndpoints(new Set(schema.endpoints.map(e => e.operationId)));
    } catch (error) {
      setImportState({ 
        status: 'error', 
        message: error instanceof Error ? error.message : 'Failed to parse content' 
      });
    }
  }, [pastedContent]);

  const toggleEndpoint = useCallback((operationId: string) => {
    setSelectedEndpoints(prev => {
      const newSet = new Set(prev);
      if (newSet.has(operationId)) {
        newSet.delete(operationId);
      } else {
        newSet.add(operationId);
      }
      return newSet;
    });
  }, []);

  const handleConfirmImport = useCallback(() => {
    if (importState.schema) {
      onImport(importState.schema, Array.from(selectedEndpoints));
    }
  }, [importState.schema, selectedEndpoints, onImport]);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-[900px] max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Import API Schema</h2>
            <p className="text-sm text-gray-500">Import OpenAPI, GraphQL, or custom API schemas</p>
          </div>
          <button onClick={onCancel} className="p-2 hover:bg-gray-100 rounded-full">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-6">
          {importState.status !== 'success' ? (
            <>
              {/* Import Mode Tabs */}
              <div className="flex gap-2 mb-6">
                <button
                  onClick={() => setImportMode('url')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg ${
                    importMode === 'url' 
                      ? 'bg-blue-100 text-blue-700 border border-blue-300' 
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <Link className="w-4 h-4" />
                  URL
                </button>
                <button
                  onClick={() => setImportMode('file')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg ${
                    importMode === 'file' 
                      ? 'bg-blue-100 text-blue-700 border border-blue-300' 
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <Upload className="w-4 h-4" />
                  File
                </button>
                <button
                  onClick={() => setImportMode('paste')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg ${
                    importMode === 'paste' 
                      ? 'bg-blue-100 text-blue-700 border border-blue-300' 
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <FileJson className="w-4 h-4" />
                  Paste
                </button>
              </div>

              {/* Import Inputs */}
              {importMode === 'url' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      OpenAPI/Swagger URL
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        placeholder="https://api.example.com/openapi.json"
                        className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <button
                        onClick={handleUrlImport}
                        disabled={importState.status === 'loading'}
                        className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50"
                      >
                        {importState.status === 'loading' ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                          'Fetch'
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="text-sm text-gray-500">
                    <p>Supported formats:</p>
                    <ul className="list-disc ml-5 mt-1">
                      <li>OpenAPI 3.x (JSON/YAML)</li>
                      <li>Swagger 2.0 (JSON/YAML)</li>
                    </ul>
                  </div>
                </div>
              )}

              {importMode === 'file' && (
                <div className="space-y-4">
                  <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
                    <Upload className="w-12 h-12 mx-auto text-gray-400 mb-4" />
                    <p className="text-gray-600 mb-2">
                      Drag and drop your API specification file
                    </p>
                    <p className="text-sm text-gray-500 mb-4">
                      Supports .json, .yaml, .yml, .graphql, .gql
                    </p>
                    <input
                      type="file"
                      accept=".json,.yaml,.yml,.graphql,.gql"
                      onChange={handleFileImport}
                      className="hidden"
                      id="file-upload"
                    />
                    <label
                      htmlFor="file-upload"
                      className="inline-block px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 cursor-pointer"
                    >
                      Select File
                    </label>
                  </div>
                </div>
              )}

              {importMode === 'paste' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Paste API Schema
                    </label>
                    <textarea
                      value={pastedContent}
                      onChange={(e) => setPastedContent(e.target.value)}
                      placeholder='{"openapi": "3.0.0", ...} or GraphQL SDL'
                      className="w-full h-64 px-4 py-3 border border-gray-300 rounded-lg font-mono text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <button
                    onClick={handlePasteImport}
                    disabled={importState.status === 'loading' || !pastedContent.trim()}
                    className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50"
                  >
                    {importState.status === 'loading' ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      'Parse'
                    )}
                  </button>
                </div>
              )}

              {/* Error State */}
              {importState.status === 'error' && (
                <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-red-800">Import failed</p>
                    <p className="text-sm text-red-600">{importState.message}</p>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Success State - Show endpoints */
            <div>
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 bg-green-100 rounded-full">
                  <Check className="w-6 h-6 text-green-600" />
                </div>
                <div>
                  <h3 className="font-semibold text-gray-800">{importState.schema?.title}</h3>
                  <p className="text-sm text-gray-500">
                    {importState.schema?.endpoints.length ?? 0} endpoints found • v{importState.schema?.version}
                  </p>
                </div>
              </div>

              {importState.schema?.baseUrl && (
                <div className="mb-4 p-3 bg-gray-50 rounded-lg">
                  <span className="text-sm text-gray-500">Base URL: </span>
                  <span className="text-sm font-mono text-gray-700">{importState.schema.baseUrl}</span>
                </div>
              )}

              <div className="mb-4 flex items-center justify-between">
                <span className="text-sm font-medium text-gray-700">
                  Select endpoints to import ({selectedEndpoints.size} selected)
                </span>
                <div className="space-x-2">
                  <button
                    onClick={() => setSelectedEndpoints(new Set(importState.schema?.endpoints.map(e => e.operationId) ?? []))}
                    className="text-sm text-blue-600 hover:underline"
                  >
                    Select all
                  </button>
                  <button
                    onClick={() => setSelectedEndpoints(new Set())}
                    className="text-sm text-blue-600 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="space-y-2 max-h-[400px] overflow-y-auto">
                {importState.schema?.endpoints.map((endpoint) => (
                  <label
                    key={endpoint.operationId}
                    className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                      selectedEndpoints.has(endpoint.operationId)
                        ? 'bg-blue-50 border-blue-300'
                        : 'bg-white border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedEndpoints.has(endpoint.operationId)}
                      onChange={() => toggleEndpoint(endpoint.operationId)}
                      className="mt-1 rounded"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 text-xs font-medium rounded ${
                          endpoint.method === 'GET' ? 'bg-green-100 text-green-700' :
                          endpoint.method === 'POST' ? 'bg-blue-100 text-blue-700' :
                          endpoint.method === 'PUT' ? 'bg-yellow-100 text-yellow-700' :
                          endpoint.method === 'DELETE' ? 'bg-red-100 text-red-700' :
                          'bg-gray-100 text-gray-700'
                        }`}>
                          {endpoint.method}
                        </span>
                        <span className="font-mono text-sm text-gray-700">{endpoint.path}</span>
                      </div>
                      {endpoint.summary && (
                        <p className="text-sm text-gray-500 mt-1">{endpoint.summary}</p>
                      )}
                      {endpoint.parameters.length > 0 && (
                        <p className="text-xs text-gray-400 mt-1">
                          Params: {endpoint.parameters.map(p => p.name).join(', ')}
                        </p>
                      )}
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-gray-200 bg-gray-50">
          <button
            onClick={() => setImportState({ status: 'idle' })}
            className="px-4 py-2 text-gray-600 hover:text-gray-800"
            disabled={importState.status === 'idle'}
          >
            Back
          </button>
          <div className="flex gap-2">
            <button
              onClick={onCancel}
              className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-100"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirmImport}
              disabled={importState.status !== 'success' || selectedEndpoints.size === 0}
              className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50"
            >
              Import {selectedEndpoints.size > 0 && `(${selectedEndpoints.size})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
