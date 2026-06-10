import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Edit, Trash2, Eye, EyeOff, Code, Copy, LayoutTemplate, Clock, BarChart3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { getSectionLabel } from '../registry';
import type { LandingSectionRow } from '../types';

type SectionCardProps = {
  section: LandingSectionRow;
  onEdit: () => void;
  onDelete: () => void;
  onTogglePublish: () => void;
  onCustomComponent: () => void;
  onClone: () => void;
  onApplyTemplate?: () => void;
  onVersionHistory?: () => void;
  onABTest?: () => void;
};

export default function SectionCard({ section, onEdit, onDelete, onTogglePublish, onCustomComponent, onClone, onApplyTemplate, onVersionHistory, onABTest }: SectionCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: section.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const hasCustomCode = !!section.component_code;

  return (
    <Card ref={setNodeRef} style={style} className={`flex items-center gap-3 p-3 ${isDragging ? 'shadow-lg' : ''}`}>
      <button type="button" className="cursor-grab text-muted-foreground hover:text-foreground touch-none" {...attributes} {...listeners}>
        <GripVertical className="h-5 w-5" />
      </button>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">
          {getSectionLabel(section.section_type)}
          {hasCustomCode && <span className="ml-2 text-xs text-primary">(własny kod)</span>}
        </p>
        <p className="text-xs text-muted-foreground">
          {section.section_type} · rząd {section.sort_order + 1}
        </p>
      </div>
      <div className="flex items-center gap-1">
        {onVersionHistory && (
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onVersionHistory} title="Historia wersji">
            <Clock className="h-4 w-4" />
          </Button>
        )}
        {onABTest && (
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onABTest} title="A/B Testing">
            <BarChart3 className="h-4 w-4" />
          </Button>
        )}
        {onApplyTemplate && (
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onApplyTemplate} title="Zastosuj szablon">
            <LayoutTemplate className="h-4 w-4" />
          </Button>
        )}
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onCustomComponent} title="Kod niestandardowy">
          <Code className="h-4 w-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onTogglePublish} title={section.is_published ? 'Ukryj' : 'Opublikuj'}>
          {section.is_published ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onClone} title="Duplikuj">
          <Copy className="h-4 w-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onEdit} title="Edytuj treść">
          <Edit className="h-4 w-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={onDelete} title="Usuń">
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </Card>
  );
}
