import { describe, expect, it } from 'vitest';
import { normalizeCvText, redactCv, restoreCvText } from '../index.js';

/*
 * What a CV can hold, in the ways people really write it, against what the AI may read.
 * The name below is the person's; anything of theirs that is left in the text is a leak.
 */

const redact = (text: string) => redactCv(normalizeCvText(text));
const header = (lines: string) => `Maria Silva\nAnalista de Dados\n${lines}\n\nRESUMO\nTexto.`;
const headerEn = (lines: string) =>
  `Maria Silva\nData Analyst\n${lines}\n\nSUMMARY\nSome text here.`;
const inBody = (lines: string) =>
  `Maria Silva\nAnalista de Dados\n\nRESUMO\nTexto.\n\nEXPERIÊNCIA\nAcme, Analista, 2019-2023\n${lines}`;

describe('contacts in the header', () => {
  it.each([
    // Dashes a word processor puts in place of the hyphen.
    ['11 98765–4321', /98765|4321/],
    ['11 98765—4321', /98765|4321/],
    ['11 98765−4321', /98765|4321/],
    ['Tel: (11) 3456–7890', /3456|7890/],
    ['+55 11 98765‑4321', /98765|4321/],
    ['+55 11 98765‐4321', /98765|4321/],
    ['CEP 01310–100', /01310|100/],
    ['CPF 123.456.789–09', /123|456|789|09/],
    ['Rua das Flores, 10 – CEP 01310‑100', /Flores|01310/],
    // Emails broken by the layout or written against robots.
    ['maria.silva @ gmail . com', /maria|silva|gmail/i],
    ['maria.silva@gmail. com', /maria|silva|gmail/i],
    ['maria.silva@gmail.\ncom', /maria|silva|gmail/i],
    ['maria.silva@gmail\n.com', /maria|silva|gmail/i],
    ['maria.silva@\ngmail.com', /maria|silva|gmail/i],
    ['maria.silva\n@gmail.com', /maria|silva|gmail/i],
    ['maria.silva@empresa.com.\nbr', /maria|silva|empresa|\bbr\b/i],
    ['maria.silva(at)gmail.com', /maria|silva|gmail/i],
    ['maria.silva [at] gmail [dot] com', /maria|silva|gmail/i],
    ['maria silva [arroba] gmail.com', /maria|silva|gmail/i],
    ['maria.silva (arroba) gmail (ponto) com', /maria|silva|gmail/i],
    ['mariasilva(a)gmail.com', /maria|silva|gmail/i],
    ['maria.\nsilva@gmail.com', /maria|silva|gmail/i],
    // Profiles named without an address.
    ['LinkedIn - mariasilva', /mariasilva/i],
    ['LinkedIn – mariasilva', /mariasilva/i],
    ['linkedin: maria-silva', /maria-silva/i],
    ['LinkedIn\nmaria-silva-123', /maria-silva/i],
    ['GitHub\nmariasilva', /mariasilva/i],
    ['GitHub: mariasilva', /mariasilva/i],
    ['in/maria-silva', /maria-silva/i],
    ['linkedin.com/in/\nmaria-silva', /maria-silva/i],
    ['Instagram: mariasilva', /mariasilva/i],
    ['Skype: maria.silva', /maria\.silva/i],
    ['Telegram - mariasilva', /mariasilva/i],
    ['bit.ly/maria', /bit\.ly|maria/i],
    // Documents.
    ['C.P.F 12345678909', /\d{3}/],
    ['C.P.F.: 123.456.789-09', /\d{2}/],
    ['123.456.789 09', /\d{2}/],
    ['Rua das Flores, 10, Boa Viagem 51020 000', /Flores|51020/],
    ['Av. Paulista, 1000, São Paulo, SP 01310100', /Paulista|01310/],
    ['11144477735', /11144|77735/],
    // Birth dates, with ordinals and in both orders.
    ['Born: March 14th, 1988', /March|14|1988/],
    ['Born on the 14th of March, 1988', /March|14|1988/],
    ['Date of birth: 14th March 1988', /March|14|1988/],
    ['March 14th, 1988', /March|14|1988/],
    ['Nascimento: 14 de março', /março|14/],
    ['Aniversário: 14/03', /14|03/],
    ['Data de aniversário: 14 de março', /março|14/],
    ['Birthday: March 14th', /March|14/],
    ['Aniversário 14/03 | Solteira', /14|03/],
    // An age, which is not how long something took.
    ['Brasileira, 31 anos, solteira', /31/],
    ['Solteira, 25 anos de idade', /25/],
    ['Tenho 31 anos.', /31/],
    ['Brasileira 31 anos', /31/],
    // Addresses without "Rua", of Brasília and in English.
    ['123 Main Street, Apt 4, Austin, TX 78701', /Main|Apt|78701/],
    ['45 Oxford Rd., London', /Oxford|45/],
    ['221B Baker Street, London', /Baker|221/],
    ['1600 Pennsylvania Avenue NW, Washington, DC 20500', /1600|Pennsylvania|20500/],
    ['SHIS QI 15 Conjunto 3 Casa 8', /SHIS|QI|15|Casa/],
    ['R Augusta 100, São Paulo - SP', /Augusta|100/],
    ['Telemóvel: 912 345 678', /912|345|678/],
    ['Matrícula 912 345 678', /912|345|678/],
    ['CNPJ 12.345.678/0001-95', /345|678|0001/],
    ['SQS 308 Bloco C apto 201', /SQS|308|201/],
    ['SQS 308 Bloco C apto 201, Brasília - DF', /SQS|308|201|Brasília/],
    ['QNM 17 Conjunto A Casa 3', /QNM|17|Casa/],
    ['R Sete de Setembro 100 ap 5', /Setembro|100/],
    ['R Augusta, 100 - Centro', /Augusta|100/]
  ])('hides %j', (contact, leak) => {
    for (const text of [header(contact), headerEn(contact)]) {
      expect(redact(text).text).not.toMatch(leak);
    }
  });

  it.each([
    ['11 98765–4321', 'phone', '11 98765–4321'],
    ['maria.silva@gmail.\ncom', 'email', 'maria.silva@gmail.com'],
    ['maria.silva (arroba) gmail (ponto) com', 'email', 'maria.silva@gmail.com'],
    ['LinkedIn - mariasilva', 'linkedinUrl', 'linkedin.com/in/mariasilva'],
    ['LinkedIn\nmaria-silva-123', 'linkedinUrl', 'linkedin.com/in/maria-silva-123'],
    ['linkedin.com/in/\nmaria-silva', 'linkedinUrl', 'linkedin.com/in/maria-silva'],
    ['in/maria-silva', 'linkedinUrl', 'linkedin.com/in/maria-silva'],
    ['GitHub\nmariasilva', 'githubUrl', 'github.com/mariasilva'],
    // Phones that are not Brazilian.
    ['(512) 555-0147', 'phone', '(512) 555-0147'],
    ['512.555.0147', 'phone', '512.555.0147'],
    ['Cell: 512-555-0147 | Austin', 'phone', '512-555-0147'],
    ['912 345 678', 'phone', '912 345 678'],
    ['Lisboa, Portugal | 912 345 678', 'phone', '912 345 678'],
    ['SQS 308 Bloco C apto 201, Brasília - DF', 'location', 'Brasília - DF'],
    ['123 Main Street, Apt 4, Austin, TX 78701', 'location', 'Austin, TX']
  ] as const)('still offers %j to the person', (contact, field, value) => {
    expect(redact(header(contact)).contacts[field]).toBe(value);
  });

  it.each([
    ['Fale comigo: maria@ gmail', /maria@/i],
    ['Pix 1234 5678 9012', /1234|5678|9012/],
    ['Matrícula 12.34.56.78', /12|34|56|78/],
    ['98765·4321', /98765|4321/],
    ['12 de março de 1994', /1994/],
    ['Idade 30', /30/],
    ['Maria', /maria/i],
    ['maria.silva#gmail.com', /maria|silva|gmail/i],
    ['@mariasilva', /mariasilva/i]
  ])('removes what still looks like a contact: %j', (contact, leak) => {
    expect(redact(header(contact)).text).not.toMatch(leak);
  });

  it.each([
    'Analista | 2019-2023',
    'Analista | 2019 – 2023',
    '10 anos de experiência, 2.500 clientes',
    'ASP.NET, Node.js, Web3.js, React 18.2.0',
    'Software Engineer @ Acme | 2019-2023',
    // How long something took, and amounts of money or of anything else.
    'Atuo com logística há 12 anos, hoje como coordenadora.',
    'Atuo com logística há mais de 20 anos.',
    'Kids aged 11 anos.',
    'Experiência: 20 anos',
    'Vendas, 12 anos, e marketing',
    'Gerencio um orçamento de R$ 12.500.000 e 3 equipes.',
    'Orçamento: R$ 12.500.000',
    'Budget of US$ 12500000 a year',
    'Servi 12.500.000 pessoas, 10 000 000 online',
    'Base de 912 345 678 registros',
    // What shares a word or a number with an address.
    'R Shiny 1, Python 3, SQL 2019',
    'R Studio 2019',
    'QA 10 anos, Q3 2021',
    '5 Google Drive integrations, 10 years on the road',
    '3 Main Street Bank projects',
    'Certified on March 14th, 2019',
    'Teaching since March 14, 2005, in Recife',
    'Aniversário da empresa: 1200 convidados'
  ])('leaves %j as it is', (line) => {
    expect(redact(header(line)).text).toContain(line);
  });

  it('leaves a summary without a heading as it is', () => {
    const summary = `Atuo com logística há 12 anos, hoje como coordenadora.
Gerencio um orçamento de R$ 12.500.000 para 10.000.000 de clientes.
Creche para crianças de 10 anos.`;
    const { text } = redact(
      `Ana Paula Ribeiro\nana.ribeiro@gmail.com | (21) 99888-7766\n${summary}\nAcme\n2015 - atual`
    );
    expect(text).toContain(summary);
  });

  it.each([
    // The email or the LinkedIn address says which of the segments is the person.
    [
      'CONTATO  EXPERIÊNCIA\nrafael.n.prado@x.com  Acme\nIDIOMAS  RAFAEL NOGUEIRA PRADO',
      'RAFAEL NOGUEIRA PRADO'
    ],
    ['Silva, Maria\nDev\nmaria.silva@x.com', 'Maria Silva'],
    ['Dev\nmaria silva\nlinkedin.com/in/maria-silva', 'maria silva'],
    ['Dev\nMaria\nAparecida\nSilva\nmaria.silva@x.com', 'Maria Aparecida Silva'],
    ['MARIA APARECIDA  SILVA\nDev\nmaria.silva@x.com', 'MARIA APARECIDA SILVA'],
    // Nothing repeats it, but it is what the CV starts with.
    ['MARIA  SILVA\nDev', 'MARIA SILVA'],
    ['Maria\nSilva\nDesigner', 'Maria Silva'],
    ['maria silva\nDev', 'maria silva']
  ])('finds and hides the name in %j', (top, name) => {
    const { text, contacts } = redact(`${top}\n\nRESUMO\nTexto.`);
    expect(contacts.fullName).toBe(name);
    expect(text).not.toMatch(/maria|silva|aparecida|rafael|nogueira|prado/i);
  });

  it.each([
    'Recife, Pernambuco\nTexto de abertura',
    'Dev\nJava\nPython\nDocker',
    'CONTATO  EXPERIÊNCIA\nAcme  Analista',
    'IDIOMAS  Inglês Avançado\nmaria@x.com',
    'dev web\nsobre mim',
    'trabalho com vendas e marketing para empresas'
  ])('does not take %j for a name', (top) => {
    expect(redact(`${top}\n\nRESUMO\nTexto.`).contacts.fullName).toBe('');
  });
});

