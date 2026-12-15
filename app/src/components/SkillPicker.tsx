import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DEPARTMENTS, SKILLS } from '../lib/skills';
import { useLang } from '../lib/i18n';
import { IconCard } from './IconCard';
import { colors } from '../theme';

type Props = {
  selected?: string[];
  /** alias of selected */
  value?: string[];
  onChange: (codes: string[]) => void;
  multi?: boolean;
};

export function SkillPicker({ selected: sel, value, onChange, multi = true }: Props) {
  const selected = sel ?? value ?? [];
  const lang = useLang();
  const toggle = (code: string) => {
    if (!multi) return onChange([code]);
    onChange(selected.includes(code) ? selected.filter((c) => c !== code) : [...selected, code]);
  };
  return (
    <View>
      {DEPARTMENTS.map((d) => (
        <View key={d.code} style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 8 }}>
            <MaterialCommunityIcons name={d.icon} size={24} color={colors.text} />
            <Text variant="titleLarge" accessibilityRole="header" style={{ color: colors.secondary }}>{d[lang]}</Text>
          </View>
          {SKILLS.filter((s) => s.dept === d.code).map((s) => (
            <IconCard
              key={s.code}
              icon={s.icon}
              tint={colors.text}
              title={s[lang]}
              size="small"
              selected={selected.includes(s.code)}
              onPress={() => toggle(s.code)}
              right={selected.includes(s.code)
                ? <MaterialCommunityIcons name="check-circle" size={24} color={colors.primary} />
                : null}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
