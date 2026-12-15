export const resourceFormats = ['YouTube playlist', 'Course', 'Book', 'Textbook', 'Article', 'Other'] as const;
export const practiceFormats = ['Essay', 'Video', 'Project', 'Notes', 'Other'] as const;
export const resourceTiers = [
  { value: 1, numeral: 'I', description: 'You can start here on your own, without prior study or a university background.' },
  { value: 2, numeral: 'II', description: 'You have seen the basic ideas before and recognize the main terms.' },
  { value: 3, numeral: 'III', description: 'You understand the core concepts and have read about related topics.' },
  { value: 4, numeral: 'IV', description: 'You know the field well and can apply its methods to unfamiliar problems.' },
  { value: 5, numeral: 'V', description: 'You already know the research questions and techniques of the specific specialty this resource covers.' },
] as const;

type ResourceFormat = typeof resourceFormats[number];
export type ResourceTier = typeof resourceTiers[number]['value'];
type PracticeFormat = typeof practiceFormats[number];
type ResourceStatus = 'prerequisites' | 'planned' | 'learning' | 'completed';
type PracticeStatus = 'draft' | 'finished';

export interface OpenAlexDomain {
  name: string;
}

export interface OpenAlexField {
  name: string;
  domainId: string;
}

export interface OpenAlexSubfield {
  name: string;
  fieldId: string;
}

export interface OpenAlexTopic {
  name: string;
  subfieldId: string;
}

export interface OpenAlexKeyword {
  name: string;
}

export interface Taxonomy {
  domains: Record<string, OpenAlexDomain>;
  fields: Record<string, OpenAlexField>;
  subfields: Record<string, OpenAlexSubfield>;
  topics: Record<string, OpenAlexTopic>;
  keywords: Record<string, OpenAlexKeyword>;
}

interface ResourcePublication {
  year: number;
  publisher: string;
  edition?: string;
  binding?: string;
  isbn?: string;
  pages?: number;
  sourceUrl: string;
}

export interface Resource {
  id: string;
  title: string;
  creator: string;
  format: ResourceFormat;
  tier: ResourceTier;
  topics: string[];
  prerequisiteTopics: string[];
  keywords: string[];
  overview?: boolean;
  areas?: string[];
  specialty?: string;
  url: string;
  description: string;
  notes: string;
  publication?: ResourcePublication;
  status: ResourceStatus;
  progress: number;
  createdAt: string;
  updatedAt: string;
}

export interface Practice {
  id: string;
  title: string;
  format: PracticeFormat;
  subject: string;
  resourceId: string | null;
  url: string;
  content: string;
  status: PracticeStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Library {
  version: 1;
  taxonomy: Taxonomy;
  disciplines: Record<string, string[]>;
  resources: Resource[];
  practice: Practice[];
}

export interface TopicLineage {
  topicId: string;
  topicName: string;
  subfieldId: string;
  subfieldName: string;
  fieldId: string;
  fieldName: string;
  domainId: string;
  domainName: string;
}

export interface DerivedTaxonomy {
  domains: string[];
  fields: string[];
  subfields: string[];
}

export const openAlexIdPatterns = {
  domain: /^[1-4]$/,
  field: /^\d+$/,
  subfield: /^\d+$/,
  topic: /^T\d+$/,
  keyword: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
} as const;

export function topicLineage(topicId: string, taxonomy: Taxonomy): TopicLineage {
  const topic = taxonomy.topics[topicId];
  const subfield = taxonomy.subfields[topic.subfieldId];
  const field = taxonomy.fields[subfield.fieldId];
  const domain = taxonomy.domains[field.domainId];
  return {
    topicId,
    topicName: topic.name,
    subfieldId: topic.subfieldId,
    subfieldName: subfield.name,
    fieldId: subfield.fieldId,
    fieldName: field.name,
    domainId: field.domainId,
    domainName: domain.name,
  };
}

export function deriveResourceTaxonomy(resource: Resource, taxonomy: Taxonomy): DerivedTaxonomy {
  const domains: string[] = [];
  const fields: string[] = [];
  const subfields: string[] = [];
  const seenDomains = new Set<string>();
  const seenFields = new Set<string>();
  const seenSubfields = new Set<string>();

  for (const topicId of resource.topics) {
    const lineage = topicLineage(topicId, taxonomy);
    if (!seenSubfields.has(lineage.subfieldId)) {
      seenSubfields.add(lineage.subfieldId);
      subfields.push(lineage.subfieldId);
    }
    if (!seenFields.has(lineage.fieldId)) {
      seenFields.add(lineage.fieldId);
      fields.push(lineage.fieldId);
    }
    if (!seenDomains.has(lineage.domainId)) {
      seenDomains.add(lineage.domainId);
      domains.push(lineage.domainId);
    }
  }
  return { domains, fields, subfields };
}

export function primaryFieldId(resource: Resource, taxonomy: Taxonomy): string {
  const subfieldId = taxonomy.topics[resource.topics[0]].subfieldId;
  return taxonomy.subfields[subfieldId].fieldId;
}

// Indexed by the completed resource's tier (I–IV).
export const completionTargets = [2, 3, 4, 4] as const;

export function prerequisiteChecks(resource: Resource, resources: Resource[], taxonomy: Taxonomy) {
  const { tier, specialty } = resource;
  const fieldId = primaryFieldId(resource, taxonomy);
  const fieldName = taxonomy.fields[fieldId].name;
  const completed = resources.filter(item => item.status === 'completed' && primaryFieldId(item, taxonomy) === fieldId);
  const checks: { label: string; count: number; required: number }[] = completionTargets.slice(0, tier - 1).map((required, index) => {
    const level = resourceTiers[index];
    const inSpecialty = level.value === 4;
    const count = completed.filter(item => item.tier === level.value && (!inSpecialty || item.specialty === specialty)).length;
    return { label: `Tier ${level.numeral} resources in ${inSpecialty ? specialty : fieldName}`, count, required };
  });
  if (tier >= 2) checks.push({
    label: `Tier I overview of ${fieldName}`, count: completed.filter(item => item.tier === 1 && item.overview).length, required: 1,
  });
  if (tier >= 3) {
    const areas = (levels: ResourceTier[]) => new Set(completed.filter(item => levels.includes(item.tier)).flatMap(item => item.areas ?? [])).size;
    checks.push({ label: 'Distinct foundational areas in Tier II', count: areas([2]), required: 2 });
    if (tier >= 4) checks.push({ label: 'Distinct foundational areas across Tiers II and III', count: areas([2, 3]), required: 4 });
  }
  return checks;
}

export function safeUrl(value: string): string {
  if (!value.trim()) return '';
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

export function sourceHost(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); }
  catch { return ''; }
}

