import { useState } from 'react';
import { View } from 'react-native';
import { Button, Chip, Dialog, HelperText, Portal, TextInput } from 'react-native-paper';
import { t as tr, useI18n } from '../lib/i18n';
import { StarInput } from './Stars';
import { colors } from '../theme';

export const CANCEL_REASONS = ['cr_plan', 'cr_no_show', 'cr_mistake', 'cr_other'];
export const LABOUR_CANCEL_REASONS = ['lc_sick', 'lc_far', 'lc_other_job', 'cr_other'];
export const REPORT_REASONS = ['rp_behaviour', 'rp_payment', 'rp_safety', 'rp_quality', 'cr_other'];

/** 5-star rating dialog shown after a job is done. */
export function RatingSheet({ visible, onDismiss, onSubmit, title = 'rate_title' }: {
  visible: boolean; onDismiss: () => void; onSubmit: (stars: number, comment: string) => Promise<void>; title?: string;
}) {
  const { t } = useI18n();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  async function send() {
    setBusy(true); setErr(false);
    try { await onSubmit(stars, comment.trim()); setStars(0); setComment(''); } catch { setErr(true); } finally { setBusy(false); }
  }
  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss}>
        <Dialog.Icon icon="star-circle-outline" size={48} />
        <Dialog.Title style={{ textAlign: 'center' }}>{t(title)}</Dialog.Title>
        <Dialog.Content style={{ gap: 12 }}>
          <StarInput value={stars} onChange={setStars} />
          <TextInput mode="outlined" label={t('rate_comment')} value={comment} onChangeText={setComment} maxLength={200} />
          {err && <HelperText type="error">{t('error')}</HelperText>}
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismiss}>{t('later')}</Button>
          <Button mode="contained" icon="send" disabled={stars < 1 || busy} loading={busy} onPress={send}>{t('rate_send')}</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

/** Cancel dialog with reason chips. Also used for reports (other reasons/title/icon). */
export function CancelSheet({ visible, onDismiss, onSubmit, reasons = CANCEL_REASONS, title = 'cancel_why',
  action = 'cancel_booking', icon = 'cancel' }: {
  visible: boolean; onDismiss: () => void; onSubmit: (reason: string) => Promise<void>;
  reasons?: string[]; title?: string; action?: string; icon?: string;
}) {
  const { t } = useI18n();
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  async function send() {
    if (!reason) return;
    setBusy(true); setErr(false);
    try { await onSubmit(tr(reason, 'en')); setReason(null); } catch { setErr(true); } finally { setBusy(false); }
  }
  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss}>
        <Dialog.Icon icon={icon} size={48} color={colors.rejected} />
        <Dialog.Title style={{ textAlign: 'center' }}>{t(title)}</Dialog.Title>
        <Dialog.Content>
          <View style={{ gap: 10 }}>
            {reasons.map((r) => (
              <Chip key={r} selected={reason === r} showSelectedOverlay textStyle={{ fontSize: 16 }} style={{ minHeight: 48, justifyContent: 'center' }}
                onPress={() => setReason(r)}>{t(r)}</Chip>
            ))}
          </View>
          {err && <HelperText type="error">{t('error')}</HelperText>}
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismiss}>{t('back')}</Button>
          <Button mode="contained" buttonColor={colors.rejected} icon={icon} disabled={!reason || busy} loading={busy} onPress={send}>
            {t(action)}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

/** Report dialog: reason chips, sent via report_issue. */
export function ReportSheet(p: { visible: boolean; onDismiss: () => void; onSubmit: (reason: string) => Promise<void> }) {
  return <CancelSheet {...p} reasons={REPORT_REASONS} title="report_why" action="submit" icon="flag-outline" />;
}
