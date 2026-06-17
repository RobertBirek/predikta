import { useState, useEffect } from 'react';
import {
  Facebook,
  Twitter,
  Instagram,
  Linkedin,
  Youtube,
  Globe,
} from 'lucide-react';
import { fetchSocialMediaSettings, type SocialPlatforms } from '../apiSocialMedia';

type SocialLinksContent = {
  headline?: string;
  description?: string;
};

const PLATFORM_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  facebook: Facebook,
  twitter: Twitter,
  instagram: Instagram,
  linkedin: Linkedin,
  youtube: Youtube,
};

const PLATFORM_LABELS: Record<string, string> = {
  facebook: 'Facebook',
  twitter: 'X (Twitter)',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
};

export default function SocialLinksSection({
  content,
  className,
}: {
  content: Record<string, unknown>;
  className?: string;
}) {
  const c = content as unknown as SocialLinksContent;
  const [platforms, setPlatforms] = useState<SocialPlatforms>({});
  const [error, setError] = useState(false);

  useEffect(() => {
    fetchSocialMediaSettings()
      .then(setPlatforms)
      .catch(() => setError(true));
  }, []);

  const entries = Object.entries(platforms).filter(([, url]) => url);

  if (error || entries.length === 0) return null;

  return (
    <section className={`py-12 ${className ?? ''}`}>
      <div className="container mx-auto px-4 text-center">
        {c.headline && (
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{c.headline}</h2>
        )}
        {c.description && (
          <p className="mx-auto mt-2 max-w-2xl text-muted-foreground">{c.description}</p>
        )}
        <div className="mt-6 flex items-center justify-center gap-6">
          {entries.map(([platform, url]) => {
            const Icon = PLATFORM_ICONS[platform] ?? Globe;
            const label = PLATFORM_LABELS[platform] ?? platform;
            return (
              <a
                key={platform}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex h-12 w-12 items-center justify-center rounded-full border border-border transition-colors hover:bg-primary hover:text-primary-foreground"
                title={label}
              >
                <Icon className="h-5 w-5" />
                <span className="sr-only">{label}</span>
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
}
