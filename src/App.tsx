import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, CircleHelp, Github, Library, Moon, NotebookPen, Search, Sun, Swords, X } from 'lucide-react';
import { deriveResourceTaxonomy, practiceFormats, resourceFormats, resourceTiers, topicLineage } from './model';
import type { Library as LibraryData } from './model';
import { loadLibrary } from './library';
import { Select } from './components/ui';
import { PracticeDetails, ResourceDetails } from './components/Details';
import { CollectionInfo } from './components/CollectionInfo';
import { ArenaView } from './components/ArenaView';
import { Commands, KeyboardShortcuts } from './components/Commands';
import type { Command, CommandMode } from './components/Commands';
import { CollectionTable } from './components/CollectionTable';
import {
  collectionModel, defaultPracticeColumns, defaultResourceColumns, practiceColumns,
  renderCollectionCell, resourceColumnDefinitions, resourceColumns,
} from './collections';
import type { CollectionPage, LearningItem } from './collections';
import { createTableView } from './table';
import type { ColumnFilter, TableView } from './table';
import type { TableViewUpdate } from './components/CollectionTable';

type Filters = {
  search: string;
  status: string;
  domain: string;
  field: string;
  subfield: string;
  topic: string;
  keyword: string;
  subject: string;
  format: string;
  tier: string;
  resource: string;
};
type Modal = { type: 'resource' | 'practice'; id: string } | { type: 'info' | 'shortcuts' } | { type: 'commands'; mode: CommandMode } | null;
type Theme = 'dark' | 'light';
const repositoryUrl = 'https://github.com/klever-lab/klever-academy';
const emptyFilters = (): Filters => ({
  search: '',
  status: 'all',
  domain: 'all',
  field: 'all',
  subfield: 'all',
  topic: 'all',
  keyword: 'all',
  subject: 'all',
  format: 'all',
  tier: 'all',
  resource: 'all',
});
type Page = CollectionPage | 'arena';
const currentPage = (): Page =>
  window.location.hash.startsWith('#/arena')
    ? 'arena'
    : window.location.hash.startsWith('#/practice')
      ? 'practice'
      : 'resources';

const quickToColumnKey: Partial<Record<keyof Filters, string>> = {
  domain: 'domains',
  field: 'fields',
  subfield: 'subfields',
  topic: 'topics',
  keyword: 'keywords',
};
const columnToQuickKey: Record<string, keyof Filters> = {
  domains: 'domain',
  fields: 'field',
  subfields: 'subfield',
  topics: 'topic',
  keywords: 'keyword',
  status: 'status',
  subject: 'subject',
  format: 'format',
  tier: 'tier',
  resource: 'resource',
};

export default function App() {
  const [library, setLibrary] = useState<LibraryData | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    loadLibrary().then(data => { if (active) setLibrary(data); }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : String(reason));
    });
    return () => { active = false; };
  }, []);
  if (!library) return <div className="app-shell">
    <main id="main-content" className="resources-page" tabIndex={-1}>
      <div className="empty-state">
        <h1>{error ? 'Library unavailable' : 'KLEVER Academy'}</h1>
        <p role={error ? 'alert' : 'status'}>{error || 'Loading the published catalog…'}</p>
      </div>
    </main>
  </div>;
  return <Academy library={library} />;
}