describe('contacts in the rest of the CV', () => {
  it.each([
    ['Referência: João, 21 99876–5432', /99876|5432/],
    ['Referência: joao.souza @ empresa . com . br', /joao|souza|empresa/i],
    ['Reference: joao.souza(at)company.com', /joao|souza|company/i],
    ['Escreva para joao@empresa.\ncom', /joao|empresa/i],
    ['CPF 123.456.789–09', /\d{3}\.\d{3}/],
    ['CPF 123 456 789 09', /456/],
    ['Data de nascimento: 1994', /1994/],
    ['LinkedIn: joao-souza', /joao/],
    ['Skype: joao.souza', /joao/],
    ['Write to maria at gmail dot com', /maria|gmail/],
    ['Perfil de mariasilva no site', /mariasilva/],
    ['Born: March 14th, 1988', /March|14|1988/],
    ['Date of birth: 14th March 1988', /March|14|1988/],
    ['Aniversário: 14/03', /14|03/],
    ['11144477735', /11144|77735/],
    ['Documento 11144477735 emitido', /11144|77735/]
  ])('hides %j', (line, leak) => {
    expect(redact(inBody(line)).text).not.toMatch(leak);
  });

  it.each([
    // Amounts, versions, addresses of machines and codes.
    'Apurou PIS 1.650 milhões em créditos',
    'Apurou PIS 12.345.678 no trimestre',
    'Reviewed PIS 1,650 million in tax credits',
    'Born in 2019, the product grew',
    'O produto, nascido em 2019, cresceu',
    'nit 2023 2024',
    'Migrou 12.345.678 registros',
    'Migrated 12,345,678 records',
    'Migrou 10 000 000 de linhas em 3 dias',
    'Atualizou o Chrome 120.0.6099.109 e o Node.js 22.13.0',
    'Configurou 192.168.10.20 e 10.0.0.1:8080',
    'Reduziu de 1.250.000 para 980.000 chamadas',
    'Reduced costs by 40% (from R$ 2.000.000,00 to R$ 1.200.000,00)',
    'Período 2019–2023, depois 2023 — 2024',
    '01/2019 – 03/2021',
    '2019/2020 2021/2022',
    'Atendeu 1500 2000 pessoas por dia',
    'Cresceu 15–20% ao ano',
    'Protocolo 2023-0001',
    'Built the login page in React',
    'Integrou GitHub Actions e LinkedIn Ads',
    'GitHub - controle de versão',
    'Usou SQL @ 3 bancos',
    'Senior Engineer @ Booking.com',
    'Tech Lead @ iFood. Com foco em dados',
    'Dev Node.js @ Acme.com',
    'Pacote @angular/core e decorador @Injectable',
    'LinkedIn: anúncios',
    'Worked at Booking.com and at me',
    'Look at gmail.com for the product',
    'Vaga de Desenvolvedor(a) .net com inglês',
    'Empresa 12.345.678/0001-95',
    'Windows 10.0.19045.3803, ISO 27001:2022',
    'Atendeu na Rua Augusta 500 clientes',
    'Vendeu a R$ 300 por arroba no Mato Grosso',
    'Ferramentas rg 2023 2024',
    'Trabalhou em/para clientes',
    'Pesquisa com 1.234 pessoas at scale',
    'Launched on March 14th, 2019, for 300 stores',
    'Campanha de aniversário 14/03/2019 para 500 pessoas',
    'Aniversário: 14/03 a 20/03, com 500 pessoas',
    'Birthday: 1200 guests',
    'Protocolo 11144477734 e lote 20210345678',
    'Processou 11111111111 eventos',
    'Atendeu crianças de 11 anos, há 12 anos.',
    'Pedido 912 345 678 entregue',
    'SQS 308 mensagens por segundo'
  ])('leaves %j as it is', (line) => {
    expect(redact(inBody(line)).text).toContain(line);
  });
});

