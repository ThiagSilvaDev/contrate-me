import type { CvContacts } from '../index.js';

/** Whole CVs of invented people, in the layouts that people use, and what each must give. */
export interface CvSample {
  name: string;
  cv: string;
  contacts: Partial<CvContacts>;
  /** What the AI must never read. */
  leaks: RegExp;
  /** What looks like a contact and is not. */
  kept: string[];
  links: string[];
}

export const CV_SAMPLES: CvSample[] = [
  {
    name: 'a back-end developer, with the street and the age in the header',
    cv: `Mariana de Souza Albuquerque
Desenvolvedora Back-end Sênior
Rua das Acácias, 245, apto 302 - Boa Viagem, Recife - PE, 51021-010
(81) 99876-5432 | mariana.albuquerque@gmail.com
linkedin.com/in/mariana-albuquerque | github.com/marialbu
Brasileira, 31 anos, solteira

RESUMO
Desenvolvedora com 8 anos em sistemas de pagamento. Referência técnica em Java/Spring.

EXPERIÊNCIA PROFISSIONAL
Nubank - Desenvolvedora Back-end Sênior
03/2021 - Atual
• Processa 1.200.000 transações por dia com Kafka.
• Reduziu o custo de infraestrutura em R$ 35.000 por mês.
• Migrou 12 serviços do Java 8 para o Java 17.
Stone Pagamentos - Desenvolvedora Pleno
jan/18 – fev/21
• Criou o serviço de conciliação (nota 4.9/5).
• Atendeu o ticket 20210345 e a norma ISO 27001:2013.

PROJETOS
FilaZero — https://filazero.com.br
• Sistema de filas para 300 lojas, usado por Maria Bonita Cafés.
Repositório: github.com/marialbu/filazero

FORMAÇÃO
Bacharelado em Sistemas de Informação, Universidade Federal de Pernambuco (2012 - 2017)

IDIOMAS
Inglês fluente
`,
    contacts: {
      fullName: 'Mariana de Souza Albuquerque',
      email: 'mariana.albuquerque@gmail.com',
      phone: '(81) 99876-5432',
      location: 'Recife - PE',
      linkedinUrl: 'linkedin.com/in/mariana-albuquerque',
      githubUrl: 'github.com/marialbu'
    },
    leaks: /mariana|albuquerque|Acácias|99876|51021|31 anos/i,
    kept: [
      'Processa 1.200.000 transações por dia com Kafka.',
      'R$ 35.000 por mês',
      'Java 8 para o Java 17',
      'ticket 20210345 e a norma ISO 27001:2013',
      'usado por Maria Bonita Cafés'
    ],
    links: ['https://filazero.com.br', 'github.com/marialbu/filazero']
  },
  {
    name: 'an American CV, with addresses of machines and packages in the text',
    cv: `John Michael Carter
Senior Software Engineer | Austin, TX
Phone: +1 (512) 555-0147 · Email: john.carter@outlook.com · Portfolio: jcarter.dev
LinkedIn: linkedin.com/in/johnmcarter · GitHub: github.com/jmcarter

Summary
Engineer with 10+ years building distributed systems. Born-digital products at scale.

Experience
Staff Engineer @ Booking.com
Jan 2020 – Present
- Led the migration to Kubernetes, cutting deploy time from 45 to 7 minutes.
- Owned @angular/core upgrades and Socket.io gateways serving 2,500,000 users.
Software Engineer, Carter & Sons Logistics
2014 - 2019
- Built ASP.NET APIs handling 10 000 000 requests; ran nodes at 10.0.12.5.
- Maintained the John Deere telematics integration.

Projects
ledger-lite (github.com/jmcarter/ledger-lite)
A double-entry library published at npmjs.com/package/ledger-lite

Education
B.S. Computer Science, University of Texas at Austin, 2010 - 2014

Languages
English (native), Spanish (B1)
`,
    contacts: {
      fullName: 'John Michael Carter',
      email: 'john.carter@outlook.com',
      phone: '+1 (512) 555-0147',
      linkedinUrl: 'linkedin.com/in/johnmcarter',
      githubUrl: 'github.com/jmcarter',
      portfolioUrl: 'jcarter.dev'
    },
    leaks: /John Michael|john\.carter|johnmcarter|jmcarter|jcarter|555/i,
    kept: [
      'Staff Engineer @ Booking.com',
      'from 45 to 7 minutes',
      '@angular/core upgrades and Socket.io gateways serving 2,500,000 users',
      'ASP.NET APIs handling 10 000 000 requests; ran nodes at 10.0.12.5',
      'Carter & Sons Logistics',
      'John Deere telematics'
    ],
    links: ['github.com/jmcarter/ledger-lite', 'npmjs.com/package/ledger-lite']
  },
  {
    name: 'two columns, with the name far from the top',
    cv: `CONTATO                      EXPERIÊNCIA
(11) 98123-4567              Magazine Luiza
rafael.n.prado@hotmail.com   Analista de Dados
São Paulo - SP               fev 2022 - atual
linkedin.com/in/rafaelprado  • Automatizou 40 relatórios em Power BI.
HABILIDADES                  • Economizou 120 horas por mês.
SQL                          Itaú Unibanco
Python                       Estagiário de Dados
Power BI                     2020 - 2021
Excel                        • Apoiou a área de crédito do Prado Shopping.
IDIOMAS                      RAFAEL NOGUEIRA PRADO
Inglês avançado              Analista de Dados
FORMAÇÃO
Estatística - USP
2018 - 2022
`,
    contacts: {
      fullName: 'RAFAEL NOGUEIRA PRADO',
      email: 'rafael.n.prado@hotmail.com',
      phone: '(11) 98123-4567',
      location: 'São Paulo - SP',
      linkedinUrl: 'linkedin.com/in/rafaelprado'
    },
    leaks: /rafael|nogueira|98123/i,
    kept: ['fev 2022 - atual', 'Automatizou 40 relatórios em Power BI.', 'Itaú Unibanco'],
    links: []
  },
  {
    name: 'the contacts in the footer, without a heading',
    cv: `Camila Ferreira Rocha
Designer de Produto

SOBRE
Designer focada em acessibilidade. Trabalhei com a Rocha Construtora no redesenho do portal.

EXPERIÊNCIA
iFood | Product Designer
2021 - presente
• Redesenhou o checkout e aumentou a conversão em 12%.
• Entrevistou 60 clientes em Campinas, São Paulo.
Agência Ferreira & Filhos | Designer Júnior
2018 - 2021
• Criou a identidade visual da feira Rua Viva 2019.

EDUCAÇÃO
Design Gráfico - SENAC (2015 - 2017)

CURSOS
UX Writing - Alura (2023) - certificado 1234567890

INTERESSES
Fotografia, cerâmica e o bloco Camila na Rua.

Camila Ferreira Rocha · camila.rocha@uol.com.br · 21 97654-3210 · behance.net/camilarocha · @camirocha.design · Niterói, RJ
`,
    contacts: {
      fullName: 'Camila Ferreira Rocha',
      email: 'camila.rocha@uol.com.br',
      phone: '21 97654-3210',
      location: 'Niterói, RJ',
      portfolioUrl: 'behance.net/camilarocha'
    },
    leaks: /Camila Ferreira|camila\.rocha|camilarocha|camirocha|97654|Niterói/i,
    kept: [
      'Rocha Construtora',
      'Campinas, São Paulo',
      'Agência Ferreira & Filhos',
      'feira Rua Viva 2019',
      'certificado 1234567890',
      'o bloco Camila na Rua'
    ],
    links: []
  },
  {
    name: 'documents, a birth date and references with their own contacts',
    cv: `Carlos Eduardo Menezes
carlos.menezes@gmail.com
(31) 3456-7890 / (31) 99111-2233
Belo Horizonte, MG
Data de nascimento: 14/03/1988
CPF 111.444.777-35  RG MG-12.345.678 SSP/MG
CNH: 01234567890 categoria B

OBJETIVO
Gerente de Logística

EXPERIÊNCIA PROFISSIONAL
Ambev
Coordenador de Logística
05/2016 - 12/2023
• Coordenou frota de 85 caminhões e orçamento de R$ 4.500.000.
• Respondia a João Batista Moreira, diretor regional.

REFERÊNCIAS
Patrícia Gomes Andrade - Gerente na Ambev - (31) 98888-7777 - patricia.andrade@ambev.com.br
João Batista Moreira, Diretor, joao.moreira@empresa.com, tel. 31 3222-1100
Sr. Antônio Lima: 31 9 9777 6655
`,
    contacts: {
      fullName: 'Carlos Eduardo Menezes',
      email: 'carlos.menezes@gmail.com',
      phone: '(31) 3456-7890',
      location: 'Belo Horizonte, MG'
    },
    leaks:
      /menezes|3456|99111|14\/03|111\.444|12\.345|01234567890|98888|3222|9777|patricia\.andrade|joao\.moreira/i,
    kept: [
      '05/2016 - 12/2023',
      'frota de 85 caminhões e orçamento de R$ 4.500.000',
      'Respondia a João Batista Moreira, diretor regional.'
    ],
    links: []
  },
  {
    name: 'the PDF that LinkedIn exports, with the sidebar before the name',
    cv: `Contact
www.linkedin.com/in/fernanda-oliveira-8a1b2c3 (LinkedIn)
fernanda-oli.com (Portfolio)
Top Skills
Kubernetes
Terraform
AWS
Languages
Português (Native or Bilingual)
Inglês (Full Professional)
Certifications
AWS Certified Solutions Architect

Fernanda Oliveira
SRE | Cloud | Kubernetes
Curitiba, Paraná, Brasil
Summary
10 anos em infraestrutura. Fale comigo no fernanda.oliveira@proton.me
Experience
Mercado Livre
4 years 2 months
Senior SRE
January 2022 - Present (2 years 11 months)
São Paulo, Brasil
Manteve 99,95% de disponibilidade em 300 microsserviços.
SRE
November 2020 - December 2021 (1 year 2 months)
Florianópolis, Santa Catarina, Brasil
Education
UTFPR
Engenharia de Computação · (2010 - 2015)

Page 1 of 2
`,
    contacts: {
      fullName: 'Fernanda Oliveira',
      email: 'fernanda.oliveira@proton.me',
      location: 'Curitiba, Paraná, Brasil',
      linkedinUrl: 'www.linkedin.com/in/fernanda-oliveira-8a1b2c3',
      portfolioUrl: 'fernanda-oli.com'
    },
    leaks: /fernanda|oliveira|Curitiba/i,
    kept: [
      'SRE | Cloud | Kubernetes',
      'January 2022 - Present (2 years 11 months)',
      '99,95% de disponibilidade em 300 microsserviços',
      'Florianópolis, Santa Catarina, Brasil'
    ],
    links: []
  },
  {
    name: 'labels before each contact, and laws and shifts in the text',
    cv: `CURRÍCULO
Nome: Josefa Maria dos Santos
Idade: 42 anos
Estado civil: casada
Endereço: Travessa São Jorge, nº 18, Bairro Centro, Caruaru - PE
CEP: 55002-000
Telefone: 81 3721-4455 / 9 9123-4567
E-mail: josefa.santos@yahoo.com.br

FORMAÇÃO
Técnico em Enfermagem - SENAC Caruaru, 2004
Registro COREN-PE 123.456-TE

EXPERIÊNCIA
Hospital Santa Maria dos Anjos
Técnica de Enfermagem
2005 a 2019
• Atendia 30 pacientes por turno na UTI, leitos 101-110.
• Treinou 15 técnicos novos; prontuários 2015-2018 digitalizados.
UPA Caruaru
Técnica de Enfermagem
desde 2019
• Administra medicação conforme a RDC 36/2013 e a Portaria 2.048/2002.
• Plantões 12x36, das 19:00 às 07:00.

CURSOS
Suporte Básico de Vida (BLS) - 40h - 2023
`,
    contacts: {
      fullName: 'Josefa Maria dos Santos',
      email: 'josefa.santos@yahoo.com.br',
      phone: '81 3721-4455',
      location: 'Caruaru - PE'
    },
    leaks: /josefa|São Jorge|55002|3721|9123|42 anos|casada/i,
    kept: [
      'COREN-PE 123.456-TE',
      'Hospital Santa Maria dos Anjos',
      'leitos 101-110',
      'prontuários 2015-2018',
      'RDC 36/2013 e a Portaria 2.048/2002',
      'Plantões 12x36, das 19:00 às 07:00.'
    ],
    links: []
  }
];
