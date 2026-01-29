# Contributing to SkillForge

Thank you for your interest in contributing to SkillForge! This document provides guidelines and information for contributors.

## Code of Conduct

Please read and follow our [Code of Conduct](CODE_OF_CONDUCT.md) to maintain a welcoming community.

## Getting Started

1. Fork the repository
2. Clone your fork: `git clone https://github.com/YOUR_USERNAME/skillforge.git`
3. Create a feature branch: `git checkout -b feature/my-feature`
4. Install dependencies: `npm install`
5. Make your changes
6. Run tests: `npm run test`
7. Run type check: `npm run typecheck`
8. Commit your changes with a descriptive message
9. Push to your fork: `git push origin feature/my-feature`
10. Open a Pull Request

## Development Workflow

### Branch Naming

- `feature/` - New features
- `fix/` - Bug fixes
- `docs/` - Documentation changes
- `refactor/` - Code refactoring
- `test/` - Test additions/changes

### Commit Messages

Follow conventional commits format:

```
type(scope): description

[optional body]

[optional footer]
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`

Examples:
```
feat(sdk): add defineTool helper function
fix(api): handle null user in auth middleware
docs(readme): update installation instructions
```

### Pull Requests

- Keep PRs focused on a single concern
- Write clear descriptions of what and why
- Include relevant tests
- Update documentation if needed
- Request review from maintainers

## Project Structure

```
skillforge/
├── apps/           # Applications (API, CLI, Web)
├── packages/       # Shared packages (SDK, Database, etc.)
├── services/       # Backend services
├── skills/         # Example skills
├── docs/           # Documentation
└── tools/          # Development tools
```

## Coding Standards

### TypeScript

- Use TypeScript for all code
- Enable strict mode
- Export types alongside implementations
- Prefer interfaces over type aliases for objects
- Use explicit return types on exported functions

### Style

- Run `npm run format` before committing
- Follow existing code patterns
- Keep functions small and focused
- Use meaningful variable names
- Comment only non-obvious logic

### Testing

- Write unit tests for new functionality
- Maintain existing test coverage
- Use descriptive test names
- Test edge cases

## Package-Specific Guidelines

### SDK Package (`packages/sdk`)

- Keep the API simple and intuitive
- Maintain backward compatibility
- Document all public APIs
- Include usage examples

### Services

- Follow the existing service patterns
- Use dependency injection for testability
- Handle errors gracefully
- Log meaningful information

### CLI

- Provide helpful error messages
- Support `--help` for all commands
- Use spinners for long operations
- Validate input early

### Web App

- Use Server Components where possible
- Keep client-side state minimal
- Follow accessibility best practices
- Optimize for performance

## Questions?

- Open an issue for bugs or feature requests
- Join our Discord for discussions
- Check existing issues before creating new ones

Thank you for contributing! 🎉