export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function validIsbn13(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const digits = value.replace(/[ -]/g, '');
  return /^97[89]\d{10}$/.test(digits) && [...digits].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0) % 10 === 0;
}

function validProgress(status: unknown, progress: unknown): boolean {
  if (typeof progress !== 'number' || !Number.isInteger(progress)) return false;
  switch (status) {
    case 'planned': return progress === 0;
    case 'learning': return progress >= 0 && progress < 100;
    case 'completed': return progress === 100;
    default: return false;
  }
}

export function validateLibrary(data: unknown): Library {
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const nonBlankTrimmed = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value === value.trim();
  const hasStrings = (value: Record<string, unknown>, keys: string[]): boolean => keys.every(key => typeof value[key] === 'string');
  const validDates = (value: Record<string, unknown>): boolean => ['createdAt', 'updatedAt'].every(key => {
    const date = value[key];
    return typeof date === 'string' && Number.isFinite(Date.parse(date));
  });
  const validLink = (value: unknown): boolean => typeof value === 'string' && (value === '' || Boolean(safeUrl(value)));
  const validUniqueLabels = (value: unknown): value is string[] => Array.isArray(value) && value.length > 0 &&
    value.every(item => nonBlankTrimmed(item)) &&
    new Set(value.map(item => item.toLowerCase())).size === value.length;
  const validUniqueIds = (value: unknown, pattern: RegExp, allowEmpty: boolean): value is string[] =>
    Array.isArray(value) && (allowEmpty || value.length > 0) &&
    value.every(id => typeof id === 'string' && pattern.test(id)) &&
    new Set(value).size === value.length;
  const validPublication = (value: unknown, book: boolean): boolean => {
    if (value === undefined) return true;
    if (!isRecord(value)) return false;
    return typeof value.year === 'number' && Number.isInteger(value.year) && value.year > 0 && value.year <= 9999 &&
      typeof value.publisher === 'string' && value.publisher.trim().length > 0 &&
      [value.edition, value.binding].every(text => text === undefined || (typeof text === 'string' && text.trim().length > 0)) &&
      (book ? validIsbn13(value.isbn) : value.isbn === undefined) &&
      (value.pages === undefined || (typeof value.pages === 'number' && Number.isInteger(value.pages) && value.pages > 0)) &&
      typeof value.sourceUrl === 'string' && Boolean(safeUrl(value.sourceUrl));
  };

  if (!isRecord(data) || data.version !== 1 || !isRecord(data.taxonomy) || !Array.isArray(data.resources) || !Array.isArray(data.practice)) {
    throw new Error('Unsupported library');
  }

  const { taxonomy: rawTaxonomy, disciplines, resources, practice } = data;
  if (!isRecord(rawTaxonomy.domains) || !isRecord(rawTaxonomy.fields) || !isRecord(rawTaxonomy.subfields) ||
    !isRecord(rawTaxonomy.topics) || !isRecord(rawTaxonomy.keywords)) {
    throw new Error('Invalid taxonomy');
  }

  for (const [id, entry] of Object.entries(rawTaxonomy.domains)) {
    if (!openAlexIdPatterns.domain.test(id) || !isRecord(entry) || !nonBlankTrimmed(entry.name)) {
      throw new Error(`Invalid OpenAlex domain: ${id}`);
    }
  }
  for (const [id, entry] of Object.entries(rawTaxonomy.fields)) {
    if (!openAlexIdPatterns.field.test(id) || !isRecord(entry) || !nonBlankTrimmed(entry.name) ||
      typeof entry.domainId !== 'string' || !Object.hasOwn(rawTaxonomy.domains, entry.domainId)) {
      throw new Error(`Invalid OpenAlex field: ${id}`);
    }
  }
  for (const [id, entry] of Object.entries(rawTaxonomy.subfields)) {
    if (!openAlexIdPatterns.subfield.test(id) || !isRecord(entry) || !nonBlankTrimmed(entry.name) ||
      typeof entry.fieldId !== 'string' || !Object.hasOwn(rawTaxonomy.fields, entry.fieldId)) {
      throw new Error(`Invalid OpenAlex subfield: ${id}`);
    }
  }
  for (const [id, entry] of Object.entries(rawTaxonomy.topics)) {
    if (!openAlexIdPatterns.topic.test(id) || !isRecord(entry) || !nonBlankTrimmed(entry.name) ||
      typeof entry.subfieldId !== 'string' || !Object.hasOwn(rawTaxonomy.subfields, entry.subfieldId)) {
      throw new Error(`Invalid OpenAlex topic: ${id}`);
    }
  }
  for (const [id, entry] of Object.entries(rawTaxonomy.keywords)) {
    if (!openAlexIdPatterns.keyword.test(id) || !isRecord(entry) || !nonBlankTrimmed(entry.name)) {
      throw new Error(`Invalid OpenAlex keyword: ${id}`);
    }
  }

  const taxonomy = rawTaxonomy as unknown as Taxonomy;

  if (!isRecord(disciplines) ||
    !Object.entries(disciplines).every(([fieldId, areas]) =>
      Object.hasOwn(taxonomy.fields, fieldId) && validUniqueLabels(areas) && areas.length >= 4)) {
    throw new Error('Invalid discipline definitions');
  }

  if (!resources.every(resource =>
    isRecord(resource) &&
    !('subjects' in resource) &&
    hasStrings(resource, ['id', 'title', 'creator', 'description', 'notes']) && resource.id && resource.title &&
    validUniqueIds(resource.topics, openAlexIdPatterns.topic, false) &&
    resource.topics.every(topicId => Object.hasOwn(taxonomy.topics, topicId)) &&
    validUniqueIds(resource.prerequisiteTopics, openAlexIdPatterns.topic, true) &&
    resource.prerequisiteTopics.every(topicId => Object.hasOwn(taxonomy.topics, topicId)) &&
    validUniqueIds(resource.keywords, openAlexIdPatterns.keyword, true) &&
    resource.keywords.every(keywordId => Object.hasOwn(taxonomy.keywords, keywordId)) &&
    validDates(resource) &&
    resourceFormats.some(format => format === resource.format) &&
    resourceTiers.some(tier => tier.value === resource.tier) &&
    validProgress(resource.status, resource.progress) && validLink(resource.url)
  )) throw new Error('Invalid resources');

  for (const resource of resources as Resource[]) {
    const fieldId = primaryFieldId(resource, taxonomy);
    const areas = disciplines[fieldId] as string[] | undefined;
    if (!areas ||
      (resource.areas !== undefined && (!(resource.tier === 2 || resource.tier === 3) ||
        !validUniqueLabels(resource.areas) || !resource.areas.every(area => areas.includes(area)))) ||
      (resource.overview !== undefined && (resource.tier !== 1 || typeof resource.overview !== 'boolean')) ||
      (resource.specialty !== undefined && (resource.tier < 4 || !nonBlankTrimmed(resource.specialty))) ||
      (resource.tier === 5 && !resource.specialty)) throw new Error(`Invalid prerequisite classification for ${resource.id}`);
  }
  if (!resources.every(resource => validPublication(resource.publication, resource.format === 'Book' || resource.format === 'Textbook'))) {
    throw new Error('Invalid resource publication metadata');
  }

  const resourceIds = new Set(resources.map(resource => resource.id));
  if (resourceIds.size !== resources.length) throw new Error('Duplicate resources');
  if (!practice.every(item =>
    isRecord(item) &&
    hasStrings(item, ['id', 'title', 'subject', 'content']) && item.id && item.title && validDates(item) &&
    practiceFormats.some(format => format === item.format) &&
    (item.status === 'draft' || item.status === 'finished') &&
    (item.resourceId === null || resourceIds.has(item.resourceId)) && validLink(item.url)
  )) throw new Error('Invalid practice');
  if (new Set(practice.map(item => item.id)).size !== practice.length) throw new Error('Duplicate practice');

  const library = data as unknown as Library;
  return {
    ...library,
    resources: library.resources.map(resource => {
      if (resource.status === 'planned' && prerequisiteChecks(resource, library.resources, library.taxonomy).some(check => check.count < check.required)) {
        return { ...resource, status: 'prerequisites' };
      }
      return resource;
    }),
  };
}
