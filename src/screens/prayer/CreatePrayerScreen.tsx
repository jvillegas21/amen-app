import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { MainStackScreenProps } from '@/types/navigation.types';
import { usePrayerStore } from '@/store/prayer/prayerStore';
import { useAuthStore } from '@/store/auth/authStore';
import { useAIIntegration } from '@/hooks/useAIIntegration';
import PrayerForm, { PrayerFormValues } from '@/components/prayer/PrayerForm';
import { AppText, Button, Card, LoadingState, Sheet, useToast } from '@/components/ui';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';

/** How long to wait after the last keystroke before asking for suggestions. */
const SUGGESTION_DELAY_MS = 2000;
const SUGGESTION_MIN_LENGTH = 20;

/** Create Prayer: the prayer form, with Bible study suggestions for what was written. */
const CreatePrayerScreen: React.FC<MainStackScreenProps<'CreatePrayer'>> = ({ navigation, route }) => {
  const { createPrayer } = usePrayerStore();
  const { profile } = useAuthStore();
  const { suggestions, isLoadingSuggestions, generateSuggestions, isConfigured } = useAIIntegration();
  const { showToast } = useToast();
  const styles = useThemedStyles(makeStyles);

  const groupId = route.params?.groupId;
  const [prayerText, setPrayerText] = useState('');
  const [showStudies, setShowStudies] = useState(false);

  useEffect(() => {
    if (prayerText.length <= SUGGESTION_MIN_LENGTH || !isConfigured || !profile?.id) {
      return undefined;
    }

    const timer = setTimeout(() => {
      // Suggestions are optional: a failure is kept inside the hook
      generateSuggestions(prayerText, `temp-${Date.now()}`);
    }, SUGGESTION_DELAY_MS);
    return () => clearTimeout(timer);
  }, [prayerText, isConfigured, profile?.id, generateSuggestions]);

  const handleSubmit = async (values: PrayerFormValues) => {
    await createPrayer({
      text: values.text,
      privacy_level: values.privacyLevel,
      group_id: groupId,
      is_anonymous: values.isAnonymous,
      // The category is stored as a tag, which is what Discover reads
      tags: values.category ? [values.category] : [],
      images: values.images,
      location_city: values.city ?? undefined,
      location_granularity: values.city ? 'city' : 'hidden',
    });

    showToast({ tone: 'success', message: 'Your prayer was shared' });
    if (groupId) {
      navigation.navigate('GroupDetails', { groupId });
    } else {
      navigation.navigate('MainTabs', { screen: 'Home' });
    }
  };

  return (
    <>
      <PrayerForm
        initial={{
          text: '',
          // A prayer written inside a group is for the group unless changed
          privacyLevel: groupId ? 'groups' : 'public',
          isAnonymous: false,
          category: null,
          images: [],
          city: null,
        }}
        submitLabel="Share prayer"
        onSubmit={handleSubmit}
        inGroup={!!groupId}
        uploadPath={profile?.id ? `${profile.id}/temp` : undefined}
        onTextChange={setPrayerText}
        accessory={
          suggestions.length > 0 && (
            <Button
              label="Bible study suggestions"
              variant="secondary"
              icon="book-outline"
              fullWidth={false}
              onPress={() => setShowStudies(true)}
              style={styles.studiesButton}
            />
          )
        }
      />

      <Sheet
        visible={showStudies}
        onClose={() => setShowStudies(false)}
        title="Bible study suggestions"
      >
        {isLoadingSuggestions ? (
          <LoadingState label="Finding studies" />
        ) : (
          <ScrollView>
            <View style={styles.studies}>
              {suggestions.map((suggestion) => (
                <Card
                  key={suggestion.id}
                  accessibilityLabel={`${suggestion.title}. ${suggestion.snippet}`}
                  accessibilityHint="Opens the Bible study"
                  onPress={() => {
                    setShowStudies(false);
                    navigation.navigate('BibleStudyDetails', {
                      studyId: suggestion.id,
                      prayerId: suggestion.prayerId,
                    });
                  }}
                >
                  <AppText variant="title3">{suggestion.title}</AppText>
                  <AppText variant="scripture" color="goldText" style={styles.snippet}>
                    {suggestion.snippet}
                  </AppText>
                </Card>
              ))}
            </View>
          </ScrollView>
        )}
      </Sheet>
    </>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    studiesButton: {
      marginTop: t.space[3],
    },
    studies: {
      gap: t.space[3],
    },
    snippet: {
      marginTop: t.space[2],
    },
  });

export default CreatePrayerScreen;
