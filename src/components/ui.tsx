import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { Book, BookOpen, Check, Code2, FileText, Globe, GraduationCap, Link2, NotebookPen, Video, X, Youtube } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { resourceTiers, type ResourceTier } from '../model';
export { Select } from './Select';

const formatIcons: Record<string, LucideIcon> = {
  Course: GraduationCap, Book, Textbook: BookOpen, Article: Globe,
  Essay: FileText, Video, Project: Code2, Notes: NotebookPen, Other: Link2,
};

const domainTones: Record<string, string> = {
  '1': 'green',  // Life Sciences
  '2': 'blue',   // Social Sciences
  '3': 'purple', // Physical Sciences
  '4': 'sand',   // Health Sciences
};

export function FormatIcon({ format, size = 18 }: { format: string; size?: number }) {
  if (format === 'YouTube playlist') return <svg width={size} height={size} viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 3h13a3 3 0 0 1 3 3v9" />
    <path d="M6 6h13a3 3 0 0 1 3 3v9" />
    <Youtube x={0} y={5} size={24} strokeWidth={1.6} aria-hidden="true" />
  </svg>;
  const Icon = formatIcons[format] ?? Link2;
  return <Icon size={size} strokeWidth={1.6} aria-hidden="true" />;
}

export function ResourceMark({ format, domainId, large = false }: { format: string; domainId?: string; large?: boolean }) {
  const tone = domainId ? (domainTones[domainId] ?? 'neutral') : 'neutral';
  return <span className={`resource-mark ${tone}${large ? ' large' : ''}`}><FormatIcon format={format} size={large ? 27 : 21} /></span>;
}

export function TagList({ label, values }: { label: string; values: string[] }) {
  return <ul className="subject-list" aria-label={label}>{values.map(value => <li key={value}>{value}</li>)}</ul>;
}

export function Status({ value }: { value: string }) {
  const text: Record<string, string> = { prerequisites: 'Prerequisites needed', planned: 'To learn', learning: 'In progress', completed: 'Completed', draft: 'Draft', finished: 'Finished' };
  return <span className={`status status-${value}`}>{value === 'completed' || value === 'finished' ? <Check size={13} /> : <span className="status-dot" />}{text[value] ?? value}</span>;
}

export function Tier({ value }: { value: ResourceTier }) {
  return <span className="tier-label">Tier {resourceTiers[value - 1].numeral}</span>;
}

export function Dialog({ title, onClose, children, drawer = false, className = '', returnFocus }: { title: string; onClose: () => void; children: ReactNode; drawer?: boolean; className?: string; returnFocus?: HTMLElement | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    const previous = returnFocus ?? document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={ref} className={`dialog${drawer ? ' drawer' : ''} ${className}`} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) { const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose(); } }}>
    <div className="dialog-header"><h2 id={titleId}>{title}</h2><button type="button" className="icon-button" aria-label="Close dialog" title="Close dialog" onClick={onClose}><X size={19} aria-hidden="true" focusable="false" /></button></div>
    {children}
  </dialog>;
}
