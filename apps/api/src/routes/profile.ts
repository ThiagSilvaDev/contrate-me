import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import {
  CertificationInputSchema,
  EducationInputSchema,
  ExperienceInputSchema,
  LanguageInputSchema,
  ProfileBackupSchema,
  ProfileInputSchema,
  ProjectInputSchema,
  SkillCategoryInputSchema,
  SkillCategoryReorderInputSchema
} from '@contrate-me/shared';
import { parseBodyOrThrow } from '../lib/http-error.js';
import type {
  ProfileCollectionInput,
  ProfileCollectionKey,
  ProfileService
} from '../services/profile-service.js';

interface ProfileCollectionRoute<K extends ProfileCollectionKey> {
  key: K;
  schema: z.ZodType<ProfileCollectionInput<K>, z.ZodTypeDef, unknown>;
  invalidMessage: string;
}

function registerProfileCollectionCrud<K extends ProfileCollectionKey>(
  app: FastifyInstance,
  service: ProfileService,
  { key, schema, invalidMessage }: ProfileCollectionRoute<K>
): void {
  const path = `/api/profile/${key}`;

  app.post(path, async (request, reply) => {
    const input = parseBodyOrThrow(schema, request.body, invalidMessage);
    return reply.code(201).send(await service.create(key, input));
  });

  app.put<{ Params: { id: string } }>(`${path}/:id`, async (request) => {
    const input = parseBodyOrThrow(schema, request.body, invalidMessage);
    return service.update(key, request.params.id, input);
  });

  app.delete<{ Params: { id: string } }>(`${path}/:id`, async (request) => {
    return service.remove(key, request.params.id);
  });
}

export function registerProfileRoutes(app: FastifyInstance, service: ProfileService): void {
  app.get('/api/profile', async () => {
    return service.get();
  });

  app.put('/api/profile', async (request) => {
    const input = parseBodyOrThrow(ProfileInputSchema, request.body, 'Dados inválidos');
    return service.updateBasics(input);
  });

  // TEMPORARY scaffolding for the SQLite -> Postgres migration: download and restore a
  // database-agnostic backup of the Master Profile. Remove once the migration is done.
  app.get('/api/profile/backup', async (_request, reply) => {
    const backup = await service.exportBackup();
    const fileName = `perfil-mestre-${backup.exportedAt.slice(0, 10)}.json`;
    return reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${fileName}"`)
      .send(JSON.stringify(backup, null, 2));
  });

  app.post('/api/profile/backup', async (request) => {
    const backup = parseBodyOrThrow(
      ProfileBackupSchema,
      request.body,
      'Arquivo de backup do perfil inválido'
    );
    return service.restoreBackup(backup);
  });

  app.put('/api/profile/skills/reorder', async (request) => {
    const input = parseBodyOrThrow(
      SkillCategoryReorderInputSchema,
      request.body,
      'Ordem de categorias inválida'
    );
    return service.reorderSkillCategories(input.categoryIds);
  });

  registerProfileCollectionCrud(app, service, {
    key: 'experiences',
    schema: ExperienceInputSchema,
    invalidMessage: 'Experiência inválida'
  });
  registerProfileCollectionCrud(app, service, {
    key: 'projects',
    schema: ProjectInputSchema,
    invalidMessage: 'Projeto inválido'
  });
  registerProfileCollectionCrud(app, service, {
    key: 'educations',
    schema: EducationInputSchema,
    invalidMessage: 'Formação inválida'
  });
  registerProfileCollectionCrud(app, service, {
    key: 'skills',
    schema: SkillCategoryInputSchema,
    invalidMessage: 'Categoria de habilidades inválida'
  });
  registerProfileCollectionCrud(app, service, {
    key: 'certifications',
    schema: CertificationInputSchema,
    invalidMessage: 'Certificação inválida'
  });
  registerProfileCollectionCrud(app, service, {
    key: 'languages',
    schema: LanguageInputSchema,
    invalidMessage: 'Idioma inválido'
  });
}
