/**
 * Unified File Loader
 * 
 * Loads project files from Supabase REST API instead of static JSON.
 * This module abstracts the data source so other parts of the app don't
 * need to know where files come from.
 */

import { supabase } from './supabase';

export interface ProjectFileEntry {
  id: string;
  project_id: string;
  file_path: string;
  content: string;
  size: number;
  metadata: unknown;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  page_id: string;
  mime_type: string;
  is_binary: boolean;
}

/**
 * Load project files from Supabase Files API
 * 
 * @param pageId - Optional page ID to fetch files for. If not provided, reads from localStorage
 * @returns Array of project files from the database
 * @throws Error if the fetch fails or if no page ID is available
 */
export async function loadProjectFiles(pageId?: string): Promise<ProjectFileEntry[]> {
  // Get page ID from parameter, localStorage, or use development default
  const targetPageId = pageId || 
                       localStorage.getItem('current_page_id')
  
  console.log(`[fileLoader] Loading files for page: ${targetPageId}`);

  try {
    if (!supabase) {
      throw new Error('Supabase client not initialized');
    }

    // Fetch files from the 'files' table in generator schema filtered by page_id
    const { data, error } = await supabase
      .schema('generator')
      .from('files')
      .select('*')
      .eq('page_id', targetPageId)
      .order('file_path', { ascending: true });

    if (error) {
      console.error('[fileLoader] Supabase error:', error);
      throw new Error(`Failed to fetch files from Supabase: ${error.message}`);
    }

    if (!data || !Array.isArray(data)) {
      console.warn('[fileLoader] Invalid response from Supabase');
      return [];
    }

    console.log(`[fileLoader] Loaded ${data.length} files from Supabase for page ${targetPageId}`);
    return data as ProjectFileEntry[];
  } catch (error) {
    console.error('[fileLoader] Error loading project files:', error);
    
    // Enhanced fallback strategy
    console.log('[fileLoader] Attempting fallback strategies...');
    
    // 1. Try localStorage backup first
    const backup = localStorage.getItem('project-code-backup');
    if (backup) {
      console.log('[fileLoader] Using cached files from localStorage as fallback');
      try {
        const parsedBackup = JSON.parse(backup);
        if (validateProjectFiles(parsedBackup)) {
          return parsedBackup;
        }
      } catch {
        console.error('[fileLoader] Failed to parse backup files');
      }
    }

    throw error;
  }
}



/**
 * Check if a given data structure looks like a valid ProjectFileEntry array
 */
export function validateProjectFiles(data: unknown): data is ProjectFileEntry[] {
  if (!Array.isArray(data)) return false;
  if (data.length === 0) return true; // Empty array is valid
  
  const firstItem = data[0];
  if (typeof firstItem !== 'object' || firstItem === null) return false;
  
  // Check for required fields
  return (
    'id' in firstItem &&
    'file_path' in firstItem &&
    'content' in firstItem &&
    'page_id' in firstItem
  );
}
