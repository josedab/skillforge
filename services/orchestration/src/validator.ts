import {
  WorkflowDefinition,
  WorkflowDefinitionSchema,
  WorkflowStep,
  ValidationResult,
  ValidationError,
  ValidationWarning,
} from './types';

export class WorkflowValidator {
  validate(definition: WorkflowDefinition): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Parse and validate schema
    try {
      WorkflowDefinitionSchema.parse(definition);
    } catch (err) {
      errors.push({
        code: 'INVALID_SCHEMA',
        message: `Invalid workflow definition: ${err instanceof Error ? err.message : 'Unknown error'}`,
      });
      return { isValid: false, errors, warnings };
    }

    // Validate entry step exists
    const stepMap = new Map(definition.steps.map(s => [s.id, s]));
    if (!stepMap.has(definition.entryStepId)) {
      errors.push({
        code: 'MISSING_ENTRY_STEP',
        message: `Entry step "${definition.entryStepId}" not found in workflow steps`,
      });
    }

    // Validate exit steps exist
    for (const exitId of definition.exitStepIds) {
      if (!stepMap.has(exitId)) {
        errors.push({
          code: 'MISSING_EXIT_STEP',
          message: `Exit step "${exitId}" not found in workflow steps`,
        });
      }
    }

    // Validate each step
    for (const step of definition.steps) {
      this.validateStep(step, stepMap, errors, warnings);
    }

    // Validate no cycles in the workflow graph
    this.validateNoCycles(definition, stepMap, errors);

    // Validate all steps are reachable
    this.validateReachability(definition, stepMap, warnings);

    // Validate skill references
    this.validateSkillReferences(definition.steps, errors, warnings);

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  private validateStep(
    step: WorkflowStep,
    stepMap: Map<string, WorkflowStep>,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    // Validate step-type specific requirements
    switch (step.type) {
      case 'SKILL':
        if (!step.skillId) {
          errors.push({
            stepId: step.id,
            code: 'MISSING_SKILL_ID',
            message: `Step "${step.name}" of type SKILL requires a skillId`,
          });
        }
        if (!step.toolName) {
          errors.push({
            stepId: step.id,
            code: 'MISSING_TOOL_NAME',
            message: `Step "${step.name}" of type SKILL requires a toolName`,
          });
        }
        break;

      case 'PARALLEL':
        if (!step.branches || step.branches.length === 0) {
          errors.push({
            stepId: step.id,
            code: 'MISSING_BRANCHES',
            message: `Step "${step.name}" of type PARALLEL requires at least one branch`,
          });
        } else {
          for (const branchId of step.branches) {
            if (!stepMap.has(branchId)) {
              errors.push({
                stepId: step.id,
                code: 'INVALID_BRANCH_REFERENCE',
                message: `Branch step "${branchId}" not found in workflow`,
              });
            }
          }
        }
        break;

      case 'LOOP':
        if (!step.iterateOver) {
          errors.push({
            stepId: step.id,
            code: 'MISSING_ITERATE_OVER',
            message: `Step "${step.name}" of type LOOP requires iterateOver`,
          });
        }
        if (step.maxIterations && step.maxIterations > 1000) {
          warnings.push({
            stepId: step.id,
            code: 'HIGH_MAX_ITERATIONS',
            message: `Step "${step.name}" has a high maxIterations (${step.maxIterations}), consider limiting`,
          });
        }
        break;

      case 'CONDITION':
        if (!step.condition) {
          errors.push({
            stepId: step.id,
            code: 'MISSING_CONDITION',
            message: `Step "${step.name}" of type CONDITION requires a condition`,
          });
        }
        break;

      case 'WAIT':
        if (!step.waitDurationMs && !step.waitUntil) {
          errors.push({
            stepId: step.id,
            code: 'MISSING_WAIT_CONFIG',
            message: `Step "${step.name}" of type WAIT requires waitDurationMs or waitUntil`,
          });
        }
        break;

      case 'WEBHOOK':
        if (!step.webhookUrl) {
          errors.push({
            stepId: step.id,
            code: 'MISSING_WEBHOOK_URL',
            message: `Step "${step.name}" of type WEBHOOK requires webhookUrl`,
          });
        }
        break;

      case 'HUMAN_INPUT':
        if (!step.inputPrompt) {
          warnings.push({
            stepId: step.id,
            code: 'MISSING_INPUT_PROMPT',
            message: `Step "${step.name}" of type HUMAN_INPUT should have an inputPrompt`,
          });
        }
        break;
    }

    // Validate step references
    if (step.onSuccess && !stepMap.has(step.onSuccess)) {
      errors.push({
        stepId: step.id,
        code: 'INVALID_SUCCESS_REFERENCE',
        message: `Step "${step.name}" references invalid onSuccess step "${step.onSuccess}"`,
      });
    }

    if (step.onFailure && !stepMap.has(step.onFailure)) {
      errors.push({
        stepId: step.id,
        code: 'INVALID_FAILURE_REFERENCE',
        message: `Step "${step.name}" references invalid onFailure step "${step.onFailure}"`,
      });
    }

    // Warn about missing error handling
    if (!step.onFailure && !step.continueOnError && step.type === 'SKILL') {
      warnings.push({
        stepId: step.id,
        code: 'NO_ERROR_HANDLING',
        message: `Step "${step.name}" has no error handling (onFailure or continueOnError)`,
      });
    }
  }

