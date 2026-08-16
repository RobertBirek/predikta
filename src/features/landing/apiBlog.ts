import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { BlogPostRow, BlogCategoryRow } from "./types";

type BlogPostInsert = Database["public"]["Tables"]["blog_posts"]["Insert"];
type BlogPostUpdate = Database["public"]["Tables"]["blog_posts"]["Update"];

export async function fetchBlogPosts(): Promise<BlogPostRow[]> {
  const { data, error } = await supabase.from("blog_posts").select("*").order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as BlogPostRow[];
}

export async function fetchPublishedPosts(): Promise<BlogPostRow[]> {
  const { data, error } = await supabase
    .from("blog_posts")
    .select("*")
    .eq("is_published", true)
    .order("published_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as BlogPostRow[];
}

export async function fetchBlogPost(slug: string): Promise<BlogPostRow | null> {
  const { data, error } = await supabase.from("blog_posts").select("*").eq("slug", slug).single();

  if (error) return null;
  return data as unknown as BlogPostRow | null;
}

export async function createBlogPost(
  post: Pick<
    BlogPostRow,
    "slug" | "title" | "excerpt" | "content" | "featured_image" | "author" | "category_id" | "is_published"
  >,
): Promise<BlogPostRow> {
  const payload: BlogPostInsert = { ...post };
  if (post.is_published && !payload.published_at) {
    payload.published_at = new Date().toISOString();
  }

  const { data, error } = await supabase.from("blog_posts").insert(payload).select().single();

  if (error) throw error;
  return data as unknown as BlogPostRow;
}

export async function updateBlogPost(
  id: string,
  post: Partial<
    Pick<
      BlogPostRow,
      "slug" | "title" | "excerpt" | "content" | "featured_image" | "author" | "category_id" | "is_published"
    >
  >,
): Promise<void> {
  const payload: BlogPostUpdate = { ...post, updated_at: new Date().toISOString() };
  if (post.is_published) {
    const { data: existing } = await supabase.from("blog_posts").select("published_at").eq("id", id).single();
    if (!existing?.published_at) {
      payload.published_at = new Date().toISOString();
    }
  }

  const { error } = await supabase.from("blog_posts").update(payload).eq("id", id);
  if (error) throw error;
}

export async function deleteBlogPost(id: string): Promise<void> {
  const { error } = await supabase.from("blog_posts").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchBlogCategories(): Promise<BlogCategoryRow[]> {
  const { data, error } = await supabase.from("blog_categories").select("*").order("name");

  if (error) throw error;
  return data ?? [];
}

export async function createBlogCategory(cat: Pick<BlogCategoryRow, "name" | "slug">): Promise<BlogCategoryRow> {
  const { data, error } = await supabase.from("blog_categories").insert(cat).select().single();

  if (error) throw error;
  return data;
}

export async function deleteBlogCategory(id: string): Promise<void> {
  const { error } = await supabase.from("blog_categories").delete().eq("id", id);
  if (error) throw error;
}
