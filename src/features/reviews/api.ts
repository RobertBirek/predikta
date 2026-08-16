import { supabase } from "@/integrations/supabase/client";

export type ReviewRow = {
  id: string;
  user_id: string;
  rating: number;
  title: string;
  content: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
};

export async function fetchPublishedReviews(): Promise<ReviewRow[]> {
  const { data, error } = await supabase
    .from("reviews")
    .select("*")
    .eq("is_published", true)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as ReviewRow[];
}

export async function fetchAllReviews(): Promise<ReviewRow[]> {
  const { data, error } = await supabase.from("reviews").select("*").order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as ReviewRow[];
}

export async function fetchUserReview(userId: string): Promise<ReviewRow | null> {
  const { data, error } = await supabase.from("reviews").select("*").eq("user_id", userId).single();

  if (error && error.code === "PGRST116") return null;
  if (error) throw error;
  return data as ReviewRow | null;
}

export async function submitReview(review: {
  rating: number;
  title: string;
  content: string;
  user_id: string;
}): Promise<ReviewRow> {
  const { data, error } = await supabase.from("reviews").insert(review).select().single();
  if (error) throw error;
  return data as ReviewRow;
}

export async function toggleReviewPublished(id: string, isPublished: boolean): Promise<void> {
  const { error } = await supabase.from("reviews").update({ is_published: isPublished }).eq("id", id);
  if (error) throw error;
}

export async function deleteReview(id: string): Promise<void> {
  const { error } = await supabase.from("reviews").delete().eq("id", id);
  if (error) throw error;
}
