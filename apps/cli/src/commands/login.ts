import { Command } from 'commander';
import inquirer from 'inquirer';
import { createServer } from 'http';
import open from 'open';

import { output } from '../utils/output';
import { setConfig, getConfig, clearAuth } from '../utils/config';
import { api } from '../utils/api';

export const loginCommand = new Command('login')
  .description('Authenticate with SkillForge')
  .option('--token <token>', 'Use an API token instead of browser login')
  .option('--github', 'Login with GitHub')
  .action(async (options) => {
    if (options.token) {
      // Token-based login
      try {
        setConfig('apiKey', options.token);
        
        // Verify token
        const user = await api.get<{ username: string }>('/api/v1/auth/me');
        setConfig('username', user.username);
        
        output.success(`Logged in as ${user.username}`);
      } catch (error) {
        clearAuth();
        output.error('Invalid token');
        process.exit(1);
      }
      return;
    }

    if (options.github) {
      // GitHub OAuth flow
      output.info('Opening browser for GitHub authentication...');
      
      const config = getConfig();
      const callbackPort = 9876;
      
      // Start local server to receive callback
      const server = createServer(async (req, res) => {
        const url = new URL(req.url || '', `http://localhost:${callbackPort}`);
        
        if (url.pathname === '/callback') {
          const code = url.searchParams.get('code');
          
          if (code) {
            try {
              // Exchange code for token
              const result = await api.post<{ token: string; user: { username: string } }>(
                '/api/v1/auth/github/callback',
                { code }
              );
              
              setConfig('authToken', result.token);
              setConfig('username', result.user.username);
              
              res.writeHead(200, { 'Content-Type': 'text/html' });
              res.end('<html><body><h1>Login successful!</h1><p>You can close this window.</p></body></html>');
              
              output.success(`Logged in as ${result.user.username}`);
            } catch (error) {
              res.writeHead(400, { 'Content-Type': 'text/html' });
              res.end('<html><body><h1>Login failed</h1></body></html>');
              
              output.error('GitHub login failed');
            }
          } else {
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end('<html><body><h1>Login failed</h1></body></html>');
          }
          
          server.close();
        }
      });
      
      server.listen(callbackPort, async () => {
        const authUrl = `${config.apiUrl}/api/v1/auth/github?redirect_uri=http://localhost:${callbackPort}/callback`;
        await open(authUrl);
      });
      
      return;
    }

    // Interactive email/password login
    const answers = await inquirer.prompt([
      {
        type: 'input',
        name: 'email',
        message: 'Email:',
        validate: (input: string) => input.includes('@') || 'Please enter a valid email',
      },
      {
        type: 'password',
        name: 'password',
        message: 'Password:',
        mask: '*',
      },
    ]);

    try {
      const result = await api.post<{ token: string; user: { username: string } }>(
        '/api/v1/auth/login',
        answers
      );
      
      setConfig('authToken', result.token);
      setConfig('username', result.user.username);
      
      output.success(`Logged in as ${result.user.username}`);
    } catch (error) {
      output.error('Login failed: Invalid credentials');
      process.exit(1);
    }
  });
