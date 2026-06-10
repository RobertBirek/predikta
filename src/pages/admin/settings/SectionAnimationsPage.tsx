import { PageHeader } from '@/features/shared/ui/PageHeader';
import { Card } from '@/components/ui/card';

const ANIMATIONS = [
  { value: 'fade-up', label: 'Fade In (od dołu)', desc: 'Element pojawia się przesuwając w górę z przezroczystością' },
  { value: 'fade-down', label: 'Fade In (od góry)', desc: 'Element pojawia się przesuwając w dół z przezroczystością' },
  { value: 'fade-left', label: 'Fade In (z lewej)', desc: 'Element pojawia się przesuwając z lewej z przezroczystością' },
  { value: 'fade-right', label: 'Fade In (z prawej)', desc: 'Element pojawia się przesuwając z prawej z przezroczystością' },
  { value: 'scale-up', label: 'Scale In (powiększenie)', desc: 'Element pojawia się od skali 0 do 100%' },
  { value: 'slide-up', label: 'Slide Up', desc: 'Element przesuwa się w górę bez zmiany przezroczystości' },
];

export default function SectionAnimationsPage() {
  return (
    <div>
      <PageHeader title="Animacje sekcji" description="Podgląd dostępnych animacji wejścia dla sekcji strony." />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {ANIMATIONS.map((anim) => (
          <Card key={anim.value} className="p-4">
            <div className={`h-24 rounded-lg bg-primary/10 flex items-center justify-center mb-3 animate-${anim.value}`} style={{ animationDuration: '1s' }}>
              <span className="text-2xl">✦</span>
            </div>
            <p className="font-medium text-sm">{anim.label}</p>
            <p className="text-xs text-muted-foreground mt-1">{anim.desc}</p>
            <code className="text-xs text-primary mt-2 block">.animate-{anim.value}</code>
          </Card>
        ))}
      </div>
    </div>
  );
}
