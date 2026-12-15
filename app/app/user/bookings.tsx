import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl } from 'react-native';
import { Avatar, Card } from 'react-native-paper';
import { useFocusEffect } from 'expo-router';
import { getMyBookings } from '../../src/lib/api';
import { t, useLang } from '../../src/lib/i18n';
import { SKILLS } from '../../src/lib/skills';
import { StatusChip, Empty, IconLine } from '../../src/components';
import { hm } from '../../src/screens/presets';
import { colors } from '../../src/theme';

export default function Bookings() {
  useLang();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(((await getMyBookings()) as any[]) ?? []); } finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <FlatList
      data={rows}
      keyExtractor={(b) => String(b.id)}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      ListEmptyComponent={loading ? undefined : <Empty illustration="empty" text={t('no_bookings')} />}
      contentContainerStyle={{ padding: 12, gap: 12 }}
      renderItem={({ item: b }) => {
        const s = SKILLS.find((x) => x.code === b.skill);
        const tint = s?.tint ?? colors.primary;
        return (
          <Card>
            <Card.Title
              title={s ? t(s.code) : b.skill}
              subtitle={`${b.work_date}   ${hm(b.start_time)}-${hm(b.end_time)}`}
              left={(p) => <Avatar.Icon {...p} icon={s?.icon ?? 'tools'} color={tint} style={{ backgroundColor: tint + '22' }} />}
              right={() => <StatusChip status={b.status} />}
            />
            {(!!b.labour_name || b.distance_km != null) && (
              <Card.Content>
                {!!b.labour_name && <IconLine icon="account-hard-hat">{b.labour_name}</IconLine>}
                {b.distance_km != null && <IconLine icon="map-marker-distance">{`${Number(b.distance_km).toFixed(1)} km`}</IconLine>}
              </Card.Content>
            )}
          </Card>
        );
      }}
    />
  );
}
