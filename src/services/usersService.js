import { createCrudService } from './crudFactory'
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient'
import { createClient } from '@supabase/supabase-js'
import { getAccountScope, requireCompany } from '../lib/companyContext'
import { localDb } from '../lib/localDb'
import { isPlatformAdminEmail } from '../lib/superAdmin'

const baseService = createCrudService('profiles', { orderBy: 'full_name', ascending: true })

function directory(rows) {
  if (!rows) return null
  return rows.filter(u => !u.is_platform_admin && !isPlatformAdminEmail(u.email)).map(u => {
    const { password, ...profile } = u
    return profile
  })
}

export const usersService = {
  ...baseService,

  getCached() {
    return directory(baseService.getCached())
  },

  async list(options = {}) {
    return directory(await baseService.list(options))
  },

  async checkEmailAvailability(email, excludeUserId = null) {
    const cleanEmail = String(email || '').trim().toLowerCase()
    if (!cleanEmail) return { available: true }

    if (isPlatformAdminEmail(cleanEmail)) {
      return {
        available: false,
        reason: 'platform_admin',
        message: `El correo "${cleanEmail}" pertenece al Administrador Principal de la plataforma (Super Admin). No puede agregarse como colaborador de ninguna empresa.`
      }
    }

    if (!isSupabaseConfigured) {
      const existingLocalProfiles = localDb.getTable('profiles') || []
      const matchLocal = existingLocalProfiles.find(
        (p) => p?.email && p.email.toLowerCase().trim() === cleanEmail && (!excludeUserId || String(p.id) !== String(excludeUserId))
      )
      if (matchLocal) {
        return {
          available: false,
          reason: matchLocal.is_platform_admin ? 'platform_admin' : 'existing_account',
          message: matchLocal.is_platform_admin
            ? 'Este correo pertenece al Administrador Principal de la plataforma (Super Admin) y no puede registrarse en una empresa.'
            : `El correo "${cleanEmail}" ya tiene una cuenta registrada en el sistema. Usa un correo nuevo para este colaborador.`
        }
      }
      return { available: true }
    }

    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc('check_email_registered', {
        p_email: cleanEmail
      })

      if (!rpcErr && rpcData) {
        if (rpcData.is_platform_admin) {
          return {
            available: false,
            reason: 'platform_admin',
            message: 'Este correo pertenece al Administrador Principal de la plataforma (Super Admin), quien gestiona planes y empresas. No puede agregarse como colaborador.'
          }
        }
        if (rpcData.in_current_company && !excludeUserId) {
          return {
            available: false,
            reason: 'same_company',
            message: `El correo "${cleanEmail}" ya está registrado como colaborador en tu empresa.`
          }
        }
        if (rpcData.exists && !excludeUserId) {
          return {
            available: false,
            reason: 'existing_account',
            message: `El correo "${cleanEmail}" ya tiene una cuenta creada en el sistema (otra empresa o cuenta principal). No puedes agregar usuarios que ya tienen cuenta; utiliza un correo nuevo.`
          }
        }
        return { available: true }
      }

      // Si la RPC aún no se ejecutó en Supabase, consultar perfiles visibles por RLS
      const errMsg = (rpcErr?.message || '').toLowerCase()
      const rpcMissing = rpcErr?.code === 'PGRST202' || rpcErr?.code === '42883' || errMsg.includes('does not exist') || errMsg.includes('could not find the function')
      if (!rpcMissing && rpcErr) {
        console.warn('Aviso al validar disponibilidad de correo:', rpcErr.message)
      }
    } catch (err) {
      console.warn('Aviso en checkEmailAvailability:', err)
    }

    const { data: existingProfile } = await supabase
      .from('profiles')
      .select('id, email, is_platform_admin')
      .eq('company_id', requireCompany())
      .eq('email', cleanEmail)
      .maybeSingle()

    if (existingProfile && (!excludeUserId || String(existingProfile.id) !== String(excludeUserId))) {
      return {
        available: false,
        reason: existingProfile.is_platform_admin ? 'platform_admin' : 'same_company',
        message: existingProfile.is_platform_admin
          ? 'Este correo pertenece al Super Admin de la plataforma y no puede agregarse como colaborador.'
          : 'Este correo ya está registrado en tu empresa. No se puede crear un usuario duplicado.'
      }
    }

    return { available: true, fallbackOnly: true }
  },

  /**
   * Crea un usuario en el sistema.
   * Con Supabase: valida que el correo no pertenezca a ninguna cuenta existente
   * ni al Super Admin, crea el usuario en auth.users mediante un cliente aislado
   * y lo vincula de forma segura a la empresa actual.
   */
  async create({ email, password, full_name, role = 'empleado', active = true }) {
    const cleanEmail = String(email || '')
      .toLowerCase()
      .trim()
      .replace(/[\u200B-\u200D\uFEFF\u00A0\r\n\t]/g, '')
    const cleanName = full_name.trim()
    const owner = getAccountScope()

    // 0. VALIDACIÓN GLOBAL ESTRICTA: Bloquear Super Admin y cualquier cuenta ya creada
    const availability = await this.checkEmailAvailability(cleanEmail)
    if (!availability.available) {
      throw new Error(availability.message)
    }

    if (isSupabaseConfigured) {
      if (!password || password.trim().length < 6) {
        throw new Error('La contraseña debe tener al menos 6 caracteres.')
      }

      const companyId = requireCompany(owner)

      const url = import.meta.env.VITE_SUPABASE_URL
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

      // Cliente temporal aislado para no cerrar ni alterar la sesión del admin en localStorage
      const tempClient = createClient(url, anonKey, {
        auth: {
          storageKey: 'sb-cya-temp-create-user',
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      })

      const { data: authData, error: authError } = await tempClient.auth.signUp({
        email: cleanEmail,
        password: password.trim(),
        options: {
          data: {
            full_name: cleanName,
            role,
          },
        },
      })

      // Si Supabase devuelve identities vacío, o una cuenta antigua (>5 min), el usuario ya existía en Authentication
      const createdAtMs = authData?.user?.created_at ? new Date(authData.user.created_at).getTime() : null
      const isOldAccount = createdAtMs && (Date.now() - createdAtMs > 5 * 60 * 1000)
      if (!authError && authData?.user && ((Array.isArray(authData.user.identities) && authData.user.identities.length === 0) || isOldAccount)) {
        throw new Error('Este correo ya tiene una cuenta registrada en el sistema. No puedes agregar usuarios ya existentes; utiliza un correo nuevo para este colaborador.')
      }

      if (authError) {
        const raw = authError.message || ''
        const msg = raw.toLowerCase()
        if (msg.includes('already registered') || msg.includes('user already exists') || msg.includes('email_exists') || msg.includes('already been registered')) {
          throw new Error('Este correo ya tiene una cuenta registrada en el sistema. No puedes agregar usuarios ya existentes; utiliza un correo nuevo.')
        }
        if (msg.includes('password should contain') || msg.includes('at least one character') || msg.includes('characters')) {
          throw new Error('La contraseña no es válida: debe contener al menos 6 caracteres, incluyendo una letra mayúscula (A-Z), una minúscula (a-z) y un número (0-9). Ejemplo: Carlos123')
        }
        if (msg.includes('rate limit') || msg.includes('over_email_send_rate_limit')) {
          throw new Error('Límite de correos de Supabase alcanzado. Para registrar colaboradores al instante sin límites de correo, desactiva la opción "Confirm email" en tu consola de Supabase (Authentication > Providers > Email).')
        }
        if (msg.includes('invalid') || msg.includes('valid email')) {
          throw new Error(`El servidor de autenticación rechazó el correo "${cleanEmail}". Esto ocurre si el correo no existe o si Supabase tiene activada la verificación por correo. Asegúrate de ingresar un correo real o desactiva "Confirm email" en Supabase.`)
        }
        throw new Error(`Error de autenticación: ${raw}`)
      }

      requireCompany(owner)
      const newUserId = authData?.user?.id
      if (!newUserId) throw new Error('No se confirmó el registro del colaborador.')

      // A6: Vincular al colaborador a la empresa mediante RPC segura en Postgres
      // La RPC valida que el perfil haya sido creado recientemente (< 15 min) y no sea Super Admin ni de otra empresa
      const { data: rpcProfile, error: rpcErr } = await supabase.rpc('add_user_to_my_company', {
        p_user_id: newUserId,
        p_full_name: cleanName,
        p_role: role,
        p_active: active
      })

      if (rpcErr) {
        console.error('Error en add_user_to_my_company:', rpcErr)
        throw new Error(rpcErr.message || 'No se pudo vincular el colaborador a la empresa.')
      }

      requireCompany(owner)
      if (rpcProfile?.company_id !== companyId) throw new Error('No se confirmó la vinculación a tu empresa.')
      baseService.invalidate()
      return rpcProfile
    }

    // Modo local / demo
    if (isPlatformAdminEmail(cleanEmail)) {
      throw new Error(`PROTECCIÓN DE SEGURIDAD: El correo "${cleanEmail}" pertenece al Super Admin y no puede registrarse como colaborador.`)
    }
    const createdLocal = await baseService.create({
      email: cleanEmail,
      password,
      full_name: cleanName,
      role,
      active,
    })
    return createdLocal
  },

  async update(id, patch) {
    if (patch?.email && isPlatformAdminEmail(patch.email)) {
      throw new Error('PROTECCIÓN DE SEGURIDAD: No se puede asignar el correo del Super Admin a un usuario.')
    }
    if (isSupabaseConfigured) {
      const { full_name, role, active } = patch
      return baseService.update(id, { full_name, role, active })
    }
    return baseService.update(id, patch)
  },

  async remove(id) {
    if (isSupabaseConfigured) {
      const owner = getAccountScope()
      requireCompany(owner)
      const { data, error } = await supabase.rpc('remove_user_from_my_company', { p_user_id: id })
      requireCompany(owner)
      if (error) throw new Error(error.message || 'No se pudo desvincular al colaborador.')
      baseService.invalidate()
      return data
    }
    return baseService.remove(id)
  },
}
