import { BookOpen, ChartNoAxesColumnIncreasing, ChevronDown, Library, SlidersHorizontal } from 'lucide-react';
import { Dialog, Status } from './ui';
import { completionTargets, resourceTiers } from '../model';

const editingGuideUrl = 'https://github.com/klever-lab/klever-academy/blob/main/docs/learning-data.md';
const publishingGuideUrl = 'https://github.com/klever-lab/klever-academy/blob/main/docs/publishing.md';

export function CollectionInfo({ collection, onClose }: { collection: 'resources' | 'practice' | 'arena'; onClose: () => void }) {
  const isResources = collection === 'resources';
  const isArena = collection === 'arena';
  return <Dialog title={isArena ? 'About Argument Arena' : isResources ? 'About learning resources' : 'About practice'} onClose={onClose} className={isResources ? 'resource-guide' : ''}>
    <div className="dialog-body collection-info">
      {isArena ? <>
        <p>Argument Arena is KLEVER Academy’s Discord debate and reasoning practice bot. This view displays live public standings and recent managed debates read directly from the in-cluster bot.</p>
        <h3>Privacy</h3>
        <p>Only public competitive standings, public managed-match summaries, and explicitly opted-in public profiles are shown. Private profile insights and private reasoning training remain Discord-only.</p>
      </> : isResources ? <div className="guide-columns">
        <div className="guide-overview">
          <section>
            <h3><Library aria-hidden="true" />Browsing</h3>
            <p>Browse status tabs, press <kbd>/</kbd> to search, or narrow the table with quick <strong>Filters</strong> and column filters. Select a title—or move with <kbd>↑</kbd>/<kbd>↓</kbd> and press <kbd>Enter</kbd> or <kbd>Space</kbd>—to open its detail panel with descriptions, bibliographic details, topic lineage, tier readiness, notes, and related practice.</p>
            <p>Quick <strong>Filters</strong> cover OpenAlex <strong>Domain</strong>, <strong>Field</strong>, <strong>Subfield</strong>, <strong>Topic</strong>, and <strong>Keyword</strong>, plus <strong>Format</strong> and Roman numeral <strong>Tier</strong> (I–V). Selecting a Domain, Field, or Subfield narrows deeper levels; Keywords browse independently across the catalog. Press <kbd>Alt+/</kbd> for all keyboard shortcuts.</p>
          </section>
          <section>
            <h3><BookOpen aria-hidden="true" />Learning progress</h3>
            <p>Progress and notes reflect Kian’s published updates.</p>
            <dl className="progress-legend">
              <div><dt><Status value="prerequisites" /></dt><dd>Still missing a tier requirement</dd></div>
              <div><dt><Status value="planned" /></dt><dd>Ready to start</dd></div>
              <div><dt><Status value="learning" /></dt><dd>Currently studying</dd></div>
              <div><dt><Status value="completed" /></dt><dd>Finished</dd></div>
            </dl>
          </section>
        </div>
        <section className="guide-tiers">
          <h3><ChartNoAxesColumnIncreasing aria-hidden="true" />Resource tiers</h3>
          <p>Tiers describe the intended audience and assumed knowledge, independently of learning progress.</p>
          <dl className="tier-legend">{resourceTiers.map(tier => <div key={tier.value}>
            <dt>Tier {tier.numeral}<span className="tier-scale" aria-hidden="true">{resourceTiers.map(step =>
              <i key={step.value} className={step.value <= tier.value ? 'filled' : ''} />)}</span></dt>
            <dd>{tier.description}</dd>
          </div>)}</dl>
        </section>
      </div> : <>
        <p>Kian’s own essays, videos, projects, and notes, created while learning.</p>
        <h3>Browsing</h3>
        <p>Browse status tabs, press <kbd>/</kbd> to search, or narrow by <strong>Subject</strong>, <strong>Format</strong>, and <strong>Related resource</strong> in quick <strong>Filters</strong> or column filters. Select a piece of work—or move with <kbd>↑</kbd>/<kbd>↓</kbd> and press <kbd>Enter</kbd> or <kbd>Space</kbd>—to open its detail panel and read it here or follow its published link. Press <kbd>Alt+/</kbd> for all keyboard shortcuts.</p>
        <h3>Related resources</h3>
        <p>Practice can be linked to the learning material it builds on, or marked Independent. Use the <strong>Related resource</strong> filter to explore related work when practice is available.</p>
      </>}
      {isResources && <section className="unlock-guide">
        <h3>Tier prerequisites</h3>
        <p>Count each completed resource once in its primary OpenAlex field. Each tier carries forward all earlier requirements.</p>
        <table><thead><tr><th>To start</th><th>Completions</th><th>Coverage</th></tr></thead>
          <tbody>{resourceTiers.map(tier => <tr key={tier.value}>
            <th scope="row">Tier {tier.numeral}</th>
            <td>{completionTargets.slice(0, tier.value - 1).map((n, i) => `${n} Tier ${resourceTiers[i].numeral}`).join(' + ') || 'None'}</td>
            <td>{[
              'Open immediately.',
              'Include a Tier I overview of the field.',
              'Cover two foundational areas with the Tier II resources.',
              'Cover four distinct foundational areas across Tiers II and III.',
              'All four Tier IV resources must cover the specific specialty of this Tier V resource.',
            ][tier.value - 1]}</td>
          </tr>)}</tbody>
        </table>
        <p>Open a resource to see its counts. Recording a completion updates readiness throughout the catalog.</p>
      </section>}
      {!isArena && (isResources ? <details className="guide-controls">
        <summary><SlidersHorizontal size={16} aria-hidden="true" />Table controls<ChevronDown size={16} aria-hidden="true" /></summary>
        <TableHelp />
      </details> : <><h3>Table controls</h3><TableHelp /></>)}
      {!isArena && <ReadOnlyGuide />}
      <p className="subsidiary-note">KLEVER Academy and <a href="https://github.com/klever-lab/argument-arena" target="_blank" rel="noopener noreferrer">Argument Arena</a> are subsidiaries of <a href="https://github.com/klever-lab" target="_blank" rel="noopener noreferrer">KLEVER</a>.</p>
    </div>
  </Dialog>;
}