describe('whose contact it is', () => {
  it('does not take what is left of an email, or a social network, for a site', () => {
    const { contacts } = redact(header('maria.silva#gmail.com\nfb.com/maria.silva'));
    expect(contacts.portfolioUrl).toBe('');
  });

  it('does not offer the contact of someone else, and still hides it from the AI', () => {
    const { text, contacts } = redact(
      `Maria Silva\nAnalista\n\nEXPERIÊNCIA\nAcme, Analista, 2019-2023\n• Contribuiu em github.com/apache\n\nREFERÊNCIAS\nJoão Souza, joao.souza@empresa.com, (21) 99876-5432, linkedin.com/in/joao-souza`
    );
    expect(contacts).toMatchObject({ email: '', phone: '', githubUrl: '', linkedinUrl: '' });
    expect(text).not.toMatch(/joao\.souza|empresa\.com|99876|joao-souza|github\.com/i);
  });

  it('prefers the contact at the top to one found earlier in another place', () => {
    const { contacts } = redact(
      `RESUMO\nContribuiu em github.com/apache\n\nCONTATO\nmaria.silva@gmail.com\ngithub.com/mariasilva\n\nMaria Silva\nAnalista`
    );
    expect(contacts).toMatchObject({
      email: 'maria.silva@gmail.com',
      githubUrl: 'github.com/mariasilva'
    });
  });

  it('offers a contact from the end of the CV when it carries the name', () => {
    const { contacts } = redact(
      `Maria Silva\nAnalista\n\nRESUMO\nTexto.\n\nEXPERIÊNCIA\nAcme\nmaria.silva@gmail.com | linkedin.com/in/mariasilva`
    );
    expect(contacts).toMatchObject({
      email: 'maria.silva@gmail.com',
      linkedinUrl: 'linkedin.com/in/mariasilva'
    });
  });

  it('takes a line with an email and a phone at the end for the contacts', () => {
    const { text, contacts } = redact(
      `Camila Rocha\nDesigner\n\nSOBRE\nTexto.\n\nCURSOS\nUX, Alura, 2023\n\nCamila Rocha · camila@uol.com.br · 21 97654-3210 · @camirocha.design · Niterói, RJ`
    );
    expect(contacts).toMatchObject({
      email: 'camila@uol.com.br',
      phone: '21 97654-3210',
      location: 'Niterói, RJ'
    });
    expect(text).not.toMatch(/camirocha|Niterói/);
    expect(text).toContain('UX, Alura, 2023');
  });

  it.each([
    'REFERÊNCIAS\nJoão Souza, Recife, PE, joao@acme.com, (21) 99876-5432',
    'EXPERIÊNCIA\nAcme\nReferência: João Souza, joao@acme.com, (21) 99876-5432, Recife, PE',
    'EXPERIÊNCIA\nBeta\nGestor: João, joao@acme.com, (21) 99876-5432\nAnalista\n2019 - 2021\n• Vendeu carros.\n• Atendeu lojas.'
  ])('does not take the contacts of someone else for a footer: %j', (end) => {
    const { contacts } = redact(`Maria Silva\nAnalista\n\nRESUMO\nTexto.\n\n${end}`);
    expect(contacts).toMatchObject({ email: '', phone: '', location: '' });
  });

  it('keeps the address of an organization with the item that names it', () => {
    const { links } = redact(
      `Maria Silva\nAnalista\n\nPROJETOS\nContribuição em github.com/apache\nPainel: github.com/mariasilva/painel`
    );
    expect(links.map(({ url }) => url)).toEqual([
      'github.com/apache',
      'github.com/mariasilva/painel'
    ]);
  });
});

