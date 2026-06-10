import { useState, useEffect } from 'react';
import { PageHeader } from '@/features/shared/ui/PageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { EmptyState } from '@/features/shared/ui/states/EmptyState';
import { supabase } from '@/integrations/supabase/client';
import { notify } from '@/features/shared/helpers/messages';
import { Trash2 } from 'lucide-react';
import type { ReusableBlock } from '@/features/landing/types';

export default function ReusableBlocksPage() {
  const [blocks, setBlocks] = useState<ReusableBlock[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase.from('reusable_blocks').select('*').order('created_at', { ascending: false });
    if (data) setBlocks(data as ReusableBlock[]);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const handleDelete = async (id: string) => {
    if (!window.confirm('Usunąć ten blok?')) return;
    await supabase.from('reusable_blocks').delete().eq('id', id);
    notify.success('Blok usunięty');
    load();
  };

  return (
    <div>
      <PageHeader title="Bloki wielokrotnego użytku" description="Zapisane bloki sekcji do ponownego wykorzystania." />
      {loading ? <LoadingState title="Ładowanie bloków..." /> : blocks.length === 0 ? (
        <EmptyState title="Brak bloków" description="Zapisz sekcję jako blok w edytorze sekcji." />
      ) : (
        <div className="grid gap-3">
          {blocks.map((block) => (
            <Card key={block.id} className="flex items-center justify-between p-4">
              <div>
                <p className="font-medium">{block.name}</p>
                <p className="text-xs text-muted-foreground">{block.section_type} · {Object.keys(block.content).length} pól</p>
              </div>
              <Button variant="ghost" size="icon" className="text-destructive" onClick={() => handleDelete(block.id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
