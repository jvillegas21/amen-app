import React from 'react';
import { ViewStyle } from 'react-native';
import Avatar from '@/components/ui/Avatar';

interface UserAvatarProps {
  avatarUrl?: string | null;
  size?: number;
  style?: ViewStyle;
}

/**
 * User Avatar Component - Displays user avatar with proper placeholder
 */
const UserAvatar: React.FC<UserAvatarProps> = ({ avatarUrl, size = 40, style }) => (
  <Avatar uri={avatarUrl} size={size} style={style} />
);

export default UserAvatar;
