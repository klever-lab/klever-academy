import type { ReactNode } from 'react';
import { ArrowUpRight, NotebookPen } from 'lucide-react';
import type { DerivedTaxonomy, Library, Practice, Resource } from './model';
import { deriveResourceTaxonomy, practiceFormats, resourceFormats, resourceTiers, safeUrl, sourceHost, wordCount } from './model';
import type { FilterChoice, TableColumn, TableModel } from './table';
import { ResourceMark, Status, TagList } from './components/ui';

export type LearningItem = Resource | Practice;
export type CollectionPage = 'resources' | 'practice';

const statusLabels: Record<string, string> = { prerequisites: 'Prerequisites needed', planned: 'To learn', learning: 'In progress', completed: 'Completed', draft: 'Draft', finished: 'Finished' };
const dates: TableColumn[] = [
  { key: 'updatedAt', title: 'Updated', width: 150, align: 'right' },
  { key: 'createdAt', title: 'Added', width: 150, align: 'right' },
];
const website: TableColumn = { key: 'url', title: 'Website', wrap: true, width: 180 };
export const resourceColumns: TableColumn[] = [
  { key: 'title', title: 'Resource', required: true, width: 340, minWidth: 220 },
  { key: 'creator', title: 'Creator', wrap: true, width: 200 },
  { key: 'format', title: 'Format', choices: resourceFormats.map(value => ({ value, label: value })), width: 130 },
  { key: 'domains', title: 'Domains', choices: [], wrap: true, width: 150 },
  { key: 'fields', title: 'Fields', choices: [], wrap: true, width: 190 },
  { key: 'subfields', title: 'Subfields', choices: [], wrap: true, width: 210 },
  { key: 'topics', title: 'Topics', choices: [], wrap: true, width: 240 },
  { key: 'prerequisiteTopics', title: 'Prerequisite topics', choices: [], wrap: true, width: 240 },
  { key: 'keywords', title: 'Keywords', choices: [], wrap: true, width: 190 },
  { key: 'tier', title: 'Tier', choices: resourceTiers.map(tier => ({ value: String(tier.value), label: tier.numeral })), number: { min: 1, max: 5 }, width: 110 },
  { key: 'progress', title: 'Progress', number: { min: 0, max: 100 }, minWidth: 156, width: 180 },
  { key: 'status', title: 'Status', choices: ['prerequisites', 'planned', 'learning', 'completed'].map(value => ({ value, label: statusLabels[value] })), width: 150 },
  { key: 'practice', title: 'Practice', number: { min: 0, max: Number.MAX_SAFE_INTEGER }, width: 130 },
  { key: 'notes', title: 'Notes', wrap: true, width: 260 },
  { key: 'description', title: 'Description', wrap: true, width: 300 },
  ...dates, website,
];
export const practiceColumns: TableColumn[] = [
  { key: 'title', title: 'Work', required: true, width: 340, minWidth: 220 },
  { key: 'format', title: 'Format', choices: practiceFormats.map(value => ({ value, label: value })), width: 130 },
  { key: 'subject', title: 'Subject', choices: 'values', width: 150 },
  { key: 'status', title: 'Status', choices: ['draft', 'finished'].map(value => ({ value, label: statusLabels[value] })), width: 130 },
  { key: 'resource', title: 'Related resource', wrap: true, width: 260 },
  { key: 'words', title: 'Words', number: { min: 0, max: Number.MAX_SAFE_INTEGER }, width: 120 },
  { key: 'content', title: 'Writing', wrap: true, width: 300 },
  ...dates, website,
];
export const defaultResourceColumns = ['title', 'format', 'fields', 'topics', 'tier', 'progress', 'practice'];
export const defaultPracticeColumns = ['title', 'format', 'subject', 'status', 'resource', 'updatedAt'];

