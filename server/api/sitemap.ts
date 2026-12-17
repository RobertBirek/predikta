import type { ServerResponse } from "node:http";
import { createClient } from "@supabase/supabase-js";
import { RuntimeConfigStore } from "../bootstrap/runtime-config-store";
import { serverSupabaseUrl } from "../bootstrap/supabase-url";

type Post = { slug: string; updated_at: string | null };
export function sitemapXml(base: string, posts: Post[]) {
  const url = new URL(base);
  if (!["https:", "http:"].includes(url.protocol)) throw new Error("Niepoprawny adres aplikacji");
  const entries = ["/", "/funkcje", "/cennik", "/kontakt", "/blog"].map((path) => ({ path, date: "" }));
  for (const post of posts) {
    if (!post.slug || post.slug === "." || post.slug === "..") continue;
    const updated = Date.parse(post.updated_at ?? "");
    entries.push({
      path: "/blog/" + encodeURIComponent(post.slug),
      date: Number.isFinite(updated) ? new Date(updated).toISOString().slice(0, 10) : "",
    });
  }
  const lines = entries.map(({ path, date }) => {
    const loc = (url.origin + path).replace(/&/g, "&amp;").replace(/'/g, "&apos;");
    return `<url><loc>${loc}</loc>${date ? `<lastmod>${date}</lastmod>` : ""}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${lines.join("\n")}\n</urlset>`;
}

export async function serveSitemap(res: ServerResponse) {
  try {
    const config = await new RuntimeConfigStore().load();
    if (!config || !process.env.APP_BASE_URL) throw new Error("Brak konfiguracji");
    const client = createClient(serverSupabaseUrl(config), config.anon_key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const posts: Post[] = [];
    for (let page = 0; page < 100; page++) {
      const { data, error } = await client
        .from("blog_posts")
        .select("slug,updated_at")
        .eq("is_published", true)
        .order("slug")
        .range(page * 500, page * 500 + 499);
      if (error) throw error;
      posts.push(...data);
      if (data.length < 500) break;
    }
    if (posts.length > 49995) throw new Error("Przekroczony limit adresów");
    const xml = sitemapXml(process.env.APP_BASE_URL, posts);
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.end(xml);
  } catch {
    res.statusCode = 503;
    res.end("Mapa witryny jest chwilowo niedostępna.");
  }
}
