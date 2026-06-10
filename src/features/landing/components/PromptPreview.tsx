import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Check, Copy } from 'lucide-react';
import { notify } from '@/features/shared/helpers/messages';

type PromptPreviewProps = {
  prompt: string;
};

export default function PromptPreview({ prompt }: PromptPreviewProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      notify.success('Skopiowano prompt do schowka');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify.error('Nie udało się skopiować');
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Wygenerowany prompt</span>
        <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
          {copied ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}
          {copied ? 'Skopiowano!' : 'Kopiuj'}
        </Button>
      </div>
      <Textarea
        readOnly
        value={prompt}
        className="min-h-[300px] font-mono text-xs"
      />
    </div>
  );
}
