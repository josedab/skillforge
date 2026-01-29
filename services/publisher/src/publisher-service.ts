import { PricingType } from '@prisma/client';
import * as semver from 'semver';

import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { StorageService } from '@skillforge/storage-service';
import { SecurityScanner } from '@skillforge/security-service';
import { SearchService } from '@skillforge/search-service';

import {
  extractPackage,
  calculateChecksum,
  validatePackage,
  parseSkillName,
} from './package-extractor';
import type {
  PublishRequest,
  PublishResult,
  PublishOptions,
  SkillManifest,
} from './types';
import { mapCategoryFromKeywords } from './types';

const logger = createChildLogger('publisher-service');

export class PublisherService {
  private storage: StorageService;
  private scanner: SecurityScanner;
  private search: SearchService;

  constructor(
    storage?: StorageService,
    scanner?: SecurityScanner,
    search?: SearchService
  ) {
    this.storage = storage || new StorageService();
    this.scanner = scanner || new SecurityScanner();
    this.search = search || new SearchService();
  }

  async publish(request: PublishRequest, options?: PublishOptions): Promise<PublishResult> {
    const { packageBuffer, userId, organizationId, changelog } = request;
    
    logger.info({ userId, size: packageBuffer.length }, 'Starting publish workflow');

    // Step 1: Extract and validate package
    const contents = await extractPackage(packageBuffer);
    const validation = validatePackage(contents);
    
    if (!validation.valid) {
      logger.warn({ errors: validation.errors }, 'Package validation failed');
      throw Errors.validation('Package validation failed', { errors: validation.errors });
    }

    if (validation.warnings.length > 0) {
      logger.info({ warnings: validation.warnings }, 'Package has warnings');
    }

    const { manifest } = contents;
    // Validate name format (throws if invalid)
    parseSkillName(manifest.name);

    // Step 2: Check authorization
    await this.verifyPublishRights(manifest.name, userId, organizationId);

    // Step 3: Validate version
    await this.validateVersion(manifest.name, manifest.version);

    if (options?.dryRun) {
      logger.info({ name: manifest.name, version: manifest.version }, 'Dry run complete');
      return {
        skillId: 'dry-run',
        versionId: 'dry-run',
        name: manifest.name,
        version: manifest.version,
        packageUrl: 'dry-run',
      };
    }

    // Step 4: Upload to storage
    const checksum = calculateChecksum(packageBuffer);
    const packageUrl = await this.storage.uploadPackage(
      manifest.name, 
      manifest.version, 
      packageBuffer
    );
    logger.info({ packageUrl }, 'Package uploaded to storage');

    // Step 5: Create or update skill in database
    const skill = await this.upsertSkill(manifest, userId, organizationId, contents.readme);

    // Step 6: Create version record
    const version = await this.createVersion(
      skill.id,
      manifest,
      packageUrl,
      packageBuffer.length,
      checksum,
      changelog || contents.changelog
    );

    // Step 7: Security scan (async)
    let securityScanId: string | undefined;
    if (!options?.skipSecurityScan) {
      securityScanId = await this.initiateSecurityScan(version.id, contents.files);
    }

    // Step 8: Index in search (async)
    if (!options?.skipIndexing) {
      await this.indexSkill(skill.id);
    }

    logger.info({ 
      skillId: skill.id, 
      versionId: version.id,
      name: manifest.name, 
      version: manifest.version 
    }, 'Publish complete');

    return {
      skillId: skill.id,
      versionId: version.id,
      name: manifest.name,
      version: manifest.version,
      packageUrl,
      securityScanId,
    };
  }

