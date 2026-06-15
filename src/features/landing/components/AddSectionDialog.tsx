import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { sectionRegistry } from '../registry';
import { supabase } from '@/integrations/supabase/client';
import type { ReusableBlock } from '../types';

type TemplateRow = {
  id: string;
  name: string;
  description?: string;
  section_type: string;
  content: Record<string, unknown>;
  source_widgetlab_asset_id?: string | null;
  source_widgetlab_slug?: string | null;
};

type AddSectionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (type: string) => void;
  onSelectBlock?: (block: ReusableBlock) => void;
  onSelectTemplate?: (template: TemplateRow) => void;
};

export default function AddSectionDialog({ open, onOpenChange, onSelect, onSelectBlock, onSelectTemplate }: AddSectionDialogProps) {
  const [blocks, setBlocks] = useState<ReusableBlock[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [tab, setTab] = useState('types');

  useEffect(() => {
    if (!open) return;
    if (tab === 'blocks') {
      supabase.from('reusable_blocks').select('*').order('created_at', { ascending: false }).then(({ data }) => {
        if (data) setBlocks(data as ReusableBlock[]);
      });
    }
    if (tab === 'templates') {
      supabase.from('landing_section_templates').select('*').order('name').then(({ data }) => {
        if (data) setTemplates(data as TemplateRow[]);
      });
    }
  }, [open, tab]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Dodaj sekcję</DialogTitle>
          <DialogDescription>
            Wybierz typ sekcji lub blok wielokrotnego użytku.
          </DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="w-full">
            <TabsTrigger value="types" className="flex-1">Typy sekcji</TabsTrigger>
            <TabsTrigger value="templates" className="flex-1">Szablony</TabsTrigger>
            <TabsTrigger value="blocks" className="flex-1">Bloki</TabsTrigger>
          </TabsList>
          <TabsContent value="types" className="mt-2">
            <div className="grid gap-2 max-h-80 overflow-y-auto">
              {sectionRegistry.map((section) => (
                <Button
                  key={section.type}
                  type="button"
                  variant="outline"
                  className="justify-start h-auto py-3 px-4"
                  onClick={() => onSelect(section.type)}
                >
                  <div className="text-left">
                    <p className="font-medium">{section.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {Object.keys(section.schema).length} pól do edycji
                    </p>
                  </div>
                </Button>
              ))}
            </div>
          </TabsContent>
          <TabsContent value="templates" className="mt-2">
            <div className="grid gap-2 max-h-80 overflow-y-auto">
              {templates.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-8">Brak szablonów. Zaimportuj sekcję z Web Lab.</p>
              )}
              {templates.map((tpl) => (
                <Button
                  key={tpl.id}
                  type="button"
                  variant="outline"
                  className="justify-start h-auto py-3 px-4"
                  onClick={() => onSelectTemplate?.(tpl)}
                >
                  <div className="text-left">
                    <p className="font-medium">{tpl.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {tpl.section_type}
                      {tpl.source_widgetlab_slug && ` · z WidgetLab`}
                    </p>
                  </div>
                </Button>
              ))}
            </div>
          </TabsContent>
          <TabsContent value="blocks" className="mt-2">
            <div className="grid gap-2 max-h-80 overflow-y-auto">
              {blocks.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-8">Brak zapisanych bloków. Zapisz sekcję jako blok w edytorze.</p>
              )}
              {blocks.map((block) => (
                <Button
                  key={block.id}
                  type="button"
                  variant="outline"
                  className="justify-start h-auto py-3 px-4"
                  onClick={() => onSelectBlock?.(block)}
                >
                  <div className="text-left">
                    <p className="font-medium">{block.name}</p>
                    <p className="text-xs text-muted-foreground">{block.section_type}</p>
                  </div>
                </Button>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