function TableHelp() {
  return <div className="table-help">
    <p><strong>Columns.</strong> Use <strong>Columns</strong> to show, hide, or reset fields. Right-click a heading, touch and hold it, or focus it and press <kbd>Shift+F10</kbd> for column options. Drag a heading or use <strong>Move left</strong> and <strong>Move right</strong> to reorder. Resize a column by dragging its right edge or pressing <kbd>←</kbd>/<kbd>→</kbd> on its resize handle (<kbd>Home</kbd> resets width).</p>
    <p><strong>Sort and filter.</strong> Select a heading to cycle ascending, descending, and unsorted. Use column options (<kbd>Shift+F10</kbd>) to reorder sort priorities or set column filters (text, numeric comparisons, or include/exclude values). Active column filters stay editable as chips when a column is hidden.</p>
    <p><strong>Export CSV &amp; shortcuts.</strong> Use <strong>Export CSV</strong> to download all matching rows in the visible column order. Press <kbd>Alt+/</kbd> for keyboard shortcuts or <kbd>Ctrl+K</kbd> (<kbd>⌘K</kbd>) for commands.</p>
  </div>;
}

function ReadOnlyGuide() {
  return <section className="guide-readonly">
    <h3>Read-only portfolio &amp; updating</h3>
    <p>This public portfolio is read-only: visitor edits are disabled, and filters, table layout, and theme overrides reset when you reload the page.</p>
    <p>To update catalog entries or deploy changes, follow the <a href={editingGuideUrl} target="_blank" rel="noopener noreferrer">Catalog editing guide</a> and <a href={publishingGuideUrl} target="_blank" rel="noopener noreferrer">Publishing guide</a>.</p>
  </section>;
}
