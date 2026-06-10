import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/features/shared/query/queryKeys';
import {
  fetchBlogPosts,
  fetchPublishedPosts,
  fetchBlogPost,
  createBlogPost,
  updateBlogPost,
  deleteBlogPost,
  fetchBlogCategories,
  createBlogCategory,
  deleteBlogCategory,
} from '../apiBlog';
import type { BlogPostRow } from '../types';

export function useBlogPosts() {
  return useQuery({
    queryKey: queryKeys.blog.posts,
    queryFn: fetchBlogPosts,
  });
}

export function usePublishedPosts() {
  return useQuery({
    queryKey: [...queryKeys.blog.posts, 'published'],
    queryFn: fetchPublishedPosts,
  });
}

export function useBlogPost(slug: string) {
  return useQuery({
    queryKey: queryKeys.blog.post(slug),
    queryFn: () => fetchBlogPost(slug),
    enabled: !!slug,
  });
}

export function useCreateBlogPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createBlogPost,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.blog.posts });
    },
  });
}

export function useUpdateBlogPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, post }: { id: string; post: Partial<BlogPostRow> }) => updateBlogPost(id, post),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.blog.posts });
    },
  });
}

export function useDeleteBlogPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteBlogPost,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.blog.posts });
    },
  });
}

export function useBlogCategories() {
  return useQuery({
    queryKey: queryKeys.blog.categories,
    queryFn: fetchBlogCategories,
  });
}

export function useCreateBlogCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createBlogCategory,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.blog.categories });
    },
  });
}

export function useDeleteBlogCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteBlogCategory,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.blog.categories });
    },
  });
}
