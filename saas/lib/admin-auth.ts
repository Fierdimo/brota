import { getAdmin } from "@/lib/admin";
import { createClient } from "@/lib/supabase/server";

export type AdminRole = "admin" | "superadmin";

export type AdminUser = {
  id: string;
  email: string;
  name: string | null;
  role: AdminRole;
};

// Check if the current user is an admin
export async function checkAdmin(): Promise<AdminUser | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await getAdmin()
    .from("admins")
    .select("*")
    .eq("id", user.id)
    .single();

  if (!data) return null;

  return {
    id: data.id,
    email: data.email,
    name: data.name,
    role: data.role,
  };
}

// Check if user is superadmin
export async function checkSuperAdmin(): Promise<AdminUser | null> {
  const admin = await checkAdmin();
  if (!admin || admin.role !== "superadmin") return null;
  return admin;
}

// Add a new admin (only callable by superadmin)
export async function addAdmin(email: string, role: AdminRole = "admin"): Promise<{ success: boolean; error?: string }> {
  // Find user by email in auth.users
  const { data: authUser, error: authError } = await (getAdmin().auth.admin as any).getUserByEmail(email);

  if (authError || !authUser?.user) {
    return { success: false, error: "Usuario no encontrado. El usuario debe haberse registrado primero." };
  }

  // Check if already admin
  const { data: existing } = await getAdmin()
    .from("admins")
    .select("id")
    .eq("id", authUser.user.id)
    .maybeSingle();

  if (existing) {
    return { success: false, error: "Este usuario ya es admin." };
  }

  // Add to admins table
  const { error } = await getAdmin()
    .from("admins")
    .insert({
      id: authUser.user.id,
      email: authUser.user.email!,
      name: authUser.user.user_metadata?.name || null,
      role,
    });

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
}

// Remove admin (only callable by superadmin)
export async function removeAdmin(adminId: string): Promise<{ success: boolean; error?: string }> {
  const { error } = await getAdmin()
    .from("admins")
    .delete()
    .eq("id", adminId);

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
}

// List all admins
export async function listAdmins(): Promise<AdminUser[]> {
  const { data } = await getAdmin()
    .from("admins")
    .select("*")
    .order("created_at", { ascending: true });

  return (data || []).map((a) => ({
    id: a.id,
    email: a.email,
    name: a.name,
    role: a.role,
  }));
}
