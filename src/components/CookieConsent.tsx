import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { fetchCookieSettings } from '@/features/cookies/api';

const STORAGE_KEY = 'cookie-consent';

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const [settings, setSettings] = useState<{ title: string; description: string; policy_link: string } | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'accepted') return;

    fetchCookieSettings().then((s) => {
      if (!s.enabled) return;
      setSettings(s);
      setVisible(true);
    }).catch(() => {});
  }, []);

  const accept = () => {
    localStorage.setItem(STORAGE_KEY, 'accepted');
    setVisible(false);
  };

  if (!visible || !settings) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[100] border-t bg-background/95 backdrop-blur p-4 shadow-lg">
      <div className="container mx-auto flex flex-col items-center gap-4 sm:flex-row sm:justify-between">
        <div className="text-center sm:text-left">
          <p className="text-sm font-medium">{settings.title}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {settings.description}{' '}
            <a href={settings.policy_link} className="underline hover:text-foreground">Dowiedz się więcej</a>
          </p>
        </div>
        <Button size="sm" onClick={accept}>Akceptuję</Button>
      </div>
    </div>
  );
}
