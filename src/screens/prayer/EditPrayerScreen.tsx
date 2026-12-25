import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { CommonActions } from '@react-navigation/native';
import { MainStackScreenProps } from '@/types/navigation.types';
import { usePrayerStore } from '@/store/prayer/prayerStore';
import { useAuthStore } from '@/store/auth/authStore';
import { PrayerRepository } from '@/repositories/prayer.repository';
import { Prayer } from '@/types/database.types';
import PrayerForm, { PrayerFormValues } from '@/components/prayer/PrayerForm';
import { ActionSheet, Button, LoadingState, useToast } from '@/components/ui';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';

/** Edit Prayer: the prayer form filled in, plus Delete. */
const EditPrayerScreen: React.FC<MainStackScreenProps<'EditPrayer'>> = ({ navigation, route }) => {
  const { prayerId } = route.params;
  const { updatePrayer, deletePrayerOptimistic, prayers } = usePrayerStore();
  const { profile } = useAuthStore();
  const { showToast } = useToast();
  const styles = useThemedStyles(makeStyles);

  const [fetched, setFetched] = useState<Prayer | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const prayerRepository = useMemo(() => new PrayerRepository(), []);

  const prayer = prayers.find((item) => item.id === prayerId) ?? fetched;
  const hasPrayer = !!prayer;
  const profileId = profile?.id;

  useEffect(() => {
    // After an optimistic delete the prayer is gone on purpose: do not fetch it back
    if (hasPrayer || isDeleting) return undefined;
    let isCurrent = true;

    const leave = (message: string) => {
      showToast({ tone: 'error', message });
      if (navigation.canGoBack()) {
        navigation.goBack();
      } else {
        navigation.dispatch(
          CommonActions.reset({ index: 0, routes: [{ name: 'Main', params: { screen: 'Home' } }] })
        );
      }
    };

    prayerRepository
      .getPrayerWithDetails(prayerId, profileId)
      .then((found) => {
        if (!isCurrent) return;
        if (!found) leave('Prayer not found');
        else if (found.user_id !== profileId) leave('You can only edit your own prayers');
        else setFetched(found);
      })
      .catch((error) => {
        console.error('Error fetching prayer:', error);
        if (isCurrent) leave("Couldn't load the prayer. Try again.");
      });

    return () => {
      isCurrent = false;
    };
  }, [hasPrayer, isDeleting, prayerId, profileId, prayerRepository, navigation, showToast]);

  const handleSubmit = async (values: PrayerFormValues) => {
    await updatePrayer(prayerId, {
      text: values.text,
      privacy_level: values.privacyLevel,
      is_anonymous: values.isAnonymous,
      tags: values.category ? [values.category] : [],
      images: values.images,
      // Null, not undefined: a key that is left out keeps the stored city
      location_city: values.city,
      location_granularity: values.city ? 'city' : 'hidden',
    });

    showToast({ tone: 'success', message: 'Prayer updated' });
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.dispatch(
        CommonActions.reset({ index: 0, routes: [{ name: 'Main', params: { screen: 'Home' } }] })
      );
    }
  };

  const handleDelete = async () => {
    try {
      // Stops the effect above from fetching the prayer back
      setIsDeleting(true);
      // The store removes the prayer at once and restores it if the request fails
      await deletePrayerOptimistic(prayerId);

      navigation.dispatch(
        CommonActions.reset({ index: 0, routes: [{ name: 'Main', params: { screen: 'Home' } }] })
      );
      showToast({ tone: 'success', message: 'Prayer deleted' });
    } catch (error) {
      setIsDeleting(false);
      console.error('Prayer delete error:', error);
      showToast({ tone: 'error', message: "Couldn't delete the prayer. Try again." });
    }
  };

  if (!prayer) {
    return <LoadingState label={isDeleting ? 'Deleting prayer...' : 'Loading prayer...'} />;
  }

  return (
    <>
      <PrayerForm
        initial={{
          text: prayer.text,
          privacyLevel: prayer.privacy_level,
          isAnonymous: prayer.is_anonymous,
          category: prayer.tags?.[0] ?? null,
          images: prayer.images ?? [],
          city: prayer.location_granularity !== 'hidden' ? prayer.location_city ?? null : null,
        }}
        submitLabel="Save changes"
        onSubmit={handleSubmit}
        inGroup={!!prayer.group_id}
        uploadPath={prayerId}
      >
        <Button
          label="Delete Prayer"
          variant="danger"
          icon="trash-outline"
          accessibilityHint="Permanently removes this prayer"
          onPress={() => setConfirmingDelete(true)}
          style={styles.delete}
        />
      </PrayerForm>

      <ActionSheet
        visible={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        title="Delete prayer?"
        message="This permanently removes the prayer, its comments and the record of who prayed."
        actions={[
          { label: 'Delete', icon: 'trash-outline', destructive: true, onPress: handleDelete },
        ]}
      />
    </>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    delete: {
      marginTop: t.space[4],
    },
  });

export default EditPrayerScreen;
