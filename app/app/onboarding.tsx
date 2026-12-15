import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native-paper';
import { router } from 'expo-router';
import { useI18n } from '../src/lib/i18n';
import { BigButton, ListRow, Notice, Panel, RowDivider, Screen } from '../src/components';
import { homeFor, loadWorkspaces, rememberWorkspace, workerStatus, type WorkspaceKey, type Workspaces } from '../src/lib/workspace';

/** Workspace picker: first run and "Switch workspace". Shows only what the server allows. */
export default function Onboarding() {
  const { t } = useI18n();
  const [w, setW] = useState<Workspaces | null>(null);
  const [err, setErr] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    loadWorkspaces()
      .then((x) => { if (live) setW(x); })
      .catch(() => { if (live) setErr(t('error')); });
    return () => { live = false; };
  }, [attempt, t]);

  const pick = async (key: WorkspaceKey) => {
    if (!w) return;
    await rememberWorkspace(w, key).catch(() => {});
    router.replace(homeFor(w, key) as any);
  };

  const worker = workerStatus(w);
  const workerDetail = t(`ws_worker_${worker}`);
  const isAdmin = !!w?.workspaces.some((x) => x.key === 'admin');

  return (
    <Screen title={t('chooseRole')} subtitle={t('ws_sub')}>
      {err ? (
        <Notice tone="error" text={err} action={<BigButton label={t('retry')} icon="refresh" onPress={() => { setErr(''); setAttempt((a) => a + 1); }} />} />
      ) : !w ? (
        <ActivityIndicator size="large" />
      ) : (
        <Panel>
          <ListRow icon="store" title={t('roleUser')} detail={t('roleUserSub')} onPress={() => pick('customer')} />
          <RowDivider />
          <ListRow icon="account-hard-hat" title={t('roleLabour')} detail={workerDetail} onPress={() => pick('worker')} />
          {isAdmin ? (
            <>
              <RowDivider />
              <ListRow icon="shield-account-outline" title={t('ws_admin')} detail={t('ws_admin_sub')} onPress={() => pick('admin')} />
            </>
          ) : null}
        </Panel>
      )}
    </Screen>
  );
}