  private validateNoCycles(
    definition: WorkflowDefinition,
    stepMap: Map<string, WorkflowStep>,
    errors: ValidationError[]
  ): void {
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const hasCycle = (stepId: string, path: string[] = []): boolean => {
      if (recursionStack.has(stepId)) {
        errors.push({
          code: 'CYCLE_DETECTED',
          message: `Cycle detected in workflow: ${[...path, stepId].join(' -> ')}`,
        });
        return true;
      }

      if (visited.has(stepId)) {
        return false;
      }

      visited.add(stepId);
      recursionStack.add(stepId);

      const step = stepMap.get(stepId);
      if (step) {
        const nextSteps = [step.onSuccess, step.onFailure, ...(step.branches || [])].filter(Boolean) as string[];
        for (const nextId of nextSteps) {
          if (hasCycle(nextId, [...path, stepId])) {
            return true;
          }
        }
      }

      recursionStack.delete(stepId);
      return false;
    };

    hasCycle(definition.entryStepId);
  }

  private validateReachability(
    definition: WorkflowDefinition,
    stepMap: Map<string, WorkflowStep>,
    warnings: ValidationWarning[]
  ): void {
    const reachable = new Set<string>();
    const queue = [definition.entryStepId];

    while (queue.length > 0) {
      const stepId = queue.shift()!;
      if (reachable.has(stepId)) continue;
      reachable.add(stepId);

      const step = stepMap.get(stepId);
      if (step) {
        if (step.onSuccess) queue.push(step.onSuccess);
        if (step.onFailure) queue.push(step.onFailure);
        if (step.branches) queue.push(...step.branches);
      }
    }

    for (const step of definition.steps) {
      if (!reachable.has(step.id)) {
        warnings.push({
          stepId: step.id,
          code: 'UNREACHABLE_STEP',
          message: `Step "${step.name}" is not reachable from the entry step`,
        });
      }
    }
  }

  private validateSkillReferences(
    steps: WorkflowStep[],
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    const skillSteps = steps.filter(s => s.type === 'SKILL');
    
    for (const step of skillSteps) {
      // Version validation
      if (step.skillVersion && !this.isValidSemver(step.skillVersion)) {
        warnings.push({
          stepId: step.id,
          code: 'INVALID_SEMVER',
          message: `Step "${step.name}" has invalid skill version "${step.skillVersion}"`,
        });
      }
    }
  }

  private isValidSemver(version: string): boolean {
    const semverRegex = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/;
    return semverRegex.test(version) || version === 'latest' || version.startsWith('^') || version.startsWith('~');
  }
}

export const workflowValidator = new WorkflowValidator();
