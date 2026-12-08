import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import {
  CertificationInputSchema,
  EducationInputSchema,
  ExperienceInputSchema,
  LanguageInputSchema,
  ProfileInputSchema,
  ProjectInputSchema,
  SkillCategoryInputSchema,
  SkillCategoryReorderInputSchema
} from '@contrate-me/shared';
import type { AppDatabase } from '../db/client.js';
import { HttpError, parseBodyOrThrow } from '../lib/http-error.js';
import {
  createCertification,
  createEducation,
  createExperience,
  createLanguage,
  createProject,
  createSkillCategory,
  deleteCertification,
  deleteEducation,
  deleteExperience,
  deleteLanguage,
  deleteProject,
  deleteSkillCategory,
  getFullProfile,
  reorderSkillCategories,
  updateBasicProfile,
  updateCertification,
  updateEducation,
  updateExperience,
  updateLanguage,
  updateProject,
  updateSkillCategory
} from '../repositories/profile-repository.js';

interface ProfileCollectionCrudConfig<S extends z.ZodTypeAny> {
  path: string;
  schema: S;
  invalidMessage: string;
  notFoundMessage: string;
  create: (db: AppDatabase, input: z.output<S>) => string;
  update: (db: AppDatabase, id: string, input: z.output<S>) => boolean;
  remove: (db: AppDatabase, id: string) => void;
}

function registerProfileCollectionCrud<S extends z.ZodTypeAny>(
  app: FastifyInstance,
  db: AppDatabase,
  config: ProfileCollectionCrudConfig<S>
): void {
  app.post(config.path, async (request, reply) => {
    const input = parseBodyOrThrow(config.schema, request.body, config.invalidMessage);
    config.create(db, input);
    return reply.code(201).send(getFullProfile(db));
  });

  app.put<{ Params: { id: string } }>(`${config.path}/:id`, async (request) => {
    const input = parseBodyOrThrow(config.schema, request.body, config.invalidMessage);
    const updated = config.update(db, request.params.id, input);
    if (!updated) {
      throw new HttpError(404, config.notFoundMessage);
    }
    return getFullProfile(db);
  });

  app.delete<{ Params: { id: string } }>(`${config.path}/:id`, async (request) => {
    config.remove(db, request.params.id);
    return getFullProfile(db);
  });
}

export function registerProfileRoutes(app: FastifyInstance, db: AppDatabase): void {
  app.get('/api/profile', async () => {
    return getFullProfile(db);
  });

  app.put('/api/profile', async (request) => {
    const input = parseBodyOrThrow(ProfileInputSchema, request.body, 'Dados inválidos');
    updateBasicProfile(db, input);
    return getFullProfile(db);
  });

  app.put('/api/profile/skills/reorder', async (request) => {
    const input = parseBodyOrThrow(
      SkillCategoryReorderInputSchema,
      request.body,
      'Ordem de categorias inválida'
    );
    if (!reorderSkillCategories(db, input.categoryIds)) {
      throw new HttpError(400, 'Ordem de categorias inválida');
    }
    return getFullProfile(db);
  });

  registerProfileCollectionCrud(app, db, {
    path: '/api/profile/experiences',
    schema: ExperienceInputSchema,
    invalidMessage: 'Experiência inválida',
    notFoundMessage: 'Experiência não encontrada',
    create: createExperience,
    update: updateExperience,
    remove: deleteExperience
  });

  registerProfileCollectionCrud(app, db, {
    path: '/api/profile/projects',
    schema: ProjectInputSchema,
    invalidMessage: 'Projeto inválido',
    notFoundMessage: 'Projeto não encontrado',
    create: createProject,
    update: updateProject,
    remove: deleteProject
  });

  registerProfileCollectionCrud(app, db, {
    path: '/api/profile/educations',
    schema: EducationInputSchema,
    invalidMessage: 'Formação inválida',
    notFoundMessage: 'Formação não encontrada',
    create: createEducation,
    update: updateEducation,
    remove: deleteEducation
  });

  registerProfileCollectionCrud(app, db, {
    path: '/api/profile/skills',
    schema: SkillCategoryInputSchema,
    invalidMessage: 'Categoria de habilidades inválida',
    notFoundMessage: 'Categoria não encontrada',
    create: createSkillCategory,
    update: updateSkillCategory,
    remove: deleteSkillCategory
  });

  registerProfileCollectionCrud(app, db, {
    path: '/api/profile/certifications',
    schema: CertificationInputSchema,
    invalidMessage: 'Certificação inválida',
    notFoundMessage: 'Certificação não encontrada',
    create: createCertification,
    update: updateCertification,
    remove: deleteCertification
  });

  registerProfileCollectionCrud(app, db, {
    path: '/api/profile/languages',
    schema: LanguageInputSchema,
    invalidMessage: 'Idioma inválido',
    notFoundMessage: 'Idioma não encontrado',
    create: createLanguage,
    update: updateLanguage,
    remove: deleteLanguage
  });
}