it('keeps the dashes of the person in what is not a contact', () => {
  const line = 'Vendas – 2019–2023 — time de 5‑10 pessoas − remoto';
  const redacted = redact(inBody(line));
  expect(redacted.text).toContain(line);
  expect(restoreCvText('[PHONE]', redact(header('11 98765–4321')))).toBe('11 98765–4321');
});

it('leaves the rest of a line with an email as it is', () => {
  const { text } = redact(
    inBody('10 years @ Acme, 12.345.678 records on 198.51.100.80, joao@acme.com, @angular/core')
  );
  expect(text).toContain(
    '10 years @ Acme, 12.345.678 records on 198.51.100.80, [EMAIL], @angular/core'
  );
});

it('takes a bounded time on hostile text', () => {
  const seeds = [
    ...['a', 'A', 'Aa ', 'A.', 'a-', 'a.', '1', '1 ', '11 ', '9 ', '(1', 'a@', '@', ' @ ', '.'],
    ...['a @ ', '(at)', 'a (at) ', ' ponto ', 'a . ', 'a.\n', '@\n', '1–', '–', '1 .', 'in/'],
    ...['linkedin ', 'github\n', 'linkedin.com/in/\n', 'skype: ', 'c.p.f ', 'cpf 1', 'pis '],
    ...['R Aa ', '1 Aa ', 'Aa Street ', 'SQS 1 ', '912 345 678 ', '12.500.000 ', '14th march '],
    ...['Aa  ', 'aa ', 'Aa\n', 'Aa, ', 'aniversário ', 'tel ', '31 anos ', 'a@a.a 11 91111-1111\n'],
    ...['nascido em ', 'cep ', 'rua a ', 'Ana Silva ', '+1 ', 'www.', 'http://a', '[', '\n']
  ];
  for (const seed of seeds) {
    const hostile = seed.repeat(Math.ceil(30_000 / seed.length)).slice(0, 30_000);
    for (const text of [hostile, `Maria Silva\n${hostile}`]) {
      const start = performance.now();
      redact(text);
      expect(performance.now() - start, JSON.stringify(seed)).toBeLessThan(1000);
    }
  }
}, 30_000);
