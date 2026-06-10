import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchSections, saveSection, createSection, deleteSection, reorderSections, cloneSection } from '../api';
import { queryKeys } from '@/features/shared/query/queryKeys';
import type { LandingSectionRow, SectionPage } from '../types';

export function useSections(page: SectionPage) {
  return useQuery({
    queryKey: queryKeys.landing.sections(page),
    queryFn: () => fetchSections(page),
  });
}

export function useSaveSection(page: SectionPage) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Partial<Pick<LandingSectionRow, 'content' | 'is_published' | 'page' | 'sort_order' | 'custom_css' | 'publish_at' | 'translations' | 'animation' | 'animation_delay' | 'password_hash'>> }) =>
      saveSection(id, updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.landing.sections(page) });
    },
  });
}

export function useCreateSection(page: SectionPage) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (section: Pick<LandingSectionRow, 'page' | 'section_type' | 'sort_order' | 'content'>) =>
      createSection(section),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.landing.sections(page) });
    },
  });
}

export function useDeleteSection(page: SectionPage) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteSection(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.landing.sections(page) });
    },
  });
}

export function useReorderSections(page: SectionPage) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (orderedIds: string[]) => reorderSections(page, orderedIds),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.landing.sections(page) });
    },
  });
}

export function useCloneSection(page: SectionPage) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => cloneSection(id, page),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.landing.sections(page) });
    },
  });
}
