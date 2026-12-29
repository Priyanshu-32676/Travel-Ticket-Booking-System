import { supabase } from '../lib/supabase';

export async function getAvailableRideColleges() {
  const { data, error } = await supabase.rpc('get_available_ride_colleges');
  return { data: data ?? [], error: error?.message ?? null };
}

export async function submitCollegeVerification({ collegeId, studentIdNumber, collegeEmail = null, docPath = null }) {
  const { data, error } = await supabase.rpc('submit_college_verification', {
    p_college_id: collegeId,
    p_student_id: studentIdNumber,
    p_college_email: collegeEmail,
    p_doc_path: docPath,
  });
  return { data, error: error?.message ?? null };
}
