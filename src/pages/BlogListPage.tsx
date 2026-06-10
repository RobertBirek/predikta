import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Search } from 'lucide-react';
import { SeoHead } from '@/features/seo/SeoHead';
import { usePublishedPosts, useBlogCategories } from '@/features/landing/hooks/useBlog';

export default function BlogListPage() {
  const { data: posts, isLoading } = usePublishedPosts();
  const { data: categories } = useBlogCategories();
  const [search, setSearch] = useState('');
  const categoryMap = new Map((categories ?? []).map((c) => [c.id, c.name]));

  const filtered = (posts ?? []).filter((p) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return p.title.toLowerCase().includes(q) || p.excerpt.toLowerCase().includes(q) || p.content.toLowerCase().includes(q);
  });

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-16">
        <p className="text-muted-foreground">Ładowanie wpisów...</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-16">
      <SeoHead page="blog" />
      <div className="mb-10 text-center">
        <h1 className="text-4xl font-bold tracking-tight">Blog</h1>
        <p className="mt-4 text-lg text-muted-foreground">
          Najnowsze informacje, poradniki i aktualności
        </p>
      </div>

      <div className="relative mx-auto max-w-md mb-10">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Szukaj wpisów..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {filtered.length > 0 ? (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((post) => (
            <Link key={post.id} to={`/blog/${post.slug}`} className="group">
              <Card className="h-full transition-shadow hover:shadow-md">
                {post.featured_image && (
                  <div className="aspect-video overflow-hidden rounded-t-lg">
                    <img
                      src={post.featured_image}
                      alt={post.title}
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                  </div>
                )}
                <CardHeader>
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    {post.category_id && categoryMap.has(post.category_id) && (
                      <Badge variant="secondary">{categoryMap.get(post.category_id)}</Badge>
                    )}
                    {post.published_at && (
                      <span className="text-xs text-muted-foreground">
                        {new Date(post.published_at).toLocaleDateString('pl-PL')}
                      </span>
                    )}
                  </div>
                  <CardTitle className="text-xl group-hover:text-primary transition-colors">
                    {post.title}
                  </CardTitle>
                  {post.excerpt && (
                    <CardDescription className="line-clamp-3">
                      {post.excerpt}
                    </CardDescription>
                  )}
                </CardHeader>
                {post.author && (
                  <CardContent>
                    <p className="text-xs text-muted-foreground">Autor: {post.author}</p>
                  </CardContent>
                )}
              </Card>
            </Link>
          ))}
        </div>
      ) : (
        <div className="text-center py-16">
          <p className="text-muted-foreground">
            {search ? 'Brak wyników wyszukiwania.' : 'Brak opublikowanych wpisów.'}
          </p>
        </div>
      )}
    </div>
  );
}