function Academy({ library }: { library: LibraryData }) {
  const [page, setPage] = useState<Page>(currentPage);
  const collectionPage: CollectionPage = page === 'practice' ? 'practice' : 'resources';
  const [allFilters, setAllFilters] = useState<Record<CollectionPage, Filters>>(() => ({ resources: emptyFilters(), practice: emptyFilters() }));
  const [modal, setModal] = useState<Modal>(null);
  const [theme, setTheme] = useState<Theme>(() => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  const manualTheme = useRef(false);
  const [tableViews, setTableViews] = useState<Record<CollectionPage, TableView>>(() => ({
    resources: createTableView(resourceColumns, defaultResourceColumns),
    practice: createTableView(practiceColumns, defaultPracticeColumns),
  }));
  const model = useMemo(() => collectionModel(library), [library]);
  const resourceDefinition = useMemo(() => resourceColumnDefinitions(library), [library]);
  const practiceDefinition = useMemo(() => practiceColumns.map(column => column.key === 'resource' ? { ...column, choices: [{ value: 'independent', label: 'Independent' }, ...library.resources.map(resource => ({ value: resource.id, label: resource.title }))] } : column), [library]);
  const searchRef = useRef<HTMLInputElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const filters = allFilters[collectionPage];
  const isResources = page === 'resources';
  const isArena = page === 'arena';
  const updateFilters = (patch: Partial<Filters>) => {
    setAllFilters(current => ({ ...current, [collectionPage]: { ...current[collectionPage], ...patch } }));
    setTableViews(current => {
      const columnFilters = { ...current[collectionPage].filters };
      for (const key of Object.keys(patch) as (keyof Filters)[]) {
        if (key === 'search') continue;
        delete columnFilters[(isResources && quickToColumnKey[key]) || key];
      }
      return { ...current, [collectionPage]: { ...current[collectionPage], filters: columnFilters } };
    });
  };
  const clearFilters = () => {
    setAllFilters(current => ({ ...current, [collectionPage]: emptyFilters() }));
    setTableViews(current => ({ ...current, [collectionPage]: { ...current[collectionPage], filters: {} } }));
  };
  const updateTable = (update: TableViewUpdate) => setTableViews(current => ({ ...current, [collectionPage]: update(current[collectionPage]) }));
  const updateColumnFilter = (key: string, filter?: ColumnFilter) => {
    setTableViews(current => {
      const next = { ...current[collectionPage].filters };
      if (filter) next[key] = filter; else delete next[key];
      return { ...current, [collectionPage]: { ...current[collectionPage], filters: next } };
    });
    const quickKey = columnToQuickKey[key];
    if (quickKey) setAllFilters(current => ({ ...current, [collectionPage]: { ...current[collectionPage], [quickKey]: 'all' } }));
  };
  const toggleTheme = () => {
    manualTheme.current = true;
    setTheme(current => current === 'dark' ? 'light' : 'dark');
  };

  useEffect(() => {
    const sync = () => { setPage(currentPage()); setModal(null); };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-color-scheme: dark)');
    const follow = () => { if (!manualTheme.current) setTheme(preference.matches ? 'dark' : 'light'); };
    preference.addEventListener('change', follow);
    follow();
    return () => preference.removeEventListener('change', follow);
  }, []);
  useEffect(() => {
    document.title = `KLEVER Academy · ${isArena ? 'Argument Arena' : isResources ? 'Resources' : 'Practice'}`;
  }, [isArena, isResources]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#080b0d' : '#ecefec');
  }, [theme]);
  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      const inCommands = modal?.type === 'commands';
      const hasOpenDialog = Boolean(modal || document.querySelector('dialog[open]'));
      if (event.defaultPrevented || event.isComposing || (hasOpenDialog && !inCommands)) return;
      if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') || (event.ctrlKey && event.code === 'Space')) {
        event.preventDefault(); setModal({ type: 'commands', mode: 'commands' }); return;
      }
      if (!inCommands && event.target instanceof HTMLElement && (event.target.isContentEditable || Boolean(event.target.closest('input, textarea, select, [contenteditable]')))) return;
      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        if (!event.shiftKey && event.code === 'KeyJ') { event.preventDefault(); setModal({ type: 'commands', mode: 'pages' }); }
        else if (!event.shiftKey && (event.code === 'Digit1' || event.code === 'Digit2' || event.code === 'Digit3')) {
          event.preventDefault(); setModal(null);
          window.location.hash = event.code === 'Digit1' ? '/resources' : event.code === 'Digit2' ? '/practice' : '/arena';
        } else if (event.shiftKey && event.code === 'KeyT') { event.preventDefault(); setModal(null); toggleTheme(); }
        else if (!event.shiftKey && event.code === 'Slash') { event.preventDefault(); setModal({ type: 'shortcuts' }); }
      } else if (!hasOpenDialog && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (event.key === '/') { event.preventDefault(); searchRef.current?.focus(); }
        else if (event.key === '?') { event.preventDefault(); setModal({ type: 'info' }); }
      }
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [modal]);

  const { taxonomy } = library;
  const taxonomyOptions = useMemo(() => {
    const usedDomains = new Set<string>();
    const usedFields = new Set<string>();
    const usedSubfields = new Set<string>();
    const usedTopics = new Set<string>();
    const usedKeywords = new Set<string>();
    for (const resource of library.resources) {
      const derived = deriveResourceTaxonomy(resource, taxonomy);
      derived.domains.forEach(id => usedDomains.add(id));
      derived.fields.forEach(id => usedFields.add(id));
      derived.subfields.forEach(id => usedSubfields.add(id));
      resource.topics.forEach(id => usedTopics.add(id));
      resource.keywords.forEach(id => usedKeywords.add(id));
    }
    const sortByLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' });
    return {
      domains: [...usedDomains].map(id => ({ value: id, label: taxonomy.domains[id].name })).sort(sortByLabel),
      fields: [...usedFields].map(id => ({ value: id, label: taxonomy.fields[id].name })).sort(sortByLabel),
      subfields: [...usedSubfields].map(id => ({ value: id, label: taxonomy.subfields[id].name })).sort(sortByLabel),
      topics: [...usedTopics].map(id => ({ value: id, label: taxonomy.topics[id].name })).sort(sortByLabel),
      keywords: [...usedKeywords].map(id => ({ value: id, label: taxonomy.keywords[id].name })).sort(sortByLabel),
    };
  }, [library.resources, taxonomy]);

  const fieldOptions = useMemo(() => taxonomyOptions.fields.filter(option =>
    filters.domain === 'all' || taxonomy.fields[option.value].domainId === filters.domain),
  [taxonomyOptions.fields, taxonomy, filters.domain]);

  const subfieldOptions = useMemo(() => taxonomyOptions.subfields.filter(option => {
    const subfield = taxonomy.subfields[option.value];
    const domainMatch = filters.domain === 'all' || taxonomy.fields[subfield.fieldId].domainId === filters.domain;
    const fieldMatch = filters.field === 'all' || subfield.fieldId === filters.field;
    return domainMatch && fieldMatch;
  }), [taxonomyOptions.subfields, taxonomy, filters.domain, filters.field]);

  const topicOptions = useMemo(() => taxonomyOptions.topics.filter(option => {
    const lineage = topicLineage(option.value, taxonomy);
    const domainMatch = filters.domain === 'all' || lineage.domainId === filters.domain;
    const fieldMatch = filters.field === 'all' || lineage.fieldId === filters.field;
    const subfieldMatch = filters.subfield === 'all' || lineage.subfieldId === filters.subfield;
    return domainMatch && fieldMatch && subfieldMatch;
  }), [taxonomyOptions.topics, taxonomy, filters.domain, filters.field, filters.subfield]);

  const selectDomain = (domain: string) => {
    const patch: Partial<Filters> = { domain };
    if (domain !== 'all') {
      if (filters.field !== 'all' && taxonomy.fields[filters.field]?.domainId !== domain) patch.field = 'all';
      if (filters.subfield !== 'all' && taxonomy.fields[taxonomy.subfields[filters.subfield]?.fieldId]?.domainId !== domain) patch.subfield = 'all';
      if (filters.topic !== 'all' && topicLineage(filters.topic, taxonomy).domainId !== domain) patch.topic = 'all';
    }
    updateFilters(patch);
  };

  const selectField = (field: string) => {
    const patch: Partial<Filters> = { field };
    if (field !== 'all') {
      if (filters.subfield !== 'all' && taxonomy.subfields[filters.subfield]?.fieldId !== field) patch.subfield = 'all';
      if (filters.topic !== 'all' && topicLineage(filters.topic, taxonomy).fieldId !== field) patch.topic = 'all';
    }
    updateFilters(patch);
  };

  const selectSubfield = (subfield: string) => {
    const patch: Partial<Filters> = { subfield };
    if (subfield !== 'all') {
      if (filters.topic !== 'all' && taxonomy.topics[filters.topic]?.subfieldId !== subfield) patch.topic = 'all';
    }
    updateFilters(patch);
  };

  const collection = isResources ? library.resources : library.practice;
  const practiceSubjects = [...new Set(library.practice.map(item => item.subject))].sort();
  const counts = Object.fromEntries(['all', 'prerequisites', 'planned', 'learning', 'completed', 'draft', 'finished'].map(status => [status, status === 'all' ? collection.length : collection.filter(item => item.status === status).length]));
  const resourceById = useMemo(() => new Map(library.resources.map(resource => [resource.id, resource])), [library.resources]);
  const query = filters.search.trim().toLocaleLowerCase();
  const candidates = collection.filter(item => {
    if ('topics' in item) {
      const derived = deriveResourceTaxonomy(item, taxonomy);
      const lineages = item.topics.map(id => topicLineage(id, taxonomy));
      const searchable = [
        item.title,
        item.creator,
        item.format,
        item.notes,
        item.description,
        ...item.topics,
        ...item.keywords,
        ...derived.domains,
        ...derived.fields,
        ...derived.subfields,
        ...lineages.flatMap(lineage => [lineage.domainName, lineage.fieldName, lineage.subfieldName, lineage.topicName]),
        ...item.keywords.map(id => taxonomy.keywords[id].name),
      ].join(' ').toLocaleLowerCase();
      return searchable.includes(query) &&
        (filters.status === 'all' || item.status === filters.status) &&
        (filters.domain === 'all' || derived.domains.includes(filters.domain)) &&
        (filters.field === 'all' || derived.fields.includes(filters.field)) &&
        (filters.subfield === 'all' || derived.subfields.includes(filters.subfield)) &&
        (filters.topic === 'all' || item.topics.includes(filters.topic)) &&
        (filters.keyword === 'all' || item.keywords.includes(filters.keyword)) &&
        (filters.format === 'all' || item.format === filters.format) &&
        (filters.tier === 'all' || item.tier === Number(filters.tier));
    }
    const related = item.resourceId ? resourceById.get(item.resourceId)?.title ?? '' : '';
    const searchable = [item.title, item.subject, item.format, related, item.content].join(' ').toLocaleLowerCase();
    return searchable.includes(query) &&
      (filters.status === 'all' || item.status === filters.status) &&
      (filters.subject === 'all' || item.subject === filters.subject) &&
      (filters.format === 'all' || item.format === filters.format) &&
      (filters.resource === 'all' || (filters.resource === 'independent' ? !item.resourceId : item.resourceId === filters.resource));
  });
  const quickKeys: (keyof Filters)[] = isResources
    ? ['domain', 'field', 'subfield', 'topic', 'keyword', 'format', 'tier']
    : ['subject', 'format', 'resource'];
  const quickFilterCount = quickKeys.filter(key => filters[key] !== 'all').length;
  const hasFilters = filters.search !== '' || filters.status !== 'all' || quickFilterCount > 0;
  const selectedResource = modal && 'id' in modal ? resourceById.get(modal.id) : undefined;
  const selectedPractice = modal && 'id' in modal ? library.practice.find(item => item.id === modal.id) : undefined;
  const statuses = isResources ? [['all', 'All resources'], ['learning', 'In progress'], ['planned', 'To learn'], ['prerequisites', 'Prerequisites needed'], ['completed', 'Completed']] : [['all', 'All practice'], ['draft', 'Drafts'], ['finished', 'Finished']];
  const commands: Command[] = [
    { label: 'Search this collection', keys: ['/'], run: () => searchRef.current?.focus() },
    { label: 'Help', keys: ['?'], run: () => setModal({ type: 'info' }) },
    { label: 'Toggle theme', keys: ['Alt', 'Shift', 'T'], run: toggleTheme },
    { label: 'Keyboard shortcuts', keys: ['Alt', '/'], run: () => setModal({ type: 'shortcuts' }) },
  ];
  const destinations: Command[] = [
    { label: 'Resources', keys: ['Alt', '1'], run: () => { window.location.hash = '/resources'; } },
    { label: 'Practice', keys: ['Alt', '2'], run: () => { window.location.hash = '/practice'; } },
    { label: 'Argument Arena', keys: ['Alt', '3'], run: () => { window.location.hash = '/arena'; } },
  ];

  function viewPractice(resourceId: string) {
    setAllFilters(current => ({ ...current, practice: { ...emptyFilters(), resource: resourceId } }));
    setTableViews(current => ({ ...current, practice: { ...current.practice, filters: {} } }));
    window.location.hash = '/practice'; setPage('practice'); setModal(null);
  }

  return <div className="app-shell">
    <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus(); }}>Skip to content</a>
    <header className="topbar">
      <a href="#/resources" className="brand" aria-label="KLEVER Academy home"><svg className="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M8 7v18M24 7 12 18m5-5 8 12" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" /></svg><span>KLEVER<span className="brand-secondary"> Academy</span></span></a>
      <nav aria-label="Main navigation" className="main-nav"><a href="#/resources" aria-current={isResources ? 'page' : undefined}><Library size={17} /><span>Resources</span></a><a href="#/practice" aria-current={page === 'practice' ? 'page' : undefined}><NotebookPen size={17} /><span>Practice</span>{library.practice.length > 0 && <span className="nav-count">{library.practice.length}</span>}</a><a href="#/arena" aria-current={isArena ? 'page' : undefined}><Swords size={17} /><span>Arena</span></a></nav>
      <div className="topbar-utilities"><button ref={launcherRef} type="button" className="search-launcher" title="Open search and commands" aria-label="Open search and commands" aria-keyshortcuts="Control+k Meta+k Control+Space" aria-haspopup="dialog" aria-expanded={modal?.type === 'commands'} onClick={() => setModal({ type: 'commands', mode: 'commands' })}><Search size={15} aria-hidden="true" focusable="false" /></button><button type="button" className="help-button" aria-keyshortcuts="?" aria-haspopup="dialog" aria-expanded={modal?.type === 'info'} onClick={() => setModal({ type: 'info' })}><CircleHelp size={16} aria-hidden="true" focusable="false" /><span>Help</span></button><button type="button" className="icon-button theme-toggle" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={() => toggleTheme()}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button><span className="utility-divider" /><a className="source-button" aria-label="View source" href={repositoryUrl} target="_blank" rel="noopener noreferrer"><Github size={16} /><span>View source</span><ArrowUpRight size={13} /></a></div>
    </header>
    <main id="main-content" className={`${page}-page`} tabIndex={-1}>
      <h1 className="sr-only">{isArena ? 'Argument Arena' : isResources ? 'Learning resources' : 'Practice'}</h1>
      {isArena ? <ArenaView /> : <>
      <div className="collection-navigation">
        <div className="collection-tabs" role="group" aria-label={isResources ? 'Resource status filters' : 'Practice status filters'}>{statuses.map(([key, label]) => <button key={key} type="button" aria-pressed={filters.status === key} className={filters.status === key ? 'active' : ''} onClick={() => updateFilters({ status: key })}>{label}<span>{counts[key]}</span></button>)}</div>
      </div>
      <CollectionTable<LearningItem> key={collectionPage} label={isResources ? 'Resources' : 'Practice'} columns={isResources ? resourceDefinition : practiceDefinition} defaults={isResources ? defaultResourceColumns : defaultPracticeColumns} rows={candidates} allRows={collection} model={model} rowLabel={item => item.title} view={tableViews[collectionPage]} onViewChange={updateTable} onColumnFilter={updateColumnFilter} onResetFilters={clearFilters} hasFilters={hasFilters}
        onOpen={item => setModal({ type: 'creator' in item ? 'resource' : 'practice', id: item.id })}
        renderCell={(item, column) => renderCollectionCell(item, column, model, library, viewPractice, id => setModal({ type: 'resource', id }))}
        emptyTitle={isResources ? 'No resources published yet' : 'No practice published yet'} emptyDescription={isResources ? 'Books, playlists, and courses will appear here.' : 'Published essays, videos, and projects will appear here.'}
        toolbar={
          <div className="search-field"><Search size={16} aria-hidden="true" /><input ref={searchRef} type="search" aria-label={isResources ? 'Search resources' : 'Search practice'} placeholder={isResources ? 'Search resources…' : 'Search published work…'} value={filters.search} onChange={event => updateFilters({ search: event.target.value })} />{filters.search && <button type="button" className="clear-search" aria-label="Clear search" onClick={() => { updateFilters({ search: '' }); searchRef.current?.focus(); }}><X size={13} aria-hidden="true" /></button>}</div>
        }
        quickFilterCount={quickFilterCount}
        quickFilters={showAll => <>
          {isResources && (showAll || filters.domain !== 'all') && <label>Domain<Select label="Filter by domain" value={filters.domain} onChange={selectDomain} options={[{ value: 'all', label: 'All domains' }, ...taxonomyOptions.domains]} /></label>}
          {isResources && (showAll || filters.field !== 'all') && <label>Field<Select label="Filter by field" value={filters.field} onChange={selectField} options={[{ value: 'all', label: 'All fields' }, ...fieldOptions]} /></label>}
          {isResources && (showAll || filters.subfield !== 'all') && <label>Subfield<Select label="Filter by subfield" value={filters.subfield} onChange={selectSubfield} options={[{ value: 'all', label: 'All subfields' }, ...subfieldOptions]} /></label>}
          {isResources && (showAll || filters.topic !== 'all') && <label>Topic<Select label="Filter by topic" value={filters.topic} onChange={topic => updateFilters({ topic })} options={[{ value: 'all', label: 'All topics' }, ...topicOptions]} /></label>}
          {isResources && (showAll || filters.keyword !== 'all') && <label>Keyword<Select label="Filter by keyword" value={filters.keyword} onChange={keyword => updateFilters({ keyword })} options={[{ value: 'all', label: 'All keywords' }, ...taxonomyOptions.keywords]} /></label>}
          {!isResources && (showAll || filters.subject !== 'all') && <label>Subject<Select label="Filter by subject" value={filters.subject} onChange={subject => updateFilters({ subject })} options={[{ value: 'all', label: 'All subjects' }, ...practiceSubjects.map(value => ({ value, label: value }))]} /></label>}
          {(showAll || filters.format !== 'all') && <label>Format<Select label="Filter by format" value={filters.format} onChange={format => updateFilters({ format })} options={[{ value: 'all', label: 'All formats' }, ...(isResources ? resourceFormats : practiceFormats).map(value => ({ value, label: value }))]} /></label>}
          {isResources && (showAll || filters.tier !== 'all') && <label>Tier<Select label="Filter by tier" value={filters.tier} onChange={tier => updateFilters({ tier })} options={[{ value: 'all', label: 'All tiers' }, ...resourceTiers.map(tier => ({ value: String(tier.value), label: `Tier ${tier.numeral}` }))]} /></label>}
          {!isResources && library.practice.length > 0 && (showAll || filters.resource !== 'all') && <label>Related resource<Select label="Filter by resource" value={filters.resource} onChange={resource => updateFilters({ resource })} className="resource-filter" options={[{ value: 'all', label: 'All resources' }, { value: 'independent', label: 'Independent practice' }, ...library.resources.map(resource => ({ value: resource.id, label: resource.title }))]} /></label>}
        </>}
        notice={filters.resource !== 'all' && !isResources && <div className="active-filter"><span>Related to <strong>{filters.resource === 'independent' ? 'Independent practice' : resourceById.get(filters.resource)?.title}</strong></span><button type="button" className="icon-button" aria-label="Clear resource filter" onClick={() => updateFilters({ resource: 'all' })}><X size={14} /></button></div>} />
      </>}
    </main>
    {modal?.type === 'commands' && <Commands key={modal.mode} commands={commands} destinations={destinations} initialMode={modal.mode} onClose={() => setModal(null)} returnFocus={launcherRef.current} />}
    {modal?.type === 'shortcuts' && <KeyboardShortcuts onClose={() => setModal(null)} returnFocus={launcherRef.current} />}
    {modal?.type === 'info' && <CollectionInfo collection={page} onClose={() => setModal(null)} />}
    {modal?.type === 'resource' && selectedResource && <ResourceDetails key={selectedResource.id} resource={selectedResource} resources={library.resources} taxonomy={taxonomy} disciplines={library.disciplines} practice={library.practice.filter(item => item.resourceId === selectedResource.id)} onPractice={id => setModal({ type: 'practice', id })} onClose={() => setModal(null)} />}
    {modal?.type === 'practice' && selectedPractice && <PracticeDetails key={selectedPractice.id} practice={selectedPractice} resource={selectedPractice.resourceId ? resourceById.get(selectedPractice.resourceId) : undefined} onResource={() => selectedPractice.resourceId && setModal({ type: 'resource', id: selectedPractice.resourceId })} onClose={() => setModal(null)} />}
  </div>;
}
