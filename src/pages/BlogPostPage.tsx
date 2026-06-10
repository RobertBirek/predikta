import { useParams, Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SeoHead } from '@/features/seo/SeoHead';
import { LoadingState } from '@/features/shared/ui/states/LoadingState';
import { ArrowLeft, Calendar, User } from 'lucide-react';
import { useBlogPost, useBlogCategories } from '@/features/landing/hooks/useBlog';

export default function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>();
  const { data: post, isLoading } = useBlogPost(slug ?? '');
  const { data: categories } = useBlogCategories();
  const categoryMap = new Map((categories ?? []).map((c) => [c.id, c.name]));

  if (isLoading) {
    return <LoadingState title="Ładowanie wpisu" />;
  }

  if (!post) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Wpis nie znaleziony</h1>
        <p className="mt-2 text-muted-foreground">Taki wpis nie istnieje lub został usunięty.</p>
        <Button asChild className="mt-6">
          <Link to="/blog">Wróć do bloga</Link>
        </Button>
      </div>
    );
  }

  return (
    <article className="container mx-auto px-4 py-16">
      <SeoHead page="blog" title={`${post.title} — Blog`} description={post.excerpt} image={post.featured_image} />
      <div className="mb-8">
        <Button variant="ghost" asChild>
          <Link to="/blog" className="gap-2">
            <ArrowLeft className="h-4 w-4" /> Wróć do bloga
          </Link>
        </Button>
      </div>

      {post.featured_image && (
        <div className="mb-8 overflow-hidden rounded-lg">
          <img src={post.featured_image} alt={post.title} className="w-full max-h-96 object-cover" />
        </div>
      )}

      <div className="max-w-3xl mx-auto">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          {post.category_id && categoryMap.has(post.category_id) && (
            <Badge variant="secondary">{categoryMap.get(post.category_id)}</Badge>
          )}
          {post.published_at && (
            <span className="flex items-center gap-1 text-sm text-muted-foreground">
              <Calendar className="h-4 w-4" />
              {new Date(post.published_at).toLocaleDateString('pl-PL', {
                year: 'numeric', month: 'long', day: 'numeric',
              })}
            </span>
          )}
          {post.author && (
            <span className="flex items-center gap-1 text-sm text-muted-foreground">
              <User className="h-4 w-4" />
              {post.author}
            </span>
          )}
        </div>

        <h1 className="text-4xl font-bold tracking-tight mb-6">{post.title}</h1>
        {post.excerpt && <p className="text-lg text-muted-foreground mb-8">{post.excerpt}</p>}

        <div className="prose prose-gray dark:prose-invert max-w-none">
          {post.content.split('\n').map((line, i) => {
            if (line.startsWith('## ')) return <h2 key={i} className="text-2xl font-semibold mt-8 mb-4">{line.slice(3)}</h2>;
            if (line.startsWith('### ')) return <h3 key={i} className="text-xl font-semibold mt-6 mb-3">{line.slice(4)}</h3>;
            if (line.startsWith('**') && line.endsWith('**')) return <p key={i} className="font-semibold mt-4 mb-2">{line.slice(2, -2)}</p>;
            if (line.startsWith('- ')) return <li key={i} className="ml-4 list-disc">{line.slice(2)}</li>;
            if (!line.trim()) return <br key={i} />;
            return <p key={i} className="mb-4 leading-relaxed">{line}</p>;
          })}
        </div>
      </div>
    </article>
  );
}