function sortedChoices(ids: Iterable<string>, lookup: Record<string, { name: string }>): FilterChoice[] {
  return [...new Set(ids)]
    .map(id => ({ value: id, label: lookup[id].name }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
}

export function resourceColumnDefinitions(library: Library): TableColumn[] {
  const derivedByResource = library.resources.map(resource => deriveResourceTaxonomy(resource, library.taxonomy));
  const choicesByKey: Record<string, FilterChoice[]> = {
    domains: sortedChoices(derivedByResource.flatMap(d => d.domains), library.taxonomy.domains),
    fields: sortedChoices(derivedByResource.flatMap(d => d.fields), library.taxonomy.fields),
    subfields: sortedChoices(derivedByResource.flatMap(d => d.subfields), library.taxonomy.subfields),
    topics: sortedChoices(library.resources.flatMap(resource => resource.topics), library.taxonomy.topics),
    prerequisiteTopics: sortedChoices(library.resources.flatMap(resource => resource.prerequisiteTopics), library.taxonomy.topics),
    keywords: sortedChoices(library.resources.flatMap(resource => resource.keywords), library.taxonomy.keywords),
  };
  return resourceColumns.map(column => column.key in choicesByKey ? { ...column, choices: choicesByKey[column.key] } : column);
}

export function collectionModel(library: Library): TableModel<LearningItem> {
  const resources = new Map(library.resources.map(resource => [resource.id, resource]));
  const derivedById = new Map<string, DerivedTaxonomy>(
    library.resources.map(resource => [resource.id, deriveResourceTaxonomy(resource, library.taxonomy)]),
  );
  const counts = new Map<string, number>();
  for (const item of library.practice) if (item.resourceId) counts.set(item.resourceId, (counts.get(item.resourceId) ?? 0) + 1);
  return {
    value: (item, key) => {
      switch (key) {
        case 'title': return item.title;
        case 'creator': return 'creator' in item ? item.creator || null : null;
        case 'format': return item.format;
        case 'domains': return 'topics' in item ? derivedById.get(item.id)!.domains.map(id => library.taxonomy.domains[id].name) : null;
        case 'fields': return 'topics' in item ? derivedById.get(item.id)!.fields.map(id => library.taxonomy.fields[id].name) : null;
        case 'subfields': return 'topics' in item ? derivedById.get(item.id)!.subfields.map(id => library.taxonomy.subfields[id].name) : null;
        case 'topics': return 'topics' in item ? item.topics.map(id => library.taxonomy.topics[id].name) : null;
        case 'prerequisiteTopics': return 'prerequisiteTopics' in item ? (item.prerequisiteTopics.length ? item.prerequisiteTopics.map(id => library.taxonomy.topics[id].name) : null) : null;
        case 'keywords': return 'topics' in item ? (item.keywords.length ? item.keywords.map(id => library.taxonomy.keywords[id].name) : null) : null;
        case 'subject': return 'subject' in item ? item.subject : null;
        case 'tier': return 'tier' in item ? item.tier : null;
        case 'progress': return 'progress' in item ? item.progress : null;
        case 'status': return item.status;
        case 'practice': return counts.get(item.id) ?? 0;
        case 'notes': return 'notes' in item ? item.notes || null : null;
        case 'description': return 'description' in item ? item.description || null : null;
        case 'resource':
          if (!('resourceId' in item)) return null;
          return item.resourceId ? resources.get(item.resourceId)!.title : 'Independent';
        case 'words': return 'content' in item ? wordCount(item.content) : null;
        case 'content': return 'content' in item ? item.content || null : null;
        case 'createdAt': return item.createdAt;
        case 'updatedAt': return item.updatedAt;
        case 'url': return item.url || null;
        default: throw new Error(`Unknown collection column: ${key}`);
      }
    },
    compare: (a, b, key) => {
      if (key === 'createdAt' || key === 'updatedAt') return Date.parse(a[key]) - Date.parse(b[key]);
      if (key === 'status') {
        const ranks: Record<string, number> = { prerequisites: -1, planned: 0, learning: 1, completed: 2, draft: 0, finished: 1 };
        return ranks[a.status] - ranks[b.status];
      }
      return undefined;
    },
    matchesChoice: (item, key, choice) => {
      if (key === 'resource' && 'resourceId' in item) return (item.resourceId ?? 'independent') === choice;
      if (!('topics' in item)) return undefined;
      const derived = derivedById.get(item.id)!;
      switch (key) {
        case 'domains': return derived.domains.includes(choice);
        case 'fields': return derived.fields.includes(choice);
        case 'subfields': return derived.subfields.includes(choice);
        case 'topics': return item.topics.includes(choice);
        case 'prerequisiteTopics': return item.prerequisiteTopics.includes(choice);
        case 'keywords': return item.keywords.includes(choice);
        default: return undefined;
      }
    },
  };
}

export function renderCollectionCell(
  item: LearningItem,
  column: TableColumn,
  model: TableModel<LearningItem>,
  library: Library,
  onPractice: (resourceId: string) => void,
  onResource: (id: string) => void,
): ReactNode {
  switch (column.key) {
    case 'title': {
      let byline = '';
      if ('content' in item) {
        const words = wordCount(item.content);
        const emptyByline = item.url ? 'Linked work' : 'Draft';
        byline = words ? `${words.toLocaleString()} words` : emptyByline;
      }
      const primaryDomainId = 'topics' in item ? deriveResourceTaxonomy(item, library.taxonomy).domains[0] : undefined;
      return <>
        <ResourceMark format={item.format} domainId={primaryDomainId} />
        <span className="item-identity"><span>{item.title}</span>{byline && <small>{byline}</small>}</span>
      </>;
    }
    case 'format': return <span className="format-label">{item.format}</span>;
    case 'domains':
    case 'fields':
    case 'subfields':
    case 'topics':
    case 'prerequisiteTopics':
    case 'keywords': {
      const value = model.value(item, column.key);
      return Array.isArray(value) && value.length ? <TagList label={column.title} values={value} /> : <span className="muted">—</span>;
    }
    case 'tier': return 'tier' in item ? <span className="tier-label">{resourceTiers[item.tier - 1].numeral}</span> : null;
    case 'status': return <Status value={item.status} />;
    case 'progress': {
      if (!('progress' in item)) return null;
      if (item.status === 'prerequisites') return <Status value={item.status} />;
      if (item.status === 'planned') return <span className="not-started">Not started</span>;
      return <div className={`table-progress ${item.status === 'completed' ? 'complete' : ''}`}>
        <div><Status value={item.status} /><span className="mono">{item.progress}%</span></div>
        <progress aria-label={`${item.title} progress`} value={item.progress} max={100} />
      </div>;
    }
    case 'practice': {
      const count = model.value(item, column.key);
      if (!count) return <span className="muted">0</span>;
      return <button type="button" className="practice-count" aria-label={`View practice for ${item.title}`} onClick={() => onPractice(item.id)}>
        <NotebookPen size={14} aria-hidden="true" />{count}
      </button>;
    }
    case 'resource': {
      const resourceId = 'resourceId' in item ? item.resourceId : null;
      if (!resourceId) return <span className="muted">Independent</span>;
      return <button type="button" className="table-resource-link" onClick={() => onResource(resourceId)}>{model.value(item, column.key)}</button>;
    }
    case 'createdAt':
    case 'updatedAt': {
      const value = item[column.key];
      const date = new Date(value);
      return <time dateTime={value} title={date.toLocaleString()}>{date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</time>;
    }
    case 'url': {
      const url = safeUrl(item.url);
      if (!url) return <span className="muted">—</span>;
      return <a className="table-website" href={url} target="_blank" rel="noopener noreferrer">{sourceHost(item.url)}<ArrowUpRight size={13} aria-hidden="true" /></a>;
    }
    default: {
      const value = model.value(item, column.key);
      return value === '' || value === null ? <span className="muted">—</span> : String(value);
    }
  }
}