  private async verifyPublishRights(
    skillName: string, 
    userId: string, 
    organizationId?: string
  ): Promise<void> {
    const existing = await prisma.skill.findUnique({
      where: { name: skillName },
      select: { authorId: true, organizationId: true },
    });

    if (!existing) {
      // New skill - user can publish
      const { namespace } = parseSkillName(skillName);
      
      // Check if namespace is an org they belong to
      if (organizationId) {
        const membership = await prisma.organizationMember.findUnique({
          where: { organizationId_userId: { organizationId, userId } },
        });
        if (!membership || !['OWNER', 'ADMIN'].includes(membership.role)) {
          throw Errors.forbidden('You do not have permission to publish to this organization');
        }
      } else {
        // Check if namespace matches username
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { username: true },
        });
        if (user?.username !== namespace) {
          // Check if it's an org namespace
          const org = await prisma.organization.findUnique({
            where: { slug: namespace },
          });
          if (org) {
            throw Errors.forbidden('You must specify an organizationId to publish to org namespace');
          }
        }
      }
      return;
    }

    // Existing skill - verify ownership
    if (existing.authorId !== userId) {
      // Check org membership
      if (existing.organizationId) {
        const membership = await prisma.organizationMember.findUnique({
          where: { organizationId_userId: { organizationId: existing.organizationId, userId } },
        });
        if (!membership || !['OWNER', 'ADMIN'].includes(membership.role)) {
          throw Errors.forbidden('You do not have permission to update this skill');
        }
      } else {
        throw Errors.forbidden('You do not have permission to update this skill');
      }
    }
  }

  private async validateVersion(skillName: string, version: string): Promise<void> {
    const existing = await prisma.skill.findUnique({
      where: { name: skillName },
      include: {
        versions: {
          orderBy: { publishedAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!existing) {
      // New skill - any valid version is OK
      if (!semver.valid(version)) {
        throw Errors.validation('Invalid semver version');
      }
      return;
    }

    const latestVersion = existing.versions[0]?.version;
    if (latestVersion && !semver.gt(version, latestVersion)) {
      throw Errors.validation(
        `Version ${version} must be greater than latest version ${latestVersion}`
      );
    }

    // Check if this exact version exists
    const existingVersion = await prisma.skillVersion.findUnique({
      where: { skillId_version: { skillId: existing.id, version } },
    });
    if (existingVersion) {
      throw Errors.conflict(`Version ${version} already exists`);
    }
  }

  private async upsertSkill(
    manifest: SkillManifest,
    userId: string,
    organizationId?: string,
    readme?: string
  ) {
    const { namespace, packageName } = parseSkillName(manifest.name);
    const category = mapCategoryFromKeywords(manifest.keywords || []);

    const skillData = {
      name: manifest.name,
      namespace,
      packageName,
      description: manifest.description,
      readme,
      category,
      keywords: manifest.keywords || [],
      capabilities: manifest.capabilities,
      pricingType: manifest.pricing?.type || PricingType.FREE,
      price: manifest.pricing?.price,
      currency: manifest.pricing?.currency || 'USD',
      billingPeriod: manifest.pricing?.billing,
      repository: manifest.repository,
      documentation: manifest.documentation,
      homepage: manifest.homepage,
      license: manifest.license,
      authorId: userId,
      organizationId,
      publishedAt: new Date(),
    };

    const existing = await prisma.skill.findUnique({
      where: { name: manifest.name },
    });

    if (existing) {
      return prisma.skill.update({
        where: { id: existing.id },
        data: {
          description: skillData.description,
          readme: skillData.readme,
          keywords: skillData.keywords,
          capabilities: skillData.capabilities,
          repository: skillData.repository,
          documentation: skillData.documentation,
          homepage: skillData.homepage,
        },
      });
    }

    return prisma.skill.create({
      data: skillData,
    });
  }

  private async createVersion(
    skillId: string,
    manifest: SkillManifest,
    packageUrl: string,
    packageSize: number,
    checksum: string,
    changelog?: string
  ) {
    return prisma.skillVersion.create({
      data: {
        skillId,
        version: manifest.version,
        manifest: manifest as unknown as never,
        packageUrl,
        packageSize,
        checksum,
        sdkVersion: manifest.copilot.sdkVersion,
        mcpVersion: manifest.copilot.mcpVersion,
        dependencies: manifest.dependencies || {},
        tools: manifest.tools as unknown as never,
        changelog,
      },
    });
  }

  private async initiateSecurityScan(
    versionId: string,
    files: Map<string, string>
  ): Promise<string> {
    try {
      const result = await this.scanner.scanPackage(files);
      
      const scan = await prisma.securityScan.create({
        data: {
          status: result.status === 'passed' ? 'PASSED' : 'FAILED',
          findings: result.findings as unknown as never,
          criticalCount: result.summary.critical,
          highCount: result.summary.high,
          mediumCount: result.summary.medium,
          lowCount: result.summary.low,
          completedAt: new Date(),
          scanDuration: result.scanDuration,
        },
      });

      await prisma.skillVersion.update({
        where: { id: versionId },
        data: { securityScanId: scan.id },
      });

      // Update skill security status
      const version = await prisma.skillVersion.findUnique({
        where: { id: versionId },
        select: { skillId: true },
      });

      if (version) {
        const status = result.status === 'passed' 
          ? 'PASSED' 
          : result.summary.critical > 0 
            ? 'FAILED' 
            : 'WARNING';

        await prisma.skill.update({
          where: { id: version.skillId },
          data: { securityStatus: status },
        });
      }

      logger.info({ 
        scanId: scan.id, 
        status: result.status, 
        findings: result.findings.length 
      }, 'Security scan complete');

      return scan.id;
    } catch (error) {
      logger.error({ error }, 'Security scan failed');
      throw error;
    }
  }

  private async indexSkill(skillId: string): Promise<void> {
    try {
      await this.search.indexSkill(skillId);
      logger.info({ skillId }, 'Skill indexed in search');
    } catch (error) {
      logger.error({ error, skillId }, 'Failed to index skill');
      // Don't fail publish on index error
    }
  }

  async unpublish(skillName: string, userId: string, version?: string): Promise<void> {
    const skill = await prisma.skill.findUnique({
      where: { name: skillName },
      include: { versions: true },
    });

    if (!skill) {
      throw Errors.notFound('Skill');
    }

    await this.verifyPublishRights(skillName, userId);

    if (version) {
      // Deprecate specific version
      const versionRecord = await prisma.skillVersion.findUnique({
        where: { skillId_version: { skillId: skill.id, version } },
      });
      
      if (!versionRecord) {
        throw Errors.notFound('Version');
      }

      await prisma.skillVersion.update({
        where: { id: versionRecord.id },
        data: { deprecatedAt: new Date() },
      });

      logger.info({ skillName, version }, 'Version deprecated');
    } else {
      // Deprecate entire skill
      await prisma.skill.update({
        where: { id: skill.id },
        data: { 
          isDeprecated: true,
          deprecationMessage: 'This skill has been unpublished by its author',
        },
      });

      logger.info({ skillName }, 'Skill deprecated');
    }
  }

  async transferOwnership(
    skillName: string,
    currentOwnerId: string,
    newOwnerId: string
  ): Promise<void> {
    const skill = await prisma.skill.findUnique({
      where: { name: skillName },
    });

    if (!skill) {
      throw Errors.notFound('Skill');
    }

    if (skill.authorId !== currentOwnerId) {
      throw Errors.forbidden('Only the skill owner can transfer ownership');
    }

    await prisma.skill.update({
      where: { id: skill.id },
      data: { authorId: newOwnerId },
    });

    logger.info({ skillName, from: currentOwnerId, to: newOwnerId }, 'Ownership transferred');
  }
}

export const publisherService = new PublisherService();
