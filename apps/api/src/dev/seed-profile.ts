import type { FastifyInstance } from 'fastify';
import type { FullProfile } from '@contrate-me/shared';

const SEED: readonly { method: 'PUT' | 'POST'; path: string; payload: object }[] = [
  {
    method: 'PUT',
    path: '',
    payload: {
      fullName: 'Pessoa de Teste',
      headline: 'Pessoa Desenvolvedora Full-Stack',
      email: 'teste@example.com',
      location: 'São Paulo, SP',
      summary:
        'Profissional de desenvolvimento full-stack com experiência em APIs, interfaces web e integração de sistemas para produtos digitais.'
    }
  },
  {
    method: 'POST',
    path: '/experiences',
    payload: {
      company: 'Empresa Alfa',
      role: 'Pessoa Desenvolvedora Full-Stack',
      location: 'Remoto',
      startDate: 'Jan 2022',
      endDate: '',
      isCurrent: true,
      bullets: [
        { content: 'Construiu APIs em TypeScript e Node.js para o produto principal.' },
        { content: 'Criou telas em React usadas pela equipe de atendimento.' },
        { content: 'Automatizou testes e publicações com integração contínua.' }
      ]
    }
  },
  {
    method: 'POST',
    path: '/projects',
    payload: {
      name: 'Projeto Beta',
      roleOrContext: 'Projeto pessoal',
      techStack: ['Python', 'PostgreSQL'],
      startDate: 'Jan 2023',
      endDate: 'Dez 2023',
      isCurrent: false,
      bullets: [{ content: 'Desenvolveu um painel de relatórios em Python com PostgreSQL.' }]
    }
  },
  {
    method: 'POST',
    path: '/educations',
    payload: {
      institution: 'Universidade de Teste',
      degree: 'Bacharelado',
      fieldOfStudy: 'Ciência da Computação',
      startDate: '2017',
      endDate: '2021'
    }
  },
  {
    method: 'POST',
    path: '/skills',
    payload: { name: 'Tecnologias', skills: ['TypeScript', 'Node.js', 'React', 'Docker'] }
  }
];

/** Fills the placeholder profile with a fictional person; an existing one is left alone. */
export async function seedProfile(app: FastifyInstance): Promise<void> {
  const current = await app.inject({ method: 'GET', url: '/api/profile' });
  const { experiences, projects } = current.json() as FullProfile;
  if (experiences.length || projects.length) return;
  for (const { method, path, payload } of SEED) {
    const res = await app.inject({ method, url: `/api/profile${path}`, payload });
    if (res.statusCode >= 400) throw new Error(`Seeding /api/profile${path} failed: ${res.body}`);
  }
}
