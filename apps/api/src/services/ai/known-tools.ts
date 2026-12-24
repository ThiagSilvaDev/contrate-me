import { containsTerm, expandKnownTerms } from './evidence-guard.js';

/**
 * Names of tools and technologies, across professions, that the bullet suggestions police
 * even when the profile does not list them: a new user has no skills yet, so nothing else
 * in code would notice an invented "Excel" or "Docker". The tailoring steps do not use it;
 * their terms come from the job and from a profile that is already filled in.
 *
 * Only names that can mean nothing else belong here, because a wrong match throws away a
 * good suggestion (the few that are also words need a capital letter, see `ORDINARY_WORDS`).
 * Left out on purpose:
 * - common words in Portuguese or English: Go, React, Word, Access, Notion, Slack, Swift,
 *   Teams, Zoom, Oracle, Ruby, Rust, Spring, Flutter, Angular, Snowflake, Confluence, Postman,
 *   Cypress, Asana, Monday, Primavera, Pandas, Blender, Illustrator, Mercado Livre;
 * - short or ambiguous abbreviations: ML, IA, AI, BI, CRM, ERP, UX, UI, SQL, R, C, Git;
 * - names of people: CATIA;
 * - fields and methods, such as "experiência do usuário" or "Scrum": a rewrite may name what
 *   the person described without knowing the term.
 * Some come back inside a longer name that is unique ("React Native", "Adobe Illustrator").
 */
export const KNOWN_TOOLS: readonly string[] = [
  // Office, data and planning
  ...['Excel', 'PowerPoint', 'SharePoint', 'OneDrive', 'OneNote', 'LibreOffice', 'Google Sheets'],
  ...['Google Workspace', 'Power BI', 'Power Automate', 'Power Apps', 'Looker Studio', 'Tableau'],
  ...['QlikView', 'Qlik Sense', 'Airtable', 'MATLAB', 'SPSS'],
  ...['Trello', 'Jira', 'ClickUp', 'Pipefy', 'Microsoft Project', 'MS Project'],
  // Business, sales and support
  ...['SAP', 'TOTVS', 'Protheus', 'NetSuite', 'eSocial', 'Salesforce', 'HubSpot', 'Pipedrive'],
  ...['RD Station', 'Zendesk', 'Freshdesk', 'ServiceNow', 'Zapier', 'UiPath', 'Shopify'],
  ...['WooCommerce', 'Magento', 'iFood'],
  // Marketing and communication
  ...['Google Ads', 'Google Analytics', 'Meta Ads', 'Mailchimp', 'ActiveCampaign', 'Semrush'],
  ...['WhatsApp', 'Instagram', 'Facebook', 'LinkedIn', 'TikTok', 'YouTube'],
  ...['WordPress', 'Moodle', 'Google Classroom', 'ChatGPT'],
  // Design, image and video
  ...['Photoshop', 'Adobe Illustrator', 'InDesign', 'CorelDRAW', 'Lightroom', 'Premiere Pro'],
  ...['Adobe Premiere', 'DaVinci Resolve', 'Final Cut Pro', 'Figma', 'Canva', 'Adobe XD'],
  // Engineering, architecture and health
  ...['AutoCAD', 'SolidWorks', 'SketchUp', 'Revit', 'ArchiCAD'],
  ...['ANSYS', 'QGIS', 'ArcGIS', 'LabVIEW', 'Arduino', 'Raspberry Pi', 'Tasy'],
  // Software development
  ...['JavaScript', 'TypeScript', 'Python', 'Java', 'PHP', 'Kotlin', 'Golang', 'C#', 'C++'],
  ...['.NET', 'Node.js', 'Next.js', 'Vue.js', 'React Native', 'AngularJS', 'Svelte', 'jQuery'],
  ...['Django', 'Laravel', 'FastAPI', 'NestJS', 'Spring Boot', 'GraphQL', 'Tailwind CSS'],
  ...['GitHub', 'GitLab', 'Bitbucket', 'PyTorch', 'TensorFlow', 'scikit-learn', 'Selenium'],
  // Databases and infrastructure
  ...['PostgreSQL', 'MySQL', 'MariaDB', 'MongoDB', 'SQL Server', 'SQLite', 'Redis', 'Kafka'],
  ...['RabbitMQ', 'Elasticsearch', 'DynamoDB', 'BigQuery', 'Databricks', 'Hadoop', 'PySpark'],
  ...['Docker', 'Kubernetes', 'Terraform', 'Ansible', 'Jenkins', 'AWS', 'Microsoft Azure'],
  ...['Google Cloud', 'Firebase', 'Supabase', 'Vercel', 'Heroku', 'Linux', 'Nginx', 'VMware'],
  ...['Grafana', 'Prometheus', 'Datadog', 'Splunk', 'Zabbix']
];

/** The same names with their equivalent spellings, as the guard compares them. */
export const KNOWN_TOOL_TERMS: readonly string[] = expandKnownTerms([...KNOWN_TOOLS]);

/** Tools whose name a rewrite may use as a word: "helped students excel". */
const ORDINARY_WORDS: ReadonlySet<string> = new Set(['excel', 'sap', 'tableau', 'svelte']);

/** Whether the text has the term only as a word: the tool is written with a capital letter. */
export function isOrdinaryWord(text: string, term: string): boolean {
  return (
    ORDINARY_WORDS.has(term) &&
    !(text.match(/\p{L}+/gu) ?? []).some(
      (word) => word.toLowerCase() === term && /^\p{Lu}/u.test(word)
    )
  );
}

/**
 * What people write for a tool in rough notes, by the tool's name without dots ("Node.js" in
 * the notes would also say "JS"). It supports the name and is never policed.
 */
const EVERYDAY_NAMES: Readonly<Record<string, readonly string[]>> = {
  whatsapp: ['whats', 'zap', 'wpp'],
  instagram: ['insta'],
  facebook: ['fb'],
  coreldraw: ['corel'],
  'google sheets': [
    'google planilhas',
    'planilha google',
    'planilhas google',
    'planilhas do google'
  ],
  'adobe illustrator': ['illustrator'],
  'premiere pro': ['premiere'],
  'adobe premiere': ['premiere'],
  'final cut pro': ['final cut'],
  'tailwind css': ['tailwind'],
  'scikit-learn': ['sklearn'],
  'microsoft project': ['ms project'],
  'ms project': ['microsoft project'],
  nodejs: ['node'],
  // Alone it is an ordinary word: "the next sprint".
  nextjs: [
    'no next',
    'em next',
    'com next',
    'usei next',
    'usando next',
    'using next',
    'react e next'
  ],
  mongodb: ['mongo'],
  // Its best known services say whose cloud it is.
  aws: ['s3', 'ec2']
};

/** The text with the full name of each tool it tells by an everyday name. */
export function withToolNames(text: string): string {
  const named = Object.entries(EVERYDAY_NAMES).filter(([, names]) =>
    names.some((name) => containsTerm(text, name))
  );
  return [text, ...named.map(([tool]) => tool)].join('\n');
}

/** Whether rough notes write the tool split or joined differently: "PowerBI", "Auto CAD". */
export function mentionsTool(text: string, term: string): boolean {
  const letters = [...term.replace(/[\s.-]/g, '')];
  // Joining a short name would find it across two ordinary words.
  if (letters.length < 5 || !letters.every((letter) => /[\p{L}\p{N}]/u.test(letter))) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${letters.join('[\\s.-]?')}(?![\\p{L}\\p{N}])`, 'iu').test(
    text.normalize('NFC')
  );
}
