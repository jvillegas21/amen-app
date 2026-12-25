import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/config/supabase';
import { Profile } from '@/types/database.types';
import { IAuthService } from './authService.interface';
import { profileService } from '@/services/api/profileService';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import * as Crypto from 'expo-crypto';
import { AuthFlowError } from './authErrors';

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
   * Sign up with email, password, and display name
   */
  async signUp(email: string, password: string, displayName: string): Promise<{
    user: User;
    session: Session | null;
  }> {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: displayName,
        },
      },
    });

    if (error) throw error;
    if (!data.user) {
      throw new Error('Failed to create account');
    }
    // With email confirmation on, Supabase answers a taken address with a
    // made-up user that has no identities, and sends no email
    if (!data.session && data.user.identities?.length === 0) {
      throw new AuthFlowError('user_already_exists', 'User already registered');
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
    if (error) throw error;
  }

  /**
   * Sign out the current user
   */
  async signOut(): Promise<void> {
    // The token row is owner-only, so it can only be cleared while signed in.
    // Signing out must not depend on it, so a failure is only logged.
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        const { error: clearError } = await supabase
          .from('profile_private')
          .update({ push_token: null, push_token_updated_at: null })
          .eq('id', session.user.id);
        if (clearError) throw clearError;
      }
    } catch (clearError) {
      console.error('Could not clear the push token on sign-out:', clearError);
    }

    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }

  /**
   * Send password reset email
   */
  async resetPassword(email: string): Promise<void> {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${process.env.EXPO_PUBLIC_APP_URL}/reset-password`,
    });
    if (error) throw error;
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
   * Sign in with Google
   */
  async signInWithGoogle(): Promise<{
    user: User;
    session: Session;
    profile: Profile | null;
  }> {
    try {
      // Create a random state parameter for security
      const state = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        Math.random().toString(),
        { encoding: Crypto.CryptoEncoding.BASE64 }
      );

      // Create the OAuth URL
      const redirectUrl = AuthSession.makeRedirectUri({
        scheme: 'Amenity',
        path: 'auth/callback',
      });

      const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` +
        `client_id=${process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID}&` +
        `redirect_uri=${encodeURIComponent(redirectUrl)}&` +
        `response_type=code&` +
        `scope=openid%20email%20profile&` +
        `state=${state}`;

      // Start the OAuth flow
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);

      if (result.type === 'success' && result.url) {
        const url = new URL(result.url);
        const code = url.searchParams.get('code');
        
        if (!code) {
          throw new Error('No authorization code received');
        }

        // Exchange code for session
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        
        if (error) throw error;
        if (!data.user || !data.session) {
          throw new Error('Failed to create session');
        }

        // Get or create user profile
        const profile = await profileService.getOrCreateProfile(data.user.id, data.user.email);

        return {
          user: data.user,
          session: data.session,
          profile,
        };
      } else {
        throw new Error('Authentication was cancelled');
      }
    } catch (error) {
      console.error('Google sign in error:', error);
      throw error;
    }
  }

  /**
   * Sign in with Apple
   */
  async signInWithApple(): Promise<{
    user: User;
    session: Session;
    profile: Profile | null;
  }> {
    try {
      // Create a random state parameter for security
      const state = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        Math.random().toString(),
        { encoding: Crypto.CryptoEncoding.BASE64 }
      );

      // Create the OAuth URL
      const redirectUrl = AuthSession.makeRedirectUri({
        scheme: 'Amenity',
        path: 'auth/callback',
      });

      const authUrl = `https://appleid.apple.com/auth/authorize?` +
        `client_id=${process.env.EXPO_PUBLIC_APPLE_CLIENT_ID}&` +
        `redirect_uri=${encodeURIComponent(redirectUrl)}&` +
        `response_type=code&` +
        `scope=name%20email&` +
        `state=${state}`;

      // Start the OAuth flow
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);

      if (result.type === 'success' && result.url) {
        const url = new URL(result.url);
        const code = url.searchParams.get('code');
        
        if (!code) {
          throw new Error('No authorization code received');
        }

        // Exchange code for session
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        
        if (error) throw error;
        if (!data.user || !data.session) {
          throw new Error('Failed to create session');
        }

        // Get or create user profile
        const profile = await profileService.getOrCreateProfile(data.user.id, data.user.email);

        return {
          user: data.user,
          session: data.session,
          profile,
        };
      } else {
        throw new Error('Authentication was cancelled');
      }
    } catch (error) {
      console.error('Apple sign in error:', error);
      throw error;
    }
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