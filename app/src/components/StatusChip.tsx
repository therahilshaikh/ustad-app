import { Chip } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useI18n } from '../lib/i18n';
import type { IconName } from '../lib/skills';
import { colors } from '../theme';
import type { BookingStatus, LabourStatus } from '../lib/api';

const MAP: Record<LabourStatus | BookingStatus, { icon: IconName; key: string; color: string }> = {
  pending: { icon: 'clock-outline', key: 'statusPending', color: colors.pending },
  approved: { icon: 'check-decagram', key: 'statusApproved', color: colors.approved },
  rejected: { icon: 'close-circle', key: 'statusRejected', color: colors.rejected },
  searching: { icon: 'magnify', key: 'bSearching', color: colors.pending },
  assigned: { icon: 'send', key: 'bAssigned', color: colors.pending },
  accepted: { icon: 'check-circle', key: 'bAccepted', color: colors.approved },
  started: { icon: 'progress-wrench', key: 'bStarted', color: colors.approved },
  done: { icon: 'check-all', key: 'bDone', color: colors.approved },
  cancelled: { icon: 'cancel', key: 'bCancelled', color: colors.muted },
  no_match: { icon: 'account-search-outline', key: 'bNoMatch', color: colors.rejected },
};

export function StatusChip({ status }: { status: LabourStatus | BookingStatus }) {
  const { t } = useI18n();
  const m = MAP[status] ?? { icon: 'help-circle-outline' as IconName, key: status, color: colors.muted };
  return (
    <Chip
      icon={({ size }) => <MaterialCommunityIcons name={m.icon} size={size} color={m.color} />}
      style={{ backgroundColor: m.color + '22', borderColor: m.color, borderWidth: 1, alignSelf: 'flex-start' }}
      textStyle={{ color: m.color, fontSize: 16, fontWeight: '700' }}
    >
      {t(m.key)}
    </Chip>
  );
}
