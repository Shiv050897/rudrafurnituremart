// One shared Supabase client for the admin portal's extra modules (publishable key only).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.0';
export const sb = createClient('https://txueuktoagvcidwdxjxe.supabase.co', 'sb_publishable_cgK84vg1sY7R1TOxGfsYjw_02uy6ulI', {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'rfm-auth-admin' },
});
