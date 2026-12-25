import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { AppText, Button, Input, Sheet } from '@/components/ui';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';

export interface MarkAnsweredSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Called once the sheet has gone, whether it was confirmed or dismissed. */
  onClosed?: () => void;
  /**
   * Saves the answer with the testimony (empty when none was written). Reject
   * when the prayer could not be marked answered: the sheet then stays open
   * with what was typed and says so.
   */
  onConfirm: (testimony: string) => Promise<void>;
  /**
   * The prayer is anonymous. A testimony would put its author's name next to
   * it, so none is offered and `onConfirm` always gets an empty one.
   */
  anonymous: boolean;
}

const FAILED = "Couldn't mark this prayer as answered. Nothing was changed. Try again.";

/**
 * Where the owner of a prayer says it was answered, with an optional
 * testimony unless the prayer is anonymous.
 */
const MarkAnsweredSheet: React.FC<MarkAnsweredSheetProps> = ({
  visible,
  onClose,
  onClosed,
  onConfirm,
  anonymous,
}) => {
  const styles = useThemedStyles(makeStyles);
  const [testimony, setTestimony] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const confirm = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await onConfirm(anonymous ? '' : testimony.trim());
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      // Leaving mid-save would hide whether the answer was saved
      onClose={saving ? () => undefined : onClose}
      onClosed={onClosed}
      title="Mark as answered"
    >
      <AppText color="textSecondary" style={styles.intro}>
        Everyone who can see this prayer will see that it was answered.
      </AppText>
      {anonymous ? (
        <>
          <AppText color="textSecondary">
            A testimony is posted as a comment and would show your name, so there is none on an
            anonymous prayer.
          </AppText>
          {failed && (
            <AppText
              variant="label"
              color="error"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={styles.error}
            >
              {FAILED}
            </AppText>
          )}
        </>
      ) : (
        <Input
          label="Your testimony (optional)"
          value={testimony}
          onChangeText={setTestimony}
          placeholder="How did God answer?"
          multiline
          maxLength={500}
          editable={!saving}
          hint="Posted as a comment on this prayer."
          error={failed ? FAILED : null}
        />
      )}
      <Button
        label="Yes, it's answered"
        variant="gold"
        icon="checkmark-circle"
        loading={saving}
        onPress={confirm}
        style={styles.confirm}
      />
    </Sheet>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    intro: {
      marginBottom: t.space[4],
    },
    error: {
      marginTop: t.space[2],
    },
    confirm: {
      marginTop: t.space[4],
    },
  });

export default MarkAnsweredSheet;
