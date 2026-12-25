import React from 'react';
import { ViewStyle } from 'react-native';
import Avatar from '@/components/ui/Avatar';

interface GroupAvatarProps {
  avatarUrl?: string | null;
  size?: number;
  style?: ViewStyle;
}

/**
 * Group Avatar Component - Displays group avatar with proper placeholder
 */
const GroupAvatar: React.FC<GroupAvatarProps> = ({ avatarUrl, size = 80, style }) => (
  <Avatar uri={avatarUrl} size={size} kind="group" style={style} />
);

export default GroupAvatar;
