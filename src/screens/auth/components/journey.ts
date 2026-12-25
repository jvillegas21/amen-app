import { Ionicons } from '@expo/vector-icons';
import { ColorRole } from '@/theme/palette';

export interface JourneyStep {
  label: string;
  detail: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** Icon colour and the soft circle behind it. Gold is only for answered prayer. */
  color: ColorRole;
  soft: ColorRole;
}

/** The idea of the app: a prayer is shared, prayed for, then answered. */
export const JOURNEY: JourneyStep[] = [
  {
    label: 'Shared',
    detail: 'Share what is on your heart, with your name or anonymously.',
    icon: 'chatbubble-ellipses-outline',
    color: 'primary',
    soft: 'primarySoft',
  },
  {
    label: 'Prayed for',
    detail: 'People pray for you, and you see each time someone does.',
    icon: 'heart-outline',
    color: 'primary',
    soft: 'primarySoft',
  },
  {
    label: 'Answered',
    detail: 'Mark a prayer answered and let everyone who prayed celebrate with you.',
    icon: 'sparkles-outline',
    color: 'goldText',
    soft: 'goldSoft',
  },
];
