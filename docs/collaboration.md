# Real-time Collaboration

SkillForge supports real-time collaborative skill editing through WebSocket connections.

## Overview

Multiple users can edit the same skill simultaneously with:
- Real-time code synchronization
- Cursor position tracking
- Presence indicators
- Conflict resolution
- Change history

## WebSocket Server

### Starting the Server

```typescript
import { WebSocketCollaborationServer } from '@skillforge/collaboration-service';

const server = new WebSocketCollaborationServer(8080);

// Monitor connected clients
console.log(`Connected clients: ${server.getConnectedClients()}`);

// Graceful shutdown
process.on('SIGTERM', () => {
  server.close();
});
```

### Configuration

```typescript
const server = new WebSocketCollaborationServer(port, {
  heartbeatInterval: 30000,  // Ping interval (ms)
  heartbeatTimeout: 60000,   // Disconnect after no pong (ms)
  maxPayloadSize: 1048576,   // Max message size (1MB)
});
```

## Client Connection

### Connecting

```typescript
const ws = new WebSocket('ws://localhost:8080');

ws.onopen = () => {
  // Join a collaboration session
  ws.send(JSON.stringify({
    type: 'join',
    sessionId: 'session-123',
    userId: 'user-456',
    role: 'EDITOR', // 'OWNER' | 'EDITOR' | 'VIEWER'
  }));
};
```

### Message Types

#### Join Session
```typescript
{
  type: 'join',
  sessionId: string,
  userId: string,
  role: 'OWNER' | 'EDITOR' | 'VIEWER'
}
```

#### Leave Session
```typescript
{
  type: 'leave',
  sessionId: string,
  userId: string
}
```

#### Code Change
```typescript
{
  type: 'change',
  sessionId: string,
  userId: string,
  change: {
    type: 'INSERT' | 'DELETE' | 'REPLACE',
    position: { line: number, column: number },
    content: string,
    length?: number  // For DELETE/REPLACE
  }
}
```

#### Cursor Update
```typescript
{
  type: 'cursor',
  sessionId: string,
  userId: string,
  position: { line: number, column: number },
  selection?: {
    start: { line: number, column: number },
    end: { line: number, column: number }
  }
}
```

### Server Responses

#### Join Acknowledged
```typescript
{
  type: 'joined',
  sessionId: string,
  participants: [
    { userId: string, role: string, cursorPosition: Position }
  ],
  currentCode: string,
  version: number
}
```

#### Participant Joined
```typescript
{
  type: 'participant_joined',
  sessionId: string,
  participant: { userId: string, role: string }
}
```

#### Participant Left
```typescript
{
  type: 'participant_left',
  sessionId: string,
  userId: string
}
```

#### Change Broadcast
```typescript
{
  type: 'change',
  sessionId: string,
  userId: string,
  change: ChangeObject,
  version: number
}
```

#### Cursor Broadcast
```typescript
{
  type: 'cursor',
  sessionId: string,
  userId: string,
  position: Position
}
```

## Collaboration Service

### Creating Sessions

```typescript
import { CollaborationService } from '@skillforge/collaboration-service';

const service = new CollaborationService();

// Sessions are created implicitly when joining
const participant = await service.joinSession(
  'session-123',
  'user-456',
  'OWNER'
);
```

### Managing Participants

```typescript
// Join a session
const participant = await service.joinSession(sessionId, userId, 'EDITOR');

// Leave a session
await service.leaveSession(sessionId, userId);

// Get session info
const session = await service.getSession(sessionId);
console.log(session.participants);
```

### Applying Changes

```typescript
// Apply a code change
const change = await service.applyChange(sessionId, userId, {
  type: 'INSERT',
  position: { line: 10, column: 0 },
  content: 'const x = 1;\n',
});

// Get change history
const changes = await service.getChanges(sessionId, {
  since: new Date(Date.now() - 3600000), // Last hour
  limit: 100,
});
```

### Cursor Tracking

```typescript
// Update cursor position
await service.updateCursor(sessionId, userId, {
  line: 15,
  column: 8,
});
```

## Conflict Resolution

The system uses Operational Transformation (OT) for conflict resolution:

1. Each change has a version number
2. Changes are transformed against concurrent operations
3. All clients converge to the same state

```typescript
// Server transforms conflicting changes
{
  type: 'change',
  version: 5,
  baseVersion: 4,  // Version this change was based on
  change: { ... }
}
```

## Session Cleanup

Inactive sessions are automatically cleaned up:

```typescript
// Manual cleanup (run periodically)
const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000); // 24 hours
const cleaned = await service.cleanupInactiveSessions(cutoff);
console.log(`Cleaned ${cleaned} inactive sessions`);
```

## Frontend Integration

### React Hook Example

```typescript
import { useEffect, useState, useCallback } from 'react';

function useCollaboration(sessionId: string, userId: string) {
  const [ws, setWs] = useState<WebSocket | null>(null);
  const [participants, setParticipants] = useState([]);
  const [code, setCode] = useState('');

  useEffect(() => {
    const socket = new WebSocket('ws://localhost:8080');
    
    socket.onopen = () => {
      socket.send(JSON.stringify({
        type: 'join',
        sessionId,
        userId,
        role: 'EDITOR',
      }));
    };
    
    socket.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      
      switch (msg.type) {
        case 'joined':
          setParticipants(msg.participants);
          setCode(msg.currentCode);
          break;
        case 'change':
          // Apply change to code
          break;
        case 'participant_joined':
          setParticipants(prev => [...prev, msg.participant]);
          break;
        case 'participant_left':
          setParticipants(prev => 
            prev.filter(p => p.userId !== msg.userId)
          );
          break;
      }
    };
    
    setWs(socket);
    return () => socket.close();
  }, [sessionId, userId]);

  const sendChange = useCallback((change) => {
    ws?.send(JSON.stringify({
      type: 'change',
      sessionId,
      userId,
      change,
    }));
  }, [ws, sessionId, userId]);

  return { participants, code, sendChange };
}
```

## Permissions

| Role | View | Edit | Manage Participants |
|------|------|------|---------------------|
| VIEWER | ✓ | ✗ | ✗ |
| EDITOR | ✓ | ✓ | ✗ |
| OWNER | ✓ | ✓ | ✓ |

## Best Practices

1. **Debounce cursor updates** to reduce network traffic:
   ```typescript
   const debouncedCursorUpdate = debounce(updateCursor, 50);
   ```

2. **Handle reconnection** gracefully:
   ```typescript
   ws.onclose = () => {
     setTimeout(() => reconnect(), 1000);
   };
   ```

3. **Show connection status** to users:
   ```typescript
   {connected ? '🟢 Connected' : '🔴 Disconnected'}
   ```

4. **Batch small changes** to reduce operations:
   ```typescript
   // Instead of sending each character
   const buffer = [];
   setTimeout(() => flushBuffer(), 100);
   ```

## Monitoring

Track collaboration metrics:

```typescript
// Server metrics
{
  activeSessions: server.getActiveSessions(),
  connectedClients: server.getConnectedClients(),
  messagesPerSecond: server.getMessageRate(),
}
```
