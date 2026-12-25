import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/config/supabase';
import { Profile } from '@/types/database.types';
import { IAuthService } from './authService.interface';
import { profileService } from '@/services/api/profileService';
import { AuthFlowError, revealsAccount } from './authErrors';
import { markCodeSent } from './resendWait';

/**
 * Authentication Service Implementation
 * Follows Dependency Inversion Principle: Depends on abstractions (IAuthService)
 */
class AuthService implements IAuthService {
  /**
   * Sign in with email and password
   */
  async signIn(email: string, password: string): Promise<{
    user: User;
    session: Session;
    profile: Profile | null;
  }> {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) throw error;
    if (!data.user || !data.session) {
      throw new Error('Invalid credentials');
    }

    // The session exists now, so a failure here must say what to do next
    let profile: Profile;
    try {
      profile = await profileService.getOrCreateProfile(data.user.id, data.user.email);
    } catch {
      throw new AuthFlowError('profile_load_failed', 'Profile could not be loaded');
    }

    return {
      user: data.user,
      session: data.session,
      profile,
    };
  }

  /**
   * Sign up with email, password, and display name.
   * Resolves null when the address must be confirmed first. A taken address
   * gets that same answer, so sign-up cannot be used to find out who has an
   * account.
   */
  async signUp(email: string, password: string, displayName: string): Promise<{
    user: User;
    session: Session;
  } | null> {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: displayName,
        },
      },
    });

    if (error && !revealsAccount(error)) throw error;
    if (!error && !data.user) {
      throw new Error('Failed to create account');
    }
    // No session: a new address that must be confirmed, or a taken one (which
    // Supabase answers with a made-up user). The user object is not passed on,
    // so nothing later can tell the two apart.
    if (error || !data.user || !data.session) {
      markCodeSent(email);
      return null;
    }

    return {
      user: data.user,
      session: data.session,
    };
  }

  /**
   * Send the sign-up confirmation email again
   */
  async resendVerification(email: string): Promise<void> {
    const { error } = await supabase.auth.resend({ type: 'signup', email });
    if (error && !revealsAccount(error)) throw error;
    markCodeSent(email);
  }

  /**
   * Sign out the current user. The session is removed from this device before
   * anything is asked of the server, so it ends even when the server cannot be
   * reached. Rejects only when the session could not be removed.
   */
  async signOut(): Promise<void> {
    // Kept for the push token below: the client forgets it in the next step
    const { data: { session } } = await supabase.auth.getSession();

    // `local` removes the stored session first and then asks the server to
    // revoke it. That request can fail (and is retried) without bringing the
    // session back, so its error is only logged. A failed removal throws.
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) console.error('Could not sign out on the server:', error);

    // The token row is owner-only and the client holds no session any more, so
    // the request carries the token of the session that just ended. Signing out
    // must not depend on it, so a failure is only logged.
    if (!session) return;
    try {
      const { error: clearError } = await supabase
        .from('profile_private')
        .update({ push_token: null, push_token_updated_at: null })
        .eq('id', session.user.id)
        .setHeader('Authorization', `Bearer ${session.access_token}`);
      if (clearError) throw clearError;
    } catch (clearError) {
      console.error('Could not clear the push token on sign-out:', clearError);
    }
  }

  /**
   * Calls back whenever the session on this device ends, including when the
   * auth client drops it on its own (revoked elsewhere, refresh rejected).
   */
  onSignedOut(callback: () => void) {
    return supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') callback();
    });
  }

  /**
   * Send password reset email
   */
  async resetPassword(email: string): Promise<void> {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${process.env.EXPO_PUBLIC_APP_URL}/reset-password`,
    });
    if (error && !revealsAccount(error)) throw error;
  }

  /**
   * Verify email with OTP
   */
  async verifyEmail(email: string, token: string): Promise<{
    user: User;
    session: Session;
  }> {
    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: 'email',
    });

    if (error) throw error;
    if (!data.user || !data.session) {
      throw new Error('Verification failed');
    }

    // Profile will be created automatically when user signs in via getOrCreateProfile
    // No need to create it here to avoid duplicate key conflicts

    return {
      user: data.user,
      session: data.session,
    };
  }

  /**
   * Update user password
   */
  async updatePassword(newPassword: string): Promise<void> {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (error) throw error;
  }

  /**
   * Get current session and user
   */
  async getCurrentSession(): Promise<{
    user: User | null;
    session: Session | null;
    profile: Profile | null;
    profileLoadFailed: boolean;
  }> {
    const { data: { session }, error } = await supabase.auth.getSession();

    // Not the same as signed out: the stored session could not be read or refreshed
    if (error) throw error;
    if (!session) {
      return { user: null, session: null, profile: null, profileLoadFailed: false };
    }

    try {
      // Try to get or create profile for the user
      const profile = await profileService.getOrCreateProfile(session.user.id, session.user.email);
      return {
        user: session.user,
        session,
        profile,
        profileLoadFailed: false,
      };
    } catch (profileError) {
      console.error('Error getting/creating profile:', profileError);
      // Return session without profile if profile creation fails
      return {
        user: session.user,
        session,
        profile: null,
        profileLoadFailed: true,
      };
    }
  }

  /**
   * Update user profile
   */
  async updateProfile(updates: Partial<Profile>): Promise<Profile> {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError) {
      console.error('Error getting user:', userError);
      throw new Error('Authentication error. Please sign in again.');
    }
    
    if (!user) {
      throw new Error('Not authenticated. Please sign in to update your profile.');
    }

    return await profileService.updateProfile(user.id, updates);
  }

  /**
   * Delete user account
   */
  async deleteAccount(): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    // Delete profile first
    await profileService.deleteProfile(user.id);

    // Then delete auth account
    const { error } = await supabase.auth.admin.deleteUser(user.id);
    if (error) throw error;
  }

  /**
   * Enable Multi-Factor Authentication (MFA)
   */
  async enableMFA(): Promise<{ qrCode: string; secret: string }> {
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp'
    });
    
    if (error) throw error;
    return {
      qrCode: data.totp?.qr_code || '',
      secret: data.totp?.secret || ''
    };
  }

  /**
   * Verify MFA token
   */
  async verifyMFA(token: string, challengeId: string): Promise<void> {
    const { error } = await supabase.auth.mfa.verify({
      factorId: 'current-factor-id', // This should be the actual factor ID
      challengeId,
      code: token
    });
    
    if (error) throw error;
  }

  /**
   * Disable MFA
   */
  async disableMFA(): Promise<void> {
    const { error } = await supabase.auth.mfa.unenroll({
      factorId: 'current-factor-id' // This should be the actual factor ID
    });
    
    if (error) throw error;
  }

  /**
   * Check if user has MFA enabled
   */
  async hasMFAEnabled(): Promise<boolean> {
    const { data: { user } } = await supabase.auth.getUser();
    return !!(user?.factors && user.factors.length > 0);
  }

  /**
   * Subscribe to auth state changes
   */
  onAuthStateChange(callback: (user: User | null, session: Session | null) => void) {
    return supabase.auth.onAuthStateChange((_event, session) => {
      callback(session?.user || null, session);
    });
  }
}

// Export singleton instance
export const authService = new AuthService();