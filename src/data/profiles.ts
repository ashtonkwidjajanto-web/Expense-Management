import { supabase } from '@/lib/supabase';
import type { Profile } from '@/types';
import { invokeFunction } from './functions';

export async function getProfile(id: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

/** Admins see everyone; members see only themselves (RLS). */
export async function listProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase.from('profiles').select('*').order('full_name');
  if (error) throw error;
  return data as Profile[];
}

export async function updateOwnName(id: string, fullName: string): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .update({ full_name: fullName.trim() })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return data as Profile;
}

export async function inviteUser(email: string, fullName: string): Promise<void> {
  await invokeFunction('invite-user', { email, fullName });
}
